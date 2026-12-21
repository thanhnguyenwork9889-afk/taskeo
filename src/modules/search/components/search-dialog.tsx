"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  FolderKanban,
  LayoutGrid,
  ListChecks,
  RotateCw,
  Search,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "@/shared/components/ui/modal";
import { SEARCH_GROUP_LABEL } from "@/shared/constants/labels";
import type { SearchEntry, SearchGroupId } from "@/shared/utils/search";
import { cx, field, secondaryButton } from "@/shared/components/ui/styles";
import { DriveConnectPrompt } from "@/modules/auth";
import {
  SEARCH_LISTBOX_ID,
  searchActiveOptionId,
  searchHitKey,
  searchOptionId,
  searchSections,
  type SearchSection,
} from "../services/search-dialog-parts";
import { moveSelection, searchErrorInfo, type SearchDocsGroupState } from "../services/search-state";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { useApiSearchResults, useDemoSearchResults, type SearchResultsData } from "../hooks/use-search-data";

// Hộp thoại tìm kiếm Ctrl+K (T023 · P9). Mọi logic đã nằm ở lớp dưới: lọc / xếp hạng
// (`shared/utils/search.ts`), đích nhảy tới (`modules/search/services/search-entries.ts`), chọn trạng thái
// (`search-state.ts`), nguồn dữ liệu (`use-search-data.ts`), id DOM + câu nhắc
// (`search-dialog-parts.ts`) — mỗi mảnh có `.test.ts` riêng ở project `node`. File này chỉ vẽ, và
// phần vẽ đó có test component ở `search-dialog.test.tsx` (project `jsdom`, T024 · P5): bàn phím,
// đích nhảy tới, Esc trả focus, lời mời kết nối Drive — những thứ chỉ thấy khi render thật.
//
// **Hai nhánh component riêng** cho demo / configured: mỗi nhánh gọi **một** hook dữ liệu vô điều
// kiện, nên ở chế độ demo không có đường nào dẫn tới `useQuery` (lớp chắn thứ hai bên cạnh
// `searchQueryGates`). Nhánh configured gọi `useViewer()` nên có thể suspend → `<Suspense>` ngay
// trong `Modal` (P10 còn bọc thêm một lớp ở `AppShell`). Từ khoá là state của `SearchDialog`, tức
// **ngoài** boundary, và `fallback` vẽ lại đúng `SearchInput` đó: lúc suspend vẫn có khung hộp
// thoại + ô nhập gõ được, chữ đã gõ không mất khi dữ liệu về.
//
// **Bàn phím.** Kết quả **không** focus được (`role="option"`, không `tabindex`): ↑ / ↓ chỉ đổi
// `aria-activedescendant`, Enter mở kết quả đang chọn. Nhờ vậy Tab chỉ đi giữa ô nhập và nút X của
// `Modal` (`trapTab` vẫn có phần tử để bắt) thay vì lội qua từng kết quả. Esc do `Modal` xử lý.

/** Tên hiện thay cho tiêu đề rỗng (dữ liệu API / store không luôn đủ). */
const UNTITLED = "(không có tên)";

/** Icon theo nhóm; chỉ trang trí, thông tin nhóm đã có ở tiêu đề nhóm. */
const GROUP_ICON: Record<SearchGroupId, LucideIcon> = {
  task: ListChecks,
  project: FolderKanban,
  space: LayoutGrid,
  doc: FileText,
};

const groupHeading = "px-2 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted";
const blockClass = "flex flex-col items-center px-4 py-8 text-center";
const inlineAlert = "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-800";

export interface SearchDialogProps {
  /**
   * Hộp thoại đang mở hay không — đi thẳng vào cổng `searchQueryGates`: `false` thì không nguồn nào
   * được tải. `AppShell` **vẫn** mount có điều kiện (hai lớp chắn), nên prop này chỉ nhận `true`
   * trong luồng hiện tại; nó có mặt để cổng `open` không thành code chết (phát hiện review R2).
   */
  open: boolean;
  /** Đóng hộp thoại (P10: `AppShell` đặt `searchOpen = false`). */
  onClose: () => void;
}

/**
 * Hộp thoại tìm kiếm cho cả workspace. Bên dùng mount có điều kiện (mount = mở) **và** truyền
 * `open`: nhánh configured chuyển cờ đó cho `useApiSearchResults`, nên hộp thoại đóng thì không có
 * query nào bật.
 *
 * Từ khoá là state cục bộ của hộp thoại, **không** phải `useUI().query` — ô lọc ở topbar vẫn lọc
 * trang đang mở như trước.
 */
export function SearchDialog({ open, onClose }: SearchDialogProps) {
  const [query, setQuery] = useState("");
  // Vị trí con trỏ nằm ngoài boundary: ô nhập của fallback và ô nhập thật là hai node khác nhau, nên khi
  // `<Suspense>` nhả, ô mới đọc lại vị trí này để con trỏ không nhảy về cuối chuỗi (T097).
  const [caret] = useState<CaretStore>(createCaretStore);
  return (
    <Modal title="Tìm kiếm" size="lg" onClose={onClose}>
      <Suspense fallback={<SearchLoadingBody query={query} onQueryChange={setQuery} caret={caret} />}>
        <SearchDialogBranch open={open} query={query} onQueryChange={setQuery} onClose={onClose} caret={caret} />
      </Suspense>
    </Modal>
  );
}

/** Nơi giữ vị trí con trỏ của ô nhập ngoài `<Suspense>`; đọc / ghi qua hàm để component con không sửa ref của cha. */
interface CaretStore {
  get: () => number | null;
  set: (position: number | null) => void;
}

function createCaretStore(): CaretStore {
  let position: number | null = null;
  return {
    get: () => position,
    set: (next) => {
      position = next;
    },
  };
}

/** Lúc `useViewer()` còn suspend: ô nhập thật (gõ được, chữ giữ nguyên) + khung chờ. */
function SearchLoadingBody({ query, onQueryChange, caret }: Omit<SearchBranchProps, "open" | "onClose">) {
  return (
    <div className="space-y-3">
      <SearchInput
        query={query}
        onQueryChange={onQueryChange}
        onKeyDown={preventSubmit}
        caret={caret}
        expanded={false}
        activeIndex={-1}
      />
      <SearchSkeleton />
    </div>
  );
}

/**
 * Chưa có kết quả nào để mở nên Enter không làm gì — nhưng vẫn phải nhường phím cho bộ gõ:
 * `preventDefault()` lúc IME đang soạn sẽ chặn Enter chốt chuỗi tiếng Việt đang gõ dở.
 * Cùng luật với `onKeyDown` của danh sách kết quả.
 */
function preventSubmit(event: KeyboardEvent<HTMLInputElement>) {
  if (event.nativeEvent.isComposing) return;
  if (event.key === "Enter") event.preventDefault();
}

interface SearchBranchProps {
  /** Xem `SearchDialogProps.open`. */
  open: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onClose: () => void;
  /** Vị trí con trỏ của ô nhập, giữ qua lần thay ô khi `<Suspense>` nhả. */
  caret: CaretStore;
}

/** Chọn nguồn dữ liệu theo chế độ; `useViewer()` có thể suspend nên nằm trong <Suspense> ở trên. */
function SearchDialogBranch(props: SearchBranchProps) {
  const { isDemo } = useViewer();
  return isDemo ? <DemoSearchBody {...props} /> : <ApiSearchBody {...props} />;
}

/** Chế độ demo: chỉ đọc store demo, không gọi `useQuery`, không gửi request nào. */
function DemoSearchBody({ query, onQueryChange, onClose, caret }: SearchBranchProps) {
  const data = useDemoSearchResults(query);
  return <SearchDialogBody query={query} onQueryChange={onQueryChange} data={data} onClose={onClose} caret={caret} />;
}

/** Chế độ configured: bốn query `/api/*` theo cổng `searchQueryGates`, lọc trong bộ nhớ. */
function ApiSearchBody({ open, query, onQueryChange, onClose, caret }: SearchBranchProps) {
  const data = useApiSearchResults(query, { open });
  return <SearchDialogBody query={query} onQueryChange={onQueryChange} data={data} onClose={onClose} caret={caret} />;
}

/**
 * Kết quả đang chọn trong dãy phẳng. `-1` = chưa chọn gì (danh sách rỗng), khi đó Enter không làm
 * gì.
 *
 * State lưu **khoá của kết quả** chứ không lưu chỉ số: danh sách đổi theo từng ký tự gõ vào nên
 * một chỉ số cũ sẽ trỏ sang dòng khác. Khoá không còn trong danh sách → rơi về dòng đầu, nên
 * không cần effect nào để đặt lại state (và kết quả đang chọn không bị mất khi dữ liệu tải lại).
 */
function useSelectedHit(hits: readonly SearchEntry[]) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const found = hits.findIndex((hit) => searchHitKey(hit) === selectedKey);
  const activeIndex = hits.length === 0 ? -1 : Math.max(found, 0);
  useEffect(() => {
    const id = searchActiveOptionId(activeIndex);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);
  const select = (index: number) => {
    const hit = hits[index];
    setSelectedKey(hit ? searchHitKey(hit) : null);
  };
  return { activeIndex, move: (delta: number) => select(moveSelection(activeIndex, hits.length, delta)), select };
}

interface SearchDialogBodyProps extends Omit<SearchBranchProps, "open"> {
  data: SearchResultsData;
}

/**
 * Mở một kết quả rồi đóng hộp thoại: `route` → điều hướng trong app, `external` → tab mới,
 * `none` → chỉ `notify` lý do.
 *
 * `"noopener,noreferrer"` là `windowFeatures` của `window.open` (ngăn cách bằng **dấu phẩy**), khác
 * cú pháp `rel="noopener noreferrer"` của thẻ `<a>` ở `create-doc-dialog.tsx` (ngăn cách bằng
 * khoảng trắng) — hai API khác nhau. Theo spec thì `noreferrer` đã kéo theo `noopener`; ghi cả hai
 * cho tường minh.
 * **Không bao giờ im lặng**: ở chế độ demo mọi file mẫu đều chưa có liên kết Drive, Enter "chết"
 * là lỗi.
 */
function useOpenEntry(onClose: () => void) {
  const { notify } = useUI();
  const router = useRouter();
  return (entry: SearchEntry) => {
    const { target } = entry;
    if (target.kind === "none") {
      notify(target.reason);
      onClose();
      return;
    }
    if (target.kind === "external") window.open(target.url, "_blank", "noopener,noreferrer");
    else router.push(target.href);
    onClose();
  };
}

function SearchDialogBody({ query, onQueryChange, data, onClose, caret }: SearchDialogBodyProps) {
  const { hits, state } = data;
  const { activeIndex, move, select } = useSelectedHit(hits);
  const openEntry = useOpenEntry(onClose);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Bộ gõ tiếng Việt: Enter / ↑ / ↓ lúc IME đang soạn là thao tác **của bộ gõ** (chốt chuỗi, chọn
    // từ gợi ý), không phải của hộp thoại — bắt nó là điều hướng đi giữa lúc còn gõ dở.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const entry = hits[activeIndex];
    if (entry) openEntry(entry);
  };

  return (
    <div className="space-y-3">
      <SearchInput
        query={query}
        onQueryChange={onQueryChange}
        onKeyDown={onKeyDown}
        caret={caret}
        expanded={state === "results"}
        activeIndex={activeIndex}
      />
      <SearchDialogContent data={data} query={query} activeIndex={activeIndex} onPick={openEntry} onHover={select} />
    </div>
  );
}

interface SearchInputProps {
  query: string;
  onQueryChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** Giữ vị trí con trỏ qua lần thay ô nhập (fallback → thật). */
  caret: CaretStore;
  /** Danh sách kết quả đang hiện hay không (`aria-expanded`). */
  expanded: boolean;
  activeIndex: number;
}

function SearchInput({ query, onQueryChange, onKeyDown, caret, expanded, activeIndex }: SearchInputProps) {
  const input = useRef<HTMLInputElement>(null);
  // Mount mà đã có vị trí con trỏ (ô vừa thay cho ô của fallback) → đặt lại đúng chỗ, trước khi vẽ.
  useLayoutEffect(() => {
    const element = input.current;
    const position = caret.get();
    if (element && position !== null) element.setSelectionRange(position, position);
  }, [caret]);
  // Icon đặt **ngoài** ô nhập (như ô tìm kiếm ở topbar): không chồng class padding của `field`.
  return (
    <div className="flex items-center gap-3">
      <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden />
      <input
        ref={input}
        autoFocus
        type="text"
        role="combobox"
        autoComplete="off"
        aria-label="Từ khoá tìm kiếm"
        aria-expanded={expanded}
        // Chỉ trỏ khi danh sách thật có trong DOM: `#search-dialog-results` chỉ tồn tại ở trạng
        // thái `results`, `aria-controls` treo là thứ trình đọc màn hình đọc sai.
        aria-controls={expanded ? SEARCH_LISTBOX_ID : undefined}
        aria-activedescendant={searchActiveOptionId(activeIndex)}
        aria-autocomplete="list"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onSelect={(event) => {
          caret.set(event.currentTarget.selectionStart);
        }}
        onKeyDown={onKeyDown}
        placeholder="Tìm công việc, dự án, không gian, tài liệu..."
        className={field}
      />
    </div>
  );
}

interface SearchDialogContentProps {
  data: SearchResultsData;
  query: string;
  activeIndex: number;
  onPick: (entry: SearchEntry) => void;
  onHover: (index: number) => void;
}

/** Năm trạng thái của `searchDialogState`; nhóm Tài liệu có thêm dòng riêng của nó. */
function SearchDialogContent({ data, query, activeIndex, onPick, onHover }: SearchDialogContentProps) {
  const { state, groups, docsState, error, retry, retrying } = data;
  if (state === "idle") return <SearchIdleHint />;
  if (state === "loading") return <SearchSkeleton />;
  if (state === "error") return <SearchErrorBlock error={error} onRetry={retry} retrying={retrying} />;
  return (
    <div className="max-h-[52vh] overflow-y-auto">
      {state === "empty" ? (
        <SearchEmpty query={query} />
      ) : (
        <SearchResultList sections={searchSections(groups)} activeIndex={activeIndex} onPick={onPick} onHover={onHover} />
      )}
      <DocsGroupNotice state={docsState} />
      {error !== undefined && <PartialErrorNotice error={error} onRetry={retry} retrying={retrying} />}
    </div>
  );
}

interface SearchResultListProps {
  sections: SearchSection[];
  activeIndex: number;
  onPick: (entry: SearchEntry) => void;
  onHover: (index: number) => void;
}

function SearchResultList({ sections, activeIndex, onPick, onHover }: SearchResultListProps) {
  return (
    <div id={SEARCH_LISTBOX_ID} role="listbox" aria-label="Kết quả tìm kiếm">
      {sections.map((section) => (
        <div key={section.group} role="group" aria-label={SEARCH_GROUP_LABEL[section.group]}>
          <p aria-hidden className={groupHeading}>
            {SEARCH_GROUP_LABEL[section.group]}
          </p>
          {section.items.map((entry, index) => (
            <SearchOption
              key={searchHitKey(entry)}
              entry={entry}
              index={section.offset + index}
              selected={section.offset + index === activeIndex}
              onPick={onPick}
              onHover={onHover}
            />
          ))}
          {section.hiddenCount > 0 && (
            <p className="px-2 pt-1 text-xs text-muted">+{section.hiddenCount} kết quả nữa — hãy gõ cụ thể hơn</p>
          )}
        </div>
      ))}
    </div>
  );
}

interface SearchOptionProps {
  entry: SearchEntry;
  /** Chỉ số trong dãy phẳng: quyết định `id` và kết quả nào đang được chọn. */
  index: number;
  selected: boolean;
  onPick: (entry: SearchEntry) => void;
  onHover: (index: number) => void;
}

/**
 * Một kết quả. Cố ý **không** focus được (không `<button>` / `<a>`, không `tabindex`): bàn phím đi
 * qua `aria-activedescendant` của ô nhập, chuột thì bấm trực tiếp.
 */
function SearchOption({ entry, index, selected, onPick, onHover }: SearchOptionProps) {
  const Icon = GROUP_ICON[entry.group];
  return (
    <div
      id={searchOptionId(index)}
      role="option"
      aria-selected={selected}
      onClick={() => onPick(entry)}
      onMouseEnter={() => onHover(index)}
      className={cx(
        "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-2",
        selected ? "bg-brand-faint" : "hover:bg-[#FAFAFC]",
      )}
    >
      <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{entry.title.trim() || UNTITLED}</span>
        {entry.subtitle && <span className="mt-0.5 block truncate text-xs text-muted">{entry.subtitle}</span>}
      </span>
      {entry.target.kind === "external" && <ArrowUpRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
    </div>
  );
}

/** Chưa gõ gì: một câu gợi ý, không khung chờ (bốn query có thể đang nạp nền). */
function SearchIdleHint() {
  return (
    <p className="px-1 py-6 text-sm leading-6 text-muted">
      Gõ từ khoá để tìm công việc, dự án, không gian và tài liệu. Dùng ↑ ↓ để chọn, Enter để mở, Esc để đóng.
    </p>
  );
}

/** Khung chờ: vài dòng giả cùng chiều cao với một kết quả. */
function SearchSkeleton() {
  return (
    <div role="status" aria-label="Đang tìm kiếm">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} aria-hidden className="flex min-h-11 items-center gap-3 px-2 py-2">
          <span className="h-4 w-4 shrink-0 animate-pulse rounded bg-brand-faint" />
          <span className="min-w-0 flex-1 space-y-2">
            <span className="block h-3 w-1/2 animate-pulse rounded bg-brand-faint" />
            <span className="block h-2.5 w-1/3 animate-pulse rounded bg-brand-faint" />
          </span>
        </div>
      ))}
    </div>
  );
}

function SearchEmpty({ query }: { query: string }) {
  return (
    <div role="status" className={blockClass}>
      <Search className="mb-3 h-8 w-8 text-muted" aria-hidden />
      <p className="text-sm font-medium">Không có kết quả cho “{query.trim()}”</p>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">Hãy thử một từ khoá khác, ngắn hơn hoặc ít dấu hơn.</p>
    </div>
  );
}

interface RetryProps {
  error: unknown;
  onRetry: () => void;
  retrying: boolean;
}

function RetryButton({ onRetry, retrying }: Omit<RetryProps, "error">) {
  return (
    <button type="button" onClick={onRetry} disabled={retrying} className={cx(secondaryButton, "disabled:cursor-wait disabled:opacity-60")}>
      <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
      {retrying ? "Đang thử lại…" : "Thử lại"}
    </button>
  );
}

/** Mọi nguồn đang bật đều lỗi và không còn dữ liệu nào: khối lỗi thay cho danh sách. */
function SearchErrorBlock({ error, onRetry, retrying }: RetryProps) {
  const { message, canRetry } = searchErrorInfo(error);
  return (
    <div role="alert" className={blockClass}>
      <AlertTriangle className="mb-3 h-8 w-8 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tìm kiếm được</p>
      <p className={cx("mt-2 max-w-sm text-sm leading-6 text-muted", canRetry && "mb-5")}>{message}</p>
      {canRetry && <RetryButton onRetry={onRetry} retrying={retrying} />}
    </div>
  );
}

/** Lỗi một phần (quyết định D5): nguồn nào tốt vẫn hiện, nguồn hỏng chỉ thêm một dòng. */
function PartialErrorNotice({ error, onRetry, retrying }: RetryProps) {
  const { message, canRetry } = searchErrorInfo(error);
  return (
    <div role="alert" className={cx("mt-3 flex flex-wrap items-center gap-3", inlineAlert)}>
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">Một số nhóm chưa tải được. {message}</span>
      {canRetry && <RetryButton onRetry={onRetry} retrying={retrying} />}
    </div>
  );
}

/** Riêng nhóm Tài liệu: chưa kết nối Drive là **lời mời**, không phải lỗi. */
function DocsGroupNotice({ state }: { state: SearchDocsGroupState }) {
  if (state === "ready") return null;
  return (
    <div className="mt-3">
      <p className={groupHeading}>{SEARCH_GROUP_LABEL.doc}</p>
      <DocsNoticeBody state={state} />
    </div>
  );
}

function DocsNoticeBody({ state }: { state: Exclude<SearchDocsGroupState, "ready"> }) {
  if (state === "connect") {
    return (
      <DriveConnectPrompt
        title="Kết nối Google Drive để tìm tài liệu"
        description="Công việc, dự án và không gian vẫn tìm được bình thường. Taskeo chỉ xin quyền với các file do Taskeo tạo hoặc bạn mở bằng Taskeo."
      />
    );
  }
  if (state === "loading") {
    return (
      <p role="status" className="px-2 py-2 text-xs text-muted">
        Đang tải tài liệu từ Google Drive…
      </p>
    );
  }
  return (
    <p role="alert" className={inlineAlert}>
      Không tải được tài liệu từ Google Drive. Các nhóm còn lại vẫn tìm được.
    </p>
  );
}
