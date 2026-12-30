// Public API của module projects: lớp khác chỉ import từ đây (ESLint chặn import sâu).
export { ProjectDetail } from "./views/project-detail";
export { usePruneProjectDrafts } from "./hooks/use-prune-project-drafts";
