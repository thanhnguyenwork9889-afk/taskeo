# T072 · Ghi quyết định không dùng Prettier (dòng T101)

| | |
|---|---|
| Nhánh | `docs/T072-no-prettier` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T101** "Thêm Prettier (hoặc ghi quyết định không dùng)".

## 1. Docs – yêu cầu

**Mục tiêu:** Ghi quyết định về Prettier vào tài liệu để không còn là việc mở.

**Phạm vi:**
- Mục *Định dạng code* trong `docs/07-workflow.md`.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] `docs/07-workflow.md` ghi quyết định không dùng Prettier kèm lý do (hơn 1700 dòng > 120 ký tự) và cách đổi quyết định.

**Tài liệu bị ảnh hưởng:** 07

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Viết mục Định dạng code | `docs/07-workflow.md` | Claude tự làm | không (chỉ tài liệu) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `docs(T072): P1` | không (chỉ tài liệu) | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| — | — | — | không có phát hiện | — |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| — | Không có phát hiện cần sửa | — |

Kết quả lệnh kiểm tra sau khi sửa: không áp dụng (chỉ tài liệu).

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Quyết định không dùng Prettier được ghi ở `docs/07-workflow.md`.

**Pull Request:** điền khi mở PR.
