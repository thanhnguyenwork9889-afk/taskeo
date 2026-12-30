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
}

type Action = { type: "add"; placeholder: Placeholder } | { type: "remove"; id: string } | { type: "place"; id: string };

const placeholderKey = new PluginKey<readonly Placeholder[]>("imagePlaceholders");

function nextPlaceholders(current: readonly Placeholder[], tr: Transaction): readonly Placeholder[] {
  const action = tr.getMeta(placeholderKey) as Action | undefined;
  // Chữ gõ tiếp đứng sau chỗ chờ; riêng hình vừa vào chỗ thì đứng trước các hình còn chờ, để giữ thứ tự đã chọn.
  const side = action?.type === "place" ? 1 : -1;
  const moved = tr.docChanged ? current.map((item) => ({ ...item, pos: tr.mapping.map(item.pos, side) })) : current;
  if (!action) return moved;
  if (action.type === "add") return [...moved, action.placeholder];
  return moved.filter((item) => item.id !== action.id);
}

function placeholderElement(name: string): HTMLElement {
  const element = document.createElement("span");
  element.className = "rich-text-pending-image";
  element.contentEditable = "false";
  element.textContent = `Hình ${name}`;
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
            (placeholderKey.getState(state) ?? []).map(({ id, name, pos }) =>
              Decoration.widget(pos, () => placeholderElement(name), { key: id, side: -1 }),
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

function endOfText(state: EditorState): number {
  const last = state.doc.lastChild;
  const isBlank = last?.type.name === "paragraph" && last.childCount === 0;
  return isBlank ? state.doc.content.size - 1 : state.doc.content.size;
}

/** Đặt hình vào chỗ đã giữ; ô vừa mở lại thì chỗ đó không còn, hình xuống cuối. */
export function placeImage(state: EditorState, id: string, image: UploadedImage): Transaction {
  const node = state.schema.nodes.image.create(image);
  const pos = placeholderKey.getState(state)?.find((item) => item.id === id)?.pos ?? endOfText(state);
  const tr = state.tr.setMeta(placeholderKey, { type: "place", id } satisfies Action);
  const $pos = state.doc.resolve(pos);
  if ($pos.parent.inlineContent && $pos.parent.canReplaceWith($pos.index(), $pos.index(), node.type)) return tr.insert(pos, node);
  // Khối code không chứa được hình: đặt thành đoạn riêng ngay sau khối.
  return tr.insert($pos.depth > 0 ? $pos.after(1) : pos, state.schema.nodes.paragraph.create(null, node));
}
