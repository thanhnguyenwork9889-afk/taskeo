# T080 · Lỗi nhỏ UI: con trỏ Ctrl+K, khối dung lượng Drive (dòng T97)

| | |
|---|---|
| Nhánh | `fix/T080-small-ui-bugs` |
| Tạo từ | `develop` @ `ffbe0d2` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T97** "Lỗi nhỏ UI: con trỏ nhảy về cuối khi mở Ctrl+K lần đầu; khối dung lượng (Thử lại với 401/503, min-height khi phóng chữ)".

## 1. Docs – yêu cầu

**Mục tiêu:** Con trỏ ô Ctrl+K giữ nguyên khi phiên về; khối dung lượng không hiện Thử lại vô ích và không cắt chữ khi phóng to.

**Phạm vi:**
- `search-dialog.tsx`: `CaretStore` ngoài `<Suspense>`, ô thật đặt lại vị trí con trỏ lúc mount.
- `drive-storage-state.ts`: `storageCanRetry`; `drive-storage-meter.tsx`: ẩn nút với 401 / 503, `min-h-[58px]`.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Con trỏ ở giữa chuỗi vẫn ở đó sau khi ô nhập của fallback được thay (test đỏ khi bỏ bản sửa).
- [x] 401 và 503 không hiện nút Thử lại; lỗi mạng và 5xx khác vẫn hiện.
- [x] Khối dung lượng dùng `min-h`, không cố định chiều cao.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Sửa hộp thoại tìm kiếm và khối dung lượng | `search-dialog.tsx`, `drive-storage-state.ts`, `use-drive-storage.ts`, `drive-storage-meter.tsx` + test | Claude tự làm | 1 test jsdom + 3 nhóm test thuần |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T080): P1` | 1 test jsdom + 3 nhóm test thuần | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| — | — | — | không có phát hiện | — |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| — | Không có phát hiện cần sửa | — |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Con trỏ Ctrl+K giữ vị trí qua lần đổi ô; khối dung lượng ẩn Thử lại với 401 / 503 và giãn theo cỡ chữ (chưa xem bằng mắt khi phóng chữ).

**Pull Request:** điền khi mở PR.
