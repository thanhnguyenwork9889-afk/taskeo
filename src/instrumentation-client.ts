/** Chạy trước khi React hydrate. Gọi đồng bộ ở top-level để bắt được lỗi sớm. */
import { initClientMonitoring } from "@/core/monitoring/setup/init";

initClientMonitoring();
