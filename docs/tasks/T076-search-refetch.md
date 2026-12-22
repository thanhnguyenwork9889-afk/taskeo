# T076 · Ctrl+K: không báo rỗng khi refetch nền, dọn cache và xếp hạng đúng dấu (dòng T129)

| | |
|---|---|
| Nhánh | `fix/T076-search-refetch` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T129** "Ctrl+K: không báo "Không có kết quả" khi Drive đang tải lại nền; dọn cache và xếp hạng khớp có dấu".

## 1. Docs – yêu cầu

**Mục tiêu:** Hộp thoại Ctrl+K không nói "Không có kết quả" khi một nguồn đang refetch nền; cache so khớp là LRU; khoá cache trim; bỏ mọi dấu kết hợp sau chữ Latin; khớp đúng dấu xếp trước.

**Phạm vi:**
- F2: `fetching` trong `SearchQueryState`, `searchDialogState` trả `loading`.
- M2: cache `matchesQuery` LRU.
- R7: `searchEntries` xếp khớp đúng dấu trước trong cùng mức.
- L3: khoá cache đã trim. L4: `\p{Mn}` thay khối U+0300–U+036F.
- L5: test `task-filters` khẳng định đúng id.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Refetch nền chưa khớp gì → `loading`; có kết quả → `results`; query tắt không tính.
- [x] Mục cache dùng lại không bị đẩy trước mục cũ hơn; biến thể khoảng trắng dùng chung một mục.
- [x] Dấu kết hợp U+1DC4, U+20D0 sau chữ Latin bị bỏ; chữ không phải Latin giữ dấu.
- [x] Gõ "họp": "Họp …" xếp trước "Hop …" trong cùng mức khớp; mức khớp vẫn thắng.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Sửa search-state, use-search-data, search.ts và test | `search-state.ts`, `use-search-data.ts`, `search.ts` + test, `task-filters.test.ts` | Claude tự làm | 11 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T076): P1` | 11 test mới | xanh | xanh | xanh | xanh |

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

**Tóm tắt:** Ctrl+K báo "đang tải" khi còn refetch nền; cache LRU; xếp hạng ưu tiên khớp đúng dấu; bỏ dấu kết hợp ở mọi khối Unicode sau chữ Latin.

**Pull Request:** điền khi mở PR.
