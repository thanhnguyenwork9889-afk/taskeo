# T095 · Giấy phép MIT, hướng dẫn tự host, chuẩn bị mở mã nguồn (dòng T56)

| | |
|---|---|
| Nhánh | `docs/T095-license-selfhost` |
| Tạo từ | `develop` @ `74d7adc` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T56** "Chọn giấy phép, viết hướng dẫn tự host, mở mã nguồn".

## 1. Docs – yêu cầu

**Mục tiêu:** Người khác dùng, sửa và tự dựng được Taskeo; repo có giấy phép và đường báo lỗ hổng rõ ràng.

**Phạm vi:**
- LICENSE (MIT, "Taskeo contributors") và `license` trong package.json.
- docs/09-self-host.md: demo, database, Google Cloud, biến môi trường, chạy local, production (Vercel đã kiểm, máy chủ Node chưa kiểm), giới hạn.
- SECURITY.md và mục Giấy phép + dòng tài liệu 09 ở README.
- Quét repo và lịch sử tìm secret trước khi mở.

**Ngoài phạm vi:**
- Đổi trạng thái repo sang public (đã public: trang Actions xem được không cần đăng nhập). Docker / VPS (dòng T50, T51). Kiểm thử thật trên máy chủ Node ngoài Vercel.

**Tiêu chí nghiệm thu:**
- [x] Có LICENSE MIT và `license` trong package.json.
- [x] Hướng dẫn đi từ clone tới chạy được, mỗi bước trỏ đúng tài liệu chi tiết.
- [x] Không có secret thật trong file đang theo dõi và trong lịch sử git (chỉ có giá trị giả trong test).
- [x] Mục máy chủ Node nêu rõ là chưa kiểm thử.

**Tài liệu bị ảnh hưởng:** 09 (mới), README

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ tài liệu và file giấy phép, không đổi code)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | LICENSE + hướng dẫn tự host + SECURITY | `LICENSE`, `SECURITY.md`, `docs/09-self-host.md`, `README.md`, `package.json` | Claude tự làm | không (tài liệu); kiểm bằng quét secret và đối chiếu tên biến / lệnh với code |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `docs(T095): P1` | không (tài liệu); kiểm bằng quét secret và đối chiếu tên biến / lệnh với code | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docs/09-self-host.md` | Đường chạy trên máy chủ Node ngoài Vercel (build, `AUTH_TRUST_HOST`, reverse proxy) chưa được kiểm thử | tự review |
| R2 | LOW | `LICENSE` | Chủ bản quyền ghi "Taskeo contributors", không ghi tên cá nhân | tự review |
| R3 | LOW | `SECURITY.md` | Đường báo lỗ hổng dựa vào GitHub private vulnerability reporting, phải bật ở Settings | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã ghi rõ trong tài liệu là chưa kiểm; Docker / VPS là dòng T50, T51 | cùng commit |
| R2 | chấp nhận: tránh đưa tên thật vào repo công khai; người dùng có thể đổi tên | cùng commit |
| R3 | việc của người dùng: Settings → Code security → Private vulnerability reporting | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Chọn giấy phép MIT, thêm LICENSE, SECURITY.md và hướng dẫn tự host (docs/09). Đã quét repo và lịch sử không có secret thật. Chưa kiểm thử đường chạy ngoài Vercel.

**Pull Request:** điền khi mở PR.
