# 05 · AI agents

## AGENTS.md

`AGENTS.md` ở gốc repo do `next dev` tự sinh và tự thêm lại (xem `node_modules/next/dist/server/lib/generate-agent-files.js`). Nội dung chính: bản Next.js này có thay đổi lớn, agent phải đọc tài liệu trong `node_modules/next/dist/docs/` trước khi viết code.

Đừng xoá khối này. Xoá đi thì lần chạy `next dev` sau sẽ thêm lại, tạo ra thay đổi chưa commit.

## Subagent của repo

Định nghĩa trong `.claude/agents/`. Claude Code tự chọn agent theo mô tả, hoặc gọi đích danh ("dùng api-builder để…").

| Agent | Việc | Sửa code? | Model |
|---|---|---|---|
| `feature-builder` | Trang, màn hình trong `modules/`, hàm thuần trong `services/` và `shared/utils/` (TDD) | Có | theo phiên |
| `api-builder` | API route + Prisma + Zod, truy vấn trong `modules/*/services/server/`, schema và migration, store phía client gọi API | Có | theo phiên |
| `google-integrator` | Auth.js, scope, mã hoá token, phần gọi Google Drive / Calendar / Gmail ở mọi module | Có | theo phiên |
| `layer-reviewer` | Review diff theo quy ước riêng của repo (ranh giới lớp, server-only, chế độ demo, docs đi kèm) | Không | sonnet |
| `verifier` | Chạy typecheck, lint, db:check, test và báo kết quả; chế độ "đủ" (mặc định) chạy thêm build, chế độ "nhanh" bỏ build | Không | haiku |

Ba agent viết code chia theo vùng file nên không giẫm lên nhau. File `services/server/` vừa truy vấn vừa gọi Google thì giao theo phần cần sửa. Review chung về TypeScript và bảo mật vẫn dùng agent toàn cục trên máy (`typescript-reviewer`, `security-reviewer`); `layer-reviewer` chỉ lo phần riêng của repo này.

Luồng thường dùng:

```
feature-builder / api-builder / google-integrator   viết code + test
        ↓
verifier                                            "nhanh" (4 lệnh) mỗi phần, "đủ" (thêm build) một lần cuối
        ↓
commit trên nhánh nhiệm vụ
        ↓
layer-reviewer + typescript-reviewer  (+ security-reviewer nếu đụng auth, token, API route)
        ↓
sửa hết phát hiện, review lại, merge vào develop
```

Sửa quy tắc trong `docs/04-architecture.md` thì rà lại các file trong `.claude/agents/` cho khớp: agent đọc tài liệu trước, nhưng danh sách kiểm tra trong `layer-reviewer.md` cũng ghi lại các luật.

Với việc có nhiều bước, dùng `/task` để chạy luồng này kèm nhánh riêng và file ghi nhận: xem [07-workflow.md](07-workflow.md).

## Khi giao việc cho agent

Cho agent đọc theo thứ tự:

1. [04-architecture.md](04-architecture.md): file nằm ở đâu, lớp nào được import lớp nào.
2. Tài liệu của bước đang làm (02 Google Cloud, 03 database, 06 API).
3. `node_modules/next/dist/docs/` cho API của Next.js.

Sau khi agent sửa code, chạy đủ năm lệnh kiểm tra:

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm run db:check
```

```powershell
npm test
```

```powershell
npm run build
```
