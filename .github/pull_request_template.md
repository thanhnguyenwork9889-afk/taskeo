<!-- For release PRs (base: main) and outside contributions (base: develop). Check the base branch before creating the PR. Merge with "Create a merge commit". -->

## Goal

<!-- One or two sentences: what this does and why. -->

## Main changes

-

## How to check

- [ ] `npm run typecheck`, `npm run lint`, `npm run db:check`, `npm test`, `npm run build` pass
- [ ] Manual test cases:

## Before merging

- [ ] Acceptance criteria are met (anything that can only be checked in production is listed)
- [ ] Reviewed, with every finding resolved (including MEDIUM / LOW)
- [ ] Read the *Files changed* tab: no dead code, `console.log` or orphan TODO
- [ ] No secrets or tokens in the diff; secret variables do not reach the client
- [ ] New API routes: call `getApiUserId()`, filter by `userId`, validate input with Zod
- [ ] Migrations: applied to a development database first; no column dropped or renamed in the same release as the code that stops using it
- [ ] README and the `.env*.example` files updated if setup, commands, variables, routes or scopes changed
- [ ] Demo mode still works; `misconfigured` still blocks access
