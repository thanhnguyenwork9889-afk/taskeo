import { describe, expect, it } from "vitest";
import { createSeedState } from "./seed";
import type { Task } from "./types";
import { projectReadSchema, spaceReadSchema, taskReadSchema } from "./validation";
import {
  applyTaskStatus,
  assembleWorkspaceState,
  createProjectRequest,
  createSpaceRequest,
  createTaskRequest,
  deleteProjectRequest,
  deleteSpaceRequest,
  nextToggleStatus,
  setTaskStatusRequest,
  updateProjectRequest,
  updateSpaceRequest,
  updateTaskRequest,
  workspaceSourceFor,
} from "./workspace-sync";

const NOW = new Date(2026, 10, 23, 9, 0);
const NOW_ISO = NOW.toISOString();
const ODD_ID = "a/b c?d";
const ODD_ID_ENCODED = "a%2Fb%20c%3Fd";

describe("assembleWorkspaceState", () => {
  it("builds a version-1 state with empty files, without sharing input arrays", () => {
    const seed = createSeedState(NOW);
    const state = assembleWorkspaceState(seed.spaces, seed.projects, seed.tasks, seed.activities);
    expect(state).toEqual({ ...seed, files: [] });
    expect(state.version).toBe(1);
    expect(state.tasks).not.toBe(seed.tasks);
    state.tasks.push(seed.tasks[0]);
    expect(seed.tasks).toHaveLength(createSeedState(NOW).tasks.length);
  });

  it("accepts empty lists", () => {
    expect(assembleWorkspaceState([], [], [], [])).toEqual({
      version: 1,
      spaces: [],
      projects: [],
      tasks: [],
      files: [],
      activities: [],
    });
  });
});

describe("workspaceSourceFor", () => {
  it("picks demo, api or signed-out from the viewer", () => {
    expect(workspaceSourceFor({ isDemo: true })).toBe("demo");
    expect(workspaceSourceFor({ isDemo: false })).toBe("api");
    expect(workspaceSourceFor(null)).toBe("signed-out");
  });
});

describe("space requests", () => {
  it("creates a space with a trimmed name and only the given fields", () => {
    expect(createSpaceRequest({ name: "  Học tập  ", color: "#2563eb" })).toEqual({
      method: "POST",
      url: "/api/spaces",
      body: { name: "Học tập", color: "#2563eb" },
    });
  });

  it("returns null for a blank space name", () => {
    expect(createSpaceRequest({ name: "   " })).toBeNull();
  });

  it("patches a space with an encoded id, dropping unknown keys and a blank name", () => {
    const changes = { name: "  ", description: "Mô tả", icon: "book", id: "x" } as never;
    expect(updateSpaceRequest(ODD_ID, changes)).toEqual({
      method: "PATCH",
      url: `/api/spaces/${ODD_ID_ENCODED}`,
      body: { description: "Mô tả", icon: "book" },
    });
  });

  it("returns null when a space patch has nothing to send", () => {
    expect(updateSpaceRequest("sp-1", {})).toBeNull();
    expect(updateSpaceRequest("sp-1", { name: " " })).toBeNull();
  });

  it("deletes a space with an encoded id and no body", () => {
    expect(deleteSpaceRequest(ODD_ID)).toEqual({ method: "DELETE", url: `/api/spaces/${ODD_ID_ENCODED}` });
  });
});

describe("project requests", () => {
  it("creates a project under its encoded space", () => {
    expect(createProjectRequest(ODD_ID, "  Website  ")).toEqual({
      method: "POST",
      url: `/api/spaces/${ODD_ID_ENCODED}/projects`,
      body: { name: "Website" },
    });
  });

  it("returns null for a blank project name", () => {
    expect(createProjectRequest("sp-1", " \t ")).toBeNull();
  });

  it("patches a project, keeping null dueDate and dropping unknown keys", () => {
    const changes = { status: "ON_HOLD", dueDate: null, spaceId: "sp-2" } as never;
    expect(updateProjectRequest(ODD_ID, changes)).toEqual({
      method: "PATCH",
      url: `/api/projects/${ODD_ID_ENCODED}`,
      body: { status: "ON_HOLD", dueDate: null },
    });
  });

  it("returns null when a project patch has nothing to send", () => {
    expect(updateProjectRequest("pj-1", { name: "" })).toBeNull();
  });

  it("deletes a project with an encoded id", () => {
    expect(deleteProjectRequest(ODD_ID)).toEqual({ method: "DELETE", url: `/api/projects/${ODD_ID_ENCODED}` });
  });
});

describe("task requests", () => {
  it("creates a task with trimmed title and only defined fields", () => {
    expect(createTaskRequest({ title: "  Viết báo cáo ", spaceId: "sp-1", dueDate: "2026-11-23" })).toEqual({
      method: "POST",
      url: "/api/tasks",
      body: { title: "Viết báo cáo", spaceId: "sp-1", dueDate: "2026-11-23" },
    });
  });

  it("keeps null space / project and the status on create", () => {
    expect(createTaskRequest({ title: "X", spaceId: null, projectId: null, status: "DONE" })?.body).toEqual({
      title: "X",
      spaceId: null,
      projectId: null,
      status: "DONE",
    });
  });

  it("returns null for a blank task title", () => {
    expect(createTaskRequest({ title: "   ", spaceId: null })).toBeNull();
  });

  it("strips addToCalendar, linkedFileIds and unknown keys from a task patch", () => {
    const changes = {
      title: " Mới ",
      description: "",
      priority: "HIGH",
      dueDate: null,
      projectId: null,
      addToCalendar: true,
      linkedFileIds: ["f-1"],
      spaceId: "sp-2",
    } as never;
    expect(updateTaskRequest(ODD_ID, changes)).toEqual({
      method: "PATCH",
      url: `/api/tasks/${ODD_ID_ENCODED}`,
      body: { title: "Mới", description: "", priority: "HIGH", dueDate: null, projectId: null },
    });
  });

  it("returns null when only unsupported task fields change", () => {
    expect(updateTaskRequest("t-1", { addToCalendar: true, linkedFileIds: [] })).toBeNull();
    expect(updateTaskRequest("t-1", { title: "  " })).toBeNull();
  });

  it("patches only the status", () => {
    expect(setTaskStatusRequest(ODD_ID, "IN_PROGRESS")).toEqual({
      method: "PATCH",
      url: `/api/tasks/${ODD_ID_ENCODED}`,
      body: { status: "IN_PROGRESS" },
    });
  });

  it("does not mutate the input objects", () => {
    const changes = Object.freeze({ title: " A ", addToCalendar: true });
    const input = Object.freeze({ title: " B ", spaceId: null });
    updateTaskRequest("t-1", changes);
    createTaskRequest(input);
    expect(changes).toEqual({ title: " A ", addToCalendar: true });
    expect(input).toEqual({ title: " B ", spaceId: null });
  });
});

describe("applyTaskStatus", () => {
  const tasksOf = () => createSeedState(NOW).tasks;

  it("marks a task done with completedAt, returning a new array", () => {
    const before = tasksOf();
    const after = applyTaskStatus(before, "t-2", "DONE", NOW_ISO);
    expect(after).not.toBe(before);
    expect(after.find((t) => t.id === "t-2")).toMatchObject({ status: "DONE", completedAt: NOW_ISO, updatedAt: NOW_ISO });
    expect(before).toEqual(tasksOf());
  });

  it("clears completedAt when a done task is reopened", () => {
    const after = applyTaskStatus(tasksOf(), "t-3", "TODO", NOW_ISO);
    expect(after.find((t) => t.id === "t-3")).toMatchObject({ status: "TODO", completedAt: null });
  });

  it("keeps completedAt when moving between non-done statuses", () => {
    const after = applyTaskStatus(tasksOf(), "t-2", "IN_PROGRESS", NOW_ISO);
    expect(after.find((t) => t.id === "t-2")).toMatchObject({ status: "IN_PROGRESS", completedAt: null });
  });

  it("leaves other tasks untouched and copes with an unknown id", () => {
    const before = tasksOf();
    const after = applyTaskStatus(before, "t-2", "DONE", NOW_ISO);
    expect(after.find((t) => t.id === "t-1")).toBe(before.find((t) => t.id === "t-1"));
    const unknown = applyTaskStatus(before, "missing", "DONE", NOW_ISO);
    expect(unknown).not.toBe(before);
    expect(unknown).toEqual(before);
  });
});

describe("nextToggleStatus", () => {
  it("toggles between DONE and TODO like toggleTaskDone", () => {
    expect(nextToggleStatus({ status: "DONE" })).toBe("TODO");
    expect(nextToggleStatus({ status: "TODO" })).toBe("DONE");
    expect(nextToggleStatus({ status: "IN_PROGRESS" })).toBe("DONE");
    expect(nextToggleStatus({ status: "PAUSED" })).toBe("DONE");
  });
});

describe("read schemas", () => {
  const task: Task = createSeedState(NOW).tasks[0];

  it("accept names / titles the DB allows but the write schemas reject, without trimming", () => {
    const long = ` ${"x".repeat(300)} `;
    expect(taskReadSchema.parse({ ...task, title: long }).title).toBe(long);
    const space = createSeedState(NOW).spaces[0];
    expect(spaceReadSchema.parse({ ...space, name: long }).name).toBe(long);
    const project = createSeedState(NOW).projects[0];
    expect(projectReadSchema.parse({ ...project, name: long }).name).toBe(long);
  });

  it("still reject a bad status", () => {
    expect(taskReadSchema.safeParse({ ...task, status: "NOPE" }).success).toBe(false);
  });
});
