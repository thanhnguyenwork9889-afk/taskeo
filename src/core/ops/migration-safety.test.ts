import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type UnsafeKind,
  UNSAFE_KIND_LABELS,
  checkMigrations,
  findUnsafeStatements,
  formatProblems,
  parseAllowMarker,
  stripSqlComments,
} from "./migration-safety.mts";

function kinds(sql: string): UnsafeKind[] {
  return findUnsafeStatements(sql).map((finding) => finding.kind);
}

describe("migration-safety", () => {
  describe("stripSqlComments", () => {
    it("bỏ comment dòng và giữ xuống dòng", () => {
      expect(stripSqlComments('-- DropIndex\nDROP INDEX "a";')).toBe('\nDROP INDEX "a";');
      expect(stripSqlComments("SELECT 1; -- cuối dòng\nSELECT 2;")).toBe("SELECT 1; \nSELECT 2;");
    });

    it("bỏ comment khối, kể cả nhiều dòng và lồng nhau", () => {
      expect(stripSqlComments("/*\n  Warnings:\n  - DROP COLUMN x\n*/\nSELECT 1;")).toBe(" \nSELECT 1;");
      expect(stripSqlComments("A /* ngoài /* trong */ vẫn comment */ B")).toBe("A   B");
    });

    it("không coi -- hay /* trong chuỗi, tên trong ngoặc kép hay dollar quote là comment", () => {
      const sql = `INSERT INTO "a--b" VALUES ('x -- y', 'it''s /* z */', $$ -- w $$, $t$ /* v */ $t$);`;
      expect(stripSqlComments(sql)).toBe(sql);
    });

    it("comment chưa đóng bị bỏ tới hết chuỗi", () => {
      expect(stripSqlComments("SELECT 1; /* chưa đóng")).toBe("SELECT 1;  ");
    });
  });

  describe("findUnsafeStatements: câu lệnh nguy hiểm", () => {
    const cases: [string, UnsafeKind][] = [
      ['DROP TABLE "Task";', "drop_table"],
      ["drop table if exists task;", "drop_table"],
      ['ALTER TABLE "Task" DROP COLUMN "note";', "drop_column"],
      ["alter table task drop column note;", "drop_column"],
      ['ALTER TABLE "Task" DROP "note";', "drop_column"],
      ['DROP TYPE "Priority";', "drop_type"],
      ["drop schema legacy cascade;", "drop_schema"],
      ['TRUNCATE TABLE "Activity";', "truncate"],
      ["truncate activity;", "truncate"],
      ['DELETE FROM "Activity" WHERE "type" = \'x\';', "delete"],
      ['ALTER TABLE "Task" RENAME TO "Todo";', "rename"],
      ['ALTER TABLE "Task" RENAME COLUMN "note" TO "notes";', "rename"],
      ["ALTER TYPE \"TaskStatus\" RENAME VALUE 'PAUSED' TO 'ON_HOLD';", "rename"],
      ['ALTER TABLE "Task" ALTER COLUMN "order" TYPE BIGINT;', "alter_column_type"],
      ['ALTER TABLE "Task" ALTER COLUMN "order" SET DATA TYPE BIGINT;', "alter_column_type"],
      ['ALTER TABLE "Task" ALTER "order" TYPE BIGINT USING "order"::bigint;', "alter_column_type"],
      ['ALTER TABLE "Task" ALTER COLUMN "note" SET NOT NULL;', "set_not_null"],
      ['ALTER TABLE "Task" ADD COLUMN "a" TEXT NOT NULL;', "add_column_not_null"],
      ['ALTER TABLE "Task" ADD "a" TEXT NOT NULL;', "add_column_not_null"],
      ['ALTER TABLE "Task" RENAME "note" TO "notes";', "rename"],
      ['DROP SEQUENCE "Task_n_seq";', "drop_other"],
      ['DROP DOMAIN "email" CASCADE;', "drop_other"],
      ['DROP EXTENSION IF EXISTS "citext" CASCADE;', "drop_other"],
      ['DROP VIEW "TaskView";', "drop_other"],
      ['drop materialized view "Stats";', "drop_other"],
      ['DROP FUNCTION "f"(int);', "drop_other"],
      ['DROP PROCEDURE "p";', "drop_other"],
      ['ALTER TABLE "Task" SET SCHEMA "archive";', "set_schema"],
      ['ALTER TYPE "Priority" SET SCHEMA "archive";', "set_schema"],
      ['ALTER INDEX "Task_userId_idx" SET SCHEMA "archive";', "set_schema"],
      // R22: ALTER INDEX nhận cả tên bảng → chỉ miễn khi tên giống tên index / constraint của Prisma.
      ['ALTER INDEX "Task" RENAME TO "Task2";', "rename"],
      ['ALTER INDEX IF EXISTS "Task" RENAME TO "Task2";', "rename"],
      ["ALTER INDEX task_idx RENAME TO t2;", "rename"],
      ['ALTER INDEX "Task_idx_old" RENAME TO "x_idx";', "rename"],
      ['DO $$ BEGIN ALTER INDEX "Task" RENAME TO "Task2"; END $$;', "rename"],
      // R23: DROP theo danh sách cho phép.
      ['DROP OWNED BY "app";', "drop_other"],
      ['DROP COLLATION "c" CASCADE;', "drop_other"],
      ['ALTER TYPE "Addr" DROP ATTRIBUTE "zip" CASCADE;', "drop_other"],
      ['DROP SERVER "s" CASCADE;', "drop_other"],
      ['DROP FOREIGN TABLE "f";', "drop_other"],
      ['DROP ROLE "r";', "drop_other"],
      ['ALTER TABLE "Task" DROP IF EXISTS "note";', "drop_column"],
      ['MERGE INTO "T" USING "S" ON "T"."id" = "S"."id" WHEN MATCHED THEN DELETE;', "delete"],
      // R26: định danh có nháy dính liền từ khoá.
      ['ALTER TABLE "T"DROP "a";', "drop_column"],
      ['ALTER TABLE "T" ALTER COLUMN "a"TYPE INT;', "alter_column_type"],
      ['ALTER TABLE "T" ALTER"a" SET NOT NULL;', "set_not_null"],
      ['ALTER TABLE "public"."T"DROP COLUMN "a";', "drop_column"],
      // R17: `--` kết thúc ở `\r` (như Postgres).
      ['-- init\rDROP TABLE "Task";', "drop_table"],
    ];

    it.each(cases)("%s → %s", (sql, kind) => {
      expect(kinds(sql)).toEqual([kind]);
    });

    it("bắt được câu viết thường, nhiều dòng, thụt lề lung tung", () => {
      expect(kinds('alter   table\n  "Task"\n\tdrop\n  column\n "note"\n;')).toEqual(["drop_column"]);
      expect(kinds("ALTER TABLE t\n  ALTER COLUMN c\n  SET\n  NOT\n  NULL;")).toEqual(["set_not_null"]);
      expect(kinds("delete\nfrom t;")).toEqual(["delete"]);
      expect(kinds("alter table t alter column c set data\n type int")).toEqual(["alter_column_type"]);
    });

    it("câu cuối không có dấu chấm phẩy vẫn được kiểm", () => {
      expect(kinds("CREATE TABLE a (id int);\nDROP TABLE b")).toEqual(["drop_table"]);
    });

    it("trả mỗi câu nguy hiểm một lần, theo thứ tự trong file", () => {
      const sql = 'DROP TABLE "A";\nCREATE TABLE "B" ("id" TEXT);\nTRUNCATE "C";';
      expect(kinds(sql)).toEqual(["drop_table", "truncate"]);
    });

    it("ALTER TABLE nhiều mệnh đề của Prisma: chỉ ADD COLUMN NOT NULL thiếu DEFAULT bị chặn", () => {
      const sql = [
        "-- AlterTable",
        'ALTER TABLE "Task" ADD COLUMN "a" TEXT NOT NULL,',
        'ADD COLUMN "b" INTEGER NOT NULL DEFAULT 0,',
        'ADD COLUMN "c" TEXT;',
      ].join("\n");
      const findings = findUnsafeStatements(sql);
      expect(findings).toHaveLength(1);
      expect(findings[0]?.kind).toBe("add_column_not_null");
      expect(findings[0]?.excerpt).toContain('"a"');
      expect(findings[0]?.excerpt).not.toContain('"b"');
    });

    it("dấu phẩy trong ngoặc đơn hay trong chuỗi không tách mệnh đề", () => {
      const sql = `ALTER TABLE "T" ADD COLUMN "p" DECIMAL(10, 2) NOT NULL DEFAULT 0, ADD COLUMN "s" TEXT NOT NULL DEFAULT 'a, b';`;
      expect(kinds(sql)).toEqual([]);
      const bad = `ALTER TABLE "T" ADD COLUMN "p" DECIMAL(10, 2) NOT NULL, ADD COLUMN "s" TEXT DEFAULT 'x';`;
      expect(kinds(bad)).toEqual(["add_column_not_null"]);
    });

    it("nhiều mệnh đề nguy hiểm trong một ALTER TABLE → mỗi mệnh đề một kết quả", () => {
      const sql = 'ALTER TABLE "T" DROP COLUMN "x",\nALTER COLUMN "y" SET NOT NULL,\nALTER COLUMN "z" TYPE TEXT;';
      expect(kinds(sql)).toEqual(["drop_column", "set_not_null", "alter_column_type"]);
    });

    it("câu nguy hiểm trong khối DO $$ … $$ vẫn bị bắt", () => {
      expect(kinds("DO $$ BEGIN DROP TABLE t; END $$;")).toEqual(["drop_table"]);
      expect(kinds("DO $$ BEGIN ALTER TABLE t ALTER COLUMN c SET NOT NULL; END $$;")).toEqual(["set_not_null"]);
    });

    it("luật theo mệnh đề ALTER TABLE cũng chạy trong thân dollar quote", () => {
      expect(kinds('DO $$ BEGIN ALTER TABLE "T" ADD COLUMN "x" TEXT NOT NULL; END $$;')).toEqual([
        "add_column_not_null",
      ]);
      expect(kinds('DO $$ BEGIN ALTER TABLE "T" ALTER "c" TYPE BIGINT; END $$;')).toEqual(["alter_column_type"]);
      expect(kinds('DO $x$ BEGIN IF true THEN ALTER TABLE "T" DROP "c"; END IF; END $x$;')).toEqual(["drop_column"]);
      expect(kinds('DO $$ BEGIN ALTER TABLE "T" ADD COLUMN "x" TEXT NOT NULL DEFAULT \'a\'; END $$;')).toEqual([]);
    });

    it("EXECUTE trong thân dollar quote là SQL động", () => {
      expect(kinds("DO $$ BEGIN EXECUTE 'DR' || 'OP TABLE x'; END $$;")).toEqual(["dynamic_sql"]);
      expect(kinds("CREATE FUNCTION f() RETURNS void AS $fn$ BEGIN execute format('x'); END $fn$ LANGUAGE plpgsql;")).toEqual([
        "dynamic_sql",
      ]);
      expect(UNSAFE_KIND_LABELS.dynamic_sql).toBe("SQL động (không kiểm được)");
    });

    it("dollar quote lồng nhau vẫn được quét", () => {
      expect(kinds("DO $a$ BEGIN PERFORM $b$ x $b$; DROP VIEW v; END $a$;")).toEqual(["drop_other"]);
    });

    it("excerpt không bao giờ có nội dung chuỗi, kể cả trong thân $$", () => {
      const sql = "DO $$ BEGIN DELETE FROM \"Activity\" WHERE \"meta\" = 'bí mật trong body'; END $$;";
      const findings = findUnsafeStatements(sql);
      expect(findings.map((finding) => finding.kind)).toEqual(["delete"]);
      for (const finding of findings) expect(finding.excerpt).not.toContain("bí mật");
      const dynamic = findUnsafeStatements("DO $$ BEGIN EXECUTE 'DROP TABLE bí_mật'; END $$;");
      for (const finding of dynamic) expect(finding.excerpt).not.toContain("bí_mật");
    });

    it("$$ dùng làm chuỗi không bị quét, không in ra (R24)", () => {
      const findings = findUnsafeStatements('UPDATE "C" SET v = $$ secret please rename me execute $$;');
      expect(findings).toEqual([]);
      const mixed = findUnsafeStatements('DELETE FROM "C" WHERE v = $$ secret $$;');
      expect(mixed.map((finding) => finding.kind)).toEqual(["delete"]);
      for (const finding of mixed) expect(finding.excerpt).not.toContain("secret");
    });

    it("thân DO / function được quét, excerpt giấu chuỗi (R24)", () => {
      const findings = findUnsafeStatements("DO $$ BEGIN DELETE FROM \"T\" WHERE x = 'secret'; END $$;");
      expect(findings.map((finding) => finding.kind)).toEqual(["delete"]);
      for (const finding of findings) expect(finding.excerpt).not.toContain("secret");
      expect(kinds("DO LANGUAGE plpgsql $$ BEGIN DROP TABLE t; END $$;")).toEqual(["drop_table"]);
      expect(kinds("CREATE OR REPLACE PROCEDURE p() LANGUAGE plpgsql AS $p$ BEGIN TRUNCATE t; END $p$;")).toEqual([
        "truncate",
      ]);
      expect(kinds("DO $$ BEGIN EXECUTE $q$ DROP TABLE x $q$; END $$;")).toEqual(["dynamic_sql"]);
    });

    it("không lặp drop_other cho mệnh đề DROP cột (R23)", () => {
      expect(kinds('ALTER TABLE "T" DROP "a", DROP COLUMN "b", DROP CONSTRAINT "c";')).toEqual([
        "drop_column",
        "drop_column",
      ]);
    });

    it("file Prisma ~1 MB kiểm dưới 2 giây (R25)", () => {
      const block = [
        "-- CreateTable",
        'CREATE TABLE "T" (\n    "id" TEXT NOT NULL,\n    "name" TEXT NOT NULL,\n    CONSTRAINT "T_pkey" PRIMARY KEY ("id")\n);',
        "-- AddForeignKey",
        'ALTER TABLE "T" ADD CONSTRAINT "T_u_fkey" FOREIGN KEY ("u") REFERENCES "U"("id") ON DELETE CASCADE ON UPDATE CASCADE;',
        "DO $$ BEGIN PERFORM 1; END $$;",
        "",
      ].join("\n");
      const sql = block.repeat(5000);
      expect(sql.length).toBeGreaterThan(900_000);
      const started = performance.now();
      expect(checkMigrations([{ name: "big", sql }]).ok).toBe(true);
      expect(performance.now() - started).toBeLessThan(2000);
    });

    it("excerpt ngắn, một dòng, gộp khoảng trắng, giấu nội dung chuỗi", () => {
      const long = `DELETE FROM "Activity"\n   WHERE "meta" = 'bí mật' AND ${"x = 1 AND ".repeat(20)}y = 2;`;
      const [finding] = findUnsafeStatements(long);
      expect(finding?.kind).toBe("delete");
      expect(finding?.excerpt.length).toBeLessThanOrEqual(80);
      expect(finding?.excerpt).not.toMatch(/\n|\s{2}/);
      expect(finding?.excerpt.startsWith('DELETE FROM "Activity" WHERE "meta" =')).toBe(true);
      expect(finding?.excerpt).not.toContain("bí mật");
    });

    it("excerpt của mệnh đề ALTER TABLE có tên bảng", () => {
      const [finding] = findUnsafeStatements('ALTER TABLE "Task" ADD COLUMN "x" TEXT,\nDROP COLUMN "note";');
      expect(finding?.excerpt).toBe('ALTER TABLE "Task" … DROP COLUMN "note"');
    });
  });

  describe("findUnsafeStatements: SQL đúng dạng Prisma sinh", () => {
    it("tạo lại enum (đổi giá trị enum) bị chặn", () => {
      const sql = [
        "-- AlterEnum",
        "BEGIN;",
        "CREATE TYPE \"Role_new\" AS ENUM ('ADMIN', 'MEMBER');",
        'ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");',
        'ALTER TYPE "Role" RENAME TO "Role_old";',
        'ALTER TYPE "Role_new" RENAME TO "Role";',
        'DROP TYPE "Role_old";',
        "COMMIT;",
      ].join("\n");
      expect(kinds(sql)).toEqual(["alter_column_type", "rename", "rename", "drop_type"]);
    });

    it("String → Int (xoá rồi thêm lại cột) bị chặn", () => {
      const sql = [
        "/*",
        "  Warnings:",
        "",
        "  - You are about to drop the column `priority` on the `Task` table. All the data in the column will be lost.",
        "  - Added the required column `priority` to the `Task` table without a default value. This is not possible if the table is not empty.",
        "",
        "*/",
        "-- AlterTable",
        'ALTER TABLE "Task" DROP COLUMN "priority",',
        'ADD COLUMN     "priority" INTEGER NOT NULL;',
      ].join("\n");
      expect(kinds(sql)).toEqual(["drop_column", "add_column_not_null"]);
    });

    it("RenameIndex / RenamePrimaryKey / RenameForeignKey không bị chặn", () => {
      expect(kinds('-- RenameIndex\nALTER INDEX "Task_userId_idx" RENAME TO "Task_owner_idx";')).toEqual([]);
      expect(kinds('-- RenamePrimaryKey\nALTER TABLE "Task" RENAME CONSTRAINT "Task_pkey" TO "Todo_pkey";')).toEqual([]);
      expect(
        kinds('-- RenameForeignKey\nALTER TABLE "Task" RENAME CONSTRAINT "Task_userId_fkey" TO "Task_ownerId_fkey";'),
      ).toEqual([]);
    });

    it("thêm cột @default(autoincrement()) (SERIAL NOT NULL) không bị chặn", () => {
      expect(kinds('-- AlterTable\nALTER TABLE "Task" ADD COLUMN     "seq" SERIAL NOT NULL;')).toEqual([]);
      expect(kinds('ALTER TABLE "Task" ADD COLUMN "seq" BIGSERIAL NOT NULL;')).toEqual([]);
      expect(kinds('ALTER TABLE "Task" ADD "seq" smallserial NOT NULL;')).toEqual([]);
      expect(kinds('ALTER TABLE "Task" ADD COLUMN "serial" TEXT NOT NULL;')).toEqual(["add_column_not_null"]);
    });
  });

  describe("findUnsafeStatements: bỏ qua comment và chuỗi", () => {
    it("câu nguy hiểm trong comment -- không bị tính", () => {
      expect(kinds("-- DROP TABLE x;\nCREATE TABLE y (id int);")).toEqual([]);
      expect(kinds('CREATE INDEX "i" ON "t"("c"); -- TRUNCATE t')).toEqual([]);
    });

    it("khối /* Warnings: … */ của Prisma không bị tính", () => {
      const sql = [
        "/*",
        "  Warnings:",
        "",
        '  - You are about to drop the column `note` on the `Task` table. All the data in the column will be lost.',
        '  - DROP COLUMN "note"; DELETE FROM x; RENAME',
        "*/",
        "-- DropIndex",
        'DROP INDEX "Task_note_idx";',
      ].join("\n");
      expect(kinds(sql)).toEqual([]);
    });

    it("từ khoá nằm trong chuỗi hay tên trong ngoặc kép không bị tính", () => {
      expect(kinds(`INSERT INTO "Log" ("msg") VALUES ('DROP TABLE x; -- rename');`)).toEqual([]);
      expect(kinds('CREATE TABLE "drop column" ("rename" TEXT, "truncate" TEXT NOT NULL);')).toEqual([]);
      expect(kinds(`INSERT INTO t VALUES (E'it\\'s; DROP TABLE x');`)).toEqual([]);
    });

    it("ON DELETE CASCADE / ON UPDATE CASCADE không phải DELETE FROM", () => {
      const sql =
        'ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;';
      expect(kinds(sql)).toEqual([]);
    });
  });

  describe("findUnsafeStatements: câu được phép", () => {
    const allowed = [
      'DROP INDEX "Account_userId_idx";',
      'drop index if exists "a";',
      'ALTER TABLE "Task" DROP CONSTRAINT "Task_projectId_fkey";',
      'ALTER TABLE "Task" ALTER COLUMN "order" DROP DEFAULT;',
      'ALTER TABLE "Task" ALTER COLUMN "note" DROP NOT NULL;',
      'ALTER TABLE "Task" ALTER COLUMN "order" SET DEFAULT 0;',
      'ALTER TABLE "Task" ADD COLUMN "note" TEXT;',
      'ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "note" TEXT;',
      'ALTER TABLE "Task" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;',
      'ALTER TABLE "Task" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;',
      'ALTER TABLE "Task" ADD COLUMN "n" INTEGER NOT NULL GENERATED ALWAYS AS IDENTITY;',
      'CREATE TABLE "X" (\n  "id" TEXT NOT NULL,\n  CONSTRAINT "X_pkey" PRIMARY KEY ("id")\n);',
      'CREATE UNIQUE INDEX "a" ON "Account"("userId", "provider");',
      "CREATE TYPE \"Mood\" AS ENUM ('HAPPY', 'SAD');",
      "ALTER TYPE \"TaskStatus\" ADD VALUE 'BLOCKED';",
      'ALTER TABLE "Task" ADD CONSTRAINT "Task_x_key" UNIQUE ("x");',
      'ALTER TABLE "Task" ADD CONSTRAINT "c" CHECK ("order" >= 0) NOT VALID;',
      'ALTER TABLE "Task" ADD PRIMARY KEY ("id");',
      'UPDATE "Task" SET "notes" = "note";',
      'ALTER INDEX "a_idx" RENAME TO "b_idx";',
      'ALTER INDEX IF EXISTS "a_key" RENAME TO "b_key";',
      'ALTER INDEX "Task_pkey" RENAME TO "Todo_pkey";',
      'ALTER INDEX "Task_userId_fkey"RENAME TO "Task_ownerId_fkey";',
      'DO $$ BEGIN ALTER INDEX "a_idx" RENAME TO "b_idx"; END $$;',
      'ALTER TABLE "Task" ALTER COLUMN "n" DROP IDENTITY IF EXISTS;',
      'ALTER TABLE "Task" ALTER COLUMN "g" DROP EXPRESSION;',
      'DROP TRIGGER "t" ON "Task";',
      'DROP POLICY "p" ON "Task";',
      'UPDATE "C" SET v = $$ secret please rename me $$;',
      "INSERT INTO t VALUES ($q$ DROP TABLE x; DELETE FROM y $q$);",
      'ALTER TABLE "Task" RENAME CONSTRAINT "Task_pkey" TO "Todo_pkey";',
      'CREATE EXTENSION IF NOT EXISTS "citext";',
      'CREATE VIEW "V" AS SELECT 1;',
      "SET search_path TO public;",
      "CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;",
    ];

    it.each(allowed)("%s", (sql) => {
      expect(kinds(sql)).toEqual([]);
    });
  });

  describe("parseAllowMarker", () => {
    const entry = (kinds: readonly UnsafeKind[] | "all", reason: string) => ({ kinds, reason });

    it("dòng đánh dấu nêu loại và lý do", () => {
      const sql =
        '-- taskeo:allow-destructive   drop_column:   Xoá cột Task.legacyNote, code thôi dùng từ T050  \nALTER TABLE "Task" DROP COLUMN "legacyNote";';
      expect(parseAllowMarker(sql)).toEqual({
        present: true,
        entries: [entry(["drop_column"], "Xoá cột Task.legacyNote, code thôi dùng từ T050")],
      });
    });

    it("nhiều loại trong một dòng, và `all` cho mọi loại", () => {
      expect(parseAllowMarker("-- taskeo:allow-destructive drop_column , rename: gộp\nX;").entries).toEqual([
        entry(["drop_column", "rename"], "gộp"),
      ]);
      expect(parseAllowMarker("-- taskeo:allow-destructive all: dọn lớn\nX;").entries).toEqual([entry("all", "dọn lớn")]);
    });

    it.each([
      ["thiếu cả loại và lý do", "-- taskeo:allow-destructive\nDROP TABLE x;"],
      ["chỉ có lý do, không nêu loại (cú pháp cũ)", "-- taskeo:allow-destructive Xoá cột legacy\nDROP TABLE x;"],
      ["có loại nhưng thiếu lý do", "-- taskeo:allow-destructive drop_table:\nDROP TABLE x;"],
      ["có loại, dấu hai chấm, lý do toàn khoảng trắng", "-- taskeo:allow-destructive drop_table:   \nDROP TABLE x;"],
      ["loại không có trong danh sách", "-- taskeo:allow-destructive drop_everything: lý do\nDROP TABLE x;"],
      ["một loại lạ lẫn trong danh sách", "-- taskeo:allow-destructive drop_table, bogus: lý do\nDROP TABLE x;"],
      ["`all` lẫn với loại khác", "-- taskeo:allow-destructive all, rename: lý do\nDROP TABLE x;"],
    ])("sai cú pháp (%s) → present, không có entry nào", (_label, sql) => {
      expect(parseAllowMarker(sql)).toEqual({ present: true, entries: [] });
    });

    it("không có dòng đánh dấu", () => {
      expect(parseAllowMarker("DROP TABLE x;")).toEqual({ present: false, entries: [] });
      expect(parseAllowMarker("-- taskeo:allow-destructive-later drop_table: lý do\nDROP TABLE x;")).toEqual({
        present: false,
        entries: [],
      });
      expect(parseAllowMarker("SELECT 1; -- taskeo:allow-destructive drop_table: lý do không ở đầu dòng")).toEqual({
        present: false,
        entries: [],
      });
    });

    it("chỉ nhận comment -- thật đứng đầu dòng (có thể thụt lề)", () => {
      expect(parseAllowMarker("   \t-- taskeo:allow-destructive drop_table: lý do\nDROP TABLE x;")).toEqual({
        present: true,
        entries: [entry(["drop_table"], "lý do")],
      });
    });

    it.each([
      ["trong comment khối", "/*\n-- taskeo:allow-destructive drop_table: lý do\n*/\nDROP TABLE x;"],
      ["trong comment khối lồng nhau", "/* a /* b */\n-- taskeo:allow-destructive drop_table: lý do\n*/\nDROP TABLE x;"],
      ["trong chuỗi '…'", "INSERT INTO t VALUES ('\n-- taskeo:allow-destructive drop_table: lý do\n');\nDROP TABLE x;"],
      ["trong tên \"…\"", 'CREATE TABLE "\n-- taskeo:allow-destructive drop_table: lý do\n" (id int);\nDROP TABLE x;'],
      ["trong thân $$", "DO $$\n-- taskeo:allow-destructive drop_table: lý do\nBEGIN DROP TABLE x; END $$;"],
      ["trong thân $tag$", "DO $t$\n  -- taskeo:allow-destructive drop_table: lý do\nBEGIN DROP TABLE x; END $t$;"],
      ["sau comment khối trên cùng dòng", "/* x */ -- taskeo:allow-destructive drop_table: lý do\nDROP TABLE x;"],
    ])("đánh dấu %s không được tính", (_label, sql) => {
      expect(parseAllowMarker(sql)).toEqual({ present: false, entries: [] });
      expect(checkMigrations([{ name: "m1", sql }]).ok).toBe(false);
    });

    it("nhiều dòng đánh dấu: gom các dòng hợp lệ, bỏ dòng sai", () => {
      const sql = "-- taskeo:allow-destructive\n-- taskeo:allow-destructive drop_table: lý do thật\nDROP TABLE x;";
      expect(parseAllowMarker(sql)).toEqual({ present: true, entries: [entry(["drop_table"], "lý do thật")] });
    });

    it("\\r đơn lẻ cũng bắt đầu dòng mới (R17)", () => {
      expect(parseAllowMarker("SELECT 1;\r-- taskeo:allow-destructive drop_table: lý do\rDROP TABLE x;").entries).toEqual([
        entry(["drop_table"], "lý do"),
      ]);
      const sql = "-- taskeo:allow-destructive drop_table: lý do\rDROP TABLE x;";
      expect(checkMigrations([{ name: "m1", sql }]).allowed.map((item) => item.reason)).toEqual(["lý do"]);
    });

    it("chấp nhận xuống dòng CRLF", () => {
      expect(parseAllowMarker("-- taskeo:allow-destructive drop_table: lý do\r\nDROP TABLE x;\r\n").entries).toEqual([
        entry(["drop_table"], "lý do"),
      ]);
      expect(kinds('-- x\r\nALTER TABLE "T" DROP "a";\r\n')).toEqual(["drop_column"]);
    });
  });

  describe("checkMigrations", () => {
    const drop = 'ALTER TABLE "Task" DROP COLUMN "legacyNote";';
    const mark = (kinds: string, sql: string) => `-- taskeo:allow-destructive ${kinds}: lý do\n${sql}`;

    it("migration an toàn → ok", () => {
      const result = checkMigrations([{ name: "20260101000000_safe", sql: 'CREATE TABLE "A" ("id" TEXT);' }]);
      expect(result).toEqual({ ok: true, problems: [], allowed: [] });
    });

    it("câu nguy hiểm có đánh dấu đúng loại kèm lý do → ok, ghi vào allowed", () => {
      const result = checkMigrations([
        { name: "20260101000000_drop_legacy", sql: `-- taskeo:allow-destructive drop_column: code thôi dùng từ T050\n${drop}` },
      ]);
      expect(result.ok).toBe(true);
      expect(result.problems).toEqual([]);
      expect(result.allowed).toEqual([
        {
          name: "20260101000000_drop_legacy",
          reason: "code thôi dùng từ T050",
          findings: [{ kind: "drop_column", excerpt: 'ALTER TABLE "Task" DROP COLUMN "legacyNote"' }],
        },
      ]);
    });

    it("câu nguy hiểm không đánh dấu → problem unmarked", () => {
      const result = checkMigrations([{ name: "20260101000000_drop_legacy", sql: drop }]);
      expect(result.ok).toBe(false);
      expect(result.problems).toEqual([
        {
          name: "20260101000000_drop_legacy",
          reason: "unmarked",
          findings: [{ kind: "drop_column", excerpt: 'ALTER TABLE "Task" DROP COLUMN "legacyNote"' }],
        },
      ]);
    });

    it.each([
      ["thiếu loại và lý do", "-- taskeo:allow-destructive"],
      ["cú pháp cũ: chỉ có lý do", "-- taskeo:allow-destructive code thôi dùng"],
      ["thiếu lý do", "-- taskeo:allow-destructive drop_column:"],
      ["loại lạ", "-- taskeo:allow-destructive drop_stuff: lý do"],
    ])("đánh dấu sai cú pháp (%s) → problem marker_invalid", (_label, marker) => {
      const result = checkMigrations([{ name: "m1", sql: `${marker}\n${drop}` }]);
      expect(result.ok).toBe(false);
      expect(result.problems.map((problem) => problem.reason)).toEqual(["marker_invalid"]);
    });

    // R9 (T126): đánh dấu cho một loại không cho qua loại khác trong cùng file.
    it("đánh dấu drop_column KHÔNG cho qua DROP TABLE cùng file → kind_not_covered, chỉ liệt kê câu chưa được phép", () => {
      const result = checkMigrations([{ name: "m1", sql: mark("drop_column", `${drop}\nDROP TABLE "Old";`) }]);
      expect(result.ok).toBe(false);
      expect(result.allowed).toEqual([]);
      expect(result.problems).toEqual([
        { name: "m1", reason: "kind_not_covered", findings: [{ kind: "drop_table", excerpt: 'DROP TABLE "Old"' }] },
      ]);
    });

    it("nêu tên đủ hai loại (một dòng hoặc hai dòng) → ok", () => {
      const both = `${drop}\nDROP TABLE "Old";`;
      expect(checkMigrations([{ name: "m1", sql: mark("drop_column, drop_table", both) }]).ok).toBe(true);
      const twoLines = `-- taskeo:allow-destructive drop_column: lý do một\n-- taskeo:allow-destructive drop_table: lý do hai\n${both}`;
      const result = checkMigrations([{ name: "m1", sql: twoLines }]);
      expect(result.ok).toBe(true);
      expect(result.allowed[0]?.reason).toBe("lý do một; lý do hai");
    });

    it("`all` cho qua mọi loại", () => {
      expect(checkMigrations([{ name: "m1", sql: mark("all", `${drop}\nDROP TABLE "Old";\nTRUNCATE "A";`) }]).ok).toBe(true);
    });

    it("lý do trong allowed chỉ gồm các dòng đánh dấu thật sự được dùng", () => {
      const sql = `-- taskeo:allow-destructive truncate: không dùng tới\n-- taskeo:allow-destructive drop_column: xoá cột\n${drop}`;
      expect(checkMigrations([{ name: "m1", sql }]).allowed[0]?.reason).toBe("xoá cột");
    });

    it("dòng đánh dấu trên migration an toàn không gây lỗi", () => {
      expect(checkMigrations([{ name: "m1", sql: "-- taskeo:allow-destructive\nCREATE TABLE a (id int);" }]).ok).toBe(true);
    });

    it("kiểm từng migration riêng: đánh dấu ở migration này không cho phép migration khác", () => {
      const result = checkMigrations([
        { name: "m1", sql: mark("drop_column", drop) },
        { name: "m2", sql: "TRUNCATE a;" },
      ]);
      expect(result.ok).toBe(false);
      expect(result.problems.map((problem) => problem.name)).toEqual(["m2"]);
      expect(result.allowed.map((entry) => entry.name)).toEqual(["m1"]);
    });

    it("hai migration thật trong prisma/migrations qua kiểm", () => {
      const migrationsDir = path.resolve(import.meta.dirname, "../../../prisma/migrations");
      const migrations = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => ({
          name: entry.name,
          sql: readFileSync(path.join(migrationsDir, entry.name, "migration.sql"), "utf8"),
        }));
      expect(migrations.map((migration) => migration.name)).toEqual(
        expect.arrayContaining(["20261124072351_init", "20261126162202_account_unique_user_provider"]),
      );
      const result = checkMigrations(migrations);
      expect(result.problems).toEqual([]);
      expect(result.ok).toBe(true);
    });
  });

  describe("formatProblems", () => {
    it("in tên thư mục, loại câu lệnh, đoạn trích và cách đánh dấu theo đúng các loại bị chặn", () => {
      const result = checkMigrations([
        { name: "20260101000000_drop_legacy", sql: 'ALTER TABLE "Task" DROP COLUMN "legacyNote";\nTRUNCATE "Activity";' },
        { name: "20260102000000_no_reason", sql: '-- taskeo:allow-destructive\nDROP TABLE "Old";' },
      ]);
      const lines = formatProblems(result);
      const text = lines.join("\n");
      expect(text).toContain("20260101000000_drop_legacy");
      expect(text).toContain('ALTER TABLE "Task" DROP COLUMN "legacyNote"');
      expect(text).toContain('TRUNCATE "Activity"');
      expect(text).toContain("20260102000000_no_reason");
      expect(text).toContain('DROP TABLE "Old"');
      expect(text).toContain("-- taskeo:allow-destructive drop_column, truncate, drop_table: <lý do>");
      expect(text).toContain("docs/03-database.md");
      expect(text).toMatch(/xoá cột/i);
      expect(text).toMatch(/sai cú pháp/i);
    });

    it("migration có đánh dấu nhưng thiếu một loại → báo đúng loại chưa được nêu", () => {
      const text = formatProblems(
        checkMigrations([{ name: "m1", sql: '-- taskeo:allow-destructive drop_column: lý do\nALTER TABLE "T" DROP COLUMN "a";\nTRUNCATE "T";' }]),
      ).join("\n");
      expect(text).toMatch(/không nêu tên các loại/);
      expect(text).toContain('TRUNCATE "T"');
      expect(text).not.toContain('DROP COLUMN "a"');
      expect(text).toContain("-- taskeo:allow-destructive truncate: <lý do>");
    });

    it("không có problem → không in gì", () => {
      expect(formatProblems({ ok: true, problems: [], allowed: [] })).toEqual([]);
    });
  });

  // T126 · R28–R32: các cách lách / làm chậm bộ quét mà review T049 nêu.
  describe("thân hàm / DO viết bằng chuỗi '…' (R28)", () => {
    it.each([
      ["CREATE FUNCTION … AS '…'", `CREATE FUNCTION f() RETURNS void AS 'DROP TABLE "X"' LANGUAGE sql;`],
      ["CREATE OR REPLACE PROCEDURE … AS '…'", `CREATE OR REPLACE PROCEDURE p() AS 'TRUNCATE "X"' LANGUAGE sql;`],
      ["DO '…'", `DO 'BEGIN DROP TABLE "X"; END';`],
      ["DO LANGUAGE plpgsql '…'", `DO LANGUAGE plpgsql 'BEGIN DROP TABLE "X"; END';`],
      ["E'…' có \\'", `CREATE FUNCTION f() RETURNS void AS E'BEGIN DROP TABLE \\'X\\'; END' LANGUAGE plpgsql;`],
      ["nháy kép đôi ''", `CREATE FUNCTION f() RETURNS void AS 'DELETE FROM ''Task'' ' LANGUAGE sql;`],
    ])("%s: câu nguy hiểm bên trong bị bắt", (_label, sql) => {
      expect(kinds(sql).length).toBeGreaterThan(0);
    });

    it("loại bị bắt đúng với nội dung (drop_table / truncate / delete)", () => {
      expect(kinds(`CREATE FUNCTION f() RETURNS void AS 'DROP TABLE "X"' LANGUAGE sql;`)).toContain("drop_table");
      expect(kinds(`CREATE PROCEDURE p() AS 'TRUNCATE "X"' LANGUAGE sql;`)).toContain("truncate");
      expect(kinds(`DO 'BEGIN EXECUTE x; END';`)).toContain("dynamic_sql");
    });

    it.each([
      ["chuỗi dữ liệu thường", `INSERT INTO "T" VALUES ('DROP TABLE "X"');`],
      ["AS ngoài hàm", `SELECT 1 AS "DROP TABLE x";`],
      ["comment của hàm", `CREATE FUNCTION f() RETURNS int AS 'SELECT 1' LANGUAGE sql;`],
      ["chuỗi sau LANGUAGE", `CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT 1';`],
      ["DO là một phần của từ khác", `SELECT REDO 'DROP TABLE x';`],
    ])("không báo nhầm: %s", (_label, sql) => {
      expect(kinds(sql)).toEqual([]);
    });
  });

  describe("định danh / tag ngoài ASCII (R30)", () => {
    it("tag dollar quote có ký tự ngoài ASCII vẫn được quét", () => {
      expect(kinds('DO $é$ BEGIN DROP TABLE "Task"; END $é$;')).toEqual(["drop_table"]);
    });

    it("`AS é$$` không làm bộ quét hiểu nhầm `$$` là mở dollar quote (không lọt DROP phía sau)", () => {
      expect(kinds('SELECT 1 AS é$$; DROP TABLE "Task"; SELECT 2 AS é$$;')).toContain("drop_table");
    });
  });

  describe("không dấu cách giữa từ khoá và tên (R31)", () => {
    it.each([
      ['ALTER TABLE ONLY"T" ALTER COLUMN "a" TYPE int;', "alter_column_type"],
      ['ALTER TABLE IF EXISTS"T" ALTER COLUMN "a" TYPE int;', "alter_column_type"],
      ['ALTER TABLE ONLY"T" ADD COLUMN "a" TEXT NOT NULL;', "add_column_not_null"],
      ['ALTER TABLE IF EXISTS ONLY"T" ALTER COLUMN "a" SET NOT NULL;', "set_not_null"],
      ['ALTER TABLE"T" DROP COLUMN "a";', "drop_column"],
    ] as const)("%s → %s", (sql, kind) => {
      expect(kinds(sql)).toContain(kind);
    });
  });

  describe("DO / AS ngay trước thân không khớp giữa một từ dài (R32)", () => {
    it("tiền tố dài đúng 200+ ký tự kết thúc bằng từ chứa DO không bị coi là khối DO", () => {
      const padding = "x".repeat(300);
      expect(kinds(`SELECT ${padding}REDO $$ DROP TABLE "X" $$;`)).toEqual([]);
    });

    it("khối DO có tiền tố dài vẫn được nhận ra", () => {
      const padding = "x ".repeat(300);
      expect(kinds(`SELECT ${padding};\nDO $$ BEGIN DROP TABLE "X"; END $$;`)).toEqual(["drop_table"]);
    });
  });

  describe("đầu vào lớn không làm chậm bậc hai (R29)", () => {
    // Bản cũ (chuẩn hoá cả tiền tố mỗi lần gặp `$$` sau AS; regex `.*` backtrack) mất ~5 s và ~1,3 s cho hai ca
    // dưới; bản đã sửa ~60 ms và ~15 ms. 1,5 s đủ rộng cho máy chậm mà vẫn đỏ với bản cũ ở ca `$$`.
    const BUDGET_MS = 1500;
    function timed(sql: string): number {
      const start = performance.now();
      findUnsafeStatements(sql);
      return performance.now() - start;
    }

    it("rất nhiều `AS $$…$$` trong một câu CREATE FUNCTION", () => {
      const sql = `CREATE FUNCTION f() RETURNS text ${"AS $$ a $$ ".repeat(15000)} LANGUAGE sql;`;
      expect(timed(sql)).toBeLessThan(BUDGET_MS);
    });

    it("rất nhiều `MERGE INTO` không có DELETE", () => {
      expect(timed(`${"MERGE INTO t USING s ON x WHEN MATCHED THEN UPDATE SET a = 1 ".repeat(8000)};`)).toBeLessThan(BUDGET_MS);
    });

    it("rất nhiều chuỗi '…' trong một câu INSERT", () => {
      expect(timed(`INSERT INTO t VALUES ${"('a','b','c'),".repeat(20000)} ('d','e','f');`)).toBeLessThan(BUDGET_MS);
    });

    it("MERGE INTO … DELETE vẫn bị bắt", () => {
      expect(kinds("MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN DELETE;")).toContain("delete");
    });
  });
});
