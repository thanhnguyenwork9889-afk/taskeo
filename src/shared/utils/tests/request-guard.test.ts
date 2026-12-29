import { describe, expect, it } from "vitest";
import {
  CROSS_ORIGIN_REJECTED_CODE,
  CROSS_ORIGIN_REJECTED_MESSAGE,
  UNSUPPORTED_MEDIA_TYPE_CODE,
  UNSUPPORTED_MEDIA_TYPE_MESSAGE,
  appOriginFromRequest,
  checkRequestOrigin,
  isApiPath,
  isCsrfGuardedPath,
  isJsonContentType,
  isMutatingMethod,
} from "../request-guard";

const APP = "https://taskeo.vercel.app";

describe("request guard constants", () => {
  it("exposes the agreed error codes and Vietnamese messages", () => {
    expect(CROSS_ORIGIN_REJECTED_CODE).toBe("cross_origin_rejected");
    expect(UNSUPPORTED_MEDIA_TYPE_CODE).toBe("unsupported_media_type");
    expect(CROSS_ORIGIN_REJECTED_MESSAGE).toBe("Yêu cầu không đến từ Zest Desk nên đã bị từ chối");
    expect(UNSUPPORTED_MEDIA_TYPE_MESSAGE).toBe("Dữ liệu gửi lên phải có Content-Type: application/json");
  });
});

describe("isMutatingMethod", () => {
  it.each([
    ["POST", true],
    ["PUT", true],
    ["PATCH", true],
    ["DELETE", true],
    ["post", true],
    ["Patch", true],
    ["delete", true],
    ["GET", false],
    ["HEAD", false],
    ["OPTIONS", false],
    ["get", false],
    ["TRACE", false],
    ["CONNECT", false],
    ["", false],
    ["POSTX", false],
  ])("%j → %s", (method, expected) => {
    expect(isMutatingMethod(method)).toBe(expected);
  });
});

describe("isApiPath", () => {
  it.each([
    ["/api", true],
    ["/api/x", true],
    ["/api/auth/session", true],
    ["/apix", false],
    ["/api-docs", false],
    ["/", false],
    ["", false],
  ])("%j → %s", (pathname, expected) => {
    expect(isApiPath(pathname)).toBe(expected);
  });
});

describe("isCsrfGuardedPath", () => {
  it.each([
    ["/api", true],
    ["/api/", true],
    ["/api/tasks", true],
    ["/api/tasks/abc", true],
    ["/api/tasks/abc/calendar", true],
    ["/api/spaces/x/projects", true],
    ["/api/files/attach", true],
    ["/api/authors", true],
    ["/api/authx/y", true],
    ["/api/tasks/auth", true],
    ["/api/auth", false],
    ["/api/auth/", false],
    ["/api/auth/callback/google", false],
    ["/api/auth/session", false],
    ["/", false],
    ["", false],
    ["/apiary", false],
    ["/apix", false],
    ["/api-docs", false],
    ["/tasks", false],
    ["/login", false],
    ["/x/api/tasks", false],
  ])("%j → %s", (pathname, expected) => {
    expect(isCsrfGuardedPath(pathname)).toBe(expected);
  });
});

describe("checkRequestOrigin with Sec-Fetch-Site", () => {
  it.each([
    ["same-origin", "allow"],
    ["Same-Origin", "allow"],
    ["  same-origin  ", "allow"],
    ["same-site", "reject"],
    ["cross-site", "reject"],
    ["none", "reject"],
    ["", "reject"],
    ["   ", "reject"],
    ["same-origin, cross-site", "reject"],
    ["whatever", "reject"],
  ] as const)("Sec-Fetch-Site %j → %s", (secFetchSite, expected) => {
    expect(checkRequestOrigin({ secFetchSite, origin: null, appOrigin: APP })).toBe(expected);
  });

  it("lets Sec-Fetch-Site win over a matching Origin", () => {
    expect(checkRequestOrigin({ secFetchSite: "cross-site", origin: APP, appOrigin: APP })).toBe("reject");
  });

  it("lets Sec-Fetch-Site win over a foreign Origin", () => {
    expect(checkRequestOrigin({ secFetchSite: "same-origin", origin: "https://evil.com", appOrigin: APP })).toBe(
      "allow",
    );
  });
});

describe("checkRequestOrigin with Origin only", () => {
  it.each([
    ["same origin", APP, APP, "allow"],
    ["same origin, explicit default port", "https://taskeo.vercel.app:443", APP, "allow"],
    ["app with explicit default port", APP, "https://taskeo.vercel.app:443", "allow"],
    ["uppercase host", "https://TASKEO.vercel.app", APP, "allow"],
    ["localhost with port", "http://localhost:3000", "http://localhost:3000", "allow"],
    ["different host", "https://evil.com", APP, "reject"],
    ["subdomain", "https://a.taskeo.vercel.app", APP, "reject"],
    ["different scheme", "http://taskeo.vercel.app", APP, "reject"],
    ["different port", "https://taskeo.vercel.app:8443", APP, "reject"],
    ["different localhost port", "http://localhost:3001", "http://localhost:3000", "reject"],
    ["null origin", "null", APP, "reject"],
    ["padded null origin", "  null  ", APP, "reject"],
    ["opaque origin vs opaque app origin", "data:text/plain,x", "data:text/plain,y", "reject"],
    ["opaque origin vs real app", "data:text/plain,x", APP, "reject"],
    ["empty origin", "", APP, "reject"],
    ["garbage origin", "not a url", APP, "reject"],
    ["host without scheme", "taskeo.vercel.app", APP, "reject"],
    ["unparseable app origin", APP, "not a url", "reject"],
  ] as const)("%s → %s", (_label, origin, appOrigin, expected) => {
    expect(checkRequestOrigin({ secFetchSite: null, origin, appOrigin })).toBe(expected);
  });
});

describe("appOriginFromRequest", () => {
  const FALLBACK = "http://localhost:3000";

  it.each([
    ["plain host", "https:", "taskeo.vercel.app", null, APP],
    ["host with port", "http:", "192.168.1.5:3000", null, "http://192.168.1.5:3000"],
    ["forwarded host wins", "https:", "internal:8080", "taskeo.vercel.app", APP],
    ["forwarded list takes first", "https:", "internal", "a.com, b.com", "https://a.com"],
    ["forwarded list padded", "https:", "internal", "  a.com  ,b.com", "https://a.com"],
    ["empty forwarded falls back to host", "https:", "taskeo.vercel.app", "", APP],
    ["blank forwarded falls back to host", "https:", "taskeo.vercel.app", "   ", APP],
    ["empty first forwarded falls back to host", "https:", "taskeo.vercel.app", " , b.com", APP],
    ["uppercase host normalised", "https:", "TASKEO.Vercel.APP", null, APP],
    ["https default port normalised", "https:", "taskeo.vercel.app:443", null, APP],
    ["http default port normalised", "http:", "localhost:80", null, "http://localhost"],
    ["padded host", "https:", "  taskeo.vercel.app  ", null, APP],
    ["missing host", "https:", null, null, FALLBACK],
    ["empty host", "https:", "", null, FALLBACK],
    ["blank host and forwarded", "https:", "   ", "  ", FALLBACK],
    ["host with path", "https:", "evil.com/x", null, FALLBACK],
    ["host with userinfo", "https:", "a@b", null, FALLBACK],
    ["host with space", "https:", "a b", null, FALLBACK],
    ["host with query", "https:", "evil.com?x", null, FALLBACK],
    ["host with fragment", "https:", "evil.com#x", null, FALLBACK],
    ["forwarded host with path", "https:", "taskeo.vercel.app", "evil.com/x", FALLBACK],
  ] as const)("%s", (_label, protocol, host, forwardedHost, expected) => {
    const result = appOriginFromRequest({ protocol, host, forwardedHost, fallback: FALLBACK });
    expect(result).toBe(expected);
    expect(new URL(result).origin).toBe(result);
  });

  it("never returns a path or userinfo for hostile hosts", () => {
    for (const host of ["evil.com/x", "a@b", "user:pw@evil.com", "evil.com/x@y"]) {
      const result = appOriginFromRequest({ protocol: "https:", host, forwardedHost: null, fallback: FALLBACK });
      expect(result).not.toContain("/x");
      expect(result).not.toContain("@");
      expect(result).toBe(FALLBACK);
    }
  });
});

describe("checkRequestOrigin without either header", () => {
  it("allows non-browser clients (curl, scripts)", () => {
    expect(checkRequestOrigin({ secFetchSite: null, origin: null, appOrigin: APP })).toBe("allow");
  });
});

describe("isJsonContentType", () => {
  it.each([
    ["application/json", true],
    ["application/json; charset=utf-8", true],
    ["application/json;charset=UTF-8", true],
    ["Application/JSON", true],
    ["  application/json  ", true],
    [null, false],
    ["", false],
    ["   ", false],
    ["text/plain", false],
    ["text/plain; charset=utf-8", false],
    ["application/x-www-form-urlencoded", false],
    ["multipart/form-data; boundary=x", false],
    ["application/jsonx", false],
    ["application/json-patch+json", false],
    ["application/ld+json", false],
    ["text/json", false],
  ] as const)("%j → %s", (contentType, expected) => {
    expect(isJsonContentType(contentType)).toBe(expected);
  });
});
