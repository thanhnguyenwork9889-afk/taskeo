#!/bin/sh
# Backup Postgres định kỳ (T100), chạy trong service `backup` của docker-compose.yml.
#   backup.sh            chạy mãi: backup ngay nếu chưa có bản nào trong 24 giờ, rồi mỗi ngày lúc BACKUP_HOUR (UTC)
#   backup.sh once       backup một lần rồi thoát (mã khác 0 khi lỗi)
#   backup.sh healthy    mã 0 nếu có bản backup trong 26 giờ gần nhất (dùng cho HEALTHCHECK)
# Kết nối lấy từ PGHOST / PGUSER / PGPASSWORD / PGDATABASE. Bản backup là `pg_dump -Fc` trong $BACKUP_DIR.
# BACKUP_REMOTE (vd. "offsite:taskeo") khác rỗng → chép thêm ra ngoài máy bằng rclone.
set -u

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_HOUR="${BACKUP_HOUR:-20}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
BACKUP_REMOTE="${BACKUP_REMOTE:-}"
RETRY_SECONDS=3600
# Bản dump chứa dữ liệu người dùng: chỉ chủ file đọc được.
umask 077

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

# Có file backup hoàn chỉnh mới hơn $1 phút không.
newer_than() { [ -n "$(find "$BACKUP_DIR" -maxdepth 1 -name 'taskeo-*.dump' -mmin "-$1" 2>/dev/null)" ]; }

# Ghi ra file tạm rồi đổi tên, nên không bao giờ có file .dump dở dang. Mỗi bước tự kiểm lỗi vì hàm được gọi
# trong `if` (khi đó `set -e` không có tác dụng).
run_backup() {
  file="$BACKUP_DIR/taskeo-$(date -u +%Y%m%dT%H%M%SZ).dump"
  if ! pg_dump --format=custom --no-owner --file="$file.tmp"; then
    log "LỖI: pg_dump thất bại"; rm -f "$file.tmp"; return 1
  fi
  # Đọc lại mục lục: bắt được file hỏng / rỗng trước khi coi là backup.
  if ! pg_restore --list "$file.tmp" >/dev/null; then
    log "LỖI: file dump không đọc lại được"; rm -f "$file.tmp"; return 1
  fi
  mv "$file.tmp" "$file" || return 1
  log "xong $(basename "$file") ($(wc -c <"$file") byte)"

  # Chỉ dọn sau khi đã có bản mới, nên hỏng liên tục cũng không xoá mất bản tốt cuối cùng.
  find "$BACKUP_DIR" -maxdepth 1 -name 'taskeo-*.dump' -mtime "+$BACKUP_KEEP_DAYS" -delete

  if [ -n "$BACKUP_REMOTE" ]; then
    if ! rclone copy "$file" "$BACKUP_REMOTE"; then
      log "LỖI: chép ra $BACKUP_REMOTE thất bại (bản ở máy vẫn còn)"; return 1
    fi
    log "đã chép ra $BACKUP_REMOTE"
  fi
}

case "${1:-loop}" in
  once) run_backup ;;
  healthy) newer_than 1560 ;;
  loop)
    if ! newer_than 1440; then run_backup || log "sẽ thử lại ở lượt sau"; fi
    while :; do
      now=$(date -u +%s)
      next=$((now - now % 86400 + BACKUP_HOUR * 3600))
      [ "$next" -gt "$now" ] || next=$((next + 86400))
      sleep $((next - now))
      until run_backup; do
        log "thử lại sau $RETRY_SECONDS giây"; sleep "$RETRY_SECONDS"
      done
    done
    ;;
  *) echo "Dùng: backup.sh [loop|once|healthy]" >&2; exit 2 ;;
esac
