// PreToolUse hook (Bash | PowerShell): bắt hỏi người dùng trước khi ghi vào main / master.
// Quy tắc: .claude/skills/task/SKILL.md. main chỉ nhận code qua PR release develop → main, người dùng tự bấm Merge trên GitHub;
// gh pr merge / gh api …/merge cũng bị hỏi lại. develop: merge và push thường được phép, chỉ hỏi khi ghi đè (force) hoặc xoá.
// Nguyên tắc: nghi ngờ thì hỏi (false positive chỉ tốn một lần bấm, false negative thì không sửa được).
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PROTECTED = new Set(["main", "master"]);
const NO_OVERWRITE = new Set(["develop"]);
const PUSH_ALL_FLAGS = ["--all", "--branches", "--mirror"];
const PUSH_OVERWRITE_FLAGS = ["--force", "--force-with-lease", "--force-if-includes", "--delete"];
const PUSH_FLAGS_WITH_VALUE = ["--push-option", "--receive-pack", "--exec", "--repo"];
const REDIRECT = /^(\d+|\*)?[<>]+$/;
const GH_WRITE_FLAG = /^(-X|--method|-f|-F|--field|--raw-field|--input)/;
const WRITES_CURRENT_BRANCH = new Set(["merge", "rebase", "cherry-pick", "commit", "reset", "pull", "revert", "am"]);
const GLOBAL_OPTS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree"]);
const SHELL_WRAPPERS = /^(bash|sh|zsh|pwsh|powershell)(\.exe)?$/i;
const INLINE_SCRIPT_FLAGS = new Set(["-c", "-Command", "-command", "/c"]);
const BRANCH_DANGER_FLAG = /^(-[a-zA-Z]*[DdMmfC]|--(delete|move|force|copy))/;
const CREATE_FLAGS = new Set(["-b", "-B", "-c", "-C", "--orphan"]);
const FORCE_CREATE_FLAGS = new Set(["-B", "-C"]);

function branchAt(dir) {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const isProtected = (name) => PROTECTED.has(name);

/** Nối dòng bị ngắt bằng `\\` (Bash) hay backtick (PowerShell); bỏ `2>&1` để dấu `&` không bị coi là tách lệnh. */
function normalize(command) {
  return command.replace(/[\\`]\r?\n/g, " ").replace(/\d*>&(\d|-)/g, " ").replace(/&>/g, ">");
}

/** Bỏ thân heredoc (`<<EOF … EOF`, `<<'EOF'`, `<<-EOF`) và here-string PowerShell (`@' … '@`). */
function stripHeredocs(command) {
  return command
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<HEREDOC")
    .replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, "HERESTRING");
}

/** Tách lệnh ghép theo && || ; | & xuống dòng, nhưng không tách bên trong chuỗi trích dẫn; bỏ chú thích `#`. */
function splitSegments(command) {
  const segments = [];
  let current = "";
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = null;
      current += ch;
    } else if (ch === "#" && /(^|\s)$/.test(current)) {
      const lineEnd = command.indexOf("\n", i);
      i = (lineEnd === -1 ? command.length : lineEnd) - 1;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
    } else if (";|&\n".includes(ch)) {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  segments.push(current);
  return segments.map((s) => s.trim()).filter(Boolean);
}

function tokenize(segment) {
  const raw = segment.match(/(?:\d+|\*)?[<>]+|(?:"[^"]*"|'[^']*'|[^\s"'<>])+/g) ?? [];
  return raw
    .filter((t, i) => !REDIRECT.test(t) && !REDIRECT.test(raw[i - 1] ?? ""))
    .map((t) => t.replace(/"([^"]*)"|'([^']*)'/g, (_, double, single) => double ?? single))
    .map((t) => t.replace(/^[({`]+|^\$\(|[)}`]+$/g, ""))
    .filter(Boolean);
}

/** Tìm `<tool> <global opts> <sub> <args>` ở bất kỳ vị trí nào (bỏ qua `FOO=1`, `&`, `sudo`...). */
function parseTool(tokens, name, optsWithValue) {
  const pattern = new RegExp(`(^|[\\\\/])${name}(\\.exe)?$`, "i");
  const start = tokens.findIndex((t) => pattern.test(t));
  if (start === -1) return null;
  let i = start + 1;
  const globals = [];
  while (i < tokens.length && tokens[i].startsWith("-")) {
    const takesValue = optsWithValue.has(tokens[i]);
    globals.push(tokens[i], ...(takesValue ? [tokens[i + 1]] : []));
    i += takesValue ? 2 : 1;
  }
  return { globals, sub: tokens[i], args: tokens.slice(i + 1) };
}

function inlineScript(tokens) {
  if (!tokens.length || !SHELL_WRAPPERS.test(tokens[0].split(/[\\/]/).pop())) return null;
  const flag = tokens.findIndex((t) => INLINE_SCRIPT_FLAGS.has(t));
  return flag === -1 ? null : tokens.slice(flag + 1).join(" ");
}

/** Nhánh mà lệnh checkout/switch chuyển tới, hoặc null nếu không chuyển nhánh. */
function switchTarget({ sub, args }) {
  if (sub !== "checkout" && sub !== "switch") return null;
  if (args.includes("--") || args.includes("--detach") || args.includes("-d")) return null;
  const create = args.findIndex((a) => CREATE_FLAGS.has(a));
  if (create !== -1) return args[create + 1] ?? null;
  const positional = args.filter((a) => !a.startsWith("-"));
  return positional.length === 1 ? positional[0] : null; // `checkout main file.txt` là khôi phục file
}

/** Đích của refspec có trỏ vào một nhánh trong `names` không (nhận cả `heads/x`, `refs/heads/x` và ký tự đại diện `*`). */
function targetsBranch(destination, names) {
  const ref = destination.replace(/^(refs\/)?heads\//, "refs/heads/");
  const full = ref.startsWith("refs/") ? ref : `refs/heads/${ref}`;
  const pattern = new RegExp(`^${full.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return [...names].some((name) => pattern.test(`refs/heads/${name}`));
}

function parseRefspec(spec, branch) {
  const [rawSrc, rawDst] = spec.replace(/^\+/, "").split(":");
  const dst = rawDst ?? (["HEAD", "@"].includes(rawSrc) ? branch : rawSrc);
  return { dst, forced: spec.startsWith("+"), deletes: rawSrc === "" };
}

function fetchReason(args) {
  const writesLocal = args.filter((a) => !a.startsWith("-") && a.includes(":"));
  return writesLocal.some((spec) => targetsBranch(parseRefspec(spec, "").dst, PROTECTED)) ? "fetch vào main/master" : null;
}

/** Cờ dài khớp một trong `names`, kể cả viết tắt (git nhận `--del` cho `--delete`) và dạng `--cờ=giá-trị`. */
function isLongFlag(arg, names) {
  const flag = arg.split("=")[0];
  return flag.length > 2 && flag.startsWith("--") && names.some((name) => name.startsWith(flag));
}

function parsePushArgs(args) {
  const takesValue = (a) => a === "-o" || (!a.includes("=") && isLongFlag(a, PUSH_FLAGS_WITH_VALUE));
  const own = args.filter((_, i) => i === 0 || !takesValue(args[i - 1]));
  return { flags: own.filter((a) => a.startsWith("-")), positional: own.filter((a) => !a.startsWith("-")) };
}

function pushReason(args, branch) {
  const { flags, positional } = parsePushArgs(args);
  if (flags.some((a) => isLongFlag(a, PUSH_ALL_FLAGS))) return "git push --all/--mirror có thể ghi đè main/master";
  const overwrites = flags.some((a) => /^-[a-zA-Z]*[fd]/.test(a) || isLongFlag(a, PUSH_OVERWRITE_FLAGS));
  const byDefault = refspecsReason(positional.slice(1), overwrites, branch);
  // Có `--repo` thì tham số đầu có thể là refspec thay vì remote: xét cả hai cách hiểu.
  const hasRepoFlag = flags.some((a) => isLongFlag(a, ["--repo"]));
  return byDefault ?? (hasRepoFlag ? refspecsReason(positional, overwrites, branch) : null);
}

function refspecsReason(refspecs, overwrites, branch) {
  if (refspecs.includes(":")) return "git push : ghi mọi nhánh trùng tên, kể cả main/master";
  const targets = (refspecs.length ? refspecs : [branch]).map((spec) => parseRefspec(spec, branch));
  if (targets.some(({ dst }) => targetsBranch(dst, PROTECTED))) return "push vào main/master";
  if (targets.some(({ dst, forced, deletes }) => (overwrites || forced || deletes) && targetsBranch(dst, NO_OVERWRITE))) {
    return "ghi đè / xoá develop trên GitHub";
  }
  return null;
}

function gitReason(git, branch) {
  const { sub, args } = git;
  if (sub === "push") return pushReason(args, branch);
  if (sub === "fetch") return fetchReason(args);
  if (WRITES_CURRENT_BRANCH.has(sub) && isProtected(branch)) return `git ${sub} trên nhánh ${branch}`;
  if (sub === "branch" && args.some((a) => BRANCH_DANGER_FLAG.test(a)) && args.some(isProtected)) return "đổi / xoá nhánh main/master";
  if ((sub === "checkout" || sub === "switch") && args.some((a) => FORCE_CREATE_FLAGS.has(a)) && isProtected(switchTarget(git))) {
    return "tạo lại nhánh main/master";
  }
  if ((sub === "update-ref" || sub === "symbolic-ref") && args.some((a) => /refs\/heads\/(main|master)$/.test(a))) return `${sub} vào main/master`;
  return null;
}

function ghReason(tokens) {
  const gh = parseTool(tokens, "gh", new Set(["-R", "--repo"]));
  if (!gh) return null;
  if (gh.sub === "pr" && gh.args[0] === "merge") return "gh pr merge (có thể merge vào main)";
  return gh.sub === "api" ? ghApiReason(gh.args) : null;
}

function ghApiReason(args) {
  if (args.some((a) => /\/(merge|merges)\b|git\/refs\/heads\/(main|master)/.test(a))) return "gh api ghi vào nhánh";
  if (!args.some((a) => GH_WRITE_FLAG.test(a))) return null;
  if (args.some((a) => /git\/refs\/heads\/develop/.test(a))) return "gh api ghi đè / xoá develop";
  const target = args.map((a) => a.match(/(?:^|[=fF])branch=(?:refs\/heads\/)?(.+)$/)?.[1]).find(Boolean);
  // API contents không có `branch` thì ghi vào nhánh mặc định (main).
  const writesDefault = !target && args.some((a) => /\/contents\//.test(a));
  return writesDefault || isProtected(target) ? "gh api ghi file vào main/master" : null;
}

function cdTarget(tokens) {
  return /^(cd|Set-Location|pushd|sl)$/i.test(tokens[0] ?? "") ? tokens.find((t, i) => i > 0 && !t.startsWith("-")) : undefined;
}

/** Trả lý do cần hỏi người dùng, hoặc null nếu lệnh không ghi vào main/master. */
export function findViolation(command, startBranch, cwd = process.cwd(), lookup = branchAt) {
  let dir = cwd;
  let branch = startBranch;
  for (const segment of splitSegments(normalize(stripHeredocs(command)))) {
    const tokens = tokenize(segment);
    const nested = inlineScript(tokens);
    const reason = nested !== null ? findViolation(nested, branch, dir, lookup) : ghReason(tokens) ?? checkGit(tokens, branch, dir, lookup);
    if (reason) return reason;

    const cd = cdTarget(tokens);
    if (cd) {
      dir = resolve(dir, cd);
      branch = lookup(dir);
    }
    const git = parseTool(tokens, "git", GLOBAL_OPTS_WITH_VALUE);
    if (git && !gitDir(git, dir)) branch = switchTarget(git) ?? branch;
  }
  return null;
}

function gitDir(git, dir) {
  const i = git.globals.indexOf("-C");
  return i === -1 ? null : resolve(dir, git.globals[i + 1] ?? ".");
}

function checkGit(tokens, branch, dir, lookup) {
  const git = parseTool(tokens, "git", GLOBAL_OPTS_WITH_VALUE);
  if (!git) return null;
  const otherDir = gitDir(git, dir);
  return gitReason(git, otherDir ? lookup(otherDir) : branch);
}

function ask(reason) {
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason } }),
  );
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw || "{}");
  const command = input.tool_input?.command;
  if (typeof command !== "string" || !/\b(git|gh)\b/i.test(command)) return;

  const cwd = input.cwd || process.cwd();
  const reason = findViolation(command, branchAt(cwd), cwd);
  if (reason) ask(`Nhánh được bảo vệ: ${reason}. Theo .claude/skills/task/SKILL.md chỉ làm khi người dùng cho phép.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  // Không đọc được input thì vẫn bắt hỏi, không lặng lẽ cho qua.
  main().catch((error) => ask(`protect-main hook lỗi (${error.message}); xác nhận lệnh thủ công.`));
}
