import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { DUPLICATE_STATUS, type WorkspaceActionFailure } from "../store/workspace-context";

/** Nơi hộp thoại hiện lỗi của một thao tác ghi: ô Tên, dòng lỗi chung của form, hoặc không hiện. */
type ActionErrorPlacement = "name" | "form" | null;

/** Lỗi nào hộp thoại hiện tại chỗ. */
export function actionErrorPlacement(failure: Pick<WorkspaceActionFailure, "status" | "code">): ActionErrorPlacement {
  if (failure.status === DUPLICATE_STATUS) return "name";
  if (failure.status === undefined) return "form";
  if (failure.status === 0 && failure.code === API_TIMEOUT_CODE) return "form";
  return null;
}
