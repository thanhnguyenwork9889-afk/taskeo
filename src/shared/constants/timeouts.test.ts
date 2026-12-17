import { describe, expect, it } from "vitest";
import {
  API_READ_TIMEOUT_MESSAGE,
  API_READ_TIMEOUT_MS,
  API_TIMEOUT_CODE,
  API_WRITE_TIMEOUT_MESSAGE,
  API_WRITE_TIMEOUT_MS,
  CLIENT_TIMEOUT_MARGIN_MS,
  GOOGLE_ROUTE_CLIENT_TIMEOUT_MS,
  GOOGLE_ROUTE_DEADLINE_MS,
  WORKSPACE_WRITE_TIMEOUT_MS,
  type GoogleRouteKey,
} from "./timeouts";

// Hạn chờ thống nhất (T066): bảng hạn theo route phải khớp nhau giữa server và client.

const ROUTE_KEYS = Object.keys(GOOGLE_ROUTE_DEADLINE_MS) as GoogleRouteKey[];

/** Route ghi mà client gọi qua `sendWorkspaceRequest`. */
const WORKSPACE_WRITE_ROUTE = /^(POST|PUT|PATCH|DELETE) \/api\/(tasks\/\[id\](\/calendar)?$|spaces|projects)/;

describe("hằng số hạn chờ", () => {
  it("đúng giá trị", () => {
    expect(API_READ_TIMEOUT_MS).toBe(15_000);
    expect(API_WRITE_TIMEOUT_MS).toBe(20_000);
    expect(WORKSPACE_WRITE_TIMEOUT_MS).toBe(30_000);
    expect(CLIENT_TIMEOUT_MARGIN_MS).toBe(10_000);
  });

  it("đúng mã lỗi và hai câu báo quá hạn", () => {
    expect(API_TIMEOUT_CODE).toBe("timeout");
    expect(API_READ_TIMEOUT_MESSAGE).toBe("Máy chủ phản hồi quá lâu");
    expect(API_WRITE_TIMEOUT_MESSAGE).toBe(
      "Máy chủ phản hồi quá lâu. Thay đổi có thể đã được lưu — dữ liệu đang được tải lại từ máy chủ.",
    );
  });
});

describe("bảng hạn theo route gọi Google", () => {
  it("hạn tổng phía server đúng bảng", () => {
    expect(GOOGLE_ROUTE_DEADLINE_MS).toEqual({
      "GET /api/files": 15_000,
      "POST /api/files": 25_000,
      "POST /api/files/attach": 25_000,
      "DELETE /api/files/[id]": 10_000,
      "GET /api/files/counts": 10_000,
      "GET /api/drive/storage": 10_000,
      "GET /api/drive/picker-token": 10_000,
      "GET /api/calendar/events": 10_000,
      "GET /api/calendar/today": 10_000,
      "POST /api/tasks/[id]/files": 10_000,
      "PUT /api/tasks/[id]/calendar": 15_000,
      "DELETE /api/tasks/[id]/calendar": 10_000,
      "PATCH /api/tasks/[id]": 5_000,
      "DELETE /api/tasks/[id]": 5_000,
      "POST /api/spaces": 10_000,
      "PATCH /api/spaces/[id]": 10_000,
      "DELETE /api/spaces/[id]": 18_000,
      "POST /api/spaces/[id]/projects": 20_000,
      "PATCH /api/projects/[id]": 10_000,
    });
  });

  it("hạn phía client đúng bảng", () => {
    expect(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS).toEqual({
      "GET /api/files": 25_000,
      "POST /api/files": 40_000,
      "POST /api/files/attach": 40_000,
      "DELETE /api/files/[id]": 20_000,
      "GET /api/files/counts": 20_000,
      "GET /api/drive/storage": 20_000,
      "GET /api/drive/picker-token": 20_000,
      "GET /api/calendar/events": 20_000,
      "GET /api/calendar/today": 20_000,
      "POST /api/tasks/[id]/files": 20_000,
      "PUT /api/tasks/[id]/calendar": 30_000,
      "DELETE /api/tasks/[id]/calendar": 30_000,
      "PATCH /api/tasks/[id]": 30_000,
      "DELETE /api/tasks/[id]": 30_000,
      "POST /api/spaces": 30_000,
      "PATCH /api/spaces/[id]": 30_000,
      "DELETE /api/spaces/[id]": 30_000,
      "POST /api/spaces/[id]/projects": 30_000,
      "PATCH /api/projects/[id]": 30_000,
    });
  });

  it("hai bảng cùng bộ khoá", () => {
    expect(Object.keys(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS).sort()).toEqual([...ROUTE_KEYS].sort());
  });

  it("hạn client ≥ hạn server + lề ở mọi route", () => {
    for (const key of ROUTE_KEYS) {
      expect(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS[key], key).toBeGreaterThanOrEqual(
        GOOGLE_ROUTE_DEADLINE_MS[key] + CLIENT_TIMEOUT_MARGIN_MS,
      );
    }
  });

  it("route ghi workspace: client = hạn ghi workspace, server ≤ 20 s", () => {
    const writes = ROUTE_KEYS.filter((key) => WORKSPACE_WRITE_ROUTE.test(key));

    expect(writes).toHaveLength(9);
    for (const key of writes) {
      expect(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS[key], key).toBe(WORKSPACE_WRITE_TIMEOUT_MS);
      expect(GOOGLE_ROUTE_DEADLINE_MS[key], key).toBeLessThanOrEqual(20_000);
    }
  });
});
