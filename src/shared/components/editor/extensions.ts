import Code from "@tiptap/extension-code";
import Heading from "@tiptap/extension-heading";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import StarterKit from "@tiptap/starter-kit";
import type { Extensions } from "@tiptap/core";
import { isSafeLinkHref } from "./links";

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer nofollow", class: null };

/** HTML dán vào chỉ được mang địa chỉ và tên: `class` hay `target` lạ có thể phủ link lên giao diện. */
const SafeLink = Link.extend({
  addAttributes() {
    const fixed = (value: string | null) => ({ default: value, parseHTML: () => value });
    return { ...this.parent?.(), target: fixed(NEW_TAB.target), rel: fixed(NEW_TAB.rel), class: fixed(NEW_TAB.class) };
  },
}).configure({ openOnClick: false, defaultProtocol: "https", isAllowedUri: (url) => isSafeLinkHref(url) });

/** Extension quyết định lược đồ nội dung; bộ đọc / ghi Markdown và editor dùng chung. */
export function editorExtensions(): Extensions {
  return [
    StarterKit.configure({
      underline: false,
      code: false,
      heading: false,
      link: false,
    }),
    SafeLink,
    // Mặc định mark code loại mọi mark khác, làm mất link bọc ngoài code. Ưu tiên thấp để luôn là mark trong cùng.
    Code.extend({ excludes: "", priority: 50 }),
    // Tiêu đề Markdown chỉ có một dòng nên không nhận ngắt dòng.
    Heading.extend({ content: "(text | image)*" }).configure({ levels: [1, 2, 3, 4, 5, 6] }),
    Image.configure({ inline: true }),
    TaskList,
    TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => `Đã xong: ${node.textContent || "việc chưa có tên"}` } }),
  ];
}
