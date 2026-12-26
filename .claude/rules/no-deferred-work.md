# No deferred work

Every task (one sheet row = one task) must resolve **everything** it runs into, inside that same task. This rule applies to every task in this repo and overrides general rules that allow deferring (such as "LOW: optional" or "MEDIUM: fix when possible").

- Fix **every** review finding, including MEDIUM and LOW. A finding may be dropped only when it is **wrong** (cannot be reproduced); record the evidence.
- Bugs, missing tests, outdated docs and tool warnings discovered along the way are fixed in this task, even if they were not in the plan. Update sections 1 and 2 of the task file to match.
- Do not write a "follow-ups" section, do not put "later: …" in a task file, PR or sheet, and do not split leftovers into a new sheet row or task.
- If something cannot be done (it needs the user, a permission is missing, it waits on something that does not exist yet), or it would change the direction or size of the task → **stop and ask** right away. A task is not `done` while such an item is open, unless the user says in chat to drop it; then record "dropped by the user (date): reason".
