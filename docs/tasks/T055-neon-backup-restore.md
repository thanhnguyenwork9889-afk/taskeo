# T055 · Backup DB (Neon PITR) và thử khôi phục

| | |
|---|---|
| Nhánh | `docs/T055-neon-backup-restore` |
| Tạo từ | `develop` @ `6cd734c` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T69** "Backup DB (Neon PITR) và thử khôi phục ít nhất 1 lần".

## 1. Docs – yêu cầu

**Mục tiêu:** có quy trình viết sẵn để khôi phục Neon `main` về một thời điểm trước sự cố, đã được người dùng chạy thử ít nhất một lần, và biết rõ khoảng thời gian PITR của gói đang dùng. "Backup chưa thử khôi phục = chưa có backup."

**Phạm vi:**
- Thêm mục "Backup và khôi phục" vào `docs/08-deploy.md`: cửa sổ PITR của gói hiện tại, cách khôi phục ra branch mới (không ghi đè `main`), cách đối chiếu dữ liệu, cách chuyển production sang branch đã khôi phục (đổi `DATABASE_URL` / `DIRECT_URL` trên Vercel, redeploy), việc dọn branch thử.
- Lưu ý đặc thù của Taskeo: token Google trong DB mã hoá bằng `TOKEN_ENCRYPTION_KEY` (khôi phục branch cũ cần khoá tại thời điểm đó, xem 08 mục 8); migration không tự lùi theo rollback code (03).
- Bản thử khôi phục thật do người dùng chạy trên Neon console; ghi kết quả (ngày, điểm thời gian, thời gian làm, vấn đề gặp) vào mục 7.
- Cập nhật tab Release của sheet nếu cần (hàng 10, 30, 35 trỏ T69).

**Ngoài phạm vi:**
- Đổi gói Neon, backup ra ngoài Neon (pg_dump định kỳ), tự động hoá bằng script.
- Cảnh báo chi phí (T70), error monitoring (T65).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `docs/08-deploy.md` có mục backup/khôi phục, ghi đúng cửa sổ PITR của gói người dùng đang dùng (đối chiếu trên Neon console, không đoán)
- [x] Các bước khôi phục chỉ tạo branch mới, không ghi đè branch `main` của Neon
- [x] Người dùng đã khôi phục thử ra một branch mới, đối chiếu số dòng một bảng với `main`, rồi xoá branch thử (kết quả ghi ở mục 7)
- [x] Mục nêu rõ phụ thuộc vào `TOKEN_ENCRYPTION_KEY` cũ và việc migration không tự lùi
- [x] `docs/README` / liên kết giữa 03 và 08 không gãy

**Tài liệu bị ảnh hưởng:** 08 (mục mới), 03 (liên kết tới mục mới, câu về migration không tự lùi). Không đổi code, không cần 4 lệnh ngoài kiểm lint/build không đổi.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Người dùng đọc cửa sổ PITR của gói trên Neon console (Settings → Storage / Backup & Restore) và báo lại | không | người dùng | không |
| P2 | Viết mục "Backup và khôi phục" trong 08 từ số liệu P1 | `docs/08-deploy.md` | tự làm | không |
| P3 | Liên kết từ 03 sang mục mới | `docs/03-database.md` | tự làm | không |
| P4 | Người dùng chạy thử khôi phục theo mục vừa viết, ghi kết quả | mục 7 file này | người dùng | không |

Rủi ro / phụ thuộc:
- Phụ thuộc T63 (hai môi trường, đã xong). Gói Neon Free có cửa sổ lịch sử ngắn; số liệu thật phải lấy từ console ở P1.
- Thử khôi phục tạo branch tốn dung lượng; xoá ngay sau khi thử.
- Thử trên `main` chứa dữ liệu thật: chỉ đọc branch khôi phục, tuyệt đối không "Restore" đè lên `main`.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-15)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | — (người dùng gửi ảnh chụp Neon: gói Free, lịch sử 6 giờ) | không | — | — | — | — |
| P2 | `11286e3` | không (docs) | ✅ | ✅ | ✅ 5103 | ✅ |
| P3 | `11286e3` | không (docs) | ✅ | ✅ | ✅ | ✅ |
| P4 | chờ người dùng chạy thử khôi phục | | | | | |

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (diff chỉ có `.md`: bỏ `typescript-reviewer`, `security-reviewer`).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | docs/tasks/README.md | Dòng T055 nằm ngoài bảng (cuối file) | layer |
| R2 | MEDIUM | file nhiệm vụ | Trỏ "mục 7" nhưng file chưa có mục 3–7 | layer |
| R3 | MEDIUM | 08 mục 9 | Trỏ `docs/incidents/` chưa tồn tại | layer |
| R4 | MEDIUM | 08 mục 9 | Hàng Restore chưa cảnh báo ghi đè `production` | layer |
| R5 | LOW | 08 mục 9 | Bước 4 sự cố gộp hai lựa chọn, thiếu cảnh báo migration áp lại | layer |
| R6 | LOW | 08 mục 9 | Tên thao tác "Pause Production" chưa kiểm | layer |
| R7 | LOW | 08 | "Neon `main`" = branch `production` chỉ giải thích ở mục 9 | layer |
| R8 | LOW | 08 mục 9 | Nguồn số liệu gói Free chưa ghi rõ | layer |

Không có CRITICAL / HIGH. SQL, anchor, tên bảng/cột, secret: đã đối chiếu, không lỗi.

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: chuyển dòng lên dưới T054 | `177a245`, `0d9b49e` |
| R2 | đã sửa: thêm mục 3–7 vào file | `177a245`, `0d9b49e` |
| R3 | đã sửa: nói rõ tạo thư mục khi cần | `177a245`, `0d9b49e` |
| R4 | đã sửa: cảnh báo in đậm | `177a245`, `0d9b49e` |
| R5 | đã sửa: tách 4a / 4b, nhắc đọc SQL migration | `177a245`, `0d9b49e` |
| R6 | đã sửa: mô tả chung | `177a245`, `0d9b49e` |
| R7 | đã sửa: câu giải thích ở đầu 08 | `177a245`, `0d9b49e` |
| R8 | đã sửa: ghi nguồn là ảnh chụp console | `177a245`, `0d9b49e` |

## 6. Review lại

Vòng 1 (`layer-reviewer`, diff `11286e3..HEAD`): R1–R8 đã sửa đúng, không còn CRITICAL / HIGH. Còn MEDIUM (cột Commit ghi "fix commit": đã điền hash), LOW (giải thích "Neon main" lặp ở đầu 08 và mục 9: giữ, chấp nhận). 4 lệnh chưa chạy lại sau bước 5 vì chỉ đổi `.md`; kết quả ở mục 3 là của P2–P3.

## 7. Final

**Kết quả thử khôi phục (P4), 2026-12-15:** người dùng tạo branch `restore-test` từ `production` (thời điểm chọn: người dùng chưa báo). Claude đối chiếu qua SQL Editor của Neon (chỉ `SELECT`), cùng câu đếm ở 08 mục 9, lúc 12:14–12:15 UTC:

| Branch | Space | Project | Task | TaskFile | Activity | Account | token không có `v1:` |
|---|---|---|---|---|---|---|---|
| `restore-test` | 1 | 0 | 0 | 0 | 0 | 3 | 0 |
| `production` | 1 | 0 | 0 | 0 | 0 | 3 | 0 |

- Hai branch khớp, token đều là bản mã hoá. **Hạn chế:** `production` hiện gần như chưa có dữ liệu (chỉ Space và Account), nên phép so không chứng minh khôi phục đúng với dữ liệu nhiều bảng; lần thử sau (khi có dữ liệu thật) nên chọn thời điểm trước một thay đổi đã biết và kiểm đúng thay đổi đó.
- Thời gian làm, nhãn nút lệch tài liệu: người dùng chưa báo; Claude không quan sát việc tạo branch.
- Branch `restore-test` lúc kiểm vẫn còn (Active, hạn còn 23 giờ); sau đó Claude xoá theo yêu cầu của người dùng (hộp xác nhận ghi đúng `restore-test`), danh sách Neon còn `production` và `dev`.
- Đã thêm vào 08 mục 9: Neon tự đặt hạn cho branch thử.

**Tóm tắt:** thêm mục 9 "Backup và khôi phục database" vào `docs/08-deploy.md`: số liệu gói Free (lịch sử 6 giờ, snapshot tay có, lịch tự động cần nâng gói), bảng ba cách (Preview data, Create branch từ quá khứ, Restore ghi đè) với cảnh báo không bấm Restore trên `production`, quy trình thử khôi phục không đụng production, quy trình khi có sự cố thật (4a lấy lại một phần, 4b chuyển production sang branch mới), lưu ý `TOKEN_ENCRYPTION_KEY` cũ, migration không tự lùi và Drive/Calendar không lùi theo DB. Đã thử một lần trên Neon: tạo branch `restore-test`, đối chiếu số dòng với `production` (khớp), xoá branch.

**Tiêu chí nghiệm thu:** cả 5 mục ở mục 1 đạt. Hạn chế: `production` gần như trống nên phép so yếu; người dùng chưa báo thời điểm đã chọn và nhãn nút (nhãn "Past data" ở mục 9 chưa được xác nhận).

**Tài liệu đã cập nhật:** 08 (mục 9 mới, ghi chú "Neon `main`" = branch `production`), 03 (liên kết sang 08 mục 9).

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T69 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- Lần thử khôi phục sau khi `production` có dữ liệu thật: chọn thời điểm trước một thay đổi đã biết và kiểm đúng thay đổi đó; xác nhận nhãn nút "Create branch → Past data" trên giao diện Neon.
- Các chỗ khác trong 03 / 08 vẫn viết "Neon `main`" cho branch `production` (đã có ghi chú giải thích ở đầu 08).
- Gói Free chỉ giữ lịch sử 6 giờ: cân nhắc nâng gói hoặc snapshot tay trước release / migration phá dữ liệu.
