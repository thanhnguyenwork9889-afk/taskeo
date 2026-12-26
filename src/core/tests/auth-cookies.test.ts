import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { AUTH_SESSION_COOKIE_NAMES } from "../auth-cookies";

type DefaultCookies = (useSecureCookies: boolean) => { sessionToken: { name: string } };

/**
 * `lib/utils/cookie` không nằm trong exports map của @auth/core: resolve gói từ thư mục của next-auth (đúng bản
 * app chạy) rồi import thẳng file.
 */
async function loadDefaultCookies(): Promise<DefaultCookies> {
  const require = createRequire(import.meta.url);
  const nextAuthEntry = require.resolve("next-auth");
  const coreEntry = require.resolve("@auth/core", { paths: [path.dirname(nextAuthEntry)] });
  const cookieFile = path.join(path.dirname(coreEntry), "lib", "utils", "cookie.js");
  const mod = (await import( pathToFileURL(cookieFile).href)) as {
    defaultCookies: DefaultCookies;
  };
  return mod.defaultCookies;
}

describe("AUTH_SESSION_COOKIE_NAMES", () => {
  it("lists the secure cookie first, matching Auth.js defaults with useSecureCookies=true", async () => {
    const defaultCookies = await loadDefaultCookies();
    expect(defaultCookies(true).sessionToken.name).toBe(AUTH_SESSION_COOKIE_NAMES[0]);
  });

  it("lists the plain cookie second, matching Auth.js defaults with useSecureCookies=false", async () => {
    const defaultCookies = await loadDefaultCookies();
    expect(defaultCookies(false).sessionToken.name).toBe(AUTH_SESSION_COOKIE_NAMES[1]);
  });

  it("contains exactly the two default session cookie names", () => {
    expect(AUTH_SESSION_COOKIE_NAMES).toHaveLength(2);
  });
});
