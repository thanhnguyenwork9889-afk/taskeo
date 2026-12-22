# T093 · GitHub Actions: kiểm lint, test, build cho mọi PR (dòng T52)

| | |
|---|---|
| Nhánh | `ci/T093-github-actions` |
| Tạo từ | `develop` @ `017efb3` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T52** "GitHub Actions: lint, test, deploy tự động".

## 1. Docs – yêu cầu

**Mục tiêu:** Mọi Pull Request và mỗi lần đẩy lên develop được kiểm tự động bằng đúng bộ kiểm ở máy.

**Phạm vi:**
- `.github/workflows/ci.yml`: npm ci, typecheck, lint, db:check, test, build.
- docs/07: mục CI và việc cần làm một lần trên GitHub (required status check).

**Ngoài phạm vi:**
- Phần "deploy tự động": Vercel đã tự deploy nhánh main nên workflow không deploy. Bật required status check và Dependabot (T68 tạm hoãn): thao tác của người dùng trên GitHub.

**Tiêu chí nghiệm thu:**
- [x] Workflow chạy ở PR vào develop / main và push develop, không dùng secret.
- [x] Cùng các lệnh chạy xanh khi không có `.env.local` (đã thử: build, 6238 test, db:check).
- [x] docs/07 nêu cách bật required check.

**Tài liệu bị ảnh hưởng:** 07

## 2. Kế hoạch từng phần

Cỡ: nhỏ (một file workflow và một đoạn docs, không đổi code ứng dụng)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Workflow + docs | `.github/workflows/ci.yml`, docs/07 | Claude tự làm | không (kiểm bằng chạy cùng lệnh khi bỏ .env.local) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `ci(T093): P1` | không (kiểm bằng chạy cùng lệnh khi bỏ .env.local) | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `ci.yml` | Chưa chạy trên GitHub thật: lỗi riêng của runner (cache, phiên bản Node, quyền đẩy file workflow) chỉ lộ sau khi push | tự review |
| R2 | LOW | `ci.yml` | Dùng thẻ phiên bản `@v4`, không ghim SHA | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | cần xem lượt chạy đầu của PR / push develop; sửa ngay nếu đỏ | cùng commit |
| R2 | chấp nhận: action chính thức của GitHub, repo cá nhân; ghim SHA khi có Dependabot | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thêm workflow CI chạy typecheck, lint, db:check, test, build cho mọi PR và push develop. Cùng các lệnh đã chạy xanh khi bỏ .env.local; chưa chạy trên GitHub thật.

**Pull Request:** điền khi mở PR.

**Sửa sau lượt chạy đầu (2026-12-22):** lượt đầu trên GitHub đỏ ở Typecheck vì runner mới thiếu kiểu toàn cục `PageProps` / `LayoutProps` (Next sinh vào `.next/types`, máy local đã có sẵn nên không thấy). Thêm bước `npx next typegen` trước `typecheck`; nâng `checkout` / `setup-node` lên `@v5` (v4 bị cảnh báo Node 20).
