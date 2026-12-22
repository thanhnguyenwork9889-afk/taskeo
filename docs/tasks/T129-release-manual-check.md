# T129 · Kiểm tay sau release

| | |
|---|---|
| Nhánh | `docs/T129-release-manual-check` |
| Tạo từ | `develop` @ `a3e2240` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-22 |

Nguồn: sheet nhiệm vụ, dòng **T128** "Kiểm tay sau release".

## 1. Docs – yêu cầu

**Mục tiêu:** chạy tay danh sách [T128](../checklists/T128-kiem-tay-sau-release.md) trên production, ghi kết quả từng mục, sửa lỗi phát hiện được.

**Phạm vi:**
- Mục A–G của danh sách kiểm, trên https://taskeo-zeta.vercel.app.
- Chỉ tạo / sửa / xoá dữ liệu có tiền tố `KT128`.
- Lỗi phát hiện được: sửa có test, gộp `develop` (người dùng cho phép trong yêu cầu).

**Ngoài phạm vi:**
- Merge / push `main`; gửi email; cố làm hỏng production.

**Tiêu chí nghiệm thu:**
- [ ] Mỗi mục A1–G2 có kết quả: đạt, lỗi, hoặc không kiểm được (kèm lý do).
- [ ] Không còn dữ liệu `KT128` (xoá vĩnh viễn chỉ khi người dùng đồng ý).
- [ ] Sheet dòng T128 có ghi chú kết quả.

**Tài liệu bị ảnh hưởng:** không (trừ khi sửa lỗi).

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ `docs/`, trừ khi có lỗi cần sửa code).

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Kiểm tay A–G, ghi kết quả | `docs/checklists/T128-*.md`, file này | Claude | — |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Google và thao tác DevTools ở mục C.

Duyệt kế hoạch: ☑ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| F1, F2 | commit `fix(T129)` | pending(), beforeunload | xanh | xanh | xanh (6357) | xanh |

## 4. Review code

## 5. Fix bug

Lỗi tìm thấy khi kiểm tay:

- **F1** (B4): ghi cùng một công việc xếp hàng nối nhau; tải lại / đóng tab khi còn hàng thì lần chưa gửi mất im lặng. Tái hiện: sửa tên, mô tả, ưu tiên, trạng thái liên tiếp rồi F5 sau vài giây → trạng thái vẫn cũ. Sửa: `beforeunload` khi còn lần ghi chưa xong.
- **F2**: `x-vercel-id` = `hkg1::iad1`, database Neon ở `ap-southeast-1`; PATCH công việc ~3,4 s. Sửa: `vercel.json` `regions: ["sin1"]`. Đo lại sau release.

## 6. Review lại

## 7. Final
