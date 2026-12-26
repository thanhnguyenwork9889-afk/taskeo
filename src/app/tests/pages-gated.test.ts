import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const APP_GROUP_DIR = path.resolve(import.meta.dirname, "../(workspace)");
const SRC_DIR = path.resolve(APP_GROUP_DIR, "..", "..");

const PAGE_GATE_MODULE = "@/shared/components/layout/page-gate";
const REQUEST_TIME_MARKER_MODULE = "@/shared/components/layout/request-time-marker";
const FEATURE_MODULE = /^@\/(?:features|modules)\//;
/**
 * Hook / context chỉ có khi shell đã sẵn sàng; file trong slot `children` mà không có `PageGate` không được
 * dùng.
 */
const SHELL_CONTEXT_MODULE = /^@\/(?:shared\/components\/layout\/ui-context|modules\/workspace)(?:\/|$)/;

function parse(code: string, fileName = "page.tsx"): ts.SourceFile {
  return ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function visit(node: ts.Node, callback: (node: ts.Node) => void): void {
  callback(node);
  ts.forEachChild(node, (child) => visit(child, callback));
}

function importedNames(sf: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    const moduleName = statement.moduleSpecifier.text;
    if (clause.name) names.set(clause.name.text, moduleName);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) names.set(bindings.name.text, moduleName);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) if (!element.isTypeOnly) names.set(element.name.text, moduleName);
    }
  }
  return names;
}

function tagNameOf(node: ts.Node): string | null {
  if (ts.isJsxElement(node)) return tagNameOf(node.openingElement);
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    return ts.isIdentifier(node.tagName) ? node.tagName.text : node.tagName.getText();
  }
  return null;
}

function jsxUsages(sf: ts.SourceFile, name: string): ts.Node[] {
  const usages: ts.Node[] = [];
  visit(sf, (node) => {
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && tagNameOf(node) === name) usages.push(node);
  });
  return usages;
}

function isInside(node: ts.Node, gate: string): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent) && tagNameOf(parent) === gate) return true;
  }
  return false;
}

function localNamesFrom(sf: ts.SourceFile, match: (moduleName: string) => boolean): string[] {
  return [...importedNames(sf)].filter(([, moduleName]) => match(moduleName)).map(([name]) => name);
}

export interface GateViolation {
  kind: "no-page-gate" | "unused-feature-import" | "outside-gate";
  name: string;
}

export function gateViolations(code: string): GateViolation[] {
  const sf = parse(code);
  const gateNames = localNamesFrom(sf, (moduleName) => moduleName === PAGE_GATE_MODULE);
  const features = localNamesFrom(sf, (moduleName) => FEATURE_MODULE.test(moduleName)).filter((name) =>
    /^[A-Z]/.test(name),
  );
  const violations: GateViolation[] = [];
  if (gateNames.length === 0) return [{ kind: "no-page-gate", name: "PageGate" }];
  const gate = gateNames[0];
  for (const name of features) {
    const usages = jsxUsages(sf, name);
    if (usages.length === 0) violations.push({ kind: "unused-feature-import", name });
    for (const usage of usages) if (!isInside(usage, gate)) violations.push({ kind: "outside-gate", name });
  }
  return violations;
}

/** Có component feature nào được dùng không (trang rỗng cũng là lỗi: không có gì để rào). */
function featureCount(code: string): number {
  const sf = parse(code);
  return localNamesFrom(sf, (moduleName) => FEATURE_MODULE.test(moduleName)).filter((name) => /^[A-Z]/.test(name)).length;
}

function generateMetadataNode(sf: ts.SourceFile): ts.Node | null {
  let found: ts.Node | null = null;
  visit(sf, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === "generateMetadata") found = node;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "generateMetadata") found = node;
  });
  return found;
}

export function readsSearchParamsInMetadata(code: string): boolean {
  const node = generateMetadataNode(parse(code));
  if (node === null) return false;
  let reads = false;
  visit(node, (child) => {
    if (ts.isIdentifier(child) && child.text === "searchParams") reads = true;
  });
  return reads;
}

export function declaresTitle(code: string): boolean {
  const sf = parse(code);
  const exported = (node: ts.Node) =>
    ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  return sf.statements.some((statement) => {
    if (ts.isFunctionDeclaration(statement)) return exported(statement) && statement.name?.text === "generateMetadata";
    if (ts.isVariableStatement(statement)) {
      return (
        exported(statement) &&
        statement.declarationList.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === "metadata")
      );
    }
    return false;
  });
}

export function markerPlacementOk(code: string): boolean {
  const sf = parse(code);
  const gateNames = localNamesFrom(sf, (moduleName) => moduleName === PAGE_GATE_MODULE);
  const markerNames = localNamesFrom(sf, (moduleName) => moduleName === REQUEST_TIME_MARKER_MODULE);
  if (gateNames.length === 0 || markerNames.length === 0) return false;
  const usages = markerNames.flatMap((name) => jsxUsages(sf, name));
  return usages.length > 0 && usages.every((usage) => !isInside(usage, gateNames[0]));
}

function resolveInternal(specifier: string, fromFile: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(SRC_DIR, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier);
  else return null;
  const candidates = [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

function moduleSpecifiers(code: string): string[] {
  const sf = parse(code);
  const specifiers: string[] = [];
  for (const statement of sf.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      specifiers.push(statement.moduleSpecifier.text);
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      specifiers.push(statement.moduleSpecifier.text);
    }
  }
  return specifiers;
}

export function shellContextChain(entry: string): string[] | null {
  const seen = new Set<string>();
  const walk = (file: string, trail: string[]): string[] | null => {
    if (seen.has(file)) return null;
    seen.add(file);
    for (const specifier of moduleSpecifiers(readFileSync(file, "utf8"))) {
      if (SHELL_CONTEXT_MODULE.test(specifier)) return [...trail, specifier];
      const resolved = resolveInternal(specifier, file);
      if (resolved === null || /\.test\.tsx?$/.test(resolved)) continue;
      const found = walk(resolved, [...trail, specifier]);
      if (found) return found;
    }
    return null;
  };
  return walk(entry, []);
}

function pageFiles(): string[] {
  return readdirSync(APP_GROUP_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .sort();
}

function source(file: string): string {
  return readFileSync(path.join(APP_GROUP_DIR, file), "utf8");
}

describe("các trang trong (workspace)", () => {
  it("tìm thấy đủ bảy trang (danh sách đổi thì xem lại rào này)", () => {
    expect(pageFiles()).toEqual([
      path.join("calendar", "page.tsx"),
      path.join("docs", "page.tsx"),
      "page.tsx",
      path.join("projects", "[id]", "page.tsx"),
      path.join("spaces", "[id]", "page.tsx"),
      path.join("spaces", "page.tsx"),
      path.join("tasks", "page.tsx"),
    ]);
  });

  it.each(pageFiles())("%s đặt mọi component feature bên trong <PageGate> và dùng hết những gì nhập", (file) => {
    expect(featureCount(source(file))).toBeGreaterThan(0);
    expect(gateViolations(source(file))).toEqual([]);
  });

  it.each(pageFiles())("%s khai tiêu đề tab (metadata hoặc generateMetadata)", (file) => {
    expect(declaresTitle(source(file))).toBe(true);
  });

  it.each(pageFiles().filter((file) => readsSearchParamsInMetadata(source(file))))(
    "%s đọc searchParams trong generateMetadata → có <RequestTimeMarker /> đặt cạnh <PageGate>, không lồng bên trong",
    (file) => {
      expect(markerPlacementOk(source(file))).toBe(true);
    },
  );

  it("/docs và /calendar là hai trang cần marker", () => {
    expect(pageFiles().filter((file) => readsSearchParamsInMetadata(source(file)))).toEqual([
      path.join("calendar", "page.tsx"),
      path.join("docs", "page.tsx"),
    ]);
  });

  it("layout của nhóm render AppShell và không còn marker connection() (đã dời về trang)", () => {
    const layout = source("layout.tsx");
    expect(layout).toContain("<AppShell");
    expect(layout).not.toContain('from "next/server"');
    expect(layout).not.toMatch(/await connection\(\)/);
  });

  it.each(["not-found.tsx", "error.tsx"])(
    "%s (trong slot children, không có PageGate) không chạm context của shell, kể cả qua import gián tiếp",
    (file) => {
      expect(shellContextChain(path.join(APP_GROUP_DIR, file))).toBeNull();
    },
  );
});

describe("phân tích AST của rào PageGate", () => {
  const HEADER = `import { PageGate } from "${PAGE_GATE_MODULE}";\n`;

  it("trang đúng: một component feature trong <PageGate>", () => {
    const code = `${HEADER}import { TasksView } from "@/modules/tasks";\nexport default function P() { return <PageGate><TasksView /></PageGate>; }`;
    expect(gateViolations(code)).toEqual([]);
  });

  it("import có `as` mà dùng ngoài <PageGate> → bị bắt", () => {
    const code = `${HEADER}import { TasksView as View } from "@/modules/tasks";\nexport default function P() { return <View />; }`;
    expect(gateViolations(code)).toEqual([{ kind: "outside-gate", name: "View" }]);
  });

  it("import mà không dùng → bị bắt", () => {
    const code = `${HEADER}import { TasksView } from "@/modules/tasks";\nexport default function P() { return <PageGate>x</PageGate>; }`;
    expect(gateViolations(code)).toEqual([{ kind: "unused-feature-import", name: "TasksView" }]);
  });

  it("JSX trong component phụ nằm ngoài <PageGate> → bị bắt", () => {
    const code = `${HEADER}import { TasksView } from "@/modules/tasks";\nfunction Extra() { return <TasksView />; }\nexport default function P() { return <PageGate><Extra /></PageGate>; }`;
    expect(gateViolations(code)).toEqual([{ kind: "outside-gate", name: "TasksView" }]);
  });

  it("hai khối <PageGate> rời nhau, một component nằm ngoài cả hai → bị bắt", () => {
    const code = `${HEADER}import { A, B } from "@/modules/x";\nexport default function P() { return <><PageGate><A /></PageGate><B /><PageGate>y</PageGate></>; }`;
    expect(gateViolations(code)).toEqual([{ kind: "outside-gate", name: "B" }]);
  });

  it("hai khối <PageGate> rời nhau, mọi component feature đều nằm trong một khối → đạt", () => {
    const code = `${HEADER}import { A, B } from "@/modules/x";\nexport default function P() { return <><PageGate><A /></PageGate><PageGate><B /></PageGate></>; }`;
    expect(gateViolations(code)).toEqual([]);
  });

  it("thiếu import PageGate → bị bắt", () => {
    const code = `import { A } from "@/modules/x";\nexport default function P() { return <A />; }`;
    expect(gateViolations(code)).toEqual([{ kind: "no-page-gate", name: "PageGate" }]);
  });

  it("generateMetadata khai sau component vẫn được nhận ra là đọc searchParams", () => {
    const code = `export default function P() { return null; }\nexport async function generateMetadata({ searchParams }: Props) { await searchParams; return {}; }`;
    expect(readsSearchParamsInMetadata(code)).toBe(true);
    expect(declaresTitle(code)).toBe(true);
  });

  it("generateMetadata không đọc searchParams → không cần marker; thiếu cả metadata → không có tiêu đề", () => {
    expect(readsSearchParamsInMetadata(`export const metadata = { title: "A" };`)).toBe(false);
    expect(declaresTitle(`export const metadata = { title: "A" };`)).toBe(true);
    expect(declaresTitle(`const metadata = { title: "A" };`)).toBe(false);
    expect(declaresTitle(`export default function P() { return null; }`)).toBe(false);
  });

  it("marker nằm trong <PageGate> → bị bắt; nằm cạnh → đạt", () => {
    const imports = `${HEADER}import { RequestTimeMarker } from "${REQUEST_TIME_MARKER_MODULE}";\n`;
    const inside = `${imports}export default function P() { return <PageGate><RequestTimeMarker /></PageGate>; }`;
    const beside = `${imports}export default function P() { return <><PageGate>x</PageGate><RequestTimeMarker /></>; }`;
    expect(markerPlacementOk(inside)).toBe(false);
    expect(markerPlacementOk(beside)).toBe(true);
  });

  it("shellContextChain tìm ra context của shell qua import trực tiếp và gián tiếp", () => {
    const sidebar = path.join(SRC_DIR, "modules", "shell", "components", "navigation", "sidebar.tsx");
    const direct = shellContextChain(sidebar);
    expect(direct).not.toBeNull();
    const indirect = shellContextChain(path.join(SRC_DIR, "modules", "shell", "components", "app-shell.tsx"));
    expect(indirect?.length).toBeGreaterThan(0);
  });
});
