import { isRecord } from "@/core/http/api-envelope";
import type { NamedOption } from "@/shared/types";

// Parser đường đọc của `GET /api/spaces` + `GET /api/projects` cho hộp thoại tìm kiếm.

/** Một hàng `{ id, name }` → lựa chọn; thiếu `id` / `name` hoặc sai kiểu → `null`. */
function toNamedOption(item: unknown): NamedOption | null {
  if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") return null;
  const description = typeof item.description === "string" ? item.description : "";
  return { id: item.id, name: item.name, description };
}

/** `{ data: [{ id, name, description?,... }] }` → `NamedOption[]`; sai hình dạng → `null`. */
export function namedOptionsFromBody(body: unknown): NamedOption[] | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null;
  const items: unknown[] = body.data;
  const options: NamedOption[] = [];
  for (const item of items) {
    const option = toNamedOption(item);
    if (option === null) return null;
    options.push(option);
  }
  return options;
}
