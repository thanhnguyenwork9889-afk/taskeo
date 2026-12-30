const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:)[^\s]/i;

/** Link bấm được: chỉ http(s), mailto, tel; chặn `javascript:`, `data:`… */
export function isSafeLinkHref(href: string): boolean {
  return SAFE_LINK.test(href);
}
