import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  API_PROJECTS_QUERY_KEY,
  API_SPACES_QUERY_KEY,
  API_TASKS_QUERY_KEY,
  DRIVE_FILES_QUERY_KEY,
  apiProjectsQueryKey,
  driveFilesQueryKey,
} from "./query-keys";

/** `a` là tiền tố của `b`? So từng phần tử qua JSON để không phụ thuộc kiểu tham chiếu. */
function isPrefixOf(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length <= b.length && a.every((part, index) => JSON.stringify(part) === JSON.stringify(b[index]));
}

describe("query keys", () => {
  it("DRIVE_FILES_QUERY_KEY là tiền tố của key danh sách file", () => {
    const params = { spaceId: "s1", limit: 5 };
    const key = driveFilesQueryKey(params);
    expect(key).toEqual(["drive-files", params]);
    expect(key.slice(0, DRIVE_FILES_QUERY_KEY.length)).toEqual([...DRIVE_FILES_QUERY_KEY]);
  });

  it("key không gian cố định, key dự án theo spaceId", () => {
    expect(API_SPACES_QUERY_KEY).toEqual(["api-spaces"]);
    expect(apiProjectsQueryKey("s1")).toEqual(["api-spaces", "s1", "projects"]);
    expect(apiProjectsQueryKey("s1").slice(0, 1)).toEqual([...API_SPACES_QUERY_KEY]);
  });
});

describe("API_TASKS_QUERY_KEY", () => {
  // T023 chỉ đổi **chỗ khai** (từ `features/dashboard/activity-card-query.ts` sang đây) để thẻ
  // Hoạt động và hộp thoại tìm kiếm chung một cache. Giá trị key phải y nguyên, nếu không thì
  // bản cache cũ của người dùng mất trắng và `GET /api/tasks` bị gọi lại từ đầu.
  it("vẫn đúng là [\"api-tasks\"] sau khi chuyển chỗ khai", () => {
    expect(API_TASKS_QUERY_KEY).toEqual(["api-tasks"]);
    expect(hashKey(API_TASKS_QUERY_KEY)).toBe(hashKey(["api-tasks"]));
  });
});

describe("API_PROJECTS_QUERY_KEY", () => {
  it("là [\"api-projects\"] cho GET /api/projects", () => {
    expect(API_PROJECTS_QUERY_KEY).toEqual(["api-projects"]);
  });

  // Hai key tên gần giống nhau nhưng là hai route khác nhau: toàn bộ dự án của người dùng
  // (`GET /api/projects`) và dự án của một không gian (`GET /api/spaces/[id]/projects`, T017).
  // Trùng cache là bug thật: danh sách toàn bộ sẽ hiện ra trong combobox của một không gian.
  it("không đụng cache của apiProjectsQueryKey(spaceId)", () => {
    const perSpace = apiProjectsQueryKey("s1");
    expect(API_PROJECTS_QUERY_KEY).not.toEqual(perSpace);
    expect(JSON.stringify(API_PROJECTS_QUERY_KEY)).not.toBe(JSON.stringify(perSpace));
    expect(hashKey(API_PROJECTS_QUERY_KEY)).not.toBe(hashKey(perSpace));
  });

  it("không bên nào là tiền tố của bên kia (invalidate bên này không quét bên kia)", () => {
    for (const spaceId of ["s1", "api-projects", ""]) {
      const perSpace = apiProjectsQueryKey(spaceId);
      expect(isPrefixOf(API_PROJECTS_QUERY_KEY, perSpace)).toBe(false);
      expect(isPrefixOf(perSpace, API_PROJECTS_QUERY_KEY)).toBe(false);
    }
  });
});

describe("driveFilesQueryKey — chia cache giữa /docs và hộp thoại tìm kiếm", () => {
  // Chủ ý, không tình cờ: hộp thoại tìm kiếm (T023) gọi `{ limit: 100 }` còn trang `/docs` gọi
  // `{ kind: kind ?? undefined, limit: 100 }` khi chưa chọn loại nào. `hashKey` của TanStack sắp
  // khoá rồi `JSON.stringify`, nên thuộc tính `undefined` bị bỏ → hai bên dùng chung một bản cache
  // và `GET /api/files?limit=100` chỉ chạy một lần. Nếu TanStack đổi cách băm, test này đỏ.
  it("{ limit: 100 } băm ra cùng key với { kind: undefined, limit: 100 }", () => {
    const fromSearch = driveFilesQueryKey({ limit: 100 });
    const fromDocs = driveFilesQueryKey({ kind: undefined, limit: 100 });
    expect(hashKey(fromSearch)).toBe(hashKey(fromDocs));
    expect(hashKey(fromSearch)).toBe('["drive-files",{"limit":100}]');
  });

  it("nhưng chọn một loại tài liệu thì là key khác (không dùng chung cache với hộp thoại)", () => {
    const fromSearch = driveFilesQueryKey({ limit: 100 });
    const fromDocs = driveFilesQueryKey({ kind: "doc", limit: 100 });
    expect(hashKey(fromSearch)).not.toBe(hashKey(fromDocs));
  });

  it("đổi limit → key khác (thẻ Tài liệu gần đây dùng limit 20)", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).not.toBe(hashKey(driveFilesQueryKey({ limit: 20 })));
  });
});
