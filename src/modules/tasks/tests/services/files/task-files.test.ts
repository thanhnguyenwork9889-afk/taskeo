import { describe, expect, it } from "vitest";
import { DOC_KIND_MIME, DRIVE_FILE_UNNAMED, DRIVE_SHORTCUT_MIME } from "@/shared/utils/google/drive-files";
import {
  MAX_FILES_PER_TASK,
  TOO_MANY_FILES_CODE,
  taskFileItemFromRecord,
  taskFileItemsFromRecords,
  type TaskFileRecord,
} from "../../../services/files/task-files";

const CREATED_AT = new Date("2026-12-02T08:30:00.000Z");
const DOC_ID = "1AbC_def-GHIjkl";

function record(overrides: Partial<TaskFileRecord> = {}): TaskFileRecord {
  return { driveFileId: DOC_ID, name: "Báo cáo", mimeType: DOC_KIND_MIME.doc, createdAt: CREATED_AT, ...overrides };
}

describe("task-files constants", () => {
  it("caps files per task at 50 and exposes the API code", () => {
    expect(MAX_FILES_PER_TASK).toBe(50);
    expect(TOO_MANY_FILES_CODE).toBe("too_many_files");
  });
});

describe("taskFileItemFromRecord", () => {
  it.each([
    ["doc", "document"],
    ["sheet", "spreadsheets"],
    ["slide", "presentation"],
  ] as const)("maps %s mime to kind and edit url", (kind, path) => {
    expect(taskFileItemFromRecord(record({ mimeType: DOC_KIND_MIME[kind] }))).toEqual({
      driveFileId: DOC_ID,
      name: "Báo cáo",
      kind,
      url: `https://docs.google.com/${path}/d/${DOC_ID}/edit`,
      createdAt: "2026-12-02T08:30:00.000Z",
    });
  });

  it.each([
    ["pdf", "application/pdf"],
    ["shortcut", DRIVE_SHORTCUT_MIME],
    ["folder", "application/vnd.google-apps.folder"],
    ["empty", ""],
    ["whitespace", "   "],
  ])("returns null for unknown mime (%s)", (_label, mimeType) => {
    expect(taskFileItemFromRecord(record({ mimeType }))).toBeNull();
  });

  it.each([
    ["too short", "abc"],
    ["slash", "abcde/fghij"],
    ["empty", ""],
  ])("keeps the item but sets url null when driveFileId is invalid (%s)", (_label, driveFileId) => {
    const item = taskFileItemFromRecord(record({ driveFileId }));
    expect(item).not.toBeNull();
    expect(item?.url).toBeNull();
    expect(item?.driveFileId).toBe(driveFileId);
  });

  it("returns createdAt as an ISO string", () => {
    const item = taskFileItemFromRecord(record({ createdAt: new Date(Date.UTC(2026, 0, 5, 1, 2, 3)) }));
    expect(item?.createdAt).toBe("2026-01-05T01:02:03.000Z");
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
  ])("falls back to the unnamed label when name is %s", (_label, name) => {
    expect(taskFileItemFromRecord(record({ name }))?.name).toBe(DRIVE_FILE_UNNAMED);
  });

  it("does not mutate the record", () => {
    const input = record();
    const copy = { ...input, createdAt: new Date(input.createdAt) };
    taskFileItemFromRecord(input);
    expect(input).toEqual(copy);
  });
});

describe("taskFileItemsFromRecords", () => {
  it("drops records with unknown mime and keeps the order of the rest", () => {
    const records = [
      record({ driveFileId: "sheet_id_0001", mimeType: DOC_KIND_MIME.sheet }),
      record({ driveFileId: "pdf_id_000001", mimeType: "application/pdf" }),
      record({ driveFileId: "doc_id_000001", mimeType: DOC_KIND_MIME.doc }),
      record({ driveFileId: "slide_id_0001", mimeType: DOC_KIND_MIME.slide }),
    ];
    expect(taskFileItemsFromRecords(records).map((item) => item.driveFileId)).toEqual([
      "sheet_id_0001",
      "doc_id_000001",
      "slide_id_0001",
    ]);
  });

  it("returns an empty array for no records", () => {
    expect(taskFileItemsFromRecords([])).toEqual([]);
  });

  it("does not mutate the input array", () => {
    const records = [record(), record({ mimeType: "application/pdf" })];
    const snapshot = [...records];
    taskFileItemsFromRecords(records);
    expect(records).toEqual(snapshot);
  });
});
