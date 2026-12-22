# T090 · PWA: manifest, icon, cài lên điện thoại (dòng T45)

| | |
|---|---|
| Nhánh | `feat/T090-pwa` |
| Tạo từ | `develop` @ `0de7f42` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T45** "PWA: manifest, icon, cài lên điện thoại".

## 1. Docs – yêu cầu

**Mục tiêu:** Có thể cài Taskeo lên màn hình chính điện thoại / máy tính như một ứng dụng.

**Phạm vi:**
- `app/manifest.ts` + `shared/constants/pwa.ts`: tên theo môi trường, standalone, màu, icon.
- Icon trong `public/icons/` (192, 512, maskable 512, apple-touch 180, SVG) và `scripts/generate-pwa-icons.mjs` để sinh lại.
- Root layout: `themeColor`, `apple-touch-icon`, `appleWebApp`.
- `proxy.ts`: loại `/manifest.webmanifest` và `/icons/` khỏi bộ kiểm cookie.

**Ngoài phạm vi:**
- Service worker và chạy ngoại tuyến (không yêu cầu; cài đặt chỉ cần manifest + icon). Thử cài thật trên điện thoại / Chrome: cần người dùng.

**Tiêu chí nghiệm thu:**
- [x] `/manifest.webmanifest` và `/icons/*` trả 200 khi không có cookie đăng nhập (không bị chuyển về /login).
- [x] Manifest có icon 192 / 512 any và 512 maskable, `display: standalone`, `start_url: /`; icon là tệp thật đúng kích thước.
- [x] Trang có `<link rel=manifest>`, `theme-color`, `apple-touch-icon`.
- [x] Bản dev đặt tên khác bản chính để cài song song.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04

## 2. Kế hoạch từng phần

Cỡ: chuẩn (đụng `proxy.ts` (đổi matcher) nhưng chỉ nới đúng hai đường dẫn tĩnh, đã có test khớp / không khớp)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Manifest + icon + metadata + matcher | `manifest.ts`, `pwa.ts`, `layout.tsx`, `proxy.ts`, `public/icons/*`, `scripts/generate-pwa-icons.mjs` + test, docs 04 | Claude tự làm | ~25 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T090): P1` | ~25 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `manifest.ts` | Chưa bấm "Cài ứng dụng" thật trên điện thoại / Chrome: tiêu chí cài đặt chỉ được kiểm gián tiếp (manifest đủ trường, icon đúng kích thước, tải không cần cookie) | tự review |
| R2 | LOW | `generate-pwa-icons.mjs` | Dùng `sharp` không phải dependency trực tiếp (có sẵn nhờ Next) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | cần người dùng thử cài một lần (TC41 ở tab Test case) | cùng commit |
| R2 | chấp nhận: script chạy tay, PNG đã commit; ghi trong chú thích đầu file | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Taskeo có manifest + icon để cài như ứng dụng; manifest và icon tải được không cần đăng nhập. Đã kiểm trên bản dev; chưa bấm cài thật.

**Pull Request:** điền khi mở PR.
