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
// (kể cả `E'…'` có `\`), tên trong ngoặc kép `"…"` và dollar quote `$tag$…$tag$`. Nội dung chuỗi, tên
// trong ngoặc kép và thân dollar quote được che (thay bằng `_`, giữ nguyên độ dài) trước khi so từ
// khoá, nên tên cột `"rename"` hay giá trị `'DROP TABLE'` không bị tính. Thân mỗi dollar quote (khối
// `DO $$ … $$`, thân function, cả `$$…$$` dùng làm chuỗi) được quét lại như một đoạn SQL riêng với
// đủ mọi luật (kể cả luật theo mệnh đề `ALTER TABLE`), thêm luật `EXECUTE` = SQL động, vì nội dung
// chuỗi đưa vào `EXECUTE` không kiểm được. Thà chặn nhầm rồi đánh dấu, còn hơn lọt.
//
// Dòng đánh dấu chỉ tính khi là comment `--` thật (không nằm trong comment khối, chuỗi, tên trong
// ngoặc kép hay thân dollar quote) và đứng đầu dòng (trước nó chỉ có khoảng trắng).
//
// Đầu ra (`excerpt`, `formatProblems`) chỉ có tên thư mục migration, loại câu lệnh và một đoạn trích
// ngắn của câu SQL với nội dung chuỗi `'…'` đã bị giấu (thân dollar quote thay bằng `$…$`, câu nguy
// hiểm bên trong có đoạn trích riêng, cũng đã giấu chuỗi); không bao giờ có biến môi trường.

export type UnsafeKind =
  | "drop_table"
  | "drop_column"
  | "drop_type"
  | "drop_schema"
  | "drop_other"
  | "truncate"
  | "delete"
  | "rename"
  | "alter_column_type"
  | "set_not_null"
  | "add_column_not_null"
  | "set_schema"
  | "dynamic_sql";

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
  drop_other:
    "xoá đối tượng khác (sequence, domain, extension, view, function — CASCADE có thể xoá cột phụ thuộc)",
  truncate: "TRUNCATE (mất dữ liệu)",
  delete: "DELETE FROM (mất dữ liệu)",
  rename: "đổi tên (phá code đang chạy)",
  alter_column_type: "đổi kiểu cột (phá code đang chạy)",
  set_not_null: "SET NOT NULL (hỏng trên bảng đã có dữ liệu)",
  add_column_not_null: "thêm cột NOT NULL không có DEFAULT (hỏng trên bảng đã có dữ liệu)",
  set_schema: "SET SCHEMA (như đổi tên, phá code đang chạy)",
  dynamic_sql: "SQL động (không kiểm được)",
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

/** Dấu mở của chuỗi / tên / dollar quote (`'`, `"`, `$tag$`); rỗng với code và comment. */
function openingQuote(type: TokenType, text: string): string {
  if (type === "single" || type === "double") return text[0] ?? "";
  if (type === "dollar") return DOLLAR_TAG.exec(text)?.[0] ?? "";
  return "";
}

/** Tách token chuỗi thành dấu mở, nội dung, dấu đóng (rỗng nếu chưa đóng). */
function splitQuoted(type: TokenType, text: string): { open: string; inner: string; close: string } {
  const open = openingQuote(type, text);
  const closed = open !== "" && text.length >= open.length * 2 && text.endsWith(open);
  const close = closed ? open : "";
  return { open, inner: text.slice(open.length, text.length - close.length), close };
}

/**
 * Bản che của SQL (đã bỏ comment): nội dung chuỗi `'…'`, tên `"…"` và thân dollar quote thành `_`,
 * cùng độ dài với bản gốc; kèm mảng đánh dấu ký tự nằm trong chuỗi / tên / dollar quote (không tách
 * câu ở đó).
 */
function maskSql(sql: string): { masked: string; quoted: boolean[] } {
  let masked = "";
  const quoted: boolean[] = new Array<boolean>(sql.length).fill(false);
  for (const token of scan(sql)) {
    const { open, inner, close } = splitQuoted(token.type, sql.slice(token.start, token.end));
    masked += open === "" ? inner : open + "_".repeat(inner.length) + close;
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

/** Tìm ở bất kỳ đâu trong câu / mệnh đề (cả trong thân dollar quote, vì thân được quét lại). */
const ANYWHERE_RULES: [UnsafeKind, RegExp][] = [
  ["drop_table", /\bDROP TABLE\b/],
  ["drop_column", /\bDROP COLUMN\b/],
  ["drop_type", /\bDROP TYPE\b/],
  ["drop_schema", /\bDROP SCHEMA\b/],
  [
    "drop_other",
    /\bDROP (?:SEQUENCE|DOMAIN|EXTENSION|VIEW|MATERIALIZED VIEW|FUNCTION|PROCEDURE|ROUTINE|AGGREGATE)\b/,
  ],
  ["truncate", /\bTRUNCATE\b/],
  ["delete", /\bDELETE FROM\b/],
  // Đổi tên index (`ALTER INDEX … RENAME TO`) và constraint (`RENAME CONSTRAINT`) — Prisma sinh khi
  // đổi `map:` / tên model — không ảnh hưởng Prisma Client nên không chặn.
  ["rename", /^(?!ALTER INDEX\b).*\bRENAME\b(?! CONSTRAINT\b)/],
  ["alter_column_type", /\bALTER COLUMN \S+ (?:SET DATA )?TYPE\b/],
  ["set_not_null", /\bSET NOT NULL\b/],
  ["set_schema", /\bSET SCHEMA\b/],
];

/** Chỉ trong thân dollar quote: `EXECUTE` chạy SQL ghép từ chuỗi, không kiểm được. */
const BODY_ONLY_RULES: [UnsafeKind, RegExp][] = [["dynamic_sql", /\bEXECUTE\b/]];

const ADD_NON_COLUMN = /^ADD (?:CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE)\b/;

/** `SERIAL` / `BIGSERIAL` / `SMALLSERIAL` (Prisma `@default(autoincrement())`) có default ngầm. */
const ADD_SERIAL_COLUMN =
  /^ADD (?:COLUMN (?:IF NOT EXISTS )?)?(?!COLUMN\b)\S+ (?:SMALL|BIG)?SERIAL[248]?\b/;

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
    !/\b(?:DEFAULT|GENERATED)\b/.test(clause) &&
    !ADD_SERIAL_COLUMN.test(clause)
  ) {
    kinds.push("add_column_not_null");
  }
  return kinds;
}

function anywhereKinds(text: string, inBody: boolean): UnsafeKind[] {
  const rules = inBody ? [...ANYWHERE_RULES, ...BODY_ONLY_RULES] : ANYWHERE_RULES;
  return rules.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toUpperCase();
}

// Không neo đầu câu: trong thân plpgsql, `ALTER TABLE` có thể đứng sau `BEGIN` / `THEN`.
const ALTER_TABLE_HEADER = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?\S+?(?:\s*\*)?\s+/i;

// ---------------------------------------------------------------------------------------------
// Đoạn trích

const EXCERPT_REPLACEMENTS: Partial<Record<TokenType, string>> = { single: "'…'", dollar: "$…$" };

/**
 * Gộp khoảng trắng, giấu nội dung chuỗi `'…'` (có thể là dữ liệu) và thân dollar quote (`$…$`),
 * cắt còn tối đa 80 ký tự.
 */
function excerptOf(...parts: string[]): string {
  const text = parts
    .map((part) => {
      let out = "";
      for (const token of scan(part)) {
        out += EXCERPT_REPLACEMENTS[token.type] ?? part.slice(token.start, token.end);
      }
      return out.replace(/\s+/g, " ").trim();
    })
    .join(" … ");
  return text.length <= EXCERPT_MAX ? text : `${text.slice(0, EXCERPT_MAX - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------------------------
// API

type MaskedSql = { stripped: string; masked: string; quoted: boolean[] };

/** Kết quả của một câu (tách bằng `;`): `ALTER TABLE` xét từng mệnh đề, câu khác xét cả câu. */
function statementFindings(sql: MaskedSql, statement: Range, inBody: boolean): UnsafeStatement[] {
  const { stripped, masked, quoted } = sql;
  const header = ALTER_TABLE_HEADER.exec(masked.slice(statement.start, statement.end));
  const headerStart = header === null ? statement.end : statement.start + header.index;
  // Cả câu (không có ALTER TABLE) hoặc phần trước `ALTER TABLE` (`BEGIN`, `IF … THEN` trong plpgsql).
  const prefixExcerpt = excerptOf(stripped.slice(statement.start, headerStart));
  const findings = anywhereKinds(normalize(masked.slice(statement.start, headerStart)), inBody).map(
    (kind) => ({ kind, excerpt: prefixExcerpt }),
  );
  if (header === null) return findings;

  const headerEnd = headerStart + header[0].length;
  const headerText = stripped.slice(headerStart, headerEnd);
  const clauses = splitRange(masked, quoted, { start: headerEnd, end: statement.end }, ",", true);
  clauses.forEach((clause, index) => {
    const normalized = normalize(masked.slice(clause.start, clause.end));
    const kinds = new Set<UnsafeKind>([...clauseKinds(normalized), ...anywhereKinds(normalized, inBody)]);
    if (kinds.size === 0) return;
    const excerpt =
      index === 0
        ? excerptOf(stripped.slice(headerStart, clause.end))
        : excerptOf(headerText, stripped.slice(clause.start, clause.end));
    for (const kind of kinds) findings.push({ kind, excerpt });
  });
  return findings;
}

/** Thân các dollar quote nằm trong câu, để quét lại như SQL. */
function dollarBodies(stripped: string, tokens: Token[], statement: Range): string[] {
  return tokens
    .filter((token) => token.type === "dollar" && token.start >= statement.start && token.start < statement.end)
    .map((token) => splitQuoted("dollar", stripped.slice(token.start, token.end)).inner);
}

function findInSql(rawSql: string, inBody: boolean): UnsafeStatement[] {
  const stripped = stripSqlComments(rawSql);
  const sql: MaskedSql = { stripped, ...maskSql(stripped) };
  const tokens = scan(stripped);
  const findings: UnsafeStatement[] = [];
  for (const statement of splitRange(sql.masked, sql.quoted, { start: 0, end: stripped.length }, ";", false)) {
    findings.push(...statementFindings(sql, statement, inBody));
    for (const body of dollarBodies(stripped, tokens, statement)) findings.push(...findInSql(body, true));
  }
  return findings;
}

/**
 * Câu lệnh nguy hiểm trong một file migration (comment được bỏ trước, nên truyền SQL thô cũng được).
 * Mỗi câu (tách bằng `;` ngoài chuỗi) trả mỗi loại một lần; `ALTER TABLE` nhiều mệnh đề (Prisma nối
 * bằng dấu phẩy) được xét từng mệnh đề, nên `ADD COLUMN "a" … NOT NULL, ADD COLUMN "b" … NOT NULL
 * DEFAULT 0` chỉ bắt mệnh đề của `"a"`. Thân dollar quote được quét lại (đệ quy) sau câu chứa nó.
 */
export function findUnsafeStatements(sql: string): UnsafeStatement[] {
  return findInSql(sql, false);
}

const MARKER_COMMENT = /^--\s*taskeo:allow-destructive(?:\s+(.*))?$/;

/**
 * Dòng `-- taskeo:allow-destructive <lý do>` trong SQL thô: phải là comment `--` thật (theo bộ quét,
 * nên trong comment khối, chuỗi, tên trong ngoặc kép hay thân dollar quote không tính) và đứng đầu
 * dòng (trước nó chỉ có khoảng trắng). Nhiều dòng thì lấy lý do không rỗng đầu tiên.
 * `present: true` với `reason: ""` nghĩa là có đánh dấu nhưng thiếu lý do.
 */
export function parseAllowMarker(sql: string): AllowMarker {
  let present = false;
  for (const token of scan(sql)) {
    if (token.type !== "line_comment") continue;
    const lineStart = sql.lastIndexOf("\n", token.start - 1) + 1;
    if (sql.slice(lineStart, token.start).trim() !== "") continue;
    const match = MARKER_COMMENT.exec(sql.slice(token.start, token.end).replace(/\r$/, ""));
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
