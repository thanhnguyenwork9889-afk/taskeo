import { describe, expect, it, vi } from "vitest";
import { createStepRunner } from "./vercel-build-steps.mjs";

// Ánh xạ bước → hành động của build Vercel (T126 · R11): đi nhầm bước thì build production chạy sai lệnh.

function setup() {
  const deps = {
    runMigrationCheck: vi.fn(() => 0),
    spawnNode: vi.fn(() => 0),
    prismaCli: "/repo/node_modules/prisma/build/index.js",
    nextCli: "/repo/node_modules/next/dist/bin/next",
  };
  return { deps, runStep: createStepRunner(deps) };
}

describe("createStepRunner", () => {
  it("check-migrations → chỉ gọi kiểm migration, trả mã của nó", () => {
    const { deps, runStep } = setup();
    deps.runMigrationCheck.mockReturnValue(1);

    expect(runStep("check-migrations")).toBe(1);
    expect(deps.runMigrationCheck).toHaveBeenCalledTimes(1);
    expect(deps.spawnNode).not.toHaveBeenCalled();
  });

  it("migrate-deploy → node <prisma cli> migrate deploy", () => {
    const { deps, runStep } = setup();

    expect(runStep("migrate-deploy")).toBe(0);
    expect(deps.spawnNode).toHaveBeenCalledExactlyOnceWith([deps.prismaCli, "migrate", "deploy"]);
    expect(deps.runMigrationCheck).not.toHaveBeenCalled();
  });

  it("next-build → node <next cli> build", () => {
    const { deps, runStep } = setup();

    expect(runStep("next-build")).toBe(0);
    expect(deps.spawnNode).toHaveBeenCalledExactlyOnceWith([deps.nextCli, "build"]);
  });

  it("trả đúng exit code của tiến trình con (khác 0 → build dừng)", () => {
    const { deps, runStep } = setup();
    deps.spawnNode.mockReturnValue(7);

    expect(runStep("migrate-deploy")).toBe(7);
  });

  it.each(["", "deploy", "NEXT-BUILD", "migrate", undefined])("tên bước lạ (%j) → 1, không chạy gì", (step) => {
    const { deps, runStep } = setup();

    expect(runStep(step)).toBe(1);
    expect(deps.runMigrationCheck).not.toHaveBeenCalled();
    expect(deps.spawnNode).not.toHaveBeenCalled();
  });
});
