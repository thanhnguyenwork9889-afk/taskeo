# T081 · Dọn các mục LOW của review T048, T053; sửa docs gọi nhầm "Neon main" (dòng T132)

| | |
|---|---|
| Nhánh | `fix/T081-csrf-lows` |
| Tạo từ | `develop` @ `ffbe0d2` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T132** "Dọn các mục LOW còn lại của review T048, T053; sửa docs còn gọi "Neon main"".

## 1. Docs – yêu cầu

**Mục tiêu:** Xử lý các LOW còn để sau của T048 và T053 và gọi đúng tên branch Neon production.

**Phạm vi:**
- T053: R8 tách test quét ra `src/proxy.routes.test.ts`; R9 matcher chỉ bỏ qua `/login` và `/login/…`; R10 `bodyUsed` ở ca 415 vắng Content-Type; RR3 chú thích `checkRequestOrigin`; RR4 chặn `export *` ở route chỉ đọc; RR6 test Host IPv6.
- T048: R8, R9, R18–R20, R27, R28 ở `SKILL.md`; R21, R25 ở `docs/07-workflow.md`; R14 dòng T046 ở README (R22 đã có hash).
- Docs 03 / 07 / 08: "Neon `main`" → "Neon `production`".

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] `proxy.test.ts` không còn khối quét route; `proxy.routes.test.ts` chạy xanh.
- [x] `/login-x`, `/loginfoo` khớp matcher; `/login`, `/login/x` không khớp.
- [x] Test Host IPv6 và test `export *` có mặt.
- [x] `SKILL.md` không có dấu đô-la liền chữ số.
- [x] Không còn "Neon `main`" trong docs 03 / 07 / 08 (ngoài `docs/tasks`).
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** 03, 07, 08

## 2. Kế hoạch từng phần

Cỡ: chuẩn (nhiều file nhỏ gồm docs, skill, proxy; không đổi hành vi ngoài matcher `/login`)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Sửa LOW T053 (proxy), LOW T048 (skill, docs), tên Neon | `proxy.ts`, `proxy.test.ts`, `proxy.routes.test.ts`, `request-guard.ts`, `api-response.test.ts`, `SKILL.md`, docs 03 / 07 / 08, README | Claude tự làm | test matcher, IPv6, `export *`, bodyUsed |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T081): P1` | test matcher, IPv6, `export *`, bodyUsed | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `proxy.ts` matcher | Lookahead mới `login(?:/|$)` cần Next chấp nhận cú pháp; `unstable_doesMiddlewareMatch` xác nhận | tự review |
| R2 | LOW | `SKILL.md` | Đoạn "Đường squash" tách khỏi danh sách số 2 có thể làm markdown đánh số lại | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã có test khớp / không khớp | cùng commit |
| R2 | mục 3 vẫn ghi số tường minh | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Các LOW còn lại của T048 và T053 đã xử lý; proxy chỉ bỏ qua `/login` đúng; docs gọi branch Neon production là `production`.

**Pull Request:** điền khi mở PR.
