/**
 * Chạy trước khi React hydrate (T062). Gọi đồng bộ ở top-level để bắt được lỗi sớm. Không export
 * `onRouterTransitionStart`: không theo dõi điều hướng.
 */
import { initClientMonitoring } from "@/core/monitoring/init";

initClientMonitoring();
