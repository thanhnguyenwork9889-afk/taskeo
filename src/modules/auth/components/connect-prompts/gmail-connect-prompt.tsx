"use client";

import { useFormStatus } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { Mail } from "lucide-react";
import { connectGoogleGmail } from "../../services/actions";
import { cx, primaryButton } from "@/shared/components/ui/styles";
import { currentLocation } from "@/shared/utils/google/google-status";

// Lời mời cấp quyền Gmail, cùng khuôn `CalendarConnectPrompt`: khác scope, khác server action.

const DEFAULT_TITLE = "Kết nối Gmail để xem số thư chưa đọc";
const DEFAULT_DESCRIPTION = "Zest Desk chỉ đọc số thư chưa đọc của hộp thư đến (gmail.labels), không đọc tiêu đề hay nội dung thư.";

/** Lời mời cấp quyền Gmail; submit `connectGoogleGmail` rồi quay lại đúng trang hiện tại. */
export function GmailConnectPrompt() {
  const pathname = usePathname();
  const redirectTo = currentLocation(pathname, useSearchParams().toString());
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
      <Mail className="mb-3 h-8 w-8 text-brand" aria-hidden />
      <p className="text-sm font-medium">{DEFAULT_TITLE}</p>
      <p className="mb-5 mt-2 max-w-sm text-sm leading-6 text-muted">{DEFAULT_DESCRIPTION}</p>
      <form action={connectGoogleGmail}>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <GmailConnectButton />
      </form>
    </div>
  );
}

function GmailConnectButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cx(primaryButton, "disabled:cursor-wait disabled:opacity-60")}>
      <Mail className="h-4 w-4" aria-hidden />
      {pending ? "Đang chuyển tới Google…" : "Kết nối Gmail"}
    </button>
  );
}
