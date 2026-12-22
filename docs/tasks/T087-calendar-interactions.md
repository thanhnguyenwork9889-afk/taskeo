# T087 · Lịch: mở sự kiện trên Google Calendar, +N bấm được, xem theo ngày (dòng T89)

| | |
|---|---|
| Nhánh | `feat/T087-calendar-interactions` |
| Tạo từ | `develop` @ `6672ac0` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T89** "Lịch: sửa nhãn giờ sự kiện kéo dài nhiều ngày; bấm sự kiện mở Google Calendar; "+N" bấm được; xem theo ngày".

## 1. Docs – yêu cầu

**Mục tiêu:** Chip sự kiện mở sự kiện trên Google Calendar; `+N` dẫn tới cách xem theo ngày; có cách xem theo ngày liệt kê mọi sự kiện. (Nhãn giờ sự kiện nhiều ngày đã xong ở T065.)

**Phạm vi:**
- `htmlLink` an toàn (`safeCalendarLink`) từ Google → `CalendarEvent` → API → client (guard) → `EventChip` (liên kết tab mới).
- `CalendarView` thêm `day`: cửa sổ một ngày, Trước / Sau ±1 ngày, tiêu đề, nhãn, khung chờ, `DayView`.
- `+N` ở `DayCell` là `<Link>` tới `?view=day&date=…`.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Sự kiện có `htmlLink` hợp lệ là liên kết `target=_blank rel="noopener noreferrer"`; không có thì không bấm được.
- [x] Chỉ nhận `https` + `www.google.com/calendar/…` hoặc `calendar.google.com`, không user:pass, không cổng; `javascript:`, `http:`, máy chủ lạ bị từ chối ở server và ở client.
- [x] `+N` dẫn tới cách xem theo ngày đúng ngày; cách xem theo ngày gọi API cửa sổ một ngày, liệt kê đủ sự kiện, Trước / Sau ±1 ngày, `aria-current` đúng.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04, 06

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng `src/app/api` (trường mới của phản hồi) và Google Calendar; không scope mới, không auth / token / DB)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | htmlLink + cách xem theo ngày + +N | `calendar-events.ts`, `calendar-window.ts`, `labels.ts`, `calendar-params.ts`, `calendar-events-api.ts`, `event-chip.tsx`, `day-cell.tsx`, `day-view.tsx`, `calendar-states.tsx`, `calendar-view.tsx`, hook + test + docs 04 / 06 | Claude tự làm | ~35 test mới, 5 sửa |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T087): P1` | ~35 test mới, 5 sửa | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `event-chip.tsx` | Chưa xem bằng mắt ở trình duyệt (kiểu dáng chip liên kết, cách xem theo ngày trên mobile) | tự review |
| R2 | LOW | `calendar-events-api.ts` | Một `htmlLink` xấu làm cả phản hồi bị từ chối thay vì chỉ bỏ link | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | ghi ở báo cáo: cần người dùng xem một lần | cùng commit |
| R2 | chấp nhận: server đã lọc nên chỉ xảy ra khi server lỗi; fail-closed | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Chip sự kiện mở Google Calendar (URL kiểm chặt), `+N` dẫn tới cách xem theo ngày mới liệt kê mọi sự kiện của ngày.

**Pull Request:** điền khi mở PR.
