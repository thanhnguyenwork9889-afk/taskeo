import Image from "@tiptap/extension-image";
import { isDescriptionImageSrc } from "@/shared/utils/google/description-images";

/** Trình duyệt có thể đổi đường dẫn thành tuyệt đối khi sao chép. */
function ownImageSrc(element: HTMLElement): string | null {
  const src = (element.getAttribute("src") ?? "").replace(`${window.location.origin}/`, "/");
  return isDescriptionImageSrc(src) ? src : null;
}

function imageElement(src: string, alt: string): HTMLElement {
  const wrapper = document.createElement("span");
  const image = document.createElement("img");
  image.loading = "lazy";
  image.alt = alt || "Hình trong mô tả";
  image.addEventListener("error", () => {
    const missing = document.createElement("span");
    missing.className = "rich-text-missing-image";
    missing.textContent = `Không xem được hình${alt ? ` ${alt}` : ""}. Hình có thể đã bị xoá trên Drive, hoặc Drive chưa kết nối.`;
    image.replaceWith(missing);
  });
  image.src = src;
  wrapper.append(image);
  return wrapper;
}

/** Hình của app trong editor: hình web dán vào hay gõ bằng cú pháp Markdown đều không nhận. */
export const DescriptionImage = Image.extend({
  // Giá trị của thuộc tính lấy ở đây: Tiptap để nó đè lên kết quả `getAttrs`.
  addAttributes() {
    return { ...this.parent?.(), src: { default: null, parseHTML: ownImageSrc } };
  },
  parseHTML: () => [{ tag: "img[src]", getAttrs: (element) => (ownImageSrc(element) ? null : false) }],
  addInputRules: () => [],
  addNodeView: () => ({ node }) => ({ dom: imageElement(String(node.attrs.src), String(node.attrs.alt ?? "")) }),
}).configure({ inline: true });
