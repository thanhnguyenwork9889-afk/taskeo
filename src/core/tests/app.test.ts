import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_ENVS, APP_NAME, appEnvLabel, appTitle, getAppEnv, resolveAppEnv } from "../app";

describe("resolveAppEnv", () => {
  it.each(APP_ENVS)("returns %s when NEXT_PUBLIC_APP_ENV is set to it", (env) => {
    const input = { appEnv: env, vercelEnv: undefined, nodeEnv: "production" };

    const result = resolveAppEnv(input);

    expect(result).toBe(env);
  });

  it("prefers NEXT_PUBLIC_APP_ENV over NEXT_PUBLIC_VERCEL_ENV", () => {
    const input = { appEnv: "development", vercelEnv: "production", nodeEnv: "production" };

    const result = resolveAppEnv(input);

    expect(result).toBe("development");
  });

  it.each([
    ["production", "production"],
    ["preview", "production"],
    ["development", "development"],
  ] as const)("maps NEXT_PUBLIC_VERCEL_ENV=%s to %s when APP_ENV is absent", (vercelEnv, expected) => {
    const input = { appEnv: "", vercelEnv, nodeEnv: "production" };

    const result = resolveAppEnv(input);

    expect(result).toBe(expected);
  });

  it("falls back to production when only NODE_ENV is production", () => {
    const input = { nodeEnv: "production" };

    const result = resolveAppEnv(input);

    expect(result).toBe("production");
  });

  it("falls back to development when NODE_ENV is something other than production", () => {
    const input = { nodeEnv: "test" };

    const result = resolveAppEnv(input);

    expect(result).toBe("development");
  });

  it("falls back to development when no variable is set", () => {
    const input = {};

    const result = resolveAppEnv(input);

    expect(result).toBe("development");
  });

  it("throws an error naming NEXT_PUBLIC_APP_ENV, the bad value and valid values when APP_ENV is invalid", () => {
    const input = { appEnv: "prod", vercelEnv: "production" };

    const act = () => resolveAppEnv(input);

    expect(act).toThrow(/NEXT_PUBLIC_APP_ENV/);
    expect(act).toThrow(/"prod"/);
    expect(act).toThrow(/development, production/);
  });

  it("NEXT_PUBLIC_APP_ENV=development wins over NEXT_PUBLIC_VERCEL_ENV=preview (explicit variable wins on a manual Preview)", () => {
    const input = { appEnv: "development", vercelEnv: "preview", nodeEnv: "production" };

    const result = resolveAppEnv(input);

    expect(result).toBe("development");
  });

  it("treats a Vercel Preview deployment as production (strictest mode)", () => {
    const input = { vercelEnv: "preview" };

    const result = resolveAppEnv(input);

    expect(result).toBe("production");
  });

  it("throws for NEXT_PUBLIC_APP_ENV=staging because staging is no longer a valid environment", () => {
    const input = { appEnv: "staging" };

    const act = () => resolveAppEnv(input);

    expect(act).toThrow(/NEXT_PUBLIC_APP_ENV/);
    expect(act).toThrow(/"staging"/);
    expect(act).toThrow(/Giá trị hợp lệ: development, production./);
  });

  it("throws an error naming NEXT_PUBLIC_VERCEL_ENV when VERCEL_ENV is invalid", () => {
    const input = { vercelEnv: "qa" };

    const act = () => resolveAppEnv(input);

    expect(act).toThrow(/NEXT_PUBLIC_VERCEL_ENV/);
    expect(act).toThrow(/"qa"/);
  });

  it("throws for NEXT_PUBLIC_VERCEL_ENV=staging because staging is not a Vercel environment", () => {
    const input = { vercelEnv: "staging" };

    const act = () => resolveAppEnv(input);

    expect(act).toThrow(/NEXT_PUBLIC_VERCEL_ENV/);
    expect(act).toThrow(/"staging"/);
  });

  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
    "throws for NEXT_PUBLIC_VERCEL_ENV=%s instead of reading an inherited Object property",
    (vercelEnv) => {
      const input = { vercelEnv };

      const act = () => resolveAppEnv(input);

      expect(act).toThrow(/NEXT_PUBLIC_VERCEL_ENV/);
    },
  );
});

describe("getAppEnv (reads process.env)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads NEXT_PUBLIC_APP_ENV", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "production");
    vi.stubEnv("NODE_ENV", "production");

    const result = getAppEnv();

    expect(result).toBe("development");
  });

  it("falls back to NEXT_PUBLIC_VERCEL_ENV when NEXT_PUBLIC_APP_ENV is empty", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "preview");
    vi.stubEnv("NODE_ENV", "development");

    const result = getAppEnv();

    expect(result).toBe("production");
  });

  it("falls back to NODE_ENV when both public variables are empty", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("NODE_ENV", "production");

    const result = getAppEnv();

    expect(result).toBe("production");
  });
});

describe("appEnvLabel and appTitle", () => {
  it.each([
    ["development", "Dev", `${APP_NAME} · Dev`],
    ["production", null, APP_NAME],
  ] as const)("for %s returns label %s and title %s", (env, label, title) => {
    const resultLabel = appEnvLabel(env);
    const resultTitle = appTitle(env);

    expect(resultLabel).toBe(label);
    expect(resultTitle).toBe(title);
  });

  it("uses Zest Desk as the app name", () => {
    expect(APP_NAME).toBe("Zest Desk");
    expect(appTitle("development")).toBe("Zest Desk · Dev");
    expect(appTitle("production")).toBe("Zest Desk");
  });
});
