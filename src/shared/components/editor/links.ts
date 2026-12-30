const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:)[^\s]/i;
const IMAGE_PATH = /^\/api\/files\/images\/[A-Za-z0-9_-]{1,200}$/;

/** Link bấm được: chỉ http(s), mailto, tel; chặn `javascript:`, `data:`… */
export function isSafeLinkHref(href: string): boolean {
  return SAFE_LINK.test(href);
}

/** Ảnh trong mô tả chỉ đọc qua route của app, để nội dung không tự gọi ra máy chủ lạ. */
export function isDescriptionImageSrc(src: string): boolean {
  return IMAGE_PATH.test(src);
}
