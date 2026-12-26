# /task — unusual situations while merging

Read this only when step 7 does not go straight through. General principle: never force, never delete what does not belong to this task; when unsure, stop and ask.

## Switching to an old commit that still tracks `docs/`

Up to T135, `docs/` was in git; since T136 it is ignored and lives only on disk. Checking out an older commit (an old branch, or `main` before the first release after T136) **silently overwrites** the local `docs/`, and moving on to a newer commit deletes it. The same happens to any clone or worktree that is still on an older commit when it pulls or merges `develop`. Copy `docs/` outside the repo first and put it back afterwards, or use `git show <commit>:<path>` / a separate worktree instead of switching.

## `develop` is open in another worktree

`git switch develop` is refused. Find the folder that holds it:

```bash
W=$(git for-each-ref --format='%(worktreepath)' refs/heads/develop)
echo "$W"; [ -n "$W" ] && git -C "$W" status --porcelain
```

In later commands use **the path that was printed**, not `$W`: every shell call is a new session, an empty variable makes `git -C ""` run silently in the current folder, and the hook cannot read variables.

- `status` exits 0 and prints nothing → merge and push there with `git -C "<path>" …`.
- Uncommitted changes → leave it alone; ask the user.
- The command fails (folder not reachable) → that does not mean clean. Ask whether the folder still exists. Do not run `git worktree prune`: it unregisters every worktree that is unreachable right now, including those on unmounted drives.

## Pushing `develop` is rejected

- **non-fast-forward** (another session just pushed): `git fetch origin`. Check that `git log --first-parent --oneline origin/develop..develop` shows only the merge commit you just made, drop it with `git reset --keep origin/develop`, go back to the task branch and redo step 7 from item 1 (bring in the new `develop`, check again). Other commits → stop, ask.
- **GitHub rules** (PR or status check required): do not look for a way around. Drop the local merge commit as above, push the task branch (`git push -u origin <branch>`), and give the user the link `https://github.com/<owner/repo>/compare/develop...<branch>?expand=1`, reminding them to check `base: develop` and choose *Create a merge commit*. After the merge, update local `develop` and delete the branch.

## Conflicts when bringing `origin/develop` into the branch

`git diff --name-only --diff-filter=U`. Resolve only when you understand the intent of both sides, then run the **full** checks; unsure → `git merge --abort`, ask.

Same task code as another session: the side that is not merged yet takes a new code (branch name, file name, index row).

## Something breaks after `develop` was pushed

Fix forward with a new commit on a branch with the same code, then merge again. Need it out urgently → `git revert -m 1 <merge commit>` on that branch. Never reset a pushed `develop`.

## The branch cannot be deleted

- `git branch -d` says it is not merged: check `git merge-base --is-ancestor <branch> origin/develop`. Not an ancestor → there are unmerged commits, look again; do not use `-D` without asking.
- The branch is open in its own worktree → ask before `git worktree remove`. "locked" → it was locked on purpose, do not unlock it yourself.

## A PR is still open, or the user wants to see one first

A PR into `develop` opened by the user is merged by the user. To change it, fix that same branch and push the branch. A PR merged into `main` by mistake → report it at once: production has deployed everything in it, migrations included. The user chooses between a PR `main` → `develop` to resync, or a revert on `main`; Claude does nothing on `main` by itself.
