# T050 · Trang chính sách bảo mật công khai /privacy

| | |
|---|---|
| Nhánh | `feat/T050-privacy-page` |
| Tạo từ | `develop` @ `a2d8bbc` |
| Trạng thái | done |
| Ngày tạo | 2026-12-12 |

Nguồn: sheet nhiệm vụ, dòng **T49** "Trang chính sách bảo mật + điều khoản (cần cho OAuth)" (chỉ phần chính sách bảo mật; mở khoá bước Publish của T71).

## 1. Docs – yêu cầu

**Mục tiêu:** có link privacy policy thật tại `https://taskeo-zeta.vercel.app/privacy` để điền vào trang Branding và chuyển OAuth consent screen sang In production (hết cảnh refresh token hết hạn sau 7 ngày).

**Phạm vi:**
- Trang tĩnh `/privacy`, tiếng Việt kèm bản tóm tắt tiếng Anh, xem được khi chưa đăng nhập ở mọi chế độ (demo, configured, misconfigured).
- `src/proxy.ts` không chặn đúng đường dẫn `/privacy` (không mở thêm đường dẫn nào khác).
- Trang `/login` có link tới `/privacy`.
- Nội dung đúng với code hiện tại: dữ liệu tài khoản Google (tên, email, ảnh), cookie phiên, token mã hoá AES-256-GCM, dữ liệu app trong database (Neon), hosting Vercel; scope `drive.file`, `calendar.readonly`, `calendar.events` dùng làm gì và lưu gì; access token ngắn hạn đưa ra trình duyệt cho Google Picker; cách ngắt kết nối / thu hồi quyền; cách yêu cầu xoá dữ liệu; tuân thủ Google API Services User Data Policy (Limited Use).
- Email liên hệ công khai: thanhnguyen.work9889@gmail.com (người dùng chọn 2026-12-12).

**Ngoài phạm vi:**
- Trang điều khoản (phần còn lại của T49), domain riêng, xác minh Google, logo.
- Tính năng tự xoá tài khoản, giới hạn email được đăng nhập.
- Thao tác trên Google Cloud Console (người dùng tự làm).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Không có cookie phiên, mở `/privacy` trả 200 và hiện nội dung, không chuyển về `/login`.
- [x] Các đường dẫn khác (`/`, `/tasks`, `/privacy-x`, `/privacy/x`) vẫn chuyển về `/login` khi chưa đăng nhập.
- [x] Trang nêu đủ các mục ở Phạm vi, có email liên hệ và ngày hiệu lực.
- [x] `/login` có link mở được `/privacy`.
- [x] Tiêu đề tab `Chính sách bảo mật · Taskeo` (production). Ở dev thấy `… · Taskeo · Dev`; bản production: chờ release.
- [x] typecheck / lint / test / build xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (đường dẫn công khai), 08 deploy (link privacy cho consent screen).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `proxy()` cho qua khi `pathname === "/privacy"` (khớp chính xác, mọi chế độ); không sửa `matcher` | `src/proxy.ts` | google-integrator | `src/proxy.test.ts`: `/privacy` qua ở cả 3 chế độ; `/`, `/tasks`, `/privacy-x`, `/privacy/x` vẫn về `/login` |
| P2 | Trang tĩnh ngoài nhóm `(app)`, nội dung là server component thuần | `src/app/privacy/page.tsx`, `src/features/privacy/privacy-policy.tsx`; một dòng comment nhắc cập nhật ở `src/server/google/scopes.ts` | feature-builder | `privacy-policy.test.tsx`: đủ scope, mục bắt buộc, email, ngày hiệu lực; tiêu đề trang |
| P3 | Link "Chính sách bảo mật" ở chân trang `/login` | `src/app/(auth)/login/page.tsx` | feature-builder | test quét mã nguồn có `href="/privacy"` |
| P4 | Tài liệu: đường dẫn công khai, link privacy cho consent screen | `docs/04-architecture.md`, `docs/08-deploy.md` | tự làm | — |

Rủi ro / phụ thuộc:
- Trang không được đọc `cookies()`, `headers()`, `getAuthMode()` hay `Date.now()` (cacheComponents, phải prerender tĩnh cả khi thiếu biến auth). Ngày hiệu lực ghi cứng.
- `features/` không import `@/server/*`: chuỗi scope viết literal, nên đổi `GOOGLE_SCOPES` phải cập nhật trang.
- `matcher` hiện tại khớp tiền tố với `login` / `api` (`/login-x` không bị chặn): có từ trước, không sửa trong nhiệm vụ này.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-12) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `f18eee2` | `src/proxy.test.ts` | ✓ | ✓ | ✓ | ✓ |
| P2 | `7224576` | `privacy-policy.test.tsx`, `privacy/page.test.ts` | ✓ | ✓ | ✓ | ✓ (`/privacy` tĩnh) |
| P3 | `0b0f024` | `login/page.test.ts` | ✓ | ✓ | ✓ | ✓ |
| P4 | commit docs | — | — | — | — | — |

`c9dce42`: test `project-detail-docs.hook.test.tsx` (test đầu file) đỏ khi chạy cả bộ, **đỏ cả trên `develop` chưa sửa gì** (2/2 lần), xanh khi chạy lẻ. Nới thời gian chờ của `findByRole` lên 5 s. Sau đó 4823 test xanh.

Kiểm ở máy (dev): `/privacy` 200 khi không có cookie, tiêu đề `Chính sách bảo mật · Taskeo · Dev`; `/tasks`, `/privacy-x` → 307 `/login`; `/login` có link `/privacy`.

## 4. Review code

Reviewer đã chạy: layer-reviewer, typescript-reviewer, security-reviewer. Không có lỗ hổng đăng nhập.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `privacy-policy.tsx:188` | Nói "một số dòng" nhật ký được giữ, thực tế giữ toàn bộ | security, layer |
| R2 | MEDIUM | `privacy-policy.tsx:45` | Tóm tắt tiếng Anh bỏ qua ô Drive tick sẵn, thiếu các mã Google được lưu | security, typescript |
| R3 | MEDIUM | `privacy-policy.tsx:157` | Nói giảm nội dung có thể lọt vào log | security, typescript |
| R4 | MEDIUM | `privacy-policy.tsx:188` | Mục xoá dữ liệu thiếu thu hồi quyền Google, bản sao của nhà cung cấp | security, typescript |
| R5 | LOW | `privacy-policy.tsx:170` | Ngắt kết nối thất bại / công tắc không hiện chưa được nêu | security, typescript |
| R6 | LOW | `privacy-policy.tsx:157` | Chưa nêu IP do nhà cung cấp ghi | security |
| R7 | LOW | `privacy/page.test.ts` | Quét API cấm không gồm `page.tsx` | typescript |
| R8 | LOW | `docs/06-api.md` | Chưa nêu ngoại lệ `/privacy` | layer |
| R9 | LOW | `login/page.test.ts` | Test chỉ quét mã nguồn | layer, typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1–R8 | đã sửa | commit `fix(T050)` |
| R9 | bỏ qua: kế hoạch P3 chấp nhận; đã kiểm bằng `curl` trên dev | — |

Kết quả 4 lệnh sau khi sửa: xanh.

**Để sau (code, ngoài phạm vi):** lọc nội dung người dùng khỏi log lỗi (`server/http.ts`, logger Auth.js); công tắc ngắt kết nối không tính `calendar.events`; hạn phản hồi yêu cầu xoá dữ liệu chưa được cam kết.

## 6. Review lại

Vòng 1 (`be01684..1a59807`): layer-reviewer, typescript-reviewer, security-reviewer — sạch.

## 7. Final

**Tóm tắt:** thêm trang tĩnh `/privacy` (tiếng Việt + tóm tắt tiếng Anh) xem được không cần đăng nhập, link ở `/login`, ngoại lệ đúng đường dẫn đó trong `proxy.ts`. Nới thời gian chờ một test vốn đỏ sẵn trên `develop`.

**Tiêu chí nghiệm thu:** đạt (xem mục 1); tiêu đề trên production kiểm sau release.

**Tài liệu đã cập nhật:** 04, 06, 08.

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B

**Sheet nhiệm vụ:** dòng T49 đang `Đang làm`. Nhiệm vụ này chỉ làm phần chính sách bảo mật, nên sau merge ghi chú rõ phần điều khoản còn lại.

**Việc để sau:**
- Lọc nội dung người dùng khỏi log lỗi (`server/http.ts`, logger Auth.js).
- Công tắc ngắt kết nối không tính `calendar.events`.
- Trang điều khoản (phần còn lại của T49).
