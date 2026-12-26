import { describe, expect, it } from "vitest";
import type { WorkspaceState } from "@/shared/types";
import { createdHref, createPlanFor, type CreateFormValues } from "../../services/create-plan";

const STATE: WorkspaceState = {
  version: 1,
  spaces: [{ id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null }],
  projects: [{ id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null }],
  tasks: [],
  files: [],
  activities: [],
};

const VALUES: CreateFormValues = {
  title: "Mới",
  spaceId: "s1",
  projectId: "",
  docKind: "sheet",
  description: "Mô tả",
  style: { color: "#16a34a", icon: "book" },
  dueDate: "",
  priority: "MEDIUM",
};

describe("createPlanFor", () => {
  it("không gian → input đủ tên, mô tả, màu, biểu tượng (không cần không gian chọn)", () => {
    expect(createPlanFor("space", { ...VALUES, spaceId: "" }, STATE)).toEqual({
      kind: "space",
      input: { name: "Mới", description: "Mô tả", color: "#16a34a", icon: "book" },
    });
  });

  it("dự án → spaceId + tên", () => {
    expect(createPlanFor("project", VALUES, STATE)).toEqual({ kind: "project", spaceId: "s1", name: "Mới" });
  });

  it("dự án trùng tên (khác hoa thường, khoảng trắng) trong cùng không gian → lỗi", () => {
    expect(createPlanFor("project", { ...VALUES, title: "  ra MẮT " }, STATE)).toEqual({
      kind: "error",
      field: "name",
      message: "Tên dự án đã tồn tại trong không gian này.",
    });
  });

  it("công việc → projectId rỗng thành null, dueDate null", () => {
    expect(createPlanFor("task", VALUES, STATE)).toEqual({
      kind: "task",
      input: { title: "Mới", spaceId: "s1", projectId: null, dueDate: null, priority: "MEDIUM" },
    });
  });

  it("công việc mang hạn chót và ưu tiên đã chọn", () => {
    expect(createPlanFor("task", { ...VALUES, dueDate: "2026-12-31", priority: "HIGH" }, STATE)).toMatchObject({
      kind: "task",
      input: { dueDate: "2026-12-31", priority: "HIGH" },
    });
  });

  it.each(["0002-01-01", "2026-02-31"])("hạn chót không hợp lệ (%s) → lỗi, không tạo", (dueDate) => {
    expect(createPlanFor("task", { ...VALUES, dueDate }, STATE)).toEqual({ kind: "error", field: "form", message: "Hạn chót không hợp lệ." });
  });

  it("công việc trong dự án giữ projectId", () => {
    expect(createPlanFor("task", { ...VALUES, projectId: "p1" }, STATE)).toMatchObject({ kind: "task", input: { projectId: "p1" } });
  });

  it("tài liệu demo → input file với loại đã chọn", () => {
    expect(createPlanFor("doc", { ...VALUES, projectId: "p1" }, STATE)).toEqual({
      kind: "doc",
      input: { name: "Mới", kind: "sheet", spaceId: "s1", projectId: "p1" },
    });
  });

  it.each(["project", "task", "doc"] as const)("%s khi chưa có không gian → lỗi", (kind) => {
    expect(createPlanFor(kind, { ...VALUES, spaceId: "" }, STATE)).toEqual({
      kind: "error",
      field: "form",
      message: "Hãy tạo một không gian trước.",
    });
  });

  it.each(["space", "project", "task", "doc"] as const)("%s có tên chỉ gồm khoảng trắng → lỗi ở ô Tên", (kind) => {
    expect(createPlanFor(kind, { ...VALUES, title: "   " }, STATE)).toEqual({
      kind: "error",
      field: "name",
      message: "Tên không được để trống.",
    });
  });

  it("không đổi state đầu vào", () => {
    const before = JSON.stringify(STATE);
    createPlanFor("project", VALUES, STATE);
    expect(JSON.stringify(STATE)).toBe(before);
  });
});

describe("createdHref", () => {
  it("không gian / dự án → trang chi tiết của bản ghi mới", () => {
    expect(createdHref("space", "s9")).toBe("/spaces/s9");
    expect(createdHref("project", "p9")).toBe("/projects/p9");
  });

  it("encode id trên đường dẫn (ký tự / ? # không đổi được đích)", () => {
    expect(createdHref("space", "a/b?c#d")).toBe("/spaces/a%2Fb%3Fc%23d");
    expect(createdHref("project", "../x y")).toBe("/projects/..%2Fx%20y");
  });

  it.each(["task", "doc"] as const)("%s → không điều hướng", (kind) => {
    expect(createdHref(kind, "x")).toBeNull();
  });
});
