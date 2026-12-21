# T075 · Sửa nội dung /terms và nhãn link ở chân /login (dòng T131)

| | |
|---|---|
| Nhánh | `fix/T075-terms-wording` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T131** "Sửa nội dung /terms và nhãn link ở chân /login".

## 1. Docs – yêu cầu

**Mục tiêu:** Bản tóm tắt tiếng Anh khớp bản tiếng Việt; bỏ câu ngụ ý tính năng chia sẻ; kể Sentry ở mục 5; nhãn link chân /login không bị ngắt ở 375px.

**Phạm vi:**
- `terms-of-service.tsx`: tóm tắt tiếng Anh (khoá tài khoản gây rủi ro, điều khoản có thể đổi, Sentry), mục 3 ("gắn vào app"), mục 5 (Sentry), ngày hiệu lực 21/12/2026.
- `login-view.tsx`: `whitespace-nowrap` cho hai link chân trang.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Tóm tắt tiếng Anh nêu khoá tài khoản gây rủi ro cho dịch vụ / người khác và điều khoản có thể đổi.
- [x] Mục 3 không còn "chia sẻ qua app".
- [x] Mục 5 và tóm tắt nêu Sentry, khớp `/privacy`.
- [x] Hai link chân /login không bị ngắt giữa nhãn.
- [x] Ngày hiệu lực đổi theo nội dung; test cập nhật.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Sửa nội dung terms, nhãn link login | `terms-of-service.tsx`, `terms-of-service.test.tsx`, `login-view.tsx` | Claude tự làm | 3 cụm kiểm nội dung |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T075): P1` | 3 cụm kiểm nội dung | xanh | xanh | xanh | xanh |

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

**Tóm tắt:** Nội dung /terms khớp code và /privacy; link chân /login giữ nguyên nhãn ở màn hẹp (chưa chụp ảnh 375px: dùng `whitespace-nowrap`, kiểm bằng build).

**Pull Request:** điền khi mở PR.
