import { describe, expect, it } from "vitest";
import { findViolation } from "./protect-main.mjs";

const lookup = (dir) => (/mainrepo/.test(dir) ? "main" : "feat/x");
const heredocCommit = `git commit -m "$(cat <<'EOF'\nchore: docs\n\nNever run git push origin main; git merge develop\nEOF\n)"`;

const ASK = [
  // [command, branch]
  ["git merge develop", "main"],
  ["git checkout main && git merge develop", "develop"],
  ["git switch master; git pull", "develop"],
  ["git push origin main", "develop"],
  ["git push", "main"],
  ["git push origin HEAD:main", "feat/x"],
  ["git push origin +refs/heads/master", "feat/x"],
  ["git push --all", "feat/x"],
  ["git -C ../mainrepo commit -m x", "feat/x"],
  ["git branch -D master", "develop"],
  ["git branch --delete --force main", "develop"],
  ["gh pr merge 3", "feat/x"],
  ["gh.exe -R o/r pr merge 3", "feat/x"],
  ["FOO=1 gh pr merge 3", "feat/x"],
  ["git push origin HEAD", "main"],
  ["(git checkout main; git commit -m x)", "develop"],
  ["{ git commit -m x; }", "main"],
  ['bash -c "git merge feature"', "main"],
  ['powershell -Command "git push origin main"', "develop"],
  ["git checkout main & git commit -m x", "develop"],
  ["git fetch origin develop:main", "feat/x"],
  ["git checkout -B main", "feat/x"],
  ["cd ../mainrepo && git commit -m x", "feat/x"],
  ["git & git.exe push origin main", "feat/x"],
  // refspec dạng khác cũng trỏ vào main
  ["git push origin 'refs/heads/*:refs/heads/*'", "feat/x"],
  ["git push origin refs/heads/ma*", "feat/x"],
  ["git push origin HEAD:heads/main", "feat/x"],
  ["git push origin :", "feat/x"],
  ["git push --repo=origin main", "feat/x"],
  ["git fetch origin '+refs/heads/*:refs/heads/*'", "feat/x"],
  // ghi đè / xoá develop
  ["git push --force origin develop", "feat/x"],
  ["git push -f", "develop"],
  ["git push -fu origin HEAD", "develop"],
  ["git push --force-with-lease=develop origin develop", "feat/x"],
  ["git push origin +HEAD:develop", "feat/x"],
  ["git push origin --delete develop", "feat/x"],
  ["git push origin :develop", "feat/x"],
  // chuyển hướng, nối dòng, dấu nháy, chú thích
  ["git push -f origin 2>&1", "develop"],
  ["git push --force origin 2>/dev/null", "develop"],
  ["git push --force origin > push.log", "develop"],
  ["git push -f origin>push.log", "develop"],
  ["git push origin 2>&1", "main"],
  ["git push origin 2>&1 main", "feat/x"],
  ["git push origin \\\n  main", "feat/x"],
  ["git push origin `\r\n  main", "feat/x"],
  ['git push origin HEAD:"main"', "feat/x"],
  ["git push origin HEAD:'main'", "feat/x"],
  ["git status # don't\ngit push origin main", "feat/x"],
  // cờ kèm giá trị, cờ viết tắt
  ["git push --repo origin", "main"],
  ["git push --repo=up origin", "main"],
  ["git push -o x origin", "main"],
  ["git push --receive-pack x origin", "main"],
  ["git push --del origin develop", "feat/x"],
  ["git push --force-w origin develop", "feat/x"],
  ["git push --mirr", "feat/x"],
  ["git push --al", "feat/x"],
  // gh api
  ["gh api -X DELETE repos/o/r/git/refs/heads/develop", "feat/x"],
  ["gh api -X PATCH repos/o/r/git/refs/heads/develop -f sha=abc -F force=true", "feat/x"],
  ["gh api -X PUT repos/o/r/contents/a.txt -f branch=main", "feat/x"],
  ["gh api -X PUT repos/o/r/contents/a.txt -f message=x", "feat/x"],
];

const PASS = [
  ["git merge --no-ff feat/T001-x", "develop"],
  ["git switch main", "develop"],
  ["git push -u origin develop", "develop"],
  ["git push origin develop", "develop"],
  ["git push", "develop"],
  ["git -C ../other commit -m x", "master"],
  ["git commit -m 'fix main bug'", "feat/x"],
  ["git log --oneline main..develop", "develop"],
  ["git diff develop...HEAD", "feat/x"],
  ["git branch -d feat/old", "develop"],
  ["gh pr create --base develop --body 'see; git merge main'", "feat/x"],
  ["git checkout -- src/main.ts", "main"],
  ["git status && git checkout main && git log", "develop"],
  ["git push -u origin HEAD", "feat/x"],
  ["git fetch origin", "feat/x"],
  ["git fetch origin develop:develop", "feat/x"],
  ["git fetch origin '+refs/heads/*:refs/remotes/origin/*'", "feat/x"],
  ["git switch -c feat/T002-y", "develop"],
  [heredocCommit, "feat/x"],
  ["git checkout main file.txt && git commit -m x", "feat/x"],
  ["git switch --detach main && git commit -m x", "feat/x"],
  ["git push --force origin feat/x", "feat/x"],
  ["git push -f", "feat/x"],
  ["git push origin --delete feat/old", "develop"],
  ["git push origin 'refs/heads/feat/*'", "feat/x"],
  ["git push origin develop # not -f", "develop"],
  ["git push origin develop 2>&1 | tail -5", "develop"],
  ["git switch develop && git merge --ff-only origin/develop \\\n  && git merge --no-ff feat/x \\\n  && git push origin develop", "feat/x"],
  ["gh api repos/o/r/git/refs/heads/develop", "feat/x"],
  ["gh api -X PUT repos/o/r/contents/a.txt -f branch=feat/x", "feat/x"],
];

describe("findViolation", () => {
  it.each(ASK)("hỏi trước: %s (đang ở %s)", (command, branch) => {
    expect(findViolation(command, branch, "/work/repo", lookup)).not.toBeNull();
  });

  it.each(PASS)("cho qua: %s (đang ở %s)", (command, branch) => {
    expect(findViolation(command, branch, "/work/repo", lookup)).toBeNull();
  });
});
