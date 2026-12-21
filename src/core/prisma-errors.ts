// Nhận diện lỗi Prisma theo `code` mà không import lớp lỗi của Prisma (tránh kéo `@prisma/client`
// vào module nào chỉ cần phân loại lỗi). Dùng chung cho mọi hàm truy vấn phía server (T099).

/** Lỗi có thuộc tính `code` bằng đúng `code` (lỗi `PrismaClientKnownRequestError` có dạng này). */
export function hasPrismaCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

/** Vi phạm unique (`P2002`), kể cả hai request đồng thời. */
export function isUniqueViolation(error: unknown): boolean {
  return hasPrismaCode(error, "P2002");
}

/** Vi phạm khoá ngoại (`P2003`): bản ghi cha bị xoá giữa bước kiểm và bước ghi. */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasPrismaCode(error, "P2003");
}

/** Không tìm thấy bản ghi cần xoá / sửa (`P2025`), ví dụ `delete` với `where` không khớp. */
export function isRecordNotFound(error: unknown): boolean {
  return hasPrismaCode(error, "P2025");
}
