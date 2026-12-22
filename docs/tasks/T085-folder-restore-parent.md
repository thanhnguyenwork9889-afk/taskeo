# T085 · Đưa thư mục Drive khôi phục khỏi thùng rác về lại đúng thư mục cha (dòng T115)

| | |
|---|---|
| Nhánh | `fix/T085-folder-restore-parent` |
| Tạo từ | `develop` @ `acdeba3` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T115** "Đưa thư mục không gian / dự án đã khôi phục khỏi thùng rác về lại dưới gốc "Taskeo" khi thư mục cha còn trong thùng rác".

## 1. Docs – yêu cầu

**Mục tiêu:** Sau khi khôi phục thư mục không gian / dự án khỏi thùng rác, thư mục nằm lại dưới gốc "Taskeo" (hoặc thư mục không gian), không trôi ra "Drive của tôi".

**Phạm vi:**
- `ensureDriveFolderUsable` / `checkDriveFolderUsable` nhận `expectedParent` (`root` hoặc một thư mục); sau khi khôi phục kiểm `parents`, thiếu cha đúng thì `addParents` / `removeParents`.
- `ensureSpaceFolderId` truyền `root` (tìm / tạo gốc hiện hành), `ensureProjectFolderId` truyền thư mục không gian vừa bảo đảm.
- Log `step: "reparent"` khi đưa về lỗi.

**Ngoài phạm vi:**
- Tự kiểm bằng Google thật (cần người dùng đăng nhập Google; Claude không nhập mật khẩu). Hành vi dựa trên `files.update addParents/removeParents`, đã dùng sẵn ở `drive-folder-move.ts`.

**Tiêu chí nghiệm thu:**
- [x] Khôi phục ra gốc Drive của tôi → có đúng một lần `update` thứ hai với `addParents` = cha đúng, `removeParents` = các cha cũ.
- [x] Đã có cha đúng → không gọi thêm; không truyền `expectedParent` → hành vi cũ.
- [x] Thư mục không trong thùng rác → không đụng cha.
- [x] Lỗi lúc đưa về → `error` (nơi gọi fail-open, dùng id cũ), log đúng một dòng an toàn với `step: reparent`.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 02, 04

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng `src/core/google` (Drive) nhưng không scope mới, không token, không DB)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `expectedParent` + nối vào sync + docs | `drive-folder-trash.ts`, `drive-folder-sync.ts` + test, docs 02 / 04 | Claude tự làm | 8 test mới, sửa 3 test sync |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T085): P1` | 8 test mới, sửa 3 test sync | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `drive-folder-trash.ts` | Chưa kiểm bằng Google thật (cần đăng nhập Google của người dùng); logic dựa trên Drive API `addParents / removeParents` và phản hồi `parents` | tự review |
| R2 | LOW | `drive-folder-trash.ts` | Gốc "Taskeo" cũ vẫn nằm trong thùng rác sau khi có gốc mới (không xoá) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã có test với Drive giả cho mọi nhánh; cần người dùng kiểm tay một lần (K9 của T043) nếu muốn xác nhận | cùng commit |
| R2 | chấp nhận: không xoá dữ liệu của người dùng | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thư mục không gian / dự án khôi phục khỏi thùng rác được đưa về lại đúng cha (gốc Taskeo hoặc thư mục không gian); chưa kiểm bằng Google thật.

**Pull Request:** điền khi mở PR.
