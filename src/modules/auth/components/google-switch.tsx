"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays, HardDrive, Mail } from "lucide-react";
import { connectGoogleDrive, disconnectGoogleDrive } from "../services/actions";
import { Modal } from "@/shared/components/ui/modal";
import { control, cx, dangerButton, secondaryButton } from "@/shared/components/ui/styles";
import { currentLocation, googleDisconnectCopy, googleSwitchRow, type GoogleSwitchKind, type GoogleSwitchRow } from "@/shared/utils/google-status";

interface GoogleSwitchProps {
  driveConnected: boolean;
  calendarConnected: boolean;
  gmailConnected: boolean;
}

/** Icon theo quyền đang có; chỉ có Calendar thì dùng icon lịch cho khớp nhãn (giống thẻ "Lịch làm việc hôm nay"). */
const SWITCH_ICON: Record<GoogleSwitchKind, typeof HardDrive> = {
  drive: HardDrive,
  calendar: CalendarDays,
  both: HardDrive,
  gmail: Mail,
  "drive-gmail": HardDrive,
  "calendar-gmail": CalendarDays,
  all: HardDrive,
};

/**
 * Công tắc Google ở sidebar. Tắt → bật: submit `connectGoogleDrive` (xin quyền drive.file) — lời mời
 * Calendar nằm ở thẻ lịch, không chuyển vào đây. Bật → tắt: mở hộp xác nhận rồi submit
 * `disconnectGoogleDrive` (thu hồi **mọi** quyền Google), nên công tắc bật khi đã cấp Drive *hoặc* Calendar:
 * người chỉ bật Calendar cũng phải rút lại được ngay trong app. Cả hai quay lại trang hiện tại qua `redirectTo`.
 */
export function GoogleSwitch({ driveConnected, calendarConnected, gmailConnected }: GoogleSwitchProps) {
  const pathname = usePathname();
  const redirectTo = currentLocation(pathname, useSearchParams().toString());
  const [confirming, setConfirming] = useState(false);
  const row = googleSwitchRow({ driveConnected, calendarConnected, gmailConnected });

  if (!row.connected) {
    return (
      <form action={connectGoogleDrive}>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <ConnectSwitchButton row={row} />
      </form>
    );
  }

  return (
    <>
      <SwitchRow row={row} type="button" onClick={() => setConfirming(true)} />
      {confirming &&
        createPortal(
          // <aside> có translate-x nên phần tử fixed bên trong bị nhốt → đưa modal ra body.
          <DisconnectDialog kind={row.kind} redirectTo={redirectTo} onClose={() => setConfirming(false)} />,
          document.body,
        )}
    </>
  );
}

function ConnectSwitchButton({ row }: { row: GoogleSwitchRow }) {
  const { pending } = useFormStatus();
  return <SwitchRow row={row} type="submit" disabled={pending} statusLabel={pending ? "Đang chuyển tới Google…" : undefined} />;
}

interface SwitchRowProps {
  row: GoogleSwitchRow;
  type: "button" | "submit";
  disabled?: boolean;
  statusLabel?: string;
  onClick?: () => void;
}

/**
 * Một hàng bấm được (≥ 44px): icon + tên quyền + trạng thái, công tắc ở bên phải.
 * Tên truy cập lấy từ tên quyền, mô tả lấy từ chữ trạng thái → trình đọc màn hình nghe cả hai.
 */
function SwitchRow({ row, type, disabled, statusLabel, onClick }: SwitchRowProps) {
  const nameId = useId();
  const statusId = useId();
  const Icon = SWITCH_ICON[row.kind];
  const checked = row.connected;
  return (
    <button
      type={type}
      role="switch"
      aria-checked={checked}
      aria-labelledby={nameId}
      aria-describedby={statusId}
      disabled={disabled}
      onClick={onClick}
      className={cx(control, "flex w-full items-center gap-3 px-2 text-left hover:bg-canvas disabled:cursor-wait disabled:opacity-60")}
    >
      <Icon className={cx("h-4 w-4 shrink-0", checked ? "text-brand" : "text-[#737380]")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span id={nameId} className="block text-sm font-medium text-[#3F3F4A]">
          {row.name}
        </span>
        <span id={statusId} className="block text-xs text-[#737380]">{statusLabel ?? row.status}</span>
      </span>
      <span
        aria-hidden
        className={cx(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-brand" : "bg-[#D4D4DC]",
        )}
      >
        <span
          className={cx(
            "inline-block h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

/**
 * Form bọc cả Modal để mọi phần bên trong đọc được `useFormStatus`.
 * Khi action xong (thành công hay thất bại, kể cả redirect) → đóng hộp để thông báo `?drive=` không bị lớp phủ che.
 */
function DisconnectDialog({ kind, redirectTo, onClose }: { kind: GoogleSwitchKind; redirectTo: string; onClose: () => void }) {
  return (
    <form action={disconnectGoogleDrive}>
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <DisconnectModal kind={kind} onClose={onClose} />
    </form>
  );
}

function DisconnectModal({ kind, onClose }: { kind: GoogleSwitchKind; onClose: () => void }) {
  const { pending } = useFormStatus();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { title, granted } = googleDisconnectCopy(kind);
  useCloseWhenSettled(pending, onClose);

  return (
    <Modal title={title} onClose={onClose} initialFocusRef={cancelRef} dismissible={!pending}>
      <div className="space-y-3 text-sm text-[#55555F]">
        <p>
          Taskeo sẽ thu hồi <strong>mọi quyền Google</strong> đã cấp trên tài khoản này ({granted}), trên mọi thiết bị.
        </p>
        <p>Bạn vẫn đăng nhập Taskeo. Khi bật lại, bạn sẽ phải đồng ý lại với Google.</p>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button ref={cancelRef} type="button" onClick={onClose} disabled={pending} className={cx(secondaryButton, "disabled:opacity-60")}>
          Huỷ
        </button>
        <button type="submit" disabled={pending} className={cx(dangerButton, "disabled:cursor-wait disabled:opacity-60")}>
          {pending ? "Đang ngắt kết nối…" : "Ngắt kết nối"}
        </button>
      </div>
    </Modal>
  );
}

/** Gọi `onClose` khi `pending` chuyển true → false (action đã xong, bất kể kết quả). */
function useCloseWhenSettled(pending: boolean, onClose: () => void) {
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending) onClose();
    wasPending.current = pending;
  }, [pending, onClose]);
}
