import { useEffect, useLayoutEffect, useRef } from "react";
import { taskPosition, type TaskGroups } from "../services/tasks/task-groups";

/**
 * Tick / bỏ tick làm dòng chuyển chỗ và trình duyệt đánh rơi focus về `body`: trả focus lại ô tick của đúng
 * việc đó. Người dùng đã focus chỗ khác thì để yên.
 */
export function useFollowTaskFocus(groups: TaskGroups) {
  const root = useRef<HTMLElement>(null);
  const followed = useRef<{ id: string; position: string } | null>(null);

  useLayoutEffect(() => {
    const target = followed.current;
    if (!target) return;
    const position = taskPosition(groups, target.id);
    if (position === target.position) return;
    followed.current = { id: target.id, position };
    if (document.activeElement && document.activeElement !== document.body) return;
    const rows = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-task]") ?? []);
    rows.find((row) => row.dataset.task === target.id)?.querySelector<HTMLElement>("button[aria-pressed]")?.focus();
  });

  // Bấm hoặc focus sang chỗ khác là thôi bám: lần đổi nhóm về sau không được kéo trang về dòng cũ.
  useEffect(() => {
    const release = (event: Event) => {
      const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-task]") : null;
      if (row?.dataset.task !== followed.current?.id) followed.current = null;
    };
    document.addEventListener("pointerdown", release, true);
    document.addEventListener("focusin", release, true);
    return () => {
      document.removeEventListener("pointerdown", release, true);
      document.removeEventListener("focusin", release, true);
    };
  }, []);

  const follow = (id: string) => {
    followed.current = { id, position: taskPosition(groups, id) };
  };
  return { root, follow };
}
