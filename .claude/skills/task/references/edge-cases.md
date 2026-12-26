# /task — tình huống lạ ở bước merge

Chỉ đọc khi bước 7 không chạy thẳng. Nguyên tắc chung: không force, không xoá thứ không phải của nhiệm vụ này; không chắc thì dừng và hỏi.

## `develop` đang mở ở worktree khác

`git switch develop` bị từ chối. Tìm thư mục đang giữ nó:

```bash
W=$(git for-each-ref --format='%(worktreepath)' refs/heads/develop)
echo "$W"; [ -n "$W" ] && git -C "$W" status --porcelain
```

Ở các lệnh sau dùng **đường dẫn vừa in ra**, không dùng `$W`: mỗi lần gọi shell là một phiên mới, biến rỗng làm `git -C ""` chạy ngay tại thư mục hiện tại mà không báo lỗi, và hook cũng không đọc được biến.

- Lệnh `status` thoát 0 và không in gì → chạy merge và push tại đó bằng `git -C "<đường dẫn>" …`.
- Có thay đổi chưa commit → không đụng vào; hỏi người dùng.
- Lệnh lỗi (thư mục không truy cập được) không có nghĩa là sạch. Hỏi người dùng thư mục đó còn không. Không chạy `git worktree prune`: nó bỏ đăng ký mọi worktree đang không truy cập được, kể cả trên ổ chưa gắn.

## Push `develop` bị từ chối

- **non-fast-forward** (phiên khác vừa push): `git fetch origin`. Kiểm `git log --first-parent --oneline origin/develop..develop` chỉ có đúng merge commit vừa tạo, rồi bỏ nó bằng `git reset --keep origin/develop`, quay lại nhánh nhiệm vụ và làm lại bước 7 từ mục 1 (gộp `develop` mới, kiểm lại). Có commit khác → dừng, hỏi.
- **Luật của GitHub** (bắt buộc PR hoặc status check): không tìm cách vượt. Bỏ merge commit ở máy như trên, push nhánh nhiệm vụ (`git push -u origin <nhánh>`), đưa người dùng link `https://github.com/<owner/repo>/compare/develop...<nhánh>?expand=1`, nhắc kiểm dòng `base: develop` và chọn *Create a merge commit*. Merge xong thì cập nhật `develop` ở máy và xoá nhánh.

## Gộp `origin/develop` vào nhánh bị xung đột

`git diff --name-only --diff-filter=U`. Chỉ có `docs/tasks/README.md` → giữ dòng của cả hai bên. File khác → giải khi hiểu rõ ý của cả hai bên, rồi chạy bộ kiểm **đủ**; không chắc → `git merge --abort`, hỏi.

Trùng mã nhiệm vụ với phiên khác: bên chưa merge đổi sang mã mới (tên nhánh, tên file, README).

## Hỏng sau khi đã push `develop`

Sửa tiếp bằng commit mới trên một nhánh cùng mã rồi merge lại. Cần gỡ gấp → `git revert -m 1 <merge commit>` trên nhánh đó. Không reset `develop` đã push.

## Xoá nhánh không được

- `git branch -d` báo chưa merge: kiểm `git merge-base --is-ancestor <nhánh> origin/develop`. Không phải tổ tiên → còn commit chưa merge, xem lại; không dùng `-D` khi chưa hỏi.
- Nhánh đang mở ở một worktree riêng → hỏi trước khi `git worktree remove`. Báo "locked" → khoá có chủ ý, không tự mở.

## PR còn mở từ luồng cũ, hoặc người dùng muốn xem PR trước

PR vào `develop` do người dùng mở thì để người dùng merge. Muốn sửa thì sửa trên chính nhánh đó rồi push nhánh. PR lỡ merge vào `main` → báo ngay: production đã deploy mọi thứ có trong đó, kể cả migration. Người dùng chọn mở PR `main` → `develop` để đồng bộ lại, hoặc revert trên `main`; Claude không tự làm gì trên `main`.
