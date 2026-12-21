import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { describe, expect, it } from "vitest";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { CreateDocRequestError } from "./create-doc-api";
import { CreateDocRequestError as RequestError } from "./create-doc-api";
import {
  isOutcomeUnknown,
  createDocDialogState,
  createDocErrorMessage,
  initialProjectId,
  initialSpaceId,
  resolvePlacement,
} from "./create-doc-state";

describe("createDocDialogState", () => {
  it.each([
    [false, 3, "connect"],
    [false, 0, "connect"],
    [true, 0, "no_spaces"],
    [true, 2, "ready"],
  ] as const)("driveConnected=%s, %i không gian → %s", (driveConnected, spaceCount, expected) => {
    expect(createDocDialogState({ driveConnected, spaceCount })).toBe(expected);
  });
});

// `description` là trường bắt buộc của `NamedOption` từ T023 (dùng chung cache với hộp thoại tìm
// kiếm); hai hàm dưới chỉ đọc `id`.
const SPACES = [
  { id: "s1", name: "A", description: "" },
  { id: "s2", name: "B", description: "" },
];

describe("initialSpaceId", () => {
  it("giữ ID có trong danh sách", () => {
    expect(initialSpaceId("s2", SPACES)).toBe("s2");
  });

  it("ID store lạ / không truyền / khoảng trắng → không gian đầu tiên", () => {
    expect(initialSpaceId("store-id", SPACES)).toBe("s1");
    expect(initialSpaceId(undefined, SPACES)).toBe("s1");
    expect(initialSpaceId("  ", SPACES)).toBe("s1");
  });

  it("danh sách rỗng → chuỗi rỗng", () => {
    expect(initialSpaceId("s1", [])).toBe("");
  });
});

describe("initialProjectId", () => {
  const projects = [{ id: "p1", name: "P", description: "" }];

  it("có trong danh sách → giữ, không có / rỗng → chuỗi rỗng", () => {
    expect(initialProjectId("p1", projects)).toBe("p1");
    expect(initialProjectId("store-p", projects)).toBe("");
    expect(initialProjectId(undefined, projects)).toBe("");
    expect(initialProjectId("p1", [])).toBe("");
  });
});

describe("createDocErrorMessage", () => {
  it("403 drive_not_connected → mời kết nối Drive", () => {
    const message = createDocErrorMessage(new CreateDocRequestError("x", 403, DRIVE_NOT_CONNECTED_CODE));
    expect(message).toMatch(/kết nối Google Drive/i);
  });

  it("502 → nhắc xem Tài liệu gần đây trước khi thử lại", () => {
    const message = createDocErrorMessage(new CreateDocRequestError("x", 502));
    expect(message).toMatch(/thử lại/i);
    expect(message).toContain("Tài liệu gần đây");
  });

  it("hết thời gian chờ → có thể đã tạo, xem Tài liệu gần đây", () => {
    const message = createDocErrorMessage(new RequestError("x", 0, API_TIMEOUT_CODE));
    expect(message).toBe("Tạo tài liệu quá lâu. Tài liệu có thể đã được tạo — hãy xem Tài liệu gần đây trước khi thử lại.");
  });

  it("status 0 không có code timeout → câu chung", () => {
    expect(createDocErrorMessage(new RequestError("x", 0))).toBe(createDocErrorMessage(null));
  });

  it("404 → không gian / dự án không còn", () => {
    expect(createDocErrorMessage(new CreateDocRequestError("x", 404))).toMatch(/không gian|dự án/i);
  });

  it("401 → hết phiên", () => {
    expect(createDocErrorMessage(new CreateDocRequestError("x", 401))).toMatch(/phiên/i);
  });

  it("403 không có code, 500, lỗi mạng → câu chung", () => {
    const generic = createDocErrorMessage(new TypeError("Failed to fetch"));
    expect(createDocErrorMessage(new CreateDocRequestError("x", 403))).toBe(generic);
    expect(createDocErrorMessage(new CreateDocRequestError("x", 500))).toBe(generic);
    expect(createDocErrorMessage(null)).toBe(generic);
    expect(generic).not.toContain("Failed to fetch");
  });
});

describe("resolvePlacement", () => {
  const spaces = [
    { id: "s1", name: "A", description: "" },
    { id: "s2", name: "B", description: "" },
  ];
  const projects = [
    { id: "p1", name: "P1", description: "", spaceId: "s1" },
    { id: "p2", name: "P2", description: "", spaceId: "s2" },
  ];
  const base = { spaces, projects, wantedSpaceId: "s2", wantedProjectId: "p2" };

  it("lựa chọn còn trong danh sách → giữ, không mất gì", () => {
    expect(resolvePlacement(base)).toEqual({ spaceId: "s2", projectId: "p2", projects: [projects[1]], lost: null });
  });

  it("không gian không còn → không gian đầu, dự án về ''", () => {
    expect(resolvePlacement({ ...base, spaces: [spaces[0]] })).toEqual({ spaceId: "s1", projectId: "", projects: [projects[0]], lost: "space" });
    expect(resolvePlacement({ ...base, spaces: [] })).toEqual({ spaceId: "", projectId: "", projects: [], lost: "space" });
  });

  it("dự án không còn / thuộc không gian khác → ''", () => {
    expect(resolvePlacement({ ...base, projects: [projects[0]] })).toMatchObject({ projectId: "", lost: "project" });
    expect(resolvePlacement({ ...base, wantedProjectId: "p1" })).toMatchObject({ projectId: "", lost: "project" });
  });

  it("không yêu cầu gì (rỗng / khoảng trắng) → mặc định, không báo mất", () => {
    for (const empty of ["", "  "]) {
      expect(resolvePlacement({ ...base, wantedSpaceId: empty, wantedProjectId: empty })).toMatchObject({ spaceId: "s1", projectId: "", lost: null });
    }
  });

  it("không sửa input", () => {
    const input = Object.freeze({ ...base, spaces: Object.freeze([...spaces]), projects: Object.freeze([...projects]) });
    resolvePlacement(input);
    expect(input).toEqual(base);
  });
});

describe("isOutcomeUnknown (T066)", () => {
  it.each([
    ["quá hạn phía client", new RequestError("x", 0, API_TIMEOUT_CODE), true],
    ["502 (gồm server hết hạn tổng)", new RequestError("x", 502), true],
    ["401", new RequestError("x", 401), false],
    ["404", new RequestError("x", 404), false],
    ["lỗi mạng", new TypeError("Failed to fetch"), false],
  ])("%s → %s", (_label, error, expected) => {
    expect(isOutcomeUnknown(error)).toBe(expected);
  });
});
