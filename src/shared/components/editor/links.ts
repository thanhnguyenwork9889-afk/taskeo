const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:)[^\s]/i;
/** `localhost:3000` là máy chủ kèm cổng, không phải giao thức. */
const HAS_SCHEME = /^(?:mailto:|tel:|[a-z][a-z0-9+.-]*:(?!\d))/i;
const EMAIL = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/;

/** Link bấm được: chỉ http(s), mailto, tel; chặn `javascript:`, `data:`… */
export function isSafeLinkHref(href: string): boolean {
  return SAFE_LINK.test(href);
}

/** Chữ người dùng nhập vào ô liên kết → địa chỉ đầy đủ; `null` = không dùng được. */
export function hrefFromInput(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  if (EMAIL.test(text)) return `mailto:${text}`;
  const href = HAS_SCHEME.test(text) ? text : `https://${text}`;
  return isSafeLinkHref(href) ? href : null;
}
