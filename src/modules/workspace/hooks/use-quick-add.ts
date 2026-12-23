"use client";

import { useState } from "react";
import { actionErrorPlacement } from "../services/action-error";
import { WORKSPACE_ACTION_MESSAGE, type WorkspaceActionResult } from "../store/workspace-context";

/**
 * State của các ô "Thêm nhanh" công việc; mỗi ô một `key`, giữ ở component cha nên chữ và dòng lỗi
 * còn nguyên khi ô bị gỡ tạm (thu gọn nhóm). Mỗi lúc chỉ gửi một lần. Chỉ xoá ô khi tạo thành công.
 * Lỗi mà hộp thoại hiện tại chỗ (`actionErrorPlacement`, gồm ghi quá hạn) ở lại dưới ô tới khi người
 * dùng sửa ô hoặc gửi lại, để Enter lần nữa không tạo trùng mà không hay biết (T066).
 */
export function useQuickAdd<K extends string>() {
  const [drafts, setDrafts] = useState<Partial<Record<K, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const [adding, setAdding] = useState<K | null>(null);

  const setDraft = (key: K, value: string) => setDrafts((current) => ({ ...current, [key]: value }));
  const setError = (key: K, message: string) => setErrors((current) => ({ ...current, [key]: message }));

  const edit = (key: K, value: string) => {
    setDraft(key, value);
    setError(key, "");
  };

  /** `create` nhận tiêu đề đã cắt khoảng trắng; tiêu đề trống thì báo dưới ô, không gọi. Trả `true` khi đã tạo xong. */
  const submit = async (key: K, create: (title: string) => Promise<WorkspaceActionResult<unknown>>): Promise<boolean> => {
    const title = drafts[key]?.trim();
    if (adding !== null) return false;
    if (!title) {
      setError(key, WORKSPACE_ACTION_MESSAGE.emptyName);
      return false;
    }
    setAdding(key);
    setError(key, "");
    const result = await create(title);
    setAdding(null);
    if (result.ok) setDraft(key, "");
    else if (actionErrorPlacement(result)) setError(key, result.message);
    return result.ok;
  };

  return {
    adding,
    draft: (key: K) => drafts[key] ?? "",
    error: (key: K) => errors[key] ?? "",
    edit,
    submit,
  };
}
