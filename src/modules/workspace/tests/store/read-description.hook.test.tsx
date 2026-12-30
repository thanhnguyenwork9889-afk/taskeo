import { screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceState } from "@/shared/types";
import { API_PROJECT, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { renderInShell, type WorkspaceProviderKind } from "@/test/render";
import type { WorkspaceActions } from "../../store/workspace-context";
import { useWorkspace, useWorkspaceActions } from "../../store/workspace-store";

const API_TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: API_PROJECT.id,
  title: "Viết kế hoạch",
  description: "bản đầu",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};

interface Seen {
  state: WorkspaceState;
  actions: WorkspaceActions;
}

function Probe({ onSeen }: { onSeen: (seen: Seen) => void }) {
  const state = useWorkspace();
  const actions = useWorkspaceActions();
  useEffect(() => onSeen({ state, actions }), [state, actions, onSeen]);
  return <p>sẵn sàng</p>;
}

afterEach(() => vi.unstubAllGlobals());

describe("readDescription", () => {
  it.each<WorkspaceProviderKind>(["demo", "api"])("%s: đọc bản mới nhất, kể cả sau khi đã gỡ; bản ghi không có → undefined", async (workspace) => {
    const { db } = fakeWorkspaceApi((_url, init, current) => {
      const saved = { ...API_TASK, ...(JSON.parse(String(init.body)) as object) };
      current.tasks = [saved];
      return json({ data: saved, error: null });
    });
    db.tasks = [API_TASK];
    const onSeen = vi.fn<(seen: Seen) => void>();
    const { unmount } = renderInShell(<Probe onSeen={onSeen} />, { workspace });
    await screen.findByText("sẵn sàng");
    const { state, actions } = onSeen.mock.lastCall![0];
    const [task] = state.tasks;
    const [project] = state.projects;
    expect(actions.readDescription("project", project.id)).toBe(project.description);
    expect(actions.readDescription("task", "không-có")).toBeUndefined();
    expect(actions.readDescription("project", task.id)).toBeUndefined();

    void actions.updateTask(task.id, { description: "bản mới" }, "Sửa mô tả");
    await waitFor(() => expect(actions.readDescription("task", task.id)).toBe("bản mới"));
    unmount();
    expect(actions.readDescription("task", task.id)).toBe("bản mới");
  });
});
