import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Slice } from "@tiptap/pm/model";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearTextDrafts, hasUnsavedText } from "@/shared/utils/text-drafts";
import type { TextSaveResult } from "@/shared/utils/text-save";
import { renderInShell } from "@/test/render";
import { editorOf, findEditor, typeInEditor } from "@/test/rich-text";
import { RichTextField, type RichTextFieldProps } from "../rich-text-field";

const SRC = "/api/files/images/drive_1";

beforeEach(() => clearTextDrafts());
afterEach(() => vi.restoreAllMocks());

function png(name = "sơ đồ.png", type = "image/png"): File {
  return new File(["x"], name, { type });
}

function clipboard(files: File[], text: Record<string, string> = {}) {
  return { clipboardData: { files, types: [], items: [], getData: (type: string) => text[type] ?? "" } };
}

interface Options extends Partial<RichTextFieldProps> {
  initial?: string;
  result?: () => Promise<TextSaveResult>;
}

/** Như workspace thật: lưu được thì `value` mới quay về ô. */
function setup({ initial = "", result = async () => ({ ok: true }), ...props }: Options = {}) {
  const save = vi.fn<(text: string) => Promise<TextSaveResult>>();
  let setValue: (value: string) => void = () => {};
  // Bản mới nhất ở workspace, còn sống sau khi ô đóng.
  const workspace = { description: initial as string | undefined };
  function Field() {
    const [value, set] = useState(initial);
    setValue = set;
    save.mockImplementation(async (text) => {
      const saved = await result();
      if (saved.ok) {
        workspace.description = text;
        set(text);
      }
      return saved;
    });
    return (
      <>
        <RichTextField label="Mô tả" draftKey="task:t1:description" maxLength={200} images={{ upload: async () => SRC }} latest={() => workspace.description} {...props} value={value} save={save} />
        <button type="button">Chỗ khác</button>
      </>
    );
  }
  const view = renderInShell(<Field />);
  const leave = () => act(async () => screen.getByRole("button", { name: "Chỗ khác" }).focus());
  const setServerValue = (value: string) => {
    workspace.description = value;
    act(() => setValue(value));
  };
  return { ...view, save, leave, workspace, setValue: setServerValue };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("RichTextField · chữ và định dạng", () => {
  it("chỉ mở, bấm vào rồi rời ô → không lưu, kể cả mô tả cũ viết khác cách của app", async () => {
    const { save, leave } = setup({ initial: "* một\n* hai\n\nhttps://a.vn/x_y\n" });
    const editor = await findEditor();
    expect(within(editor).getAllByRole("listitem")).toHaveLength(2);
    act(() => editor.focus());
    await leave();
    expect(save).not.toHaveBeenCalled();
  });

  it("sửa rồi rời ô → lưu một lần dạng Markdown; sửa rồi trả lại như cũ → không lưu", async () => {
    const { save, leave } = setup({ initial: "**Đậm**" });
    const editor = await findEditor();
    await typeInEditor(editor, " thêm");
    await leave();
    await waitFor(() => expect(save.mock.calls).toEqual([["**Đậm thêm**"]]));

    await typeInEditor(editor, "!");
    act(() => {
      const { state, view } = editorOf(editor);
      view.dispatch(state.tr.delete(state.selection.from - 1, state.selection.from));
    });
    await leave();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("nút định dạng dùng được bằng bàn phím: một điểm Tab, mũi tên đi giữa các nút", async () => {
    const user = userEvent.setup();
    const { save, leave } = setup({ initial: "chữ" });
    const editor = await findEditor();
    act(() => void editorOf(editor).commands.selectAll());
    const bold = screen.getByRole("button", { name: "Đậm" });
    act(() => bold.focus());
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Nghiêng" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("button", { name: "Chèn hình" })).toHaveFocus();
    await user.keyboard("{Home}{Enter}");
    expect(bold).toHaveAttribute("aria-pressed", "true");
    act(() => editor.focus());
    await leave();
    await waitFor(() => expect(save).toHaveBeenCalledWith("**chữ**"));
    expect(screen.getAllByRole("button").filter((button) => button.closest('[role="toolbar"]') && button.tabIndex === 0)).toHaveLength(1);
  });

  it("giá trị mới từ server hiện ra khi không gõ dở, không đè chữ đang gõ", async () => {
    const { setValue } = setup({ initial: "một" });
    const editor = await findEditor();
    setValue("hai");
    expect(editor).toHaveTextContent("hai");
    await typeInEditor(editor, " gõ dở");
    setValue("ba");
    expect(editor).toHaveTextContent("hai gõ dở");
  });

  it("gõ rồi trả lại như cũ, giữa lúc đó có bản mới → rời ô thì hiện bản mới, không lưu", async () => {
    const { save, leave, setValue } = setup({ initial: "một" });
    const editor = await findEditor();
    await typeInEditor(editor, "!");
    setValue("bản mới");
    act(() => {
      const { state, view } = editorOf(editor);
      view.dispatch(state.tr.delete(state.selection.from - 1, state.selection.from));
    });
    expect(editor).toHaveTextContent("một");
    await leave();
    await waitFor(() => expect(editor).toHaveTextContent("bản mới"));
    expect(save).not.toHaveBeenCalled();
  });

  it("server từ chối → ô về bản đã lưu", async () => {
    const { leave } = setup({ initial: "gốc", result: async () => ({ ok: false, status: 403 }) });
    const editor = await findEditor();
    await typeInEditor(editor, " sửa");
    await leave();
    await waitFor(() => expect(editor.textContent).toBe("gốc"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("dài quá giới hạn → không gửi, giữ chữ, báo lý do; rút ngắn thì lưu", async () => {
    const { save, leave } = setup({ maxLength: 10 });
    const editor = await findEditor();
    await typeInEditor(editor, "mười hai chữ dài");
    await leave();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("quá dài nên chưa lưu");
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(screen.getByText("16/10 ký tự")).toBeInTheDocument();
    expect(editor).toHaveAccessibleDescription(/16\/10 ký tự.*quá dài nên chưa lưu/);
    expect(screen.getByText("Mô tả đã vượt giới hạn ký tự.")).toBeInTheDocument();
    expect(hasUnsavedText()).toBe(true);

    act(() => void editorOf(editor).commands.setContent("ngắn"));
    await leave();
    act(() => editor.focus());
    await leave();
    await waitFor(() => expect(save).toHaveBeenCalledWith("ngắn"));
    await waitFor(() => expect(hasUnsavedText()).toBe(false));
  });
});

describe("RichTextField · liên kết", () => {
  it("gắn liên kết thiếu https, từ chối javascript:, Esc chỉ đóng ô nhập", async () => {
    const user = userEvent.setup();
    const outerEscape = vi.fn();
    window.addEventListener("keydown", outerEscape);
    const { save, leave } = setup({ initial: "trang" });
    const editor = await findEditor();
    act(() => void editorOf(editor).commands.selectAll());
    await user.click(screen.getByRole("button", { name: "Liên kết" }));
    const input = screen.getByRole("textbox", { name: "Địa chỉ liên kết" });
    await user.type(input, "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: "Gắn" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Địa chỉ chưa đúng");

    outerEscape.mockClear();
    await user.type(input, "{Escape}");
    expect(outerEscape).not.toHaveBeenCalled();
    expect(input).not.toBeInTheDocument();

    act(() => void editorOf(editor).commands.selectAll());
    await user.click(screen.getByRole("button", { name: "Liên kết" }));
    await user.type(screen.getByRole("textbox", { name: "Địa chỉ liên kết" }), "vidu.com{Enter}");
    await leave();
    await waitFor(() => expect(save).toHaveBeenCalledWith("[trang](https://vidu.com)"));
    window.removeEventListener("keydown", outerEscape);
  });

  it("link dán vào chỉ mang địa chỉ, không mang class hay target lạ", async () => {
    setup();
    const editor = await findEditor();
    fireEvent.paste(editor, clipboard([], { "text/html": '<p><a href="https://a.vn" class="fixed inset-0" target="_self" rel="opener">a</a></p>' }));
    const link = within(editor).getByText("a");
    expect(link).toHaveAttribute("href", "https://a.vn");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).not.toBe("opener");
    expect(link).not.toHaveClass("fixed");
  });

  it("bấm link khi đang đọc → mở tab mới; khi đang sửa chỉ mở nếu giữ Ctrl", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    setup({ initial: "[trang](https://vidu.com)" });
    const editor = await findEditor();
    const link = within(editor).getByText("trang");
    fireEvent.click(link);
    expect(open).toHaveBeenCalledWith("https://vidu.com", "_blank", "noopener,noreferrer");
    act(() => editor.focus());
    fireEvent.click(link);
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(link, { ctrlKey: true });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe("RichTextField · hình", () => {
  it("dán hình → báo đang tải, xong thì chèn đúng chỗ và lưu ngay", async () => {
    const pending = deferred<string>();
    const { save } = setup({ initial: "trước", images: { upload: () => pending.promise } });
    const editor = await findEditor();
    await typeInEditor(editor, ". ");
    fireEvent.paste(editor, clipboard([png()]));
    expect(screen.getByText("Đang tải hình sơ đồ.png…")).toBeInTheDocument();
    expect(hasUnsavedText()).toBe(true);
    act(() => editorOf(editor).view.dispatch(editorOf(editor).state.tr.insertText("sau", 1)));

    await act(async () => pending.resolve(SRC));
    expect(within(editor).getByRole("img", { name: "sơ đồ" })).toHaveAttribute("src", SRC);
    await waitFor(() => expect(save).toHaveBeenCalledWith(`sautrước. ![sơ đồ](${SRC})`));
  });

  it("chọn nhiều hình → giữ đúng thứ tự đã chọn", async () => {
    let count = 0;
    const { save } = setup({ images: { upload: async () => `/api/files/images/d${++count}` } });
    await findEditor();
    const picker = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!picker) throw new Error("thiếu ô chọn hình");
    await userEvent.upload(picker, [png("a.png"), png("b.png")]);
    await waitFor(() => expect(save).toHaveBeenLastCalledWith("![a](/api/files/images/d1)![b](/api/files/images/d2)"));
  });

  it("tải hỏng → nói lý do; Tải lại chèn được, Bỏ hình thì hết báo", async () => {
    const user = userEvent.setup();
    const upload = vi.fn<(file: File) => Promise<string>>().mockRejectedValueOnce(new Error("Drive đang lỗi.")).mockResolvedValueOnce(SRC).mockRejectedValueOnce(new Error("Hỏng nữa."));
    setup({ images: { upload } });
    const editor = await findEditor();
    fireEvent.paste(editor, clipboard([png()]));
    expect(await screen.findByText(/Chưa chèn được hình sơ đồ.png. Drive đang lỗi./)).toBeInTheDocument();
    expect(within(editor).getByText("Chưa chèn được hình sơ đồ.png")).toBeInTheDocument();
    expect(hasUnsavedText()).toBe(true);
    await user.click(screen.getByRole("button", { name: "Tải lại hình sơ đồ.png" }));
    expect(editor).toHaveFocus();
    expect(await within(editor).findByRole("img")).toHaveAttribute("src", SRC);

    fireEvent.paste(editor, clipboard([png("khác.png")]));
    await user.click(await screen.findByRole("button", { name: "Bỏ hình khác.png" }));
    expect(screen.queryByText(/khác.png/)).not.toBeInTheDocument();
    expect(editor).toHaveFocus();
    expect(hasUnsavedText()).toBe(false);
  });

  it("có bản mới khi hình đang tải → hình vào bản mới, không đè mất nó", async () => {
    const pending = deferred<string>();
    const { save, setValue } = setup({ initial: "một", images: { upload: () => pending.promise } });
    const editor = await findEditor();
    fireEvent.paste(editor, clipboard([png("a.png")]));
    setValue("một và hai");
    expect(editorOf(editor).getText()).toBe("một và hai");
    await act(async () => pending.resolve(SRC));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toContain(`![a](${SRC})`);
    expect(save.mock.calls[0][0].replace(`![a](${SRC})`, "")).toBe("một và hai");
  });

  it("ô đã đóng, có bản mới → hình vào bản mới; bản ghi đã xoá → không lưu gì", async () => {
    const pending = [deferred<string>(), deferred<string>()];
    let next = 0;
    const { save, unmount, workspace } = setup({ initial: "một", images: { upload: () => pending[next++].promise } });
    fireEvent.paste(await findEditor(), clipboard([png("a.png"), png("b.png")]));
    unmount();
    workspace.description = "một\n\nhai";
    await act(async () => pending[0].resolve(SRC));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatch(/!\[a\]/);
    expect(save.mock.calls[0][0]).toContain("hai");

    workspace.description = undefined;
    await act(async () => pending[1].resolve(SRC));
    await waitFor(() => expect(hasUnsavedText()).toBe(false));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("kéo hình có sẵn sang chỗ khác → không tải lên lại; thả file từ ngoài thì tải", async () => {
    const upload = vi.fn(async () => SRC);
    setup({ initial: `![sơ đồ](${SRC})`, images: { upload } });
    const { view } = editorOf(await findEditor());
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: 1, inside: 0, affinity: 1 });
    const drop = () => Object.assign(new Event("drop", { cancelable: true }), { dataTransfer: { files: [png()] }, clientX: 0, clientY: 0 }) as unknown as DragEvent;
    expect(view.props.handleDrop?.call(undefined as never, view, drop(), Slice.empty, true)).toBe(false);
    expect(upload).not.toHaveBeenCalled();
    act(() => void view.props.handleDrop?.call(undefined as never, view, drop(), Slice.empty, false));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
  });

  it("dán hai hình trong khối mã → nằm sau khối, đúng thứ tự", async () => {
    let count = 0;
    const { save } = setup({ initial: "```\nmã\n```", images: { upload: async () => `/api/files/images/d${++count}` } });
    const editor = await findEditor();
    act(() => void editorOf(editor).commands.setTextSelection(2));
    fireEvent.paste(editor, clipboard([png("a.png"), png("b.png")]));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith("```\nmã\n```\n\n![a](/api/files/images/d1)![b](/api/files/images/d2)"));
  });

  it("đóng ô khi hình đang tải → hình vẫn vào đúng chỗ và được lưu", async () => {
    const pending = deferred<string>();
    const { save, unmount } = setup({ initial: "đầu\n\ncuối", images: { upload: () => pending.promise } });
    const editor = await findEditor();
    act(() => void editorOf(editor).commands.setTextSelection(4));
    fireEvent.paste(editor, clipboard([png()]));
    unmount();
    expect(hasUnsavedText()).toBe(true);
    await act(async () => pending.resolve(SRC));
    await waitFor(() => expect(save).toHaveBeenCalledWith(`đầu![sơ đồ](${SRC})\n\ncuối`));
    await waitFor(() => expect(hasUnsavedText()).toBe(false));
  });

  it("đóng ô rồi hình tải hỏng → báo; mở lại vẫn tải lại được", async () => {
    const pending = deferred<string>();
    const { notify, unmount } = setup({ images: { upload: () => pending.promise } });
    fireEvent.paste(await findEditor(), clipboard([png("hỏng.png")]));
    unmount();
    await act(async () => pending.reject(new Error("Drive đang lỗi.")));
    expect(notify).toHaveBeenCalledWith("Chưa chèn được hình hỏng.png. Drive đang lỗi. Mở lại mô tả để tải lại.");

    const again = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Tải lại hình hỏng.png" }));
    await waitFor(() => expect(again.save).toHaveBeenCalledWith(`![hỏng](${SRC})`));
  });

  it("chưa gắn hình được → nút và dán hình đều nói lý do, không tải gì", async () => {
    const upload = vi.fn();
    const { notify } = setup({ images: { unavailable: "Kết nối Drive trước.", upload } });
    const editor = await findEditor();
    const button = screen.getByRole("button", { name: "Chèn hình" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    fireEvent.paste(editor, clipboard([png()]));
    expect(notify.mock.calls).toEqual([["Kết nối Drive trước."], ["Kết nối Drive trước."]]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("file không phải hình → báo; dán từ Word (chữ kèm ảnh chụp) → lấy chữ", async () => {
    const upload = vi.fn();
    const { notify } = setup({ images: { upload } });
    const editor = await findEditor();
    fireEvent.paste(editor, clipboard([png("a.pdf", "application/pdf")]));
    expect(notify).toHaveBeenCalledWith("Chỉ chèn được hình PNG, JPEG, WebP hoặc GIF.");
    fireEvent.paste(editor, clipboard([png()], { "text/html": "<p>Bảng giá</p>", "text/plain": "Bảng giá" }));
    expect(editor).toHaveTextContent("Bảng giá");
    expect(upload).not.toHaveBeenCalled();
  });

  it("hình web dán vào bị bỏ; hình của app không xem được thì hiện lời báo", async () => {
    setup({ initial: `![sơ đồ](${SRC})` });
    const editor = await findEditor();
    fireEvent.paste(editor, clipboard([], { "text/html": '<p>chữ<img src="https://xau.vn/theo-doi.png"></p>' }));
    expect(editor.innerHTML).not.toContain("xau.vn");
    fireEvent.paste(editor, clipboard([], { "text/html": `<p><img src="${window.location.origin}${SRC}2" alt="hai"></p>` }));
    const image = within(editor).getAllByRole("img").at(-1);
    if (!image) throw new Error("thiếu hình");
    // Địa chỉ tuyệt đối phải về dạng của app, nếu không lần mở sau hình thành link.
    expect(image).toHaveAttribute("src", `${SRC}2`);
    fireEvent.error(image);
    expect(editor).toHaveTextContent("Không xem được hình");
  });
});
