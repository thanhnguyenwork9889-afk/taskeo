// Logic thuần kiểm migration trước khi build Production chạy `prisma migrate deploy` (T049):
// bỏ comment SQL, tìm câu lệnh phá dữ liệu / phá code đang chạy / hỏng trên bảng đã có dữ liệu,
// đọc dòng đánh dấu `-- taskeo:allow-destructive <lý do>` và gom kết quả để in. Phần I/O (đọc
// `prisma/migrations/*/migration.sql`, in ra, mã thoát) nằm ở script trong `scripts/`; file này nhận
// chuỗi SQL qua tham số nên test được mà không cần DB hay file thật.
//
// Ràng buộc giống `token-key-rotation.mts`: script Node import thẳng file này (type stripping, Node 24),
// nên đuôi `.mts`, không import gì, không `server-only`, không `@/`, không Prisma, không đọc
// process.env hay fs, chỉ dùng cú pháp TS xoá được (không enum, namespace, parameter property).
//
// Cách nhận diện: quét từng ký tự để biết đâu là comment (`--`, `/* */` lồng nhau), chuỗi `'…'`
// (kể cả `E'…'` có `\`), tên trong ngoặc kép `"…"` và dollar quote `$tag$…$tag$`. Nội dung chuỗi và
// tên trong ngoặc kép được che (thay bằng `_`, giữ nguyên độ dài) trước khi so từ khoá, nên tên cột
// `"rename"` hay giá trị `'DROP TABLE'` không bị tính. Thân dollar quote **không** bị che: câu nguy
// hiểm trong khối `DO $$ … $$` vẫn bị bắt (thà chặn nhầm rồi đánh dấu, còn hơn lọt).
//
// Đầu ra (`excerpt`, `formatProblems`) chỉ có tên thư mục migration, loại câu lệnh và một đoạn trích
// ngắn của câu SQL với nội dung chuỗi `'…'` đã bị giấu; không bao giờ có biến môi trường.

export type UnsafeKind =
  | "drop_table"
  | "drop_column"
  | "drop_type"
  | "drop_schema"
  | "truncate"
  | "delete"
  | "rename"
  | "alter_column_type"
  | "set_not_null"
  | "add_column_not_null";

export type UnsafeStatement = { kind: UnsafeKind; excerpt: string };

export type AllowMarker = { present: boolean; reason: string };

export type MigrationInput = { name: string; sql: string };

export type ProblemReason = "unmarked" | "marker_without_reason";

export type MigrationProblem = { name: string; reason: ProblemReason; findings: UnsafeStatement[] };

export type AllowedMigration = { name: string; reason: string; findings: UnsafeStatement[] };

export type MigrationCheckResult = {
  ok: boolean;
  /** Migration có câu nguy hiểm mà không có dòng đánh dấu hợp lệ → chặn build. */
  problems: MigrationProblem[];
  /** Migration có câu nguy hiểm, được phép nhờ dòng đánh dấu có lý do (để script in ra log build). */
  allowed: AllowedMigration[];
};

export const UNSAFE_KIND_LABELS: Record<UnsafeKind, string> = {
  drop_table: "xoá bảng (mất dữ liệu)",
  drop_column: "xoá cột (mất dữ liệu)",
  drop_type: "xoá kiểu / enum (mất dữ liệu)",
  drop_schema: "xoá schema (mất dữ liệu)",
  truncate: "TRUNCATE (mất dữ liệu)",
  delete: "DELETE FROM (mất dữ liệu)",
  rename: "đổi tên (phá code đang chạy)",
  alter_column_type: "đổi kiểu cột (phá code đang chạy)",
  set_not_null: "SET NOT NULL (hỏng trên bảng đã có dữ liệu)",
  add_column_not_null: "thêm cột NOT NULL không có DEFAULT (hỏng trên bảng đã có dữ liệu)",
};

export const ALLOW_MARKER = "-- taskeo:allow-destructive";

const EXCERPT_MAX = 80;

// ---------------------------------------------------------------------------------------------
// Quét SQL

type TokenType = "code" | "line_comment" | "block_comment" | "single" | "double" | "dollar";
type Token = { type: TokenType; start: number; end: number };

const IDENT_CHAR = /[A-Za-z0-9_$]/;
const DOLLAR_TAG = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/;

function isIdentChar(char: string | undefined): boolean {
  return char !== undefined && IDENT_CHAR.test(char);
}

/** Chia SQL thành các đoạn code / comment / chuỗi liền nhau, phủ kín từ đầu đến cuối. */
function scan(sql: string): Token[] {
  const tokens: Token[] = [];
  let codeStart = 0;
  let i = 0;

  const push = (type: TokenType, start: number, end: number) => {
    if (codeStart < start) tokens.push({ type: "code", start: codeStart, end: start });
    tokens.push({ type, start, end });
    codeStart = end;
    i = end;
  };

  while (i < sql.length) {
    const char = sql[i];
    const next = sql[i + 1];

    if (char === "-" && next === "-") {
      const newline = sql.indexOf("\n", i + 2);
      push("line_comment", i, newline === -1 ? sql.length : newline);
    } else if (char === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < sql.length && depth > 0) {
        if (sql[j] === "/" && sql[j + 1] === "*") {
          depth += 1;
          j += 2;
        } else if (sql[j] === "*" && sql[j + 1] === "/") {
          depth -= 1;
          j += 2;
        } else {
          j += 1;
        }
      }
      push("block_comment", i, j);
    } else if (char === "'") {
      const prev = sql[i - 1];
      const escapeString = (prev === "E" || prev === "e") && !isIdentChar(sql[i - 2]);
      let j = i + 1;
      while (j < sql.length) {
        if (escapeString && sql[j] === "\\") {
          j += 2;
        } else if (sql[j] === "'" && sql[j + 1] === "'") {
          j += 2;
        } else if (sql[j] === "'") {
          j += 1;
          break;
        } else {
          j += 1;
        }
      }
      push("single", i, Math.min(j, sql.length));
    } else if (char === '"') {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === '"' && sql[j + 1] === '"') {
          j += 2;
        } else if (sql[j] === '"') {
          j += 1;
          break;
        } else {
          j += 1;
        }
      }
      push("double", i, Math.min(j, sql.length));
    } else if (char === "$" && !isIdentChar(sql[i - 1])) {
      const tag = DOLLAR_TAG.exec(sql.slice(i))?.[0];
      if (tag === undefined) {
        i += 1;
      } else {
        const close = sql.indexOf(tag, i + tag.length);
        push("dollar", i, close === -1 ? sql.length : close + tag.length);
      }
    } else {
      i += 1;
    }
  }
  if (codeStart < sql.length) tokens.push({ type: "code", start: codeStart, end: sql.length });
  return tokens;
}

/**
 * Bỏ comment `-- …` (giữ ký tự xuống dòng) và `/* … *\/` (lồng nhau được, thay bằng một dấu cách).
 * `--` / `/*` nằm trong chuỗi, tên trong ngoặc kép hay dollar quote không phải comment.
 */
export function stripSqlComments(sql: string): string {
  let out = "";
  for (const token of scan(sql)) {
    if (token.type === "line_comment") continue;
    out += token.type === "block_comment" ? " " : sql.slice(token.start, token.end);
  }
  return out;
}

/**
 * Bản che của SQL (đã bỏ comment): nội dung chuỗi `'…'` và tên `"…"` thành `_`, cùng độ dài với
 * bản gốc; kèm mảng đánh dấu ký tự nằm trong chuỗi / tên / dollar quote (không tách câu ở đó).
 */
function maskSql(sql: string): { masked: string; quoted: boolean[] } {
  let masked = "";
  const quoted: boolean[] = new Array<boolean>(sql.length).fill(false);
  for (const token of scan(sql)) {
    const text = sql.slice(token.start, token.end);
    if (token.type === "single" || token.type === "double") {
      const quote = text[0] ?? "";
      const closed = text.length >= 2 && text.endsWith(quote);
      const innerLength = text.length - 1 - (closed ? 1 : 0);
      masked += quote + "_".repeat(innerLength) + (closed ? quote : "");
    } else {
      masked += text;
    }
    if (token.type !== "code") quoted.fill(true, token.start, token.end);
  }
  return { masked, quoted };
}

type Range = { start: number; end: number };

/** Tách [start, end) tại `separator` nằm ngoài chuỗi (và ngoài ngoặc đơn nếu `topLevelOnly`). */
function splitRange(
  masked: string,
  quoted: boolean[],
  range: Range,
  separator: string,
  topLevelOnly: boolean,
): Range[] {
  const parts: Range[] = [];
  let depth = 0;
  let partStart = range.start;
  for (let i = range.start; i < range.end; i += 1) {
    if (quoted[i]) continue;
    const char = masked[i];
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === separator && (!topLevelOnly || depth === 0)) {
      parts.push({ start: partStart, end: i });
      partStart = i + 1;
    }
  }
  parts.push({ start: partStart, end: range.end });
  return parts.filter((part) => masked.slice(part.start, part.end).trim() !== "");
}

// ---------------------------------------------------------------------------------------------
// Luật nhận diện (so trên bản che, đã gộp khoảng trắng thành một dấu cách và viết hoa)

/** Tìm ở bất kỳ đâu trong câu / mệnh đề (kể cả trong thân `DO $$ … $$`). */
const ANYWHERE_RULES: [UnsafeKind, RegExp][] = [
  ["drop_table", /\bDROP TABLE\b/],
  ["drop_column", /\bDROP COLUMN\b/],
  ["drop_type", /\bDROP TYPE\b/],
  ["drop_schema", /\bDROP SCHEMA\b/],
  ["truncate", /\bTRUNCATE\b/],
  ["delete", /\bDELETE FROM\b/],
  ["rename", /\bRENAME\b/],
  ["alter_column_type", /\bALTER COLUMN \S+ (?:SET DATA )?TYPE\b/],
  ["set_not_null", /\bSET NOT NULL\b/],
];

const ADD_NON_COLUMN = /^ADD (?:CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE)\b/;

/** Luật riêng cho từng mệnh đề của `ALTER TABLE` (từ khoá `COLUMN` là tuỳ chọn trong Postgres). */
function clauseKinds(clause: string): UnsafeKind[] {
  const kinds: UnsafeKind[] = [];
  if (/^DROP (?!CONSTRAINT\b)/.test(clause)) kinds.push("drop_column");
  if (/^ALTER (?:COLUMN )?\S+ (?:SET DATA )?TYPE\b/.test(clause)) kinds.push("alter_column_type");
  if (/^ALTER (?:COLUMN )?\S+ SET NOT NULL\b/.test(clause)) kinds.push("set_not_null");
  if (
    /^ADD /.test(clause) &&
    !ADD_NON_COLUMN.test(clause) &&
    /\bNOT NULL\b/.test(clause) &&
    !/\b(?:DEFAULT|GENERATED)\b/.test(clause)
  ) {
    kinds.push("add_column_not_null");
  }
  return kinds;
}

function anywhereKinds(text: string): UnsafeKind[] {
  return ANYWHERE_RULES.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toUpperCase();
}

const ALTER_TABLE_HEADER = /^\s*ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?\S+?(?:\s*\*)?\s+/i;

// ---------------------------------------------------------------------------------------------
// Đoạn trích

/** Gộp khoảng trắng, giấu nội dung chuỗi `'…'` (có thể là dữ liệu), cắt còn tối đa 80 ký tự. */
function excerptOf(...parts: string[]): string {
  const text = parts
    .map((part) => {
      let out = "";
      for (const token of scan(part)) {
        out += token.type === "single" ? "'…'" : part.slice(token.start, token.end);
      }
      return out.replace(/\s+/g, " ").trim();
    })
    .join(" … ");
  return text.length <= EXCERPT_MAX ? text : `${text.slice(0, EXCERPT_MAX - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------------------------
// API

/**
 * Câu lệnh nguy hiểm trong một file migration (comment được bỏ trước, nên truyền SQL thô cũng được).
 * Mỗi câu (tách bằng `;` ngoài chuỗi) trả mỗi loại một lần; `ALTER TABLE` nhiều mệnh đề (Prisma nối
 * bằng dấu phẩy) được xét từng mệnh đề, nên `ADD COLUMN "a" … NOT NULL, ADD COLUMN "b" … NOT NULL
 * DEFAULT 0` chỉ bắt mệnh đề của `"a"`.
 */
export function findUnsafeStatements(sql: string): UnsafeStatement[] {
  const stripped = stripSqlComments(sql);
  const { masked, quoted } = maskSql(stripped);
  const findings: UnsafeStatement[] = [];

  for (const statement of splitRange(masked, quoted, { start: 0, end: masked.length }, ";", false)) {
    const statementMasked = masked.slice(statement.start, statement.end);
    const header = ALTER_TABLE_HEADER.exec(statementMasked);

    if (header === null) {
      for (const kind of anywhereKinds(normalize(statementMasked))) {
        findings.push({ kind, excerpt: excerptOf(stripped.slice(statement.start, statement.end)) });
      }
      continue;
    }

    const headerEnd = statement.start + header[0].length;
    const headerText = stripped.slice(statement.start, headerEnd);
    const clauses = splitRange(masked, quoted, { start: headerEnd, end: statement.end }, ",", true);
    clauses.forEach((clause, index) => {
      const normalized = normalize(masked.slice(clause.start, clause.end));
      const kinds = new Set<UnsafeKind>([...clauseKinds(normalized), ...anywhereKinds(normalized)]);
      if (kinds.size === 0) return;
      const excerpt =
        index === 0
          ? excerptOf(stripped.slice(statement.start, clause.end))
          : excerptOf(headerText, stripped.slice(clause.start, clause.end));
      for (const kind of kinds) findings.push({ kind, excerpt });
    });
  }
  return findings;
}

const MARKER_LINE = /^\s*--\s*taskeo:allow-destructive(?:\s+(.*))?$/;

/**
 * Dòng `-- taskeo:allow-destructive <lý do>` trong SQL thô (đứng riêng một dòng). Nhiều dòng thì lấy
 * lý do không rỗng đầu tiên. `present: true` với `reason: ""` nghĩa là có đánh dấu nhưng thiếu lý do.
 */
export function parseAllowMarker(sql: string): AllowMarker {
  let present = false;
  for (const line of sql.split(/\r?\n/)) {
    const match = MARKER_LINE.exec(line);
    if (match === null) continue;
    present = true;
    const reason = (match[1] ?? "").trim();
    if (reason !== "") return { present, reason };
  }
  return { present, reason: "" };
}

/** Kiểm từng migration riêng: dòng đánh dấu chỉ có hiệu lực trong chính file của nó. */
export function checkMigrations(migrations: MigrationInput[]): MigrationCheckResult {
  const problems: MigrationProblem[] = [];
  const allowed: AllowedMigration[] = [];
  for (const { name, sql } of migrations) {
    const findings = findUnsafeStatements(sql);
    if (findings.length === 0) continue;
    const marker = parseAllowMarker(sql);
    if (marker.reason !== "") {
      allowed.push({ name, reason: marker.reason, findings });
    } else {
      problems.push({ name, reason: marker.present ? "marker_without_reason" : "unmarked", findings });
    }
  }
  return { ok: problems.length === 0, problems, allowed };
}

const PROBLEM_REASON_LABELS: Record<ProblemReason, string> = {
  unmarked: "chưa có dòng đánh dấu",
  marker_without_reason: "có dòng đánh dấu nhưng thiếu lý do",
};

/** Các dòng tiếng Việt mô tả migration bị chặn; rỗng khi không có gì bị chặn. */
export function formatProblems(result: MigrationCheckResult): string[] {
  if (result.problems.length === 0) return [];
  const lines = ["Migration có câu lệnh nguy hiểm, bị chặn:"];
  for (const problem of result.problems) {
    lines.push(`  ${problem.name}: ${PROBLEM_REASON_LABELS[problem.reason]}`);
    for (const finding of problem.findings) {
      lines.push(`    - ${UNSAFE_KIND_LABELS[finding.kind]}: ${finding.excerpt}`);
    }
  }
  lines.push(
    `Nếu đây là bước "xoá sau" có chủ ý, thêm vào migration.sql (trước khi nó được áp ở bất kỳ đâu) một dòng:`,
    `  ${ALLOW_MARKER} <lý do>`,
    "Quy tắc thêm trước, xoá sau: docs/03-database.md (mục \"Thêm trước, xoá sau\").",
  );
  return lines;
}
