import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { API_SPACES_QUERY_KEY, DRIVE_FILES_QUERY_KEY, apiProjectsQueryKey, driveFilesQueryKey } from "./query-keys";
import { SEARCH_FILES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_TASKS_QUERY_KEY } from "./search-query";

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

describe("khoá dùng chung ở đây vs khoá riêng của hộp thoại tìm kiếm", () => {
  // Ca cũ của P5 ở chỗ này khẳng định **sự trùng khoá** là chủ ý: hộp thoại tìm kiếm gọi
  // `driveFilesQueryKey({ limit: 100 })` để chung một bản cache với trang `/docs`, và
  // `API_TASKS_QUERY_KEY` được chuyển sang file này để chung cache với thẻ Hoạt động.
  // Review R1 cho thấy đó là bug: TanStack giữ **một** bản options cho mỗi khoá, nên hai bên khác
  // `queryFn` / `retry` / lớp lỗi thì fetcher nào chạy là không xác định và `error` chảy sang cả
  // hai bên (mọi `instanceof` bắt chéo thành `false`). Nay khẳng định điều ngược lại.
  it("khoá của hộp thoại tìm kiếm không trùng khoá nào ở đây", () => {
    const docsFiles = driveFilesQueryKey({ kind: undefined, limit: 100 });
    expect(hashKey(SEARCH_FILES_QUERY_KEY)).not.toBe(hashKey(docsFiles));
    expect(isPrefixOf([...DRIVE_FILES_QUERY_KEY], SEARCH_FILES_QUERY_KEY)).toBe(false);
    expect(hashKey(SEARCH_SPACES_QUERY_KEY)).not.toBe(hashKey(API_SPACES_QUERY_KEY));
    expect(isPrefixOf([...API_SPACES_QUERY_KEY], SEARCH_SPACES_QUERY_KEY)).toBe(false);
    // Khoá của thẻ Hoạt động đã trả về `features/dashboard`, nên không còn export ở đây nữa.
    expect(hashKey(SEARCH_TASKS_QUERY_KEY)).not.toBe(hashKey(["api-tasks"]));
  });

  it("file này không còn export khoá của một feature duy nhất", async () => {
    const queryKeys: Record<string, unknown> = await import("./query-keys");
    expect(Object.keys(queryKeys).sort()).toEqual([
      "API_SPACES_QUERY_KEY",
      "DRIVE_FILES_QUERY_KEY",
      "apiProjectsQueryKey",
      "driveFilesQueryKey",
    ]);
  });
});

describe("driveFilesQueryKey — băm ổn định giữa các dạng tham số", () => {
  // `hashKey` sắp khoá rồi `JSON.stringify`, nên thuộc tính `undefined` bị bỏ: `/docs` gọi
  // `{ kind: kind ?? undefined, limit: 100 }` khi chưa chọn loại nào, và ca này chốt cách băm đó
  // để `{ kind: undefined }` không âm thầm tách thành một bản cache thứ hai. Từ T023 **không còn**
  // bên nào gọi `{ limit: 100 }` trần (hộp thoại tìm kiếm đã chuyển sang khoá riêng `["search",…]`),
  // nên đây là ca chốt hành vi của TanStack, không phải chốt việc chia cache giữa hai bên.
  it("{ limit: 100 } băm ra cùng khoá với { kind: undefined, limit: 100 }", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).toBe(hashKey(driveFilesQueryKey({ kind: undefined, limit: 100 })));
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).toBe('["drive-files",{"limit":100}]');
  });

  it("chọn một loại tài liệu → khoá khác", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).not.toBe(hashKey(driveFilesQueryKey({ kind: "doc", limit: 100 })));
  });

  it("đổi limit → khoá khác (thẻ Tài liệu gần đây dùng limit 20)", () => {
    expect(hashKey(driveFilesQueryKey({ limit: 100 }))).not.toBe(hashKey(driveFilesQueryKey({ limit: 20 })));
  });
});

describe("apiProjectsQueryKey", () => {
  // Hai khoá dễ lẫn: dự án **của một không gian** (`GET /api/spaces/[id]/projects`, T017) nằm dưới
  // tiền tố `api-spaces`, còn toàn bộ dự án của người dùng (`GET /api/projects`, T023) là khoá
  // riêng của hộp thoại tìm kiếm. Trùng cache là bug thật: danh sách toàn bộ sẽ hiện ra trong
  // combobox của một không gian.
  it("không đụng khoá dự án của hộp thoại tìm kiếm", () => {
    for (const spaceId of ["s1", "projects", ""]) {
      const perSpace = apiProjectsQueryKey(spaceId);
      expect(hashKey(perSpace)).not.toBe(hashKey(SEARCH_PROJECTS_QUERY_KEY));
      expect(isPrefixOf(perSpace, [...SEARCH_PROJECTS_QUERY_KEY])).toBe(false);
      expect(isPrefixOf([...SEARCH_PROJECTS_QUERY_KEY], perSpace)).toBe(false);
    }
  });
});
