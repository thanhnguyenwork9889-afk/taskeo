import * as Sentry from "@sentry/nextjs";
import { afterEach, describe, expect, it } from "vitest";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";

/**
 * Chạy SDK thật (T097): source map chỉ dùng được khi `debug_meta` do SDK gắn (từ debug id mà bản build nhúng) còn
 * lại sau `beforeSend`. Kiểm cả thứ tự của SDK (gắn `debug_meta` trước `beforeSend`) lẫn bộ lọc.
 */
const DEBUG_ID = "11111111-2222-4333-8444-555555555555";
const globals = globalThis as { _debugIds?: Record<string, string> };

afterEach(async () => {
  delete globals._debugIds;
  await Sentry.close(1000);
});

describe("debug id của source map đi tới Sentry", () => {
  it("sự kiện gửi đi có debug_meta cho file của frame, và vẫn không có message", async () => {
    // Bản build đăng ký `stack tại nơi nạp file → debug id`; ở đây file này đóng vai file đã build.
    globals._debugIds = { [new Error().stack as string]: DEBUG_ID };
    const sent: string[] = [];
    Sentry.init({
      dsn: "https://abc@o1.ingest.sentry.io/2",
      defaultIntegrations: false,
      beforeSend: filterSentryEvent,
      transport: () => ({
        send: async (envelope: unknown) => {
          sent.push(JSON.stringify(envelope));
          return {};
        },
        flush: async () => true,
      }),
    });

    Sentry.captureException(new Error("nội dung bí mật"));
    await Sentry.flush(2000);

    expect(sent).toHaveLength(1);
    const [, items] = JSON.parse(sent[0]) as [unknown, [{ type: string }, Record<string, unknown>][]];
    const event = items.find(([header]) => header.type === "event")?.[1];
    expect(event?.debug_meta).toEqual({
      images: [{ type: "sourcemap", code_file: expect.stringContaining("sentry-debug-meta.test"), debug_id: DEBUG_ID }],
    });
    expect(sent[0]).not.toContain("bí mật");
  });
});
