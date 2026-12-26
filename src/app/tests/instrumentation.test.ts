import { describe, expect, it, vi } from "vitest";
import { initServerMonitoring } from "@/core/monitoring/setup/init-server";
import { captureServerRequestError } from "@/core/monitoring/request-error";
import { onRequestError, register } from "../../instrumentation";

vi.mock("@/core/monitoring/setup/init-server", () => ({ initServerMonitoring: vi.fn() }));
vi.mock("@/core/monitoring/request-error", () => ({ captureServerRequestError: vi.fn() }));

describe("instrumentation", () => {
  it("initialises server monitoring on register", () => {
    register();

    expect(initServerMonitoring).toHaveBeenCalledTimes(1);
  });

  it("reports request errors through the request-error module", () => {
    expect(onRequestError).toBe(captureServerRequestError);
  });
});
