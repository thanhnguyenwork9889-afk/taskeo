# T074 · Nhãn "Kho lưu trữ" về labels.ts, sidebar sáng đúng khi ?type= sai (dòng T94)

| | |
|---|---|
| Nhánh | `refactor/T074-library-label` |
| Tạo từ | `feat/T073-page-metadata` (xếp chồng trên develop @ `4ca08cb`) |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T94** "Dời nhãn "Kho lưu trữ" xuống domain/labels.ts; sidebar sáng đúng khi ?type= sai".

## 1. Docs – yêu cầu

**Mục tiêu:** Một nguồn cho nhãn "Kho lưu trữ"; `/docs?type=xyz` hay `?type=` lặp vẫn sáng mục Kho lưu trữ ở sidebar như `<title>` / `<h1>`.

**Phạm vi:**
- `DOCS_LIBRARY_LABEL` trong `labels.ts`, dùng ở `navigation.ts` và `docs-params.ts`.
- Sidebar đọc `?type=` bằng `parseDocKindParam` (chỉ ở `/docs`).
- Nhánh xếp chồng trên `feat/T073-page-metadata` (cùng file `labels.ts`).

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Chuỗi "Kho lưu trữ" chỉ còn ở `labels.ts`.
- [x] `/docs?type=xyz`, `/docs?type=doc&type=sheet` → mục Kho lưu trữ sáng.
- [x] `/docs?type=doc` → chỉ mục Soạn thảo sáng.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Dời nhãn, parse `?type=` ở sidebar | `labels.ts`, `navigation.ts`, `docs-params.ts`, `sidebar.tsx`, `navigation.test.ts` | Claude tự làm | `navigation.test.ts` (5 test) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `refactor(T074): P1` | `navigation.test.ts` (5 test) | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `sidebar.tsx` | Phần `pathname === "/docs"` của sidebar chưa có test riêng (sidebar kéo nhiều module, đã bị giả ở `app-shell.test.tsx`) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | giữ: logic ghép từ `parseDocKindParam` và `isNavActive` đã có test; ghi nhận ở đây | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Nhãn Kho lưu trữ ở `labels.ts`; sidebar dùng chung parser `?type=` với tiêu đề trang.

**Pull Request:** điền khi mở PR.
