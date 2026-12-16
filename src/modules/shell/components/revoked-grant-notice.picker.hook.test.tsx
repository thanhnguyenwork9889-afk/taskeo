import { useQuery } from "@tanstack/react-query";
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDrivePicker } from "@/modules/docs/hooks/use-drive-picker";
import { PICKER_TOKEN_PATH } from "@/modules/docs/services/attach-doc-api";
import { attachErrorMessage } from "@/modules/docs/services/attach-doc-state";
import { REVOKED_GRANT_MESSAGE } from "@/shared/constants/labels";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { deferred, errorResponse, fakePicker, jsonResponse, PICKER_TOKEN_BODY, resetFakePicker, stubRoutes } from "@/test/fake-picker";
import { renderSuspendedInShell } from "@/test/render";
import { RevokedGrantNotice } from "./revoked-grant-notice";

// Toast "quyền Google bị thu hồi" cho đường Picker (T060 · P8): token lấy qua query cache nên
// `RevokedGrantNotice` thấy lỗi 403 như mọi query khác, dùng chung tập "đã báo" (không toast đôi).

vi.mock("@/modules/docs/services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});

const NOT_CONNECTED_TEXT = "Taskeo chưa có quyền với Google Drive";

function PickerButton() {
  const picker = useDrivePicker({ errorMessage: attachErrorMessage });
  return (
    <div>
      <button onClick={() => picker.choose(async () => "ok", () => undefined)}>chọn</button>
      <button onClick={() => picker.cancel()}>hủy</button>
      <p>{picker.error ?? "không lỗi"}</p>
    </div>
  );
}

function BackgroundQuery() {
  useQuery({
    queryKey: ["drive-files", "nen"],
    queryFn: () => Promise.reject(Object.assign(new Error("x"), { status: 403, code: DRIVE_NOT_CONNECTED_CODE })),
    retry: false,
  });
  return null;
}

function Harness({ background = false }: { background?: boolean }) {
  return (
    <>
      <RevokedGrantNotice />
      {background ? <BackgroundQuery /> : null}
      <PickerButton />
    </>
  );
}

const CONNECTED = { isDemo: false, driveConnected: true, calendarConnected: false } as const;

beforeEach(() => {
  resetFakePicker();
  vi.stubGlobal("google", { picker: {} });
});

async function click(view: Awaited<ReturnType<typeof renderSuspendedInShell>>, name: string) {
  await act(async () => {
    view.getByText(name).click();
  });
}

describe("RevokedGrantNotice với đường Picker", () => {
  it("picker-token 403 khi đã kết nối → đúng một toast và vẫn có câu trong hộp thoại", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403, DRIVE_NOT_CONNECTED_CODE) });
    const view = await renderSuspendedInShell(<Harness />, CONNECTED);

    await click(view, "chọn");

    await waitFor(() => expect(view.getByText(new RegExp(NOT_CONNECTED_TEXT))).toBeTruthy());
    expect(view.notify).toHaveBeenCalledTimes(1);
    expect(view.notify).toHaveBeenCalledWith(REVOKED_GRANT_MESSAGE.drive);
  });

  it("query nền lỗi trước rồi Picker 403 → vẫn một toast", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403, DRIVE_NOT_CONNECTED_CODE) });
    const view = await renderSuspendedInShell(<Harness background />, CONNECTED);
    await waitFor(() => expect(view.notify).toHaveBeenCalledTimes(1));

    await click(view, "chọn");

    await waitFor(() => expect(view.getByText(new RegExp(NOT_CONNECTED_TEXT))).toBeTruthy());
    expect(view.notify).toHaveBeenCalledTimes(1);
  });

  it("viewer chưa kết nối → không toast, vẫn có câu trong hộp thoại", async () => {
    stubRoutes({ [PICKER_TOKEN_PATH]: () => errorResponse(403, DRIVE_NOT_CONNECTED_CODE) });
    const view = await renderSuspendedInShell(<Harness />, { isDemo: false, driveConnected: false });

    await click(view, "chọn");

    await waitFor(() => expect(view.getByText(new RegExp(NOT_CONNECTED_TEXT))).toBeTruthy());
    expect(view.notify).not.toHaveBeenCalled();
  });

  it("hủy lúc đang lấy token → không toast", async () => {
    const token = deferred<Response>();
    stubRoutes({ [PICKER_TOKEN_PATH]: () => token.promise });
    const view = await renderSuspendedInShell(<Harness />, CONNECTED);

    await click(view, "chọn");
    await click(view, "hủy");
    await act(async () => token.resolve(jsonResponse(PICKER_TOKEN_BODY)));

    expect(view.notify).not.toHaveBeenCalled();
    expect(fakePicker.onResult).toBeNull();
  });
});
