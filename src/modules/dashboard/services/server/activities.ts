import "server-only";
import { activityFromRecord } from "@/shared/utils/activity-record";
import { ACTIVITY_TYPES } from "@/shared/constants/labels";
import type { Activity } from "@/shared/types/types";
import { prisma } from "@/core/db";

// Chỉ đọc các cột `ActivityRecord` cần; không trả userId.
const activitySelect = {
  id: true,
  type: true,
  entityId: true,
  meta: true,
  createdAt: true,
} as const;

/**
 * Hoạt động gần nhất của người dùng, mới nhất trước (`id` phá hoà khi trùng `createdAt`).
 *
 * - `type` được lọc ngay trong truy vấn (`type ∈ ACTIVITY_TYPES`), nên bản ghi loại lạ không chiếm
 *   chỗ trong `take`: trả đủ `limit` phần tử ⇔ đã chạm trần (thẻ Hoạt động dựa vào điều này).
 * - `from` (tuỳ chọn): chỉ lấy bản ghi `createdAt >= from`; không gửi thì không lọc thời gian.
 * - `activityFromRecord` vẫn chạy làm lưới cuối (map sang `Activity`, bỏ `type` lạ nếu lọt qua). Vì
 *   `activityTypeSchema` dựng từ chính `ACTIVITY_TYPES`, nó không loại thêm bản ghi nào sau `take`;
 *   `meta` hỏng chỉ khiến dùng câu mặc định theo `type`.
 */
export async function listActivities(
  userId: string,
  { limit, from }: { limit: number; from?: Date },
): Promise<Activity[]> {
  const records = await prisma.activity.findMany({
    where: {
      userId,
      type: { in: [...ACTIVITY_TYPES] },
      ...(from ? { createdAt: { gte: from } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    select: activitySelect,
  });
  return records.map(activityFromRecord).filter((item): item is Activity => item !== null);
}
