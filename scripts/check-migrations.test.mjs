import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runMigrationCheck } from "./check-migrations.mjs";

// `runMigrationCheck(dir)` (T126 · R11): I/O + mã thoát của `npm run db:check` và của bước kiểm trong build
// Production. Logic quét SQL đã có test ở `src/core/ops/migration-safety.test.ts`; ở đây chỉ kiểm phần đọc thư mục.

let root;
let log;
let error;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "taskeo-migrations-"));
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function addMigration(name, sql) {
  mkdirSync(path.join(root, name));
  writeFileSync(path.join(root, name, "migration.sql"), sql);
}

const printed = (spy) => spy.mock.calls.map((args) => args.join(" ")).join("\n");

describe("runMigrationCheck", () => {
  it("thư mục rỗng → 0, báo đã kiểm 0 migration", () => {
    expect(runMigrationCheck(root)).toBe(0);
    expect(printed(log)).toContain("Đã kiểm 0 migration");
  });

  it("migration an toàn → 0, không in lỗi", () => {
    addMigration("20260101000000_init", 'CREATE TABLE "A" ("id" TEXT);');

    expect(runMigrationCheck(root)).toBe(0);
    expect(printed(log)).toContain("Đã kiểm 1 migration");
    expect(printed(log)).toContain("Không có migration nguy hiểm chưa đánh dấu");
    expect(error).not.toHaveBeenCalled();
  });

  it("migration nguy hiểm chưa đánh dấu → 1, lỗi nêu tên thư mục và loại", () => {
    addMigration("20260101000000_init", 'CREATE TABLE "A" ("id" TEXT);');
    addMigration("20260102000000_drop", 'ALTER TABLE "A" DROP COLUMN "x";');

    expect(runMigrationCheck(root)).toBe(1);
    const text = printed(error);
    expect(text).toContain("20260102000000_drop");
    expect(text).toContain("drop_column");
    expect(text).not.toContain("20260101000000_init");
  });

  it("có đánh dấu đúng loại → 0, log in tên migration và lý do được phép", () => {
    addMigration("20260102000000_drop", '-- taskeo:allow-destructive drop_column: code đã thôi dùng\nALTER TABLE "A" DROP COLUMN "x";');

    expect(runMigrationCheck(root)).toBe(0);
    expect(printed(log)).toContain("Cho phép 20260102000000_drop");
    expect(printed(log)).toContain("code đã thôi dùng");
  });

  it("đánh dấu không nêu tên loại của một câu khác → 1", () => {
    addMigration("20260102000000_mix", '-- taskeo:allow-destructive drop_column: lý do\nALTER TABLE "A" DROP COLUMN "x";\nDROP TABLE "B";');

    expect(runMigrationCheck(root)).toBe(1);
    expect(printed(error)).toContain("drop_table");
  });

  it("thư mục không tồn tại → 1, thông báo có mã lỗi, không lộ nội dung", () => {
    expect(runMigrationCheck(path.join(root, "khong-co"))).toBe(1);
    expect(printed(error)).toContain("Không đọc được migration");
    expect(printed(error)).toContain("ENOENT");
  });

  it("thư mục con thiếu migration.sql → 1", () => {
    mkdirSync(path.join(root, "20260101000000_empty"));

    expect(runMigrationCheck(root)).toBe(1);
    expect(printed(error)).toContain("ENOENT");
  });

  it("tệp lẻ (như migration_lock.toml) trong thư mục migration bị bỏ qua, chỉ đọc thư mục con", () => {
    writeFileSync(path.join(root, "migration_lock.toml"), 'provider = "postgresql"');
    addMigration("20260101000000_init", 'CREATE TABLE "A" ("id" TEXT);');

    expect(runMigrationCheck(root)).toBe(0);
    expect(printed(log)).toContain("Đã kiểm 1 migration");
  });

  it("đọc theo thứ tự tên: lỗi in theo thứ tự thư mục", () => {
    addMigration("20260103000000_b", "TRUNCATE b;");
    addMigration("20260101000000_a", "TRUNCATE a;");

    expect(runMigrationCheck(root)).toBe(1);
    const text = printed(error);
    expect(text.indexOf("20260101000000_a")).toBeLessThan(text.indexOf("20260103000000_b"));
  });

  it("migration thật của repo (mặc định) qua kiểm", () => {
    expect(runMigrationCheck()).toBe(0);
  });
});
