# T097 · Sentry: source map, giảm SDK trình duyệt, nêu vị trí suy từ IP ở /privacy (dòng T130)

| | |
|---|---|
| Nhánh | `chore/T097-sentry-sourcemaps` |
| Tạo từ | `develop` @ `ba864cd` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T130** "Sentry: upload source map, giảm dung lượng SDK phía trình duyệt, nêu ở /privacy việc suy ra thành phố từ IP".

## 1. Docs – yêu cầu

**Mục tiêu:** Stack lỗi production đọc được, trang tải ít mã Sentry hơn, và /privacy nói đúng Sentry biết gì.

**Phạm vi:**
- `next.config.ts` + `sentry-build-options.ts`: upload source map khi có token rồi xoá; cắt tracing / log gỡ lỗi.
- `filterSentryEvent` giữ `debug_meta` tối thiểu để source map khớp.
- /privacy (tiếng Việt và tóm tắt tiếng Anh): vị trí gần đúng suy từ IP.

**Ngoài phạm vi:**
- Tải lười SDK (làm mất lỗi xảy ra trước khi tải xong). Đổi cài đặt trong tài khoản Sentry.

**Tiêu chí nghiệm thu:**
- [x] Không có token: không sinh `.map` công khai, không gọi Sentry.
- [x] Upload lỗi không làm build đỏ, không in message.
- [x] `debug_meta` đi qua SDK thật và bộ lọc, không kèm message.
- [x] JS gốc mỗi trang giảm (đo: 218 → 174 KB gzip).
- [x] Chờ release: log build Production upload thành công và một sự kiện Sentry trỏ đúng file `src/`.

**Tài liệu bị ảnh hưởng:** 04, 08, .env.production.example

## 2. Kế hoạch từng phần

Cỡ: chuẩn (đổi cấu hình build và bộ lọc sự kiện (riêng tư); không API, không DB)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Cấu hình build + bộ lọc + privacy | `next.config.ts`, `sentry-build-options.ts`, `sentry-event-filter.ts`, `privacy-policy.tsx` + test, docs | Claude tự làm | test tuỳ chọn build, bộ lọc debug_meta, chạy SDK thật |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T097): P1` | test tuỳ chọn build, bộ lọc debug_meta, chạy SDK thật | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `next.config.ts` | Upload thật chưa chạy: token chỉ có trên Vercel, ở máy chỉ thử token giả trỏ URL nội bộ | tự review |
| R2 | LOW | `sentry-build-options.ts` | Slug tổ chức của tác giả làm mặc định trong repo công khai | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | kiểm log build Production sau release; tiêu chí chờ PR | cùng commit |
| R2 | chấp nhận: không phải bí mật, không có token thì không dùng; đổi bằng biến môi trường | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Build Production upload source map lên Sentry rồi xoá, bộ lọc giữ debug_meta, JS gốc giảm 218 → 174 KB gzip, /privacy nêu vị trí suy từ IP. Upload thật chờ kiểm sau release.

**Pull Request:** điền khi mở PR.

**Kiểm sau release (2026-12-22, PR #47, main 796aa37):** Sentry có 2 gói source map cho release 796aa37; debug id của 3 chunk production đều khớp file trong gói; `.map` không tải được từ site; `/privacy` có câu mới. Chưa có sự kiện lỗi thật nào trong 24 giờ nên chưa thấy stack trỏ về `src/`; người dùng đồng ý đóng T130 (2026-12-22).
