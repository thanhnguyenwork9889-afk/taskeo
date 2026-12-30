import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface UploadedImage {
  src: string;
  alt: string;
}

interface Placeholder {
  id: string;
  name: string;
  pos: number;
  failed?: boolean;
}

/** Hình rơi ra ngoài khối `from`–`to`: các hình còn chờ trong khối đó theo ra, đứng sau nó. */
interface Landing {
  from: number;
  to: number;
  pos: number;
}

type Action =
  | { type: "add"; placeholder: Placeholder }
  | { type: "remove"; id: string }
  | { type: "place"; id: string; landing?: Landing }
  | { type: "failed"; ids: readonly string[] };

const placeholderKey = new PluginKey<readonly Placeholder[]>("imagePlaceholders");

function nextPlaceholders(current: readonly Placeholder[], tr: Transaction): readonly Placeholder[] {
  const action = tr.getMeta(placeholderKey) as Action | undefined;
  // Chữ gõ tiếp đứng sau chỗ chờ; riêng hình vừa vào chỗ thì đứng trước các hình còn chờ, để giữ thứ tự đã chọn.
  const side = action?.type === "place" ? 1 : -1;
  const landing = action?.type === "place" ? action.landing : undefined;
  const move = (pos: number) => (landing && pos >= landing.from && pos <= landing.to ? landing.pos : tr.mapping.map(pos, side));
  const moved = tr.docChanged ? current.map((item) => ({ ...item, pos: move(item.pos) })) : current;
  if (!action) return moved;
  if (action.type === "failed") return moved.map((item) => ({ ...item, failed: action.ids.includes(item.id) }));
  if (action.type === "add") return [...moved, action.placeholder];
  return moved.filter((item) => item.id !== action.id);
}

function placeholderElement({ name, failed }: Placeholder): HTMLElement {
  const element = document.createElement("span");
  element.className = failed ? "rich-text-missing-image" : "rich-text-pending-image";
  element.contentEditable = "false";
  element.textContent = failed ? `Chưa chèn được hình ${name}` : `Đang tải hình ${name}`;
  return element;
}

/** Chỗ của hình đang tải lên. Là phần trang trí, không nằm trong nội dung nên không bao giờ bị lưu. */
export const ImagePlaceholders = Extension.create({
  name: "imagePlaceholders",
  addProseMirrorPlugins: () => [
    new Plugin<readonly Placeholder[]>({
      key: placeholderKey,
      state: { init: () => [], apply: (tr, current) => nextPlaceholders(current, tr) },
      props: {
        decorations: (state) =>
          DecorationSet.create(
            state.doc,
            (placeholderKey.getState(state) ?? []).map((item) =>
              Decoration.widget(item.pos, () => placeholderElement(item), { key: `${item.id}${item.failed ? "-failed" : ""}`, side: -1 }),
            ),
          ),
      },
    }),
  ],
});

export function addPlaceholder(state: EditorState, placeholder: Placeholder): Transaction {
  return state.tr.setMeta(placeholderKey, { type: "add", placeholder } satisfies Action);
}

export function removePlaceholder(state: EditorState, id: string): Transaction {
  return state.tr.setMeta(placeholderKey, { type: "remove", id } satisfies Action);
}

/** Đổi chỗ chờ của các hình `ids` thành "chưa chèn được", các hình khác về "đang tải"; `null` = không có gì đổi. */
export function markFailedPlaceholders(state: EditorState, ids: readonly string[]): Transaction | null {
  const isStale = (placeholderKey.getState(state) ?? []).some((item) => Boolean(item.failed) !== ids.includes(item.id));
  return isStale ? state.tr.setMeta(placeholderKey, { type: "failed", ids } satisfies Action) : null;
}

function endOfText(state: EditorState): number {
  const last = state.doc.lastChild;
  const isBlank = last?.type.name === "paragraph" && last.childCount === 0;
  return isBlank ? state.doc.content.size - 1 : state.doc.content.size;
}

/** Đặt hình vào chỗ đã giữ; ô vừa mở lại thì chỗ đó không còn, hình xuống cuối. */
export function placeImage(state: EditorState, id: string, image: UploadedImage): Transaction {
  const node = state.schema.nodes.image.create(image);
  const pos = placeholderKey.getState(state)?.find((item) => item.id === id)?.pos ?? endOfText(state);
  const placed = (landing?: Landing) => state.tr.setMeta(placeholderKey, { type: "place", id, landing } satisfies Action);
  const $pos = state.doc.resolve(pos);
  if ($pos.parent.inlineContent && $pos.parent.canReplaceWith($pos.index(), $pos.index(), node.type)) return placed().insert(pos, node);
  // Khối code không chứa được hình: đặt thành đoạn riêng ngay sau khối.
  const target = $pos.depth > 0 ? $pos.after(1) : pos;
  const landing = $pos.depth > 0 ? { from: $pos.start(), to: $pos.end(), pos: target + 1 + node.nodeSize } : undefined;
  return placed(landing).insert(target, state.schema.nodes.paragraph.create(null, node));
}
