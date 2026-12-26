import { beforeEach, describe, expect, it, vi } from "vitest";
import { initClientMonitoring } from "@/core/monitoring/setup/init";

vi.mock("@/core/monitoring/setup/init", () => ({ initClientMonitoring: vi.fn() }));

describe("instrumentation-client", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.mocked(initClientMonitoring).mockClear();
  });

  it("initialises client monitoring as soon as it is imported", async () => {
    await import("../../instrumentation-client");

    expect(initClientMonitoring).toHaveBeenCalledTimes(1);
  });

  it("does not hook router transitions", async () => {
    const hooks = await import("../../instrumentation-client");

    expect(Object.keys(hooks)).toEqual([]);
  });
});
