import { useState } from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { FILE_NO_URL_REASON } from "@/modules/search/services/search-entries";
import type { DriveFileItem, Task } from "@/shared/types/types";
import { nextNavigationMock } from "@/test/next-navigation";
import {
  renderInShell,
  renderSuspendedInShell,
  SUSPENSE_FALLBACK_TEXT,
  type RenderInShellOptions,
} from "@/test/render";
import type { NamedOption } from "@/shared/types/types";
import { SearchDialog } from "./search-dialog";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";

// Hộp thoại tìm kiếm Ctrl+K ở chế độ **configured** (T024 · P5). Phần demo đã có ở
// `use-search-data.hook.test.tsx` (P2); ở đây là bàn phím, đích nhảy tới, Esc trả focus, lời mời kết nối
// Drive và đường lỗi — đúng những thứ T023 chỉ nghiệm thu được bằng tay.
//
// Ba luật của hạ tầng test, phá là test xanh vì lý do sai:
//
// 1. **`renderSuspendedInShell`, không `renderInShell`.** Nhánh configured gọi `useViewer()` nên
//    suspend ngay lượt đầu, mà boundary bắt nó nằm **trong** `Modal` và `fallback` vẽ lại đúng một
//    `SearchInput` cùng `aria-label`. Không await `act` thì `getByRole("combobox")` trả ô nhập của
//    `fallback` và test vẫn xanh trong khi không chạm tới code thật. Vì vậy các ca ở đây mở hộp
//    thoại qua `openDialog()` (ca Esc dùng `clickToOpen()`, xem ghi chú của nó) và **chốt** là đã
//    ra khỏi `fallback` bằng câu gợi ý của `SearchIdleHint` — `fallback` chỉ có khung chờ.
// 2. **Đường lỗi chỉ dùng 401 / 403.** `search-query.ts` đặt `retry: shouldRetryApiQuery` ở từng
//    query và options của query thắng `retry: false` của client → 500 sẽ thử lại và test chập chờn.
// 3. **`window.open` phải `vi.stubGlobal`.** jsdom không mở tab: bản thật chỉ in "Not implemented"
//    rồi trả `null`, nên không có spy thì không khẳng định được gì về kết quả `external`.

vi.mock("next/navigation", () => nextNavigationMock());

// `drive-connect-prompt.tsx` (lời mời kết nối ở nhóm Tài liệu) import **tĩnh** server action → kéo
// Prisma và `next/server` vào graph jsdom. Chỉ cần đúng một export mà nó dùng.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const INPUT_LABEL = "Từ khoá tìm kiếm";
/** Từ khoá khớp **đầu** tiêu đề của cả bốn nhóm → cùng `tier` 0, thứ tự chỉ do thứ tự nhóm quyết. */
const KEYWORD = "zeta";
const ISO = "2026-11-30T08:00:00.000Z";
const DOC_URL = "https://docs.google.com/document/d/zeta-doc-1/edit";

type ApiSource = "tasks" | "projects" | "spaces" | "files";

interface ApiFailure {
  /** Chỉ 401 / 403: xem luật 2 ở đầu file. */
  status: 401 | 403;
  message: string;
}

/**
 * Dữ liệu giả của bốn route, khai bằng **kiểu thật** chứ không `unknown[]` (review R12): thêm một
 * field bắt buộc vào `Task` / `NamedOption` / `DriveFileItem` thì fixture dưới đây là lỗi biên
 * dịch, không phải một lỗi parse khó đọc lúc chạy.
 */
interface ApiSeed {
  tasks?: Task[];
  projects?: NamedOption[];
  spaces?: NamedOption[];
  files?: DriveFileItem[];
  failures?: Partial<Record<ApiSource, ApiFailure>>;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function sourceOf(url: string): ApiSource {
  if (url.startsWith("/api/tasks")) return "tasks";
  if (url.startsWith("/api/projects")) return "projects";
  if (url.startsWith("/api/spaces")) return "spaces";
  return "files";
}

/** Envelope đúng hình dạng từng route (`/api/files` lồng trong `files`), hoặc lỗi của route đó. */
function responseFor(source: ApiSource, seed: ApiSeed): Response {
  const failure = seed.failures?.[source];
  if (failure) return jsonResponse({ error: { message: failure.message } }, failure.status);
  if (source === "files") return jsonResponse({ data: { files: seed.files ?? [] } });
  return jsonResponse({ data: seed[source] ?? [] });
}

function stubApi(seed: ApiSeed = {}) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => responseFor(sourceOf(String(input)), seed));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

type WindowOpen = (url?: string | URL, target?: string, features?: string) => Window | null;

/** Một công việc đúng hình dạng `GET /api/tasks` (schema đọc của `search-api.ts`). */
function apiTask(id: string, title: string): Task {
  return {
    id,
    spaceId: null,
    projectId: null,
    title,
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: ISO,
    updatedAt: ISO,
  };
}

/** Một hàng `{ id, name, description }` cho `/api/spaces` và `/api/projects`. */
function apiNamed(id: string, name: string): NamedOption {
  return { id, name, description: "" };
}

/** Một file Drive đúng hình dạng `DriveFileItem`; `url: null` = file chưa có liên kết Drive. */
function apiFile(id: string, name: string, url: string | null): DriveFileItem {
  return {
    id,
    name,
    kind: "doc",
    url,
    modifiedAt: ISO,
    spaceId: "space-1",
    projectId: null,
    spaceName: "Lưu trữ",
    projectName: null,
    shortcut: false,
  };
}

/**
 * Đúng **một** kết quả cho mỗi nhóm, nên dãy phẳng luôn là
 * `[Công việc, Dự án, Không gian, Tài liệu]` (thứ tự `SEARCH_GROUP_ORDER`) với chỉ số 0…3.
 */
function seedAllGroups(docUrl: string | null = DOC_URL): ApiSeed {
  return {
    tasks: [apiTask("task-1", "Zeta công việc")],
    projects: [apiNamed("project-1", "Zeta dự án")],
    spaces: [apiNamed("space-1", "Zeta không gian")],
    files: [apiFile("file-1", "Zeta tài liệu", docUrl)],
  };
}

let openSpy: Mock<WindowOpen>;

beforeEach(() => {
  // Không gọi `window.localStorage.clear()` ở đây (review R11): nó **không dọn gì**, vì
  // `workspace-store.ts` giữ `let state` cấp module và `load()` chỉ chạy đúng một lần — xoá
  // localStorage sau đó không đổi state đang nằm trong bộ nhớ. Muốn dọn thật thì phải clear **rồi**
  // `updateWorkspace(() => state rỗng)` như `use-search-data.hook.test.tsx`. Cả file này chạy ở chế độ
  // configured (`SearchDialogBranch` → `ApiSearchBody`) nên không đường nào đọc store; thêm một
  // dòng không dọn gì chỉ làm người sau tin là đã có vệ sinh.
  //
  // Cũng không reset router giả bằng tay: `clearMocks: true` của project `jsdom` xoá số lần gọi của
  // mọi spy trước từng test (xem `vitest.config.mts`), nên một lời gọi reset thêm là thứ không gì
  // giữ — xoá đi thì cả bộ test vẫn xanh (phát hiện N4 của vòng review 2).
  openSpy = vi.fn<WindowOpen>(() => null);
  vi.stubGlobal("open", openSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

interface OpenDialogOptions extends RenderInShellOptions {
  onClose?: Mock<() => void>;
}

/**
 * Mở hộp thoại ở chế độ configured và trả về ô nhập **thật**.
 *
 * `await screen.findByText(/Gõ từ khoá/)` là chốt chống bẫy ở luật 1 đầu file: câu gợi ý chỉ có ở
 * thân thật lúc chưa gõ gì, `fallback` của `<Suspense>` thì chỉ vẽ khung chờ.
 */
async function openDialog({ onClose = vi.fn(), ...options }: OpenDialogOptions = {}) {
  const user = userEvent.setup();
  const result = await renderSuspendedInShell(<SearchDialog open onClose={onClose} />, {
    isDemo: false,
    driveConnected: true,
    ...options,
  });
  await screen.findByText(/Gõ từ khoá để tìm/);
  const input = screen.getByRole("combobox", { name: INPUT_LABEL });
  return { ...result, user, onClose, input };
}

type User = ReturnType<typeof userEvent.setup>;

/** Gõ từ khoá rồi chờ danh sách kết quả xuất hiện. */
async function typeKeyword(user: User, input: HTMLElement, keyword = KEYWORD) {
  await user.type(input, keyword);
  await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });
}

/**
 * Ô nhập đang trỏ đúng dòng thứ `index`, và chỉ dòng đó `aria-selected`.
 *
 * So `aria-activedescendant` với `id` **thật** của dòng (không với `searchOptionId(index)`): nếu
 * khẳng định bằng chính hàm sinh id thì đổi cả hai chỗ cùng lúc vẫn xanh.
 */
function expectActiveOption(input: HTMLElement, index: number) {
  const options = screen.getAllByRole("option");
  expect(input).toHaveAttribute("aria-activedescendant", options[index].id);
  for (const [position, option] of options.entries()) {
    expect(option).toHaveAttribute("aria-selected", String(position === index));
  }
}

describe("SearchDialog · cổng open ở tầng hộp thoại", () => {
  /**
   * Hai hop mà **không gì khác** giữ (phát hiện N2 của vòng review 2): `SearchDialog` chuyển `open`
   * xuống `SearchDialogBranch`, rồi `ApiSearchBody` chuyển tiếp vào `useApiSearchResults`. Hardcode
   * `open={true}` ở một trong hai chỗ đó thì cả bộ test còn lại vẫn xanh — mọi ca khác của file này
   * và của `app-shell.test.tsx` đều render với `open`, còn `use-search-data.hook.test.tsx` gọi hook
   * **trực tiếp** nên bỏ qua hẳn hai hop này.
   *
   * Ca đối chiếu không nằm trong `it` này mà là **mọi ca khác của file**: chúng đi qua `openDialog()`
   * (tức `open`) và ca "chưa kết nối Drive" khẳng định thẳng rằng `/api/tasks` **có** được gọi. Nên
   * "không gửi request" ở đây không thể xanh một cách rỗng vì hạ tầng render sai.
   */
  it("configured, open={false}: hộp thoại dùng được nhưng không gửi request nào", async () => {
    const fetchSpy = stubApi(seedAllGroups());
    const user = userEvent.setup();
    await renderSuspendedInShell(<SearchDialog open={false} onClose={vi.fn()} />, {
      isDemo: false,
      driveConnected: true,
    });

    // Ra khỏi `fallback` (luật 1 đầu file) = `ApiSearchBody` đã render thật và bốn `useQuery` đã có
    // cơ hội khởi động; không có chốt này thì khẳng định dưới đây xanh vì hook chưa bao giờ chạy.
    await screen.findByText(/Gõ từ khoá để tìm/);
    await user.type(screen.getByRole("combobox", { name: INPUT_LABEL }), KEYWORD);

    expect(screen.queryByRole("listbox", { name: "Kết quả tìm kiếm" })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("SearchDialog · bàn phím ↑ / ↓", () => {
  it("mặc định chọn kết quả đầu, ↓ chuyển xuống một dòng", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expectActiveOption(input, 0);

    await user.keyboard("{ArrowDown}");

    expectActiveOption(input, 1);
    expect(screen.getAllByRole("option")[1]).toHaveTextContent("Zeta dự án");
  });

  it("↑ ở dòng đầu cuộn vòng về dòng cuối, ↓ ở dòng cuối về lại dòng đầu", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowUp}");

    expectActiveOption(input, 3);
    expect(screen.getAllByRole("option")[3]).toHaveTextContent("Zeta tài liệu");

    await user.keyboard("{ArrowDown}");

    expectActiveOption(input, 0);
  });

  it("↓ nhiều lần rồi ↑ về đúng dòng trước đó", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expectActiveOption(input, 2);

    await user.keyboard("{ArrowUp}");

    expectActiveOption(input, 1);
  });
});

describe("SearchDialog · Enter mở đích của kết quả đang chọn", () => {
  it("kết quả Công việc: push /tasks?task=<id> rồi đóng hộp thoại", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/tasks?task=task-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  // Từ T029 trang chi tiết không gian / dự án đọc API ở chế độ configured, nên chọn chúng chỉ
  // điều hướng, không còn câu nhắc "trang chi tiết còn đọc dữ liệu demo" (đã gỡ).
  it("kết quả Dự án: push /projects/<id> rồi đóng hộp thoại, không notify gì", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}");
    expectActiveOption(input, 1);

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/projects/project-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("kết quả Không gian: push /spaces/<id> rồi đóng hộp thoại, không notify gì", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expectActiveOption(input, 2);

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/spaces/space-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("kết quả Tài liệu có liên kết Drive: mở tab mới, không điều hướng trong app", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowUp}");
    expectActiveOption(input, 3);

    await user.keyboard("{Enter}");

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(DOC_URL, "_blank", "noopener,noreferrer");
    expect(router.push).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tài liệu chưa có liên kết Drive: notify lý do đọc được, không mở gì", async () => {
    stubApi({ files: [apiFile("file-1", "Zeta tài liệu rỗng", null)] });
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    expect(screen.getAllByRole("option")).toHaveLength(1);

    await user.keyboard("{Enter}");

    expect(notify).toHaveBeenCalledWith(FILE_NO_URL_REASON);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("chưa có liên kết Google Drive"));
    expect(openSpy).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("SearchDialog · chuột", () => {
  // Đường chuột của hộp thoại trước đây **không có test nào** (review R2): xoá `onClick` của
  // `SearchOption`, đổi chỗ `onPick` ↔ `onHover`, hay lệch chỉ số hover thì cả bộ test vẫn xanh vì
  // P5 chỉ gửi bàn phím. Hai ca dưới đây chia nhau ba đột biến đó:
  //   - ca bấm chuột: `onClick` bị xoá → không `push` nào; `onPick` nhận dòng **đang chọn** thay vì
  //     dòng vừa bấm → `push` sai href (bấm dòng 2 lúc dòng 1 đang chọn).
  //   - ca hover: đổi chỗ hai handler → hover tự điều hướng (nên có `not.toHaveBeenCalled`); lệch
  //     chỉ số → dòng đang chọn sai, và Enter sau đó mở sai đích.
  it("bấm chuột vào dòng thứ hai: mở đích của **dòng đã bấm** rồi đóng hộp thoại", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    // `fireEvent.click` chứ không `user.click`: `user-event` gửi `mouseover` / `mouseenter` **trước**
    // click, nên `onHover` đã kéo dòng đang chọn về dòng vừa bấm và cả hai đột biến (đổi chỗ hai
    // handler, hoặc `onPick` đọc dòng đang chọn) vẫn xanh. Tách riêng cú click để khẳng định đúng
    // việc của `onClick`; đường chuột thật (hover rồi bấm) do ca hover ngay dưới phủ.
    fireEvent.click(screen.getAllByRole("option")[1]);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/projects/project-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("hover dòng thứ ba đổi dòng đang chọn, không điều hướng; Enter sau đó mở đúng dòng đó", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    await user.hover(screen.getAllByRole("option")[2]);

    expectActiveOption(input, 2);
    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledWith("/spaces/space-1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/**
 * Hộp thoại mount **có điều kiện** sau một cú bấm, đúng cách `AppShell` dùng: `Modal` chụp
 * `document.activeElement` ngay ở lượt render đầu, nên render sẵn từ đầu test thì nó chụp `<body>`
 * và ca "trả focus" không nói được gì (xem "Điều kiện dùng" ở `modal.tsx`).
 */
function SearchHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở tìm kiếm
      </button>
      {open && <SearchDialog open onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Bấm một nút **mount** component suspend — ở đây là cú bấm mở hộp thoại tìm kiếm.
 *
 * Vì sao không phải `user.click`: `user-event` gửi sự kiện trong một `act` **đồng bộ**, và React chỉ
 * xả hàng chờ của một `act` đồng bộ ở phạm vi ngoài cùng rồi **bỏ** phần còn lại (kèm cảnh báo "A
 * component suspended inside an `act` scope, but the `act` call was not awaited") → lượt render sau
 * suspend mất hẳn và `findBy…` chờ mãi ở `fallback`. Bọc `user.click` trong `act` thì hết treo nhưng
 * `user-event` lại tắt act-environment trong lúc chờ, nên React in cảnh báo khác. Vì vậy: `fireEvent`
 * (act đồng bộ **lồng** trong một `act` được await, không bị bỏ) + `focus()` tay cho đúng việc mà
 * trình duyệt làm khi bấm thật — `Modal` chụp `document.activeElement` ở lượt render đầu nên phần tử
 * này phải đang focus trước khi hộp thoại mount.
 */
async function clickToOpen(target: HTMLElement) {
  target.focus();
  await act(async () => {
    fireEvent.click(target);
  });
}

describe("SearchDialog · Esc", () => {
  // Cùng lớp với ca M4 của `modal.test.tsx`, nhưng ở đường **thật**: ô nhập `autoFocus` của hộp
  // thoại tìm kiếm là đúng cái bẫy đã làm lỗi T023 không lộ ra trong 4 lệnh xanh.
  it("đóng hộp thoại và trả focus về phần tử đã mở nó", async () => {
    stubApi(seedAllGroups());
    const user = userEvent.setup();
    renderInShell(<SearchHarness />, { isDemo: false, driveConnected: true });
    const openButton = screen.getByRole("button", { name: "Mở tìm kiếm" });

    await clickToOpen(openButton);
    await screen.findByText(/Gõ từ khoá để tìm/);
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });
});

describe("SearchDialog · nhóm Tài liệu khi chưa kết nối Drive", () => {
  it("hiện lời mời kết nối, không hiện khối lỗi, không gọi /api/files", async () => {
    const fetchSpy = stubApi(seedAllGroups());
    const { user, input } = await openDialog({ driveConnected: false });

    await typeKeyword(user, input);

    expect(screen.getByText("Kết nối Google Drive để tìm tài liệu")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kết nối Google Drive" })).toBeInTheDocument();
    expect(screen.queryByText(/Không tải được tài liệu từ Google Drive/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    // Ba nhóm còn lại vẫn tìm được bình thường.
    expect(screen.getByText("Zeta công việc")).toBeInTheDocument();

    const urls = fetchSpy.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.startsWith("/api/files"))).toBe(false);
    expect(urls.some((url) => url.startsWith("/api/tasks"))).toBe(true);
  });
});

describe("SearchDialog · đường lỗi (chỉ 401 / 403)", () => {
  it("401 ở một nguồn: khối lỗi nói hết phiên và không có nút Thử lại", async () => {
    // Mọi nguồn đang bật đều lỗi (điều kiện để cả hộp thoại vào trạng thái `error`), nhưng chỉ
    // **một** nguồn trả 401 — `pickSearchError` phải chọn đúng nó, kể cả khi nó không phải nguồn
    // đầu tiên theo `SEARCH_GROUP_ORDER`.
    stubApi({
      failures: {
        tasks: { status: 403, message: "Không có quyền xem công việc." },
        projects: { status: 403, message: "Không có quyền xem dự án." },
        spaces: { status: 401, message: "Unauthorized" },
        files: { status: 403, message: "Không có quyền xem tài liệu." },
      },
    });
    const { user, input } = await openDialog();

    await user.type(input, KEYWORD);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Không tìm kiếm được");
    expect(alert).toHaveTextContent(/Phiên đăng nhập đã hết hạn/);
    expect(screen.queryByRole("button", { name: /Thử lại/ })).toBeNull();
    expect(screen.queryByRole("listbox", { name: "Kết quả tìm kiếm" })).toBeNull();
  });

  it("403 ở một nguồn, ba nguồn còn lại tốt: vẫn hiện kết quả kèm dòng lỗi một phần", async () => {
    stubApi({
      ...seedAllGroups(),
      failures: { tasks: { status: 403, message: "Không có quyền xem công việc." } },
    });
    const { user, input } = await openDialog();

    await typeKeyword(user, input);

    expect(screen.getByText("Zeta dự án")).toBeInTheDocument();
    expect(screen.queryByText("Zeta công việc")).not.toBeInTheDocument();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Một số nhóm chưa tải được");
    expect(alert).toHaveTextContent("Không có quyền xem công việc.");
    // 403 là lỗi 4xx: thử lại không giúp được gì nên không có nút.
    expect(screen.queryByRole("button", { name: /Thử lại/ })).toBeNull();
  });
});

describe("SearchDialog · bộ gõ tiếng Việt (IME)", () => {
  // `user-event` không mô phỏng được IME (nó không đặt `isComposing` trên sự kiện), nên ca này
  // dispatch trực tiếp bằng `fireEvent.keyDown` — chỗ duy nhất trong file không dùng `user`.
  // Cặp khẳng định phải đi cùng nhau: lần Enter thứ hai (không `isComposing`) chứng minh dãy kết
  // quả và dòng đang chọn đều hợp lệ, tức lần đầu im lặng là **vì** `isComposing`, không phải vì
  // test dựng sai dữ liệu.
  it("Enter lúc đang soạn không điều hướng; Enter sau khi chốt chuỗi thì có", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });

    expect(router.push).toHaveBeenCalledWith("/tasks?task=task-1");
  });

  it("↓ lúc đang soạn không đổi dòng đang chọn", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);

    fireEvent.keyDown(input, { key: "ArrowDown", isComposing: true });

    expectActiveOption(input, 0);
  });
});

const CONFIGURED_VIEWER: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: false,
  driveConnected: true,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

/** Promise viewer do test điều khiển: `useViewer()` treo tới khi gọi `resolve`. */
function deferredViewer() {
  let resolve: (viewer: ViewerInfo | null) => void = () => undefined;
  const promise = new Promise<ViewerInfo | null>((fulfil) => {
    resolve = fulfil;
  });
  return { promise, resolve };
}

describe("SearchDialog · lúc viewer còn chờ", () => {
  // Lời hứa R15 của T023: boundary nằm **trong** `Modal`, và `fallback` vẽ lại đúng `SearchInput`
  // đó — nên lúc chờ phiên vẫn có khung hộp thoại, ô nhập gõ được, và chữ đã gõ **không mất** khi
  // dữ liệu về (từ khoá là state của `SearchDialog`, tức ngoài boundary). Nâng boundary ra ngoài
  // `Modal` thì cả hộp thoại biến mất và ca này đỏ.
  it("vẫn có ô nhập gõ được, và chữ đã gõ còn nguyên khi phiên về", async () => {
    stubApi(seedAllGroups());
    const viewer = deferredViewer();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { viewerPromise: viewer.promise });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // `fallback` **ngoài** (của helper) không được dùng tới: boundary gần hơn nằm trong `Modal`.
    expect(screen.queryByText(SUSPENSE_FALLBACK_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Đang tìm kiếm" })).toBeInTheDocument();

    // `fireEvent` trong một `act` được await, không `user.type`: xem ghi chú ở `clickToOpen` —
    // component đang treo nên act đồng bộ của `user-event` lại rơi vào đúng cái bẫy đó.
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: INPUT_LABEL }), { target: { value: KEYWORD } });
    });
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveValue(KEYWORD);

    await act(async () => {
      viewer.resolve(CONFIGURED_VIEWER);
    });

    const results = await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });
    expect(within(results).getByText("Zeta công việc")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveValue(KEYWORD);
  });

  // T097: ô nhập của `fallback` và ô thật là hai node; con trỏ đang ở giữa chuỗi không được nhảy về cuối.
  it("con trỏ đang ở giữa chuỗi vẫn giữ nguyên khi phiên về và ô nhập được thay", async () => {
    stubApi(seedAllGroups());
    const viewer = deferredViewer();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { viewerPromise: viewer.promise });

    const before = screen.getByRole("combobox", { name: INPUT_LABEL }) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(before, { target: { value: KEYWORD } });
    });
    await act(async () => {
      before.setSelectionRange(2, 2);
      fireEvent.select(before);
    });

    await act(async () => {
      viewer.resolve(CONFIGURED_VIEWER);
    });
    await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });

    const after = screen.getByRole("combobox", { name: INPUT_LABEL }) as HTMLInputElement;
    expect(after).not.toBe(before);
    expect(KEYWORD.length).toBeGreaterThan(2);
    expect(after.selectionStart).toBe(2);
    expect(after.selectionEnd).toBe(2);
  });
});
