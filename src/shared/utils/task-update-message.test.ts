import { describe, expect, it } from "vitest";
import { ACTIVITY_MESSAGE, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, TASK_STATUSES } from "@/shared/constants/labels";
import {
  TASK_CALENDAR_ACTIVITY_MESSAGE,
  taskFileLinkMessage,
  taskFileUnlinkMessage,
  taskUpdateMessage,
  type TaskUpdateMessageChanges,
} from "./task-update-message";
import type { Task } from "@/shared/types/types";
import { ACTIVITY_MESSAGE_MAX, activityFromRecord } from "./activity-record";

/** Câu sau khi đi qua đường đọc của server (`activityFromRecord`). */
function messageAfterRead(message: string): string | undefined {
  return activityFromRecord({ id: "a1", type: "task_updated", entityId: "t1", meta: { message }, createdAt: new Date(0) })?.message;
}

const GENERIC = ACTIVITY_MESSAGE.task_updated;

describe("taskUpdateMessage – một trường", () => {
  it("title → câu tên công việc", () => {
    expect(taskUpdateMessage({ title: "Việc mới" })).toBe("Cập nhật tên công việc");
  });

  it("description, kể cả chuỗi rỗng / khoảng trắng → câu mô tả", () => {
    expect(taskUpdateMessage({ description: "Ghi chú" })).toBe("Cập nhật mô tả");
    expect(taskUpdateMessage({ description: "" })).toBe("Cập nhật mô tả");
    expect(taskUpdateMessage({ description: "   " })).toBe("Cập nhật mô tả");
  });

  it("description null (dữ liệu ngoài kiểu) vẫn tính là đã gửi", () => {
    const changes = { description: null } as unknown as TaskUpdateMessageChanges;
    expect(taskUpdateMessage(changes)).toBe("Cập nhật mô tả");
  });

  it("dueDate chuỗi hoặc null → câu hạn chót", () => {
    expect(taskUpdateMessage({ dueDate: "2026-12-31" })).toBe("Cập nhật hạn chót");
    expect(taskUpdateMessage({ dueDate: null })).toBe("Cập nhật hạn chót");
  });

  it.each(PRIORITIES)("priority %s → Đặt ưu tiên: <nhãn>", (priority) => {
    expect(taskUpdateMessage({ priority })).toBe(`Đặt ưu tiên: ${PRIORITY_LABEL[priority]}`);
  });

  it("priority HIGH khớp đúng câu drawer", () => {
    expect(taskUpdateMessage({ priority: "HIGH" })).toBe("Đặt ưu tiên: Cao");
  });

  it.each(TASK_STATUSES)("status %s → Chuyển sang <nhãn chữ thường>", (status) => {
    expect(taskUpdateMessage({ status })).toBe(`Chuyển sang ${STATUS_LABEL[status].toLowerCase()}`);
  });

  it("status IN_PROGRESS / DONE khớp đúng câu setTaskStatus", () => {
    expect(taskUpdateMessage({ status: "IN_PROGRESS" })).toBe("Chuyển sang đang tiến hành");
    expect(taskUpdateMessage({ status: "DONE" })).toBe("Chuyển sang xong");
  });
});

describe("taskUpdateMessage – projectId", () => {
  it("có tên dự án → Chuyển đến dự án <tên>", () => {
    expect(taskUpdateMessage({ projectId: "p1" }, { projectName: "Website" })).toBe("Chuyển đến dự án Website");
  });

  it("null → Bỏ gắn dự án (bỏ qua projectName)", () => {
    expect(taskUpdateMessage({ projectId: null })).toBe("Bỏ gắn dự án");
    expect(taskUpdateMessage({ projectId: null }, { projectName: "Website" })).toBe("Bỏ gắn dự án");
  });

  it("chuỗi nhưng thiếu tên / tên rỗng / khoảng trắng / null → câu chung", () => {
    expect(taskUpdateMessage({ projectId: "p1" })).toBe(GENERIC);
    expect(taskUpdateMessage({ projectId: "p1" }, {})).toBe(GENERIC);
    expect(taskUpdateMessage({ projectId: "p1" }, { projectName: "" })).toBe(GENERIC);
    expect(taskUpdateMessage({ projectId: "p1" }, { projectName: "   " })).toBe(GENERIC);
    expect(taskUpdateMessage({ projectId: "p1" }, { projectName: null })).toBe(GENERIC);
  });
});

describe("taskUpdateMessage – câu chung", () => {
  it("object rỗng → Cập nhật công việc", () => {
    expect(taskUpdateMessage({})).toBe("Cập nhật công việc");
  });

  it("từ hai trường trở lên → câu chung", () => {
    expect(taskUpdateMessage({ title: "A", priority: "LOW" })).toBe(GENERIC);
    expect(taskUpdateMessage({ status: "DONE", projectId: null })).toBe(GENERIC);
    expect(taskUpdateMessage({ projectId: "p1", dueDate: null }, { projectName: "Website" })).toBe(GENERIC);
  });

  it("khoá có giá trị undefined không được đếm", () => {
    expect(taskUpdateMessage({ title: "A", priority: undefined })).toBe("Cập nhật tên công việc");
    expect(taskUpdateMessage({ title: undefined, status: undefined })).toBe(GENERIC);
  });

  it("khoá lạ ngoài 6 trường bị bỏ qua", () => {
    const withExtra = { dueDate: null, linkedFileIds: ["f1"], addToCalendar: true };
    expect(taskUpdateMessage(withExtra)).toBe("Cập nhật hạn chót");
    const onlyExtra: Partial<Task> = { addToCalendar: false };
    expect(taskUpdateMessage(onlyExtra)).toBe(GENERIC);
  });

  it("không mutate object changes / ctx", () => {
    const changes: TaskUpdateMessageChanges = { projectId: "p1" };
    const ctx = { projectName: "Website" };
    const before = { changes: structuredClone(changes), ctx: structuredClone(ctx) };
    taskUpdateMessage(changes, ctx);
    expect(changes).toEqual(before.changes);
    expect(ctx).toEqual(before.ctx);
  });
});

describe("TASK_CALENDAR_ACTIVITY_MESSAGE", () => {
  it("đúng hai câu bật / tắt lịch", () => {
    expect(TASK_CALENDAR_ACTIVITY_MESSAGE).toEqual({ enabled: "Bật đồng bộ lịch", disabled: "Tắt đồng bộ lịch" });
  });
});

describe("taskFileLinkMessage / taskFileUnlinkMessage", () => {
  it("tên có dấu", () => {
    expect(taskFileLinkMessage("Báo cáo quý.docx")).toBe("Liên kết Báo cáo quý.docx");
    expect(taskFileUnlinkMessage("Báo cáo quý.docx")).toBe("Bỏ liên kết Báo cáo quý.docx");
  });

  it("tên có emoji", () => {
    expect(taskFileLinkMessage("🚀 Kế hoạch")).toBe("Liên kết 🚀 Kế hoạch");
    expect(taskFileUnlinkMessage("🚀 Kế hoạch")).toBe("Bỏ liên kết 🚀 Kế hoạch");
  });

  it("tên có khoảng trắng được giữ nguyên, không trim", () => {
    expect(taskFileLinkMessage("  Ghi chú  họp ")).toBe("Liên kết   Ghi chú  họp ");
    expect(taskFileUnlinkMessage("  Ghi chú  họp ")).toBe("Bỏ liên kết   Ghi chú  họp ");
  });
});

describe("taskFileLinkMessage / taskFileUnlinkMessage · tên rất dài (T126)", () => {
  const LONG = "Đ".repeat(200);

  it.each([
    ["liên kết", taskFileLinkMessage, "Liên kết "],
    ["bỏ liên kết", taskFileUnlinkMessage, "Bỏ liên kết "],
  ])("%s: tên 200 ký tự bị cắt ở tên, giữ phần đầu câu, kết thúc bằng …, đúng ACTIVITY_MESSAGE_MAX", (_label, build, prefix) => {
    const message = build(LONG);

    expect(Array.from(message)).toHaveLength(ACTIVITY_MESSAGE_MAX);
    expect(message.startsWith(prefix)).toBe(true);
    expect(message.endsWith("…")).toBe(true);
    // Qua `activityFromRecord` (cắt đuôi ở 200) không mất thêm ký tự nào.
    expect(messageAfterRead(message)).toBe(message);
  });

  it("tên vừa khít trần thì giữ nguyên, không thêm …", () => {
    const fits = "a".repeat(ACTIVITY_MESSAGE_MAX - Array.from("Liên kết ").length);
    expect(taskFileLinkMessage(fits)).toBe(`Liên kết ${fits}`);
  });

  it("không cắt đôi cặp surrogate (emoji)", () => {
    const message = taskFileLinkMessage("😀".repeat(300));
    expect(Array.from(message)).toHaveLength(ACTIVITY_MESSAGE_MAX);
    expect(message).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
