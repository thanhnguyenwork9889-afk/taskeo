export const ENABLED_FIELDS = "input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])";
export const FOCUSABLE = `button:not([disabled]), [href], ${ENABLED_FIELDS}, [tabindex]:not([tabindex='-1'])`;

/** Giữ Tab / Shift+Tab trong hộp thoại; không còn phần tử nào focus được thì chặn Tab thoát ra. */
export function trapTab(event: KeyboardEvent, root: HTMLElement | null): void {
  const nodes = root?.querySelectorAll<HTMLElement>(FOCUSABLE);
  if (!nodes?.length) {
    event.preventDefault();
    return;
  }
  const firstNode = nodes[0];
  const lastNode = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === firstNode) {
    event.preventDefault();
    lastNode.focus();
  } else if (!event.shiftKey && document.activeElement === lastNode) {
    event.preventDefault();
    firstNode.focus();
  }
}
