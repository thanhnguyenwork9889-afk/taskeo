<!-- Quy trình: docs/07-workflow.md, mục "Pull Request". Base: develop (release: main). Merge bằng "Create a merge commit". -->

## Mục tiêu

<!-- Một–hai câu: nhiệm vụ làm gì, vì sao. -->

- File nhiệm vụ: `docs/tasks/T___-____.md`
- Dòng sheet nhiệm vụ: T__ (hoặc: không có)

## Thay đổi chính

-

## Cách kiểm

- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` xanh (kết quả ở mục 3 / 7 file nhiệm vụ)
- [ ] Test case chạy tay:
- Preview: <!-- link Vercel gắn vào PR; chưa dựng Preview thì ghi "kiểm ở máy" -->

## Trước khi merge

- [ ] Đạt tiêu chí nghiệm thu trong file nhiệm vụ (cái chỉ kiểm được trên Preview / sau merge đã ghi rõ)
- [ ] Đã review (bước 4–6), hết CRITICAL / HIGH
- [ ] Tự đọc tab *Files changed*: không còn code chết, `console.log`, TODO vô chủ
- [ ] Không có secret, token trong diff; biến bí mật không ra client
- [ ] API mới: gọi `auth()`, lọc theo `userId`, validate input bằng Zod
- [ ] Có migration: đã chạy `npm run db:migrate` lên Neon `dev`, không xoá / đổi tên cột cùng bản với code mới
- [ ] Docs 01 / 02 / 04 / 06 và `.env.example` cập nhật nếu đổi biến, route, scope
- [ ] Không phá chế độ demo; misconfigured vẫn chặn
