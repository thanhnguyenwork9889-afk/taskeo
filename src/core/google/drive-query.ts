import "server-only";
import { escapeDriveQueryValue } from "@/shared/utils/google/drive-files";

/** mimeType của thư mục Google Drive. */
export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

// Hàm thuần, chuyển sang domain để client và server dùng chung; giữ export ở đây cho code cũ.
export { escapeDriveQueryValue } from "@/shared/utils/google/drive-files";

/** Điều kiện `appProperties has { key='<k>' and value='<v>' }`, đã thoát cả key và value. */
export function appPropertyQuery(key: string, value: string): string {
  return `appProperties has { key='${escapeDriveQueryValue(key)}' and value='${escapeDriveQueryValue(value)}' }`;
}

/**
 * Tìm thư mục gốc của Zest Desk. Bắt buộc `'me' in owners`: thư mục cùng appProperties do người khác chia sẻ không
 * được làm gốc.
 */
export function rootFolderQuery(): string {
  return [
    `mimeType='${escapeDriveQueryValue(DRIVE_FOLDER_MIME)}'`,
    appPropertyQuery("taskeoRole", "root"),
    "trashed=false",
    "'me' in owners",
  ].join(" and ");
}
