import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { UIContext, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { REVOKED_GRANT_MESSAGE } from "@/shared/constants/labels";
import { renderSuspendedInShell } from "@/test/render";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/dates/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/google/drive-files";
import { RevokedGrantNotice } from "../../components/revoked-grant-notice";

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

async function waitForError(queryClient: QueryClient, key: readonly unknown[]) {
  await waitFor(() => expect(queryClient.getQueryState(key)?.status).toBe("error"));
}

describe("RevokedGrantNotice", () => {
  it("hai query cùng lỗi drive chỉ báo một lần", async () => {
    const { notify, queryClient } = await renderSuspendedInShell(
      <Harness>
        <FailingQuery id="a" code={DRIVE_NOT_CONNECTED_CODE} />
        <FailingQuery id="b" code={DRIVE_NOT_CONNECTED_CODE} />
      </Harness>,
      CONNECTED,
    );
    await waitForError(queryClient, ["revoked-test", "b"]);
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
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
    const { notify, queryClient } = await renderSuspendedInShell(
      <Harness>
        <FailingQuery id="a" code={DRIVE_NOT_CONNECTED_CODE} />
        <FailingQuery id="b" code={CALENDAR_NOT_CONNECTED_CODE} />
      </Harness>,
      { isDemo: false, driveConnected: false, calendarConnected: false },
    );
    await waitForError(queryClient, ["revoked-test", "a"]);
    await waitForError(queryClient, ["revoked-test", "b"]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("lỗi từ mutation không báo", async () => {
    const { notify, getByText, queryClient } = await renderSuspendedInShell(
      <Harness>
        <FailingMutation code={DRIVE_NOT_CONNECTED_CODE} />
      </Harness>,
      CONNECTED,
    );
    await act(async () => {
      getByText("chạy").click();
    });
    await waitFor(() => expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe("error"));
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

  describe("kết nối đổi trong phiên", () => {
    const VIEWER_ON: ViewerInfo = {
      name: "Thanh",
      email: "thanh@example.com",
      image: null,
      isDemo: false,
      driveConnected: true,
      calendarConnected: true,
      calendarEventsConnected: false,
      gmailConnected: false,
    };
    const VIEWER_OFF: ViewerInfo = { ...VIEWER_ON, driveConnected: false, calendarConnected: false };

    async function mountSwitchable() {
      const notify = vi.fn();
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const promises = { on: Promise.resolve(VIEWER_ON), off: Promise.resolve(VIEWER_OFF) };
      const tree = (viewerPromise: Promise<ViewerInfo | null>) => (
        <QueryClientProvider client={queryClient}>
          <UIContext.Provider
            value={{
              viewerPromise,
              now: new Date("2026-12-01T09:00:00.000Z"),
              today: "2026-12-01",
              query: "",
              setQuery: vi.fn(),
              notify,
              openCreate: vi.fn(),
              openSearch: vi.fn(),
            }}
          >
            <Suspense fallback={null}>
              <RevokedGrantNotice />
            </Suspense>
          </UIContext.Provider>
        </QueryClientProvider>
      );
      let view!: ReturnType<typeof render>;
      await act(async () => {
        view = render(tree(promises.on));
      });
      const switchTo = (kind: "on" | "off") =>
        act(async () => {
          view.rerender(tree(promises[kind]));
        });
      const fail = async (key: string) => {
        await act(async () => {
          await queryClient
            .fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(grantError(DRIVE_NOT_CONNECTED_CODE)) })
            .catch(() => undefined);
        });
        await waitForError(queryClient, [key]);
      };
      return { notify, switchTo, fail, queryClient };
    }

    it("kết nối → thu hồi → ngắt → kết nối lại → thu hồi lần hai thì toast lần hai", async () => {
      const { notify, switchTo, fail } = await mountSwitchable();
      await fail("first");
      expect(notify).toHaveBeenCalledTimes(1);
      await switchTo("off");
      await switchTo("on");
      await fail("second");
      expect(notify).toHaveBeenCalledTimes(2);
      expect(notify).toHaveBeenLastCalledWith(REVOKED_GRANT_MESSAGE.drive);
    });

    it("chỉ subscribe cache một lần qua nhiều lần viewer đổi, lỗi 403 sau đó vẫn ra đúng một toast", async () => {
      const { notify, switchTo, fail, queryClient } = await mountSwitchable();
      const subscribe = vi.spyOn(queryClient.getQueryCache(), "subscribe");
      // Spy đặt sau mount: các lần đổi viewer sau đó không được đăng ký lại.
      await switchTo("off");
      await switchTo("on");
      await switchTo("off");
      await switchTo("on");
      expect(subscribe).not.toHaveBeenCalled();
      await fail("after-switch");
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(REVOKED_GRANT_MESSAGE.drive);
    });

    it("kết nối suốt phiên, thu hồi hai lần thì chỉ một toast", async () => {
      const { notify, fail } = await mountSwitchable();
      await fail("first");
      await fail("second");
      expect(notify).toHaveBeenCalledTimes(1);
    });
  });
});
