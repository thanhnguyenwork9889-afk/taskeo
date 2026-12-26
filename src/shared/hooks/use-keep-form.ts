import { useState } from "react";

/** Form đã hiện thì giữ lại: danh sách thành rỗng không được gỡ form (mất tên đã gõ, lỗi, Hủy). */
export function useKeepForm(ready: boolean): boolean {
  const [shown, setShown] = useState(ready);
  if (ready && !shown) setShown(true);
  return shown || ready;
}
