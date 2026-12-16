/**
 * Kiểm envelope thật (T062 R1 / R6): SDK thật, parser thật, transport giả nên không gửi mạng.
 * Parser của SDK đọc cả các dòng của `error.message` thành frame.
 */
import { defaultStackParser } from "@sentry/browser";
import * as Sentry from "@sentry/nextjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";
import { buildSentryOptions } from "./sentry-options";

const FAKE_TOKEN = "ya29.a0AfH6SMBxFakeTokenValue_123-abc";
const FAKE_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig";

function named(name: string, message: string, extra: object = {}): Error {
  return Object.assign(new Error(message), { name, ...extra });
}

const PRISMA_MESSAGE =
  '\nInvalid `prisma.task.create()` invocation\n{\n  title: "Chat Nam salary cut)",\n  note: "at the Hilton (room 2)"\n}';

/** [tên ca, lỗi, các chuỗi không được có trong envelope]. */
const CASES: [string, unknown, string[]][] = [
  ["message nhiều dòng", new Error("lookup failed\nMeet at Highlands with Nam about layoffs"), ["Highlands", "layoffs"]],
  ["token ở dòng sau", new Error(`refresh failed\nrejected at ${FAKE_TOKEN}`), ["ya29"]],
  ["'format ' khớp regex không neo", new Error(`bad\nformat ${FAKE_JWT}`), ["eyJ"]],
  ["dạng Prisma", named("PrismaClientValidationError", PRISMA_MESSAGE), ["salary", "Hilton", "Nam"]],
  ["lỗi trong cause", new Error("outer", { cause: named("Inner", "x\n   at Customer Acme merger plan:3:4") }), ["Acme", "merger"]],
  ["kiểu gecko", new Error("x\nsee /Ke hoach sa thai/Nam"), ["Ke hoach", "sa thai"]],
  ["đường dẫn giả có dòng cột", new Error("x\n    at /home/Ke hoach Falcon:1:2"), ["Falcon"]],
  ["URL và hàm giả", new Error("x\n    at Falcon (https://app.test/Orion:1:2)"), ["Falcon", "Orion"]],
  ["AggregateError", new AggregateError([new Error("y\n at /srv/Zephyr:1:2")], "many"), ["Zephyr"]],
  ["originalException là chuỗi", "lookup\n    at /srv/Quasar:1:2", ["Quasar"]],
];

const sent: unknown[] = [];

beforeAll(() => {
  const options = buildSentryOptions({ dsn: "https://k@127.0.0.1:9/1", environment: "production", release: undefined });
  Sentry.init({
    ...options,
    transport: () => ({
      send: async (envelope: unknown) => {
        sent.push(envelope);
        return {};
      },
      flush: async () => true,
    }),
  });
});

beforeEach(() => {
  sent.length = 0;
});

afterAll(async () => {
  await Sentry.close(1000);
});

async function capture(error: unknown): Promise<string> {
  Sentry.captureException(error);
  await Sentry.flush(1000);
  expect(sent).toHaveLength(1);
  return JSON.stringify(sent);
}

describe("envelope thật từ SDK Node", () => {
  it.each(CASES)("không lộ nội dung message: %s", async (_label, error, secrets) => {
    const envelope = await capture(error);

    for (const secret of secrets) expect(envelope).not.toContain(secret);
  });

  it("đối chứng: frame thật vẫn còn", async () => {
    function realThrowingFunction(): never {
      throw new Error("boom\nsecond line");
    }
    let caught: unknown;
    try {
      realThrowingFunction();
    } catch (error) {
      caught = error;
    }

    const envelope = await capture(caught);

    expect(envelope).toContain("sentry-envelope.test");
    expect(envelope).toContain("realThrowingFunction");
  });
});

/** Dựng event như SDK trình duyệt: bỏ dòng đầu của stack rồi đọc bằng parser mặc định. */
function browserFiltered(message: string, stack: string, skipLines: number): string {
  const error = Object.assign(new Error(message), { stack });
  const frames = defaultStackParser(stack, skipLines);
  const event = { exception: { values: [{ type: "Error", value: message, stacktrace: { frames } }] } };
  return JSON.stringify(filterSentryEvent(event, { originalException: error }));
}

describe("parser trình duyệt", () => {
  it.each([
    ["message nhiều dòng", "bad\n    at Secret Project Falcon", ["Falcon"]],
    ["dòng gecko trong message", "see /Ke hoach sa thai/Nam\nat Highlands", ["Ke hoach", "Highlands"]],
    ["token", `x\nrejected at ${FAKE_TOKEN}`, ["ya29"]],
    ["URL giả", "x\nOrion@https://app.test/Falcon:1:2", ["Orion", "Falcon"]],
    ["email mã hoá", "x\n    at https://app.test/x/nam%40gmail.com:1:2", ["gmail"]],
  ])("Chrome: %s", (_label, message, secrets) => {
    const result = browserFiltered(message, `Error: ${message}\n    at save (https://app.test/_next/a.js:1:2)`, 1);

    for (const secret of secrets) expect(result).not.toContain(secret);
    expect(result).toContain('"filename":"https://app.test/_next/a.js"');
    expect(result).toContain('"function":"save"');
  });

  it("gecko: stack không chứa message, frame thật vẫn còn", () => {
    const result = browserFiltered("see /Ke hoach sa thai/Nam", "save@https://app.test/_next/a.js:1:2\n", 0);

    expect(result).toContain('"filename":"https://app.test/_next/a.js"');
    expect(result).toContain('"function":"save"');
    expect(result).not.toContain("Ke hoach");
  });

  it("gecko: dòng không có vị trí code thì bị bỏ", () => {
    const stack = "see /Ke hoach sa thai/Nam\nnotes@https://app.test/projects/abc:1:2";
    const result = browserFiltered("see /Ke hoach sa thai/Nam", stack, 0);

    expect(result).not.toContain("Ke hoach");
  });
});
