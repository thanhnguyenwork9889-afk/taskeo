# T067 · Diễn tập đổi TOKEN_ENCRYPTION_KEY trên Neon dev

| | |
|---|---|
| Nhánh | `chore/T067-token-key-rotation-drill` |
| Tạo từ | `develop` @ `4271a80` |
| Trạng thái | 4-review |
| Ngày tạo | 2026-12-20 |

Nguồn: sheet nhiệm vụ, dòng **T122** "Diễn tập đổi TOKEN_ENCRYPTION_KEY trên Neon dev".

## 1. Docs – yêu cầu

**Mục tiêu:** Chạy thật quy trình đổi khoá ở `docs/08-deploy.md` mục 8 (biến thể Dev) trên Neon `dev`, để biết quy trình và `scripts/rotate-token-key.mjs` đúng trước khi có lúc phải làm trên production. Đóng tiêu chí "kiểm tay trên dev" còn treo của T047. Người dùng muốn biết việc này có lâu không.

**Phạm vi:**
- Đổi `TOKEN_ENCRYPTION_KEY` trong `.env.local`, mã hoá lại token trên Neon `dev`, bỏ `TOKEN_ENCRYPTION_KEY_PREVIOUS`.
- Sửa mọi chỗ tài liệu / script lệch so với lúc chạy thật. Chạy thật lộ lỗi: script chọn cột `id` không có trong bảng `Account` (khoá chính `provider` + `providerAccountId`) nên chưa từng chạy được → sửa trong task này.

**Ngoài phạm vi:**
- Đổi khoá production.
- Siết mã hoá (base64, AAD, `hostaddr`, chia lô): dòng sheet T123.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] Host của `DATABASE_URL` được người dùng xác nhận là branch `dev` trên Neon trước khi ghi.
- [ ] Khoá cũ và khoá mới đã được người dùng cất ở trình quản lý mật khẩu; không khoá nào xuất hiện trong chat, log hay git.
- [ ] Dry-run đầu: số giá trị khoá cũ > 0, "không giải mã được" được ghi lại.
- [ ] `--apply --expect-host=…` chạy xong; dry-run sau đó còn 0 giá trị khoá cũ, thoát mã 0 (hoặc giải thích được từng giá trị còn lại).
- [ ] Sau khi bỏ `TOKEN_ENCRYPTION_KEY_PREVIOUS` và khởi động lại dev server: Drive và Calendar chạy, không phải kết nối Google lại.
- [ ] File nhiệm vụ ghi thời gian chạy thật và mọi chỗ lệch.
- [ ] 4 lệnh (typecheck, lint, test, build) xanh.

**Tài liệu bị ảnh hưởng:** 08 deploy (nếu chạy thật lộ chỗ lệch) · không tài liệu nào khác

## 2. Kế hoạch từng phần

Diễn tập vận hành; code chạy của app không đổi (chỉ script đổi khoá và logic của nó, sửa lỗi phát hiện ở P4). Thời gian dự kiến 30–45 phút, trong đó người dùng thao tác khoảng 15–20 phút.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P0 | Tắt mọi `next dev` (kể cả ở worktree khác); cửa sổ shell không còn sẵn `TOKEN_ENCRYPTION_KEY`, `TOKEN_ENCRYPTION_KEY_PREVIOUS`, `DATABASE_URL` (biến có sẵn đè lên file env); bảng Account trên dev có ít nhất một tài khoản Google đã kết nối | — | Claude (kết nối Google: người dùng) | Không |
| P1 | Xác nhận host `<host dev>` là branch `dev` trên Neon | — | người dùng | Không |
| P2 | Sinh khoá mới vào clipboard (docs 08 mục 8 bước 1), cất vào trình quản lý mật khẩu; mục khoá cũ đổi tên "· cũ" và đối chiếu vài ký tự cuối | — | người dùng | Không |
| P3 | Thêm `TOKEN_ENCRYPTION_KEY_PREVIOUS` = khoá cũ, sửa `TOKEN_ENCRYPTION_KEY` = khoá mới; khởi động lại dev server; thử Drive / Calendar | `.env.local` | người dùng sửa; Claude chỉ kiểm tên biến và độ dài 32 byte | Không |
| P4 | Dry-run `node --env-file=.env.local scripts/rotate-token-key.mjs`: "khoá cũ" > 0; "khoá cũ" = 0 mà "không giải mã được" > 0 → dừng (dán nhầm khoá) | — | Claude | Không |
| P5 | `--apply --expect-host=<host>`, rồi dry-run lại: 0 khoá cũ, thoát mã 0 | — | Claude | Không |
| P6 | Xoá `TOKEN_ENCRYPTION_KEY_PREVIOUS`, khởi động lại dev server, thử Drive / Calendar | `.env.local` | người dùng | Không |
| P7 | Ghi thời gian chạy thật; sửa docs 08 mục 8 (biến thể Dev thiếu bước khởi động lại dev server; chưa cảnh báo biến sẵn trong shell đè file env; câu "redeploy" trên dev; kiểm PrismaClient có đòi `DIRECT_URL` không) | `docs/08-deploy.md` | tự làm | Không |

Rủi ro / phụ thuộc:
- Dev server cũ còn chạy sẽ ghi token bằng khoá cũ, hoặc không đọc được token đã mã hoá lại.
- Chỉ dùng `--env-file=.env.local`, không dùng file env production.
- Giữ khoá cũ trong trình quản lý mật khẩu: khôi phục điểm PITR / branch Neon `dev` trước P5 cần nó. Muốn quay lui sau P5: đặt lại khoá cũ vào `TOKEN_ENCRYPTION_KEY`, khoá mới vào `TOKEN_ENCRYPTION_KEY_PREVIOUS`, chạy lại script.
- Không in khoá hay chuỗi kết nối; Claude không mở `.env.local`.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-20, giao Claude làm cả các bước của người dùng) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P0–P3, P5, P6 | — (vận hành) | — | — | — | — | — |
| P4 (sửa script) | `a46a946` | 2 test đối chiếu `Prisma.dmmf` (đỏ trước khi sửa) | | | | |

Kết quả chạy thật (2026-12-20, Claude làm thay người dùng):
- Host `<host dev>` khớp compute của branch `dev` trên Neon console.
- Khoá cũ / mới lưu ở `.env.keys-backup.local` (gitignore) để người dùng chép vào trình quản lý mật khẩu.
- Trước đổi khoá (script chỉ đọc, gọi Google trực tiếp): 2 tài khoản, giải mã + refresh được; Drive 200, 200; Calendar 403, 200.
- Dry-run đầu lỗi `PrismaClientValidationError` (lỗi cột `id`). Sau khi sửa: khoá cũ 6, không giải mã được 0, thoát mã 2.
- `--apply`: ghi 2 dòng, thoát 0; dry-run lại: khoá mới 6, khoá cũ 0.
- Bỏ `TOKEN_ENCRYPTION_KEY_PREVIOUS`, gọi lại Google chỉ bằng khoá mới: kết quả giống hệt trước.
- Thời gian phần vận hành, kể cả sửa script: chưa tới 15 phút.
- `DIRECT_URL` để trống script vẫn chạy.

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / sai: bằng chứng / bỏ theo người dùng (ngày): lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Pull Request:** <link PR vào develop> · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T<xx> sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo) · hoặc: không có dòng

**Còn việc dở:** không (luật `.claude/rules/no-deferred-work.md`; việc người dùng cho bỏ ghi "bỏ theo người dùng (ngày): lý do").
