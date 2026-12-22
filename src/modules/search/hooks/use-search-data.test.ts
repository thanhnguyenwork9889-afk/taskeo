import { describe, expect, it } from "vitest";
import { ApiEnvelopeError } from "@/core/http/api-envelope";
import type { SearchQueryGates } from "@/modules/search/services/search-query";
import { searchQueryStates, type SearchQuerySnapshot, type SearchQuerySnapshots } from "./use-search-data";

// `use-search-data.ts` là hook React nên file này (project `node`, `environment: "node"`) chỉ kiểm
// mảnh **thuần** của nó: ánh xạ bốn `useQuery` sang `SearchQueryStates` theo `SearchGroupId`. Phần
// nối dây và phần chạy thật của hook nằm ở `use-search-data.hook.test.tsx` (project `jsdom`, T024).
// Hậu tố `.hook` ở tên file kia là **bắt buộc**, không phải trang trí: trùng tên gốc với file này
// thì `tsc` loại bản `.tsx` **im lặng** (thứ tự ưu tiên đuôi file) và nó không được kiểm kiểu nữa.
// Mảnh thuần ở đây vẫn đáng kiểm riêng vì hai chỗ dễ sai âm thầm:
//   - tên nguồn (`files`) khác tên nhóm (`doc`) → đổi chỗ hai cờ là bug không ai thấy;
//   - `hasData` phải là `data !== undefined`, nên **mảng rỗng vẫn là "đã có dữ liệu"** (nếu không
//     thì tải xong mà 0 kết quả sẽ kẹt ở "đang tải" thay vì "không có kết quả").

const PENDING: SearchQuerySnapshot = { status: "pending", error: null, data: undefined };

function snapshots(override: Partial<SearchQuerySnapshots> = {}): SearchQuerySnapshots {
  return { tasks: PENDING, projects: PENDING, spaces: PENDING, files: PENDING, ...override };
}

function gates(override: Partial<SearchQueryGates> = {}): SearchQueryGates {
  return { tasks: true, spaces: true, projects: true, files: true, ...override };
}

describe("searchQueryStates", () => {
  it("gắn đúng cờ của từng cổng vào nhóm tương ứng (files → doc)", () => {
    const states = searchQueryStates(gates({ tasks: false, files: false }), snapshots());
    expect(states.task.enabled).toBe(false);
    expect(states.project.enabled).toBe(true);
    expect(states.space.enabled).toBe(true);
    expect(states.doc.enabled).toBe(false);
  });

  it("demo (mọi cổng tắt) → cả bốn nhóm đều enabled: false", () => {
    const states = searchQueryStates({ tasks: false, spaces: false, projects: false, files: false }, snapshots());
    expect(Object.values(states).every((state) => state.enabled === false)).toBe(true);
  });

  it("mảng rỗng vẫn là đã có dữ liệu, chỉ `undefined` là chưa", () => {
    const states = searchQueryStates(gates(), snapshots({ tasks: { status: "success", error: null, data: [] } }));
    expect(states.task.hasData).toBe(true);
    expect(states.task.status).toBe("success");
    expect(states.doc.hasData).toBe(false);
  });

  it("`isFetching` của đúng nguồn thành `fetching` của đúng nhóm (T129 F2)", () => {
    const states = searchQueryStates(
      gates(),
      snapshots({ files: { status: "success", error: null, data: [], isFetching: true } }),
    );
    expect(states.doc.fetching).toBe(true);
    expect(states.task.fetching).toBe(false);
  });

  it("chuyển `status` / `error` của đúng nguồn sang đúng nhóm", () => {
    const filesError = new ApiEnvelopeError("Chưa kết nối Drive", 403, "drive_not_connected");
    const spacesError = new ApiEnvelopeError("Máy chủ lỗi", 500);
    const states = searchQueryStates(
      gates(),
      snapshots({
        spaces: { status: "error", error: spacesError, data: undefined },
        files: { status: "error", error: filesError, data: [] },
      }),
    );
    expect(states.space).toEqual({ enabled: true, status: "error", error: spacesError, hasData: false, fetching: false });
    expect(states.doc).toEqual({ enabled: true, status: "error", error: filesError, hasData: true, fetching: false });
    expect(states.task.status).toBe("pending");
  });

  it("không sửa đầu vào", () => {
    const input = snapshots({ tasks: { status: "success", error: null, data: [{ id: "t1" }] } });
    const copy = structuredClone(input);
    searchQueryStates(gates(), input);
    expect(input).toEqual(copy);
  });
});
