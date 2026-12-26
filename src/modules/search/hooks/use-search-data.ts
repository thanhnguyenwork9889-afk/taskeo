"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { flattenSearchHits, searchEntries, type SearchEntry, type SearchGroupResult } from "@/shared/utils/search";
import { searchEntriesFromApi, searchEntriesFromWorkspace } from "../services/search-entries";
import { useWorkspace } from "@/modules/workspace";
import { searchQueryGates, searchQueryPlan, type SearchQueryGates } from "../services/search-query";
import {
  pickSearchError,
  searchDialogState,
  searchDocsGroupState,
  type SearchDialogState,
  type SearchDocsGroupState,
  type SearchQueryState,
  type SearchQueryStates,
} from "../services/search-state";
import { useViewer } from "@/shared/components/layout/ui-context";

// Dữ liệu cho hộp thoại tìm kiếm Ctrl+K: nối nguồn dữ liệu (store demo / `/api/*`) với các hàm thuần lọc -
// xếp hạng (`shared/utils/search.ts`) và chọn trạng thái (`search-state.ts`).

/** Kết quả tìm kiếm đã sẵn sàng hiển thị; giống nhau ở cả hai chế độ. */
export interface SearchResultsData {
  /** Luôn đủ bốn nhóm theo `SEARCH_GROUP_ORDER`, nhóm rỗng vẫn có mặt. */
  groups: SearchGroupResult[];
  /** Dãy phẳng theo thứ tự hiển thị — chỉ số ↑ / ↓ chạy trên dãy này. */
  hits: SearchEntry[];
  state: SearchDialogState;
  /** Riêng nhóm Tài liệu: lời mời kết nối Drive / đang tải / lỗi / sẵn sàng. */
  docsState: SearchDocsGroupState;
  /** Lỗi đem ra khối lỗi chung (`undefined` khi không có gì đáng hiện). */
  error: unknown;
  /** Tải lại mọi nguồn đang bật; chế độ demo không có gì để tải lại. */
  retry: () => void;
  retrying: boolean;
}

/** Phần của một kết quả `useQuery` mà hàm thuần dưới đây cần (hợp với `UseQueryResult`). */
export interface SearchQuerySnapshot {
  status: "pending" | "error" | "success";
  error: unknown;
  data: unknown;
  /** Đang gọi API, kể cả refetch nền. */
  isFetching?: boolean;
}

/** Bốn nguồn dữ liệu, đặt tên theo route (`files` = `GET /api/files`, tức nhóm `doc`). */
export interface SearchQuerySnapshots {
  tasks: SearchQuerySnapshot;
  projects: SearchQuerySnapshot;
  spaces: SearchQuerySnapshot;
  files: SearchQuerySnapshot;
}

function queryState(enabled: boolean, snapshot: SearchQuerySnapshot): SearchQueryState {
  // `hasData` là `data !== undefined`, nên mảng rỗng vẫn tính là đã có dữ liệu: tải xong mà không khớp gì
  // phải ra "không có kết quả", chứ không kẹt ở khung chờ.
  return {
    enabled,
    status: snapshot.status,
    error: snapshot.error,
    hasData: snapshot.data !== undefined,
    fetching: snapshot.isFetching === true,
  };
}

/**
 * Bốn `useQuery` + bốn cờ cổng → `SearchQueryStates` theo `SearchGroupId` cho `searchDialogState` và
 * `pickSearchError`.
 */
export function searchQueryStates(gates: SearchQueryGates, snapshots: SearchQuerySnapshots): SearchQueryStates {
  return {
    task: queryState(gates.tasks, snapshots.tasks),
    project: queryState(gates.projects, snapshots.projects),
    space: queryState(gates.spaces, snapshots.spaces),
    doc: queryState(gates.files, snapshots.files),
  };
}

/** Chế độ demo: không query nào bật, nên trạng thái chỉ phụ thuộc từ khoá + số kết quả. */
const DEMO_QUERY_STATES: SearchQueryStates = searchQueryStates(
  { tasks: false, spaces: false, projects: false, files: false },
  {
    tasks: { status: "success", error: null, data: [] },
    projects: { status: "success", error: null, data: [] },
    spaces: { status: "success", error: null, data: [] },
    files: { status: "success", error: null, data: [] },
  },
);

function noop(): void {
}

/** Gom nhóm + dãy phẳng cho một tập kết quả; `entries` phải ổn định giữa các lần render. */
function useSearchGroups(query: string, entries: SearchEntry[]): { groups: SearchGroupResult[]; hits: SearchEntry[] } {
  const groups = useMemo(() => searchEntries(query, entries), [query, entries]);
  const hits = useMemo(() => flattenSearchHits(groups), [groups]);
  return { groups, hits };
}

/**
 * Kết quả tìm kiếm ở chế độ demo: chỉ đọc store demo, không gọi `useQuery`, không gửi request nào. Nhóm Tài
 * liệu dùng file mẫu của store nên luôn `ready` (không có lời mời kết nối Drive).
 */
export function useDemoSearchResults(query: string): SearchResultsData {
  const workspace = useWorkspace();
  // `useWorkspace()` trả đúng một object cho tới lần ghi tiếp theo, nên memo chỉ chạy lại khi dữ liệu thật
  // đổi, không chạy theo từng ký tự gõ vào.
  const entries = useMemo(() => searchEntriesFromWorkspace(workspace), [workspace]);
  const { groups, hits } = useSearchGroups(query, entries);
  return {
    groups,
    hits,
    state: searchDialogState({ query, queries: DEMO_QUERY_STATES, resultCount: hits.length }),
    docsState: "ready",
    error: undefined,
    retry: noop,
    retrying: false,
  };
}

/**
 * Kết quả tìm kiếm ở chế độ configured: bốn query theo cổng `searchQueryGates` (chưa mở hộp thoại → không
 * nguồn nào tải; chưa kết nối Drive → chỉ bỏ nhóm Tài liệu), lọc trong bộ nhớ.
 */
export function useApiSearchResults(query: string, { open }: { open: boolean }): SearchResultsData {
  const { isDemo, driveConnected } = useViewer();
  const gates = searchQueryGates({ isDemo, open, driveConnected });
  // Cặp cờ ↔ options do `searchQueryPlan` nối (hàm thuần, có test), nên ở đây không còn chỗ nào viết tay
  // `enabled`.
  const plan = searchQueryPlan(gates);
  const tasks = useQuery(plan.tasks);
  const projects = useQuery(plan.projects);
  const spaces = useQuery(plan.spaces);
  const files = useQuery(plan.files);
  // Ngắt kết nối Drive thì bỏ hẳn dữ liệu file, không chỉ tắt query: `useQuery` vẫn trả bản trong cache sau
  // khi `enabled` thành `false` (cho tới hết `gcTime`), nên nếu không lọc ở đây thì nhóm Tài liệu vừa hiện
  // lời mời kết nối vừa liệt kê tên file cũ, và Enter vẫn mở được chúng.
  const entries = useMemo(
    () =>
      searchEntriesFromApi({
        tasks: tasks.data ?? [],
        projects: projects.data ?? [],
        spaces: spaces.data ?? [],
        files: driveConnected ? (files.data ?? []) : [],
      }),
    [tasks.data, projects.data, spaces.data, files.data, driveConnected],
  );
  const { groups, hits } = useSearchGroups(query, entries);
  const queries = searchQueryStates(gates, { tasks, projects, spaces, files });
  const retry = () => {
    if (gates.tasks) void tasks.refetch();
    if (gates.projects) void projects.refetch();
    if (gates.spaces) void spaces.refetch();
    if (gates.files) void files.refetch();
  };
  return {
    groups,
    hits,
    state: searchDialogState({ query, queries, resultCount: hits.length }),
    docsState: searchDocsGroupState({ isDemo, driveConnected, status: files.status, error: files.error }),
    error: pickSearchError(queries),
    retry,
    retrying: tasks.isFetching || projects.isFetching || spaces.isFetching || files.isFetching,
  };
}
