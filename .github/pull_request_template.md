<!-- Dùng cho PR release (base: main) và đóng góp từ ngoài (base: develop; GitHub mặc định chọn main, nhớ đổi). Quy trình: docs/07-workflow.md, mục "Merge và release". Merge bằng "Create a merge commit". -->

## Mục tiêu

<!-- Một–hai câu: nhiệm vụ làm gì, vì sao. -->

- File nhiệm vụ: `docs/tasks/T___-____.md`
- Dòng sheet nhiệm vụ: T__ (hoặc: không có)

## Thay đổi chính

-

## Cách kiểm

- [ ] `npm run typecheck`, `npm run lint`, `npm run db:check`, `npm test`, `npm run build` xanh
- [ ] Test case chạy tay:

## Trước khi merge

- [ ] Đạt tiêu chí nghiệm thu trong file nhiệm vụ (cái chỉ kiểm được sau merge / trên production đã ghi rõ)
- [ ] Đã review (bước 4–6), hết mọi phát hiện (kể cả MEDIUM / LOW)
- [ ] Tự đọc tab *Files changed*: không còn code chết, `console.log`, TODO vô chủ
- [ ] Không có secret, token trong diff; biến bí mật không ra client
- [ ] API mới: gọi `getApiUserId()`, lọc theo `userId`, validate input bằng Zod
- [ ] Có migration: đã chạy `npm run db:migrate` lên Neon `dev`, không xoá / đổi tên cột cùng bản với code mới
- [ ] Docs 01 / 02 / 04 / 06 và `.env.example` cập nhật nếu đổi biến, route, scope
- [ ] Không phá chế độ demo; misconfigured vẫn chặn
