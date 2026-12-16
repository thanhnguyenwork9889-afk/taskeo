import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_ENVS } from "./app";
import {
  AUTH_ENV_VARS,
  PICKER_ENV_VARS,
  getAuthMode,
  readPickerConfig,
  resolveAuthMode,
  resolveEffectiveRedirectProxyUrl,
  resolveRedirectProxyIssue,
  resolveSentryDsn,
  sentryDsn,
  sentryRelease,
  type AuthEnvVar,
  type RedirectProxyIssue,
} from "./env";

const VALID_PROXY = "https://taskeo-git-develop-x.vercel.app/api/auth";

describe("resolveRedirectProxyIssue", () => {
  it.each(APP_ENVS)("returns null in %s when the value is undefined or empty", (appEnv) => {
    expect(resolveRedirectProxyIssue(appEnv, undefined)).toBeNull();
    expect(resolveRedirectProxyIssue(appEnv, "")).toBeNull();
  });

  it("accepts an https URL ending exactly in /api/auth in development", () => {
    expect(resolveRedirectProxyIssue("development", VALID_PROXY)).toBeNull();
  });

  it.each(["https://h.vercel.app:8443/api/auth", "https://[::1]/api/auth"])(
    "accepts %j in development because it is already in canonical form",
    (value) => {
      expect(resolveRedirectProxyIssue("development", value)).toBeNull();
    },
  );

  it("returns not_allowed_in_production for a valid URL in production", () => {
    expect(resolveRedirectProxyIssue("production", VALID_PROXY)).toBe("not_allowed_in_production");
  });

  it.each([
    "not a url",
    "http://h.vercel.app/api/auth",
    "https://h.vercel.app/api/auth/",
    "https://h.vercel.app/api",
    "https://h.vercel.app/api/auth/x",
    "https://h.vercel.app/api/auth?x=1",
    "https://h.vercel.app/api/auth#x",
    "https://h.vercel.app/api/auth?",
    "https://h.vercel.app/api/auth#",
    "https://u:p@h.vercel.app/api/auth",
    " https://h.vercel.app/api/auth",
    "   ",
    // Auth.js nối chuỗi thô `${redirectProxyUrl}/callback/google`: các chuỗi dưới parse ra đúng
    // pathname "/api/auth" nhưng không ở dạng chuẩn, nên redirect_uri gửi Google sẽ khác.
    "https:h.vercel.app/api/auth",
    "https:///h.vercel.app/api/auth",
    "https://h.vercel.app/./api/auth",
    "https://h.vercel.app/api/auth/../auth",
    "HTTPS://H.VERCEL.APP/api/auth",
    "https://H.vercel.app/api/auth",
    "https://h.vercel.app:443/api/auth",
    "https://h.vercel.app/api%2Fauth",
    "https://[0:0::1]/api/auth",
  ])("returns invalid in development for %j", (value) => {
    expect(resolveRedirectProxyIssue("development", value)).toBe("invalid");
  });
});

describe("resolveEffectiveRedirectProxyUrl", () => {
  it("returns an empty string when there is an issue", () => {
    expect(resolveEffectiveRedirectProxyUrl("production", VALID_PROXY)).toBe("");
    expect(resolveEffectiveRedirectProxyUrl("development", "http://h.vercel.app/api/auth")).toBe("");
  });

  it("returns the URL when it is valid in development", () => {
    expect(resolveEffectiveRedirectProxyUrl("development", VALID_PROXY)).toBe(VALID_PROXY);
  });

  it("returns an empty string when the value is undefined", () => {
    expect(resolveEffectiveRedirectProxyUrl("development", undefined)).toBe("");
  });
});

describe("resolveAuthMode", () => {
  it.each(APP_ENVS)("returns configured in %s when no auth variable is missing", (appEnv) => {
    // Act
    const result = resolveAuthMode(appEnv, [], "production");

    // Assert
    expect(result).toBe("configured");
  });

  it.each([
    ["development", "demo"],
    ["production", "misconfigured"],
  ] as const)("in %s returns %s when every auth variable is missing (non-production build)", (appEnv, expected) => {
    // Arrange
    const missing = [...AUTH_ENV_VARS];

    // Act
    const result = resolveAuthMode(appEnv, missing, "development");

    // Assert
    expect(result).toBe(expected);
  });

  it("returns misconfigured in development when every auth variable is missing but the build is production", () => {
    // Arrange
    const missing = [...AUTH_ENV_VARS];

    // Act
    const result = resolveAuthMode("development", missing, "production");

    // Assert
    expect(result).toBe("misconfigured");
  });

  it.each(["development", "test", undefined])(
    "returns demo in development when every auth variable is missing and NODE_ENV is %s",
    (nodeEnv) => {
      // Arrange
      const missing = [...AUTH_ENV_VARS];

      // Act
      const result = resolveAuthMode("development", missing, nodeEnv);

      // Assert
      expect(result).toBe("demo");
    },
  );

  it.each(APP_ENVS)("returns misconfigured in %s when only some auth variables are missing", (appEnv) => {
    // Arrange
    const missing: AuthEnvVar[] = ["AUTH_SECRET", "TOKEN_ENCRYPTION_KEY"];

    // Act
    const result = resolveAuthMode(appEnv, missing, "development");

    // Assert
    expect(result).toBe("misconfigured");
  });

  it.each(["invalid", "not_allowed_in_production"] satisfies RedirectProxyIssue[])(
    "returns misconfigured when all auth variables are set but the redirect proxy issue is %s",
    (issue) => {
      expect(resolveAuthMode("development", [], "development", issue)).toBe("misconfigured");
    },
  );

  it("returns misconfigured (not demo) in development when every variable is missing and the proxy is invalid", () => {
    // Arrange
    const missing = [...AUTH_ENV_VARS];

    // Act
    const result = resolveAuthMode("development", missing, "development", "invalid");

    // Assert
    expect(result).toBe("misconfigured");
  });

  it("keeps the previous result when no redirect proxy issue is passed", () => {
    expect(resolveAuthMode("development", [], "development")).toBe("configured");
    expect(resolveAuthMode("development", [...AUTH_ENV_VARS], "development")).toBe("demo");
    expect(resolveAuthMode("development", [...AUTH_ENV_VARS], "development", null)).toBe("demo");
  });
});

describe("getAuthMode (reads process.env)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function stubAuthVars(value: (name: AuthEnvVar) => string): void {
    for (const name of AUTH_ENV_VARS) vi.stubEnv(name, value(name));
  }

  it("returns configured when all auth variables are set", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "");
    stubAuthVars((name) => `test-${name}`);

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("configured");
  });

  it("returns configured when all auth variables are set but TOKEN_ENCRYPTION_KEY_PREVIOUS is not", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "");
    vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", undefined);
    stubAuthVars((name) => `test-${name}`);

    // Act
    const result = getAuthMode();

    // Assert
    expect(AUTH_ENV_VARS).toHaveLength(5);
    expect(AUTH_ENV_VARS).not.toContain("TOKEN_ENCRYPTION_KEY_PREVIOUS");
    expect(result).toBe("configured");
  });

  it("returns demo when no auth variable is set, NODE_ENV=development and APP_ENV=development", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "");
    stubAuthVars(() => "");

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("demo");
  });

  it("returns misconfigured when no auth variable is set, APP_ENV=development but NODE_ENV=production", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "");
    stubAuthVars(() => "");

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("misconfigured");
  });

  it("returns configured in development with all auth variables and a valid redirect proxy", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    stubAuthVars((name) => `test-${name}`);
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", VALID_PROXY);

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("configured");
  });

  it("returns misconfigured in production with all auth variables when the redirect proxy is set", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    stubAuthVars((name) => `test-${name}`);
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", VALID_PROXY);

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("misconfigured");
  });

  it("returns misconfigured in development with all auth variables when the redirect proxy uses http", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    stubAuthVars((name) => `test-${name}`);
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "http://h.vercel.app/api/auth");

    // Act
    const result = getAuthMode();

    // Assert
    expect(result).toBe("misconfigured");
  });
});

describe("readPickerConfig", () => {
  const FULL = { GOOGLE_PICKER_API_KEY: "picker-key", GOOGLE_CLOUD_PROJECT_NUMBER: "123456789012" };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lists exactly the two picker variables", () => {
    expect(PICKER_ENV_VARS).toEqual(["GOOGLE_PICKER_API_KEY", "GOOGLE_CLOUD_PROJECT_NUMBER"]);
  });

  it("returns developerKey and appId when both variables are set", () => {
    // Act
    const result = readPickerConfig(FULL);

    // Assert
    expect(result).toEqual({ developerKey: "picker-key", appId: "123456789012" });
  });

  it("trims surrounding whitespace", () => {
    // Act
    const result = readPickerConfig({
      GOOGLE_PICKER_API_KEY: "  picker-key\n",
      GOOGLE_CLOUD_PROJECT_NUMBER: "\t123456789012 ",
    });

    // Assert
    expect(result).toEqual({ developerKey: "picker-key", appId: "123456789012" });
  });

  it.each(PICKER_ENV_VARS)("returns null when %s is missing", (name) => {
    // Arrange
    const env: Record<string, string | undefined> = { ...FULL, [name]: undefined };

    // Act / Assert
    expect(readPickerConfig(env)).toBeNull();
  });

  it.each(PICKER_ENV_VARS)("returns null when %s is empty or whitespace only", (name) => {
    expect(readPickerConfig({ ...FULL, [name]: "" })).toBeNull();
    expect(readPickerConfig({ ...FULL, [name]: "   \t\n" })).toBeNull();
  });

  it.each(["12345abc", "project-taskeo", "123 456", "-123", "1.5e3"])(
    "returns null when the project number %j is not all digits",
    (value) => {
      expect(readPickerConfig({ ...FULL, GOOGLE_CLOUD_PROJECT_NUMBER: value })).toBeNull();
    },
  );

  it("returns null when nothing is set", () => {
    expect(readPickerConfig({})).toBeNull();
  });

  it("reads process.env by default", () => {
    // Arrange
    vi.stubEnv("GOOGLE_PICKER_API_KEY", "env-key");
    vi.stubEnv("GOOGLE_CLOUD_PROJECT_NUMBER", "42");

    // Act
    const result = readPickerConfig();

    // Assert
    expect(result).toEqual({ developerKey: "env-key", appId: "42" });
  });
});

const VALID_DSN = "https://publickey@o0.ingest.sentry.io/1";

describe("resolveSentryDsn", () => {
  it.each([undefined, "", "   \t\n", "not a url", "o0.ingest.sentry.io/1"])("returns null for %j", (value) => {
    expect(resolveSentryDsn(value)).toBeNull();
  });

  it.each(["http://publickey@o0.ingest.sentry.io/1", "ftp://o0.ingest.sentry.io/1", "javascript:alert(1)"])(
    "returns null for the non-https value %j",
    (value) => {
      expect(resolveSentryDsn(value)).toBeNull();
    },
  );

  it("returns a valid https DSN unchanged", () => {
    expect(resolveSentryDsn(VALID_DSN)).toBe(VALID_DSN);
  });

  it("returns the trimmed DSN when it has surrounding whitespace", () => {
    expect(resolveSentryDsn(`  ${VALID_DSN}\n`)).toBe(VALID_DSN);
  });
});

describe("sentryDsn / sentryRelease (read process.env)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads NEXT_PUBLIC_SENTRY_DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", VALID_DSN);

    expect(sentryDsn()).toBe(VALID_DSN);
  });

  it("returns a null DSN when NEXT_PUBLIC_SENTRY_DSN is not set", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", undefined);

    expect(sentryDsn()).toBeNull();
  });

  it("reads the release from NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", "c9ecb85");

    expect(sentryRelease()).toBe("c9ecb85");
  });

  it.each([undefined, "", "   "])("returns an undefined release when the commit SHA is %j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", value);

    expect(sentryRelease()).toBeUndefined();
  });
});

describe("getAuthMode with and without a Sentry DSN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["demo", "development", ""],
    ["configured", "production", "test-value"],
    ["misconfigured", "production", ""],
  ] as const)("stays %s whether or not the DSN is set", (expected, environment, authValue) => {
    // Arrange
    vi.stubEnv("NODE_ENV", environment);
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", environment);
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "");
    for (const name of AUTH_ENV_VARS) vi.stubEnv(name, authValue);

    // Act / Assert
    for (const dsn of [undefined, VALID_DSN, "not a url"]) {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
      expect(getAuthMode()).toBe(expected);
    }
  });
});
