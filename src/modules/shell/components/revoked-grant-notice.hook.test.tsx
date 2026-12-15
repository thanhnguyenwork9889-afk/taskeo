import { useMutation, useQuery } from "@tanstack/react-query";
import { act, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderSuspendedInShell } from "@/test/render";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { REVOKED_GRANT_MESSAGE } from "../services/revoked-grant";
import { RevokedGrantNotice } from "./revoked-grant-notice";

function grantError(code: string): Error {
  return Object.assign(new Error(code), { status: 403, code });
}

function FailingQuery({ id, code }: { id: string; code: string }) {
  useQuery({
    queryKey: ["revoked-test", id],
    queryFn: () => Promise.reject(grantError(code)),
    retry: false,
  });
  return null;
}

function FailingMutation({ code }: { code: string }) {
  const mutation = useMutation({ mutationFn: () => Promise.reject(grantError(code)) });
  return <button onClick={() => mutation.mutate()}>chạy</button>;
}

function Harness({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RevokedGrantNotice />
      {children}
    </>
  );
}

const CONNECTED = { isDemo: false, driveConnected: true, calendarConnected: true } as const;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

describe("RevokedGrantNotice", () => {
  it("hai query cùng lỗi drive chỉ báo một lần", async () => {
    const { notify } = await renderSuspendedInShell(
      <Harness>
        <FailingQuery id="a" code={DRIVE_NOT_CONNECTED_CODE} />
        <FailingQuery id="b" code={DRIVE_NOT_CONNECTED_CODE} />
      </Harness>,
      CONNECTED,
    );
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    await settle();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(REVOKED_GRANT_MESSAGE.drive);
  });

  it("drive rồi calendar báo hai lần, mỗi loại một câu", async () => {
    const { notify } = await renderSuspendedInShell(
      <Harness>
        <FailingQuery id="a" code={DRIVE_NOT_CONNECTED_CODE} />
        <FailingQuery id="b" code={CALENDAR_NOT_CONNECTED_CODE} />
      </Harness>,
      CONNECTED,
    );
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(2));
    expect(notify).toHaveBeenCalledWith(REVOKED_GRANT_MESSAGE.drive);
    expect(notify).toHaveBeenCalledWith(REVOKED_GRANT_MESSAGE.calendar);
  });

  it("chưa kết nối thì không báo", async () => {
    const { notify } = await renderSuspendedInShell(
      <Harness>
        <FailingQuery id="a" code={DRIVE_NOT_CONNECTED_CODE} />
        <FailingQuery id="b" code={CALENDAR_NOT_CONNECTED_CODE} />
      </Harness>,
      { isDemo: false, driveConnected: false, calendarConnected: false },
    );
    await settle();
    expect(notify).not.toHaveBeenCalled();
  });

  it("lỗi từ mutation không báo", async () => {
    const { notify, getByText } = await renderSuspendedInShell(
      <Harness>
        <FailingMutation code={DRIVE_NOT_CONNECTED_CODE} />
      </Harness>,
      CONNECTED,
    );
    await act(async () => {
      getByText("chạy").click();
    });
    await settle();
    expect(notify).not.toHaveBeenCalled();
  });

  it("thôi nghe cache sau khi unmount", async () => {
    const { notify, unmount, queryClient } = await renderSuspendedInShell(
      <Harness>
        <span />
      </Harness>,
      CONNECTED,
    );
    unmount();
    await act(async () => {
      await queryClient
        .fetchQuery({ queryKey: ["late"], queryFn: () => Promise.reject(grantError(DRIVE_NOT_CONNECTED_CODE)), retry: false })
        .catch(() => undefined);
    });
    expect(notify).not.toHaveBeenCalled();
  });
});
