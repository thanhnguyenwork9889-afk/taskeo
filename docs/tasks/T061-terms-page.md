# T061 · Trang điều khoản sử dụng công khai /terms

| | |
|---|---|
| Nhánh | `feat/T061-terms-page` |
| Tạo từ | `develop` @ `3d69642` |
| Trạng thái | 4-review |
| Ngày tạo | 2026-12-16 |

Nguồn: sheet nhiệm vụ, dòng **T49** "Trang chính sách bảo mật + điều khoản (cần cho OAuth)" (phần còn lại: điều khoản; phần chính sách bảo mật đã làm ở T050, T052).

## 1. Docs – yêu cầu

**Mục tiêu:** có link điều khoản sử dụng thật tại `https://taskeo-zeta.vercel.app/terms` để điền vào trang Branding của OAuth consent screen, hoàn tất dòng T49.

**Phạm vi:**
- Trang tĩnh `/terms`, tiếng Việt kèm bản tóm tắt tiếng Anh, có ngày hiệu lực, xem được khi chưa đăng nhập ở mọi chế độ (demo, configured, misconfigured).
- `src/proxy.ts` cho qua đúng đường dẫn `/terms` (khớp chính xác, không mở thêm đường dẫn nào khác).
- `/login` có link tới `/terms` cạnh link chính sách bảo mật; `/privacy` và `/terms` link qua nhau.
- Nội dung đúng với code hiện tại: app là gì; dùng tài khoản Google; trách nhiệm của người dùng và hành vi cấm; dữ liệu thuộc người dùng (dẫn tới `/privacy`); dịch vụ của bên thứ ba (Google, Vercel, Neon); ngắt kết nối và yêu cầu xoá tài khoản; ngừng cung cấp / khoá tài khoản; không bảo đảm và giới hạn trách nhiệm; thay đổi điều khoản; liên hệ.
- Mặc định đề xuất (người dùng duyệt hoặc sửa cùng kế hoạch): dịch vụ cá nhân, miễn phí, cung cấp "nguyên trạng"; luật áp dụng là pháp luật Việt Nam; liên hệ thanhnguyen.work9889@gmail.com (email đã công khai ở `/privacy`).

**Ngoài phạm vi:**
- Tư vấn pháp lý: nội dung là bản soạn cho app cá nhân, chưa được luật sư rà.
- Ô "tôi đồng ý" hay lưu việc chấp nhận điều khoản; domain riêng, logo, xác minh Google; thao tác trên Google Cloud Console.
- Tính năng tự xoá tài khoản.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] Không có cookie phiên, mở `/terms` trả 200 và hiện nội dung, không chuyển về `/login`.
- [ ] `/terms-x`, `/terms/x`, `/Terms`, `/tasks`, `/` vẫn chuyển về `/login` khi chưa đăng nhập.
- [ ] Trang nêu đủ các mục ở Phạm vi, có email liên hệ, ngày hiệu lực và link `/privacy`.
- [ ] `/login` và `/privacy` có link mở được `/terms`.
- [ ] Tiêu đề tab `Điều khoản sử dụng · Taskeo` (production; dev có thêm `· Dev`).
- [ ] `/terms` prerender tĩnh khi build; typecheck / lint / test / build xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (đường dẫn công khai, module), 06 API (ngoại lệ proxy), 08 deploy (link điều khoản cho consent screen).

## 2. Kế hoạch từng phần

Module: đổi tên `src/modules/privacy` thành `src/modules/legal`, chứa cả hai trang; helper trình bày và email liên hệ dùng chung ở `views/legal-parts.tsx`. Lý do: không phải export helper ra public API, không chép code, không thêm phụ thuộc giữa module.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `proxy()` cho qua đúng `/terms` (cùng danh sách đường dẫn công khai với `/privacy`); không sửa `matcher` | `src/proxy.ts` | google-integrator | `src/proxy.test.ts`: `/terms` qua ở 3 chế độ, kể cả có query; `/terms-x`, `/terms/x`, `/Terms` vẫn về `/login` |
| P2 | Chỉ refactor: `git mv` module `privacy` → `legal`, tách helper, sửa import và comment | `src/modules/legal/**`, `src/app/privacy/page.tsx`, `page.test.ts`, `src/core/google/scopes.ts` | feature-builder | Không thêm; test cũ xanh, chỉ sửa đường dẫn (test đọc nguồn gồm cả `legal-parts.tsx`) |
| P3 | Trang tĩnh `/terms`: `TermsOfService`, ngày hiệu lực ghi cứng, tóm tắt tiếng Anh, link `/privacy` (link nội bộ) | `src/modules/legal/views/terms-of-service.tsx`, `src/modules/legal/index.ts`, `src/app/terms/page.tsx` | feature-builder | `terms-of-service.test.tsx` (đủ mục, email, ngày, link); `app/terms/page.test.ts` (tiêu đề, cấm API động) |
| P4 | Link `/terms` ở chân `/login` và mục 9 của `/privacy` | `src/modules/auth/views/login-view.tsx`, `src/modules/legal/views/privacy-policy.tsx` | feature-builder | `login-view.test.ts`, `privacy-policy.test.tsx` |
| P5 | Tài liệu: module `legal`, đường dẫn công khai, link điều khoản cho consent screen | `docs/04-architecture.md`, `docs/06-api.md`, `docs/08-deploy.md` | tự làm | — |

Thứ tự: P1 và P2 độc lập; P3 sau P2; P4 sau P3; P5 cuối.

Rủi ro / phụ thuộc:
- Trang không đọc cookie, header, `getAuthMode()` hay đồng hồ (phải prerender tĩnh).
- Đổi tên module: sau P2, `grep modules/privacy src/` phải rỗng; file nhiệm vụ cũ giữ nguyên.
- Phần ngắt kết nối / xoá tài khoản dẫn sang `/privacy`, không chép lại chi tiết.
- Nội dung điều khoản chưa được luật sư rà.
- `matcher` khớp tiền tố `login` (`/login-x` không bị chặn): có từ trước, không sửa.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-16) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `862f54c` | `proxy.test.ts` | ✓ | ✓ | ✓ | ✓ |
| P2 | `3183a64` | — (chỉ đổi đường dẫn) | ✓ | ✓ | ✓ 5319 | ✓ (chạy chung với P1) |
| P3 | `3bc16c3` | `terms-of-service.test.tsx`, `app/terms/page.test.ts` | ✓ | ✓ | ✓ 5350 | ✓ (`/terms` tĩnh) |
| P4 | `0593b64` | `login-view.test.ts`, `privacy-policy.test.tsx` | ✓ | ✓ | ✓ 5352 | ✓ |
| P5 | `d3f1594` | — | — | — | — | — |
