# Chính sách bảo mật

## Báo lỗ hổng

Nếu bạn thấy lỗ hổng bảo mật trong Taskeo, **đừng mở issue công khai**. Dùng *Security → Report a vulnerability* (GitHub private vulnerability reporting) ở trang repo, mô tả cách tái hiện và phiên bản / commit bị ảnh hưởng.

## Phạm vi quan tâm

Lộ token Google hoặc khoá mã hoá, vượt quyền giữa các người dùng (đọc / ghi dữ liệu của người khác), bỏ qua đăng nhập, CSRF, và các lỗi tương tự. Cách app bảo vệ token và dữ liệu: [docs/02-google-cloud.md](docs/02-google-cloud.md) (mục Bảo mật token) và [docs/03-database.md](docs/03-database.md).

## Khi tự host

Bạn tự chịu trách nhiệm cho khoá `TOKEN_ENCRYPTION_KEY`, `AUTH_SECRET`, chuỗi kết nối database và OAuth client của bạn: không commit chúng (đã có trong `.gitignore`), xoay khoá theo [docs/08-deploy.md](docs/08-deploy.md) mục 8 khi nghi ngờ bị lộ.
