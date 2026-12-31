# Model table: which model does what, kept current

Check whether `.claude/references/models.md` still names the best model for each kind of work, and change only the rows that should change. The table is what every session picks from. This file is only how to update it.

Run it when I ask to check or refresh the models in any words, or say a model is out, a price changed or I got another subscription. It should take under 15 minutes. Do the judging yourself, on the model this session runs on, and give the gathering in steps 1 to 3 to `lookup` helpers in one turn, each with its links and the shape to report back: model, effort, score, cost, and the day the page was read.

If I named one kind of work or one model, check only the rows it could change.

## 1. Our own numbers first

- `token-spend 14` has the share and cost by model and by helper. It can take over a minute, so start it in the background first.
- `~/.local/state/hq/model-jobs.jsonl` has a line for each worker HQ ended, written as it ends: the goal, model, effort, minutes, list-price dollars, what each review found, every model it ran on when that changed, and in `after` what it was told once it had closed. Run `token-spend jobs since <the newest line's date>` first, which adds the ones HQ didn't end itself and catches up any that went on, and say so when there are still no recent lines. Sort the jobs into the table's rows by their goal, and read `after` for which were sent back and which just got more work. Two jobs on one `branch` are often a redo. It has no OpenCode jobs after December 27, 2026.
- The retros in `~/docs/retro/` say which model's work came back with a fault later. A row that keeps falling short is the best reason to change it.
- `docs/decisions.md` says why each row is what it is, and on which day a trial is judged.

Under eight jobs of a kind is too few to judge by. Say the count instead.

**When a new model is out and a row is close, offer to replay our own jobs on it.** Take about eight finished ones of that kind, start each from the commit before its fix, and judge it by the tests that fix added. It's the one test nobody else can run for us. Say what it would cost first, from those jobs' `dollars` times the two models' prices, and wait for my yes. At December 2026's averages eight jobs came to about $50 on Sonnet at `medium` and $95 on Opus at `medium`.

## 2. What the vendor says

- [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) and [choosing a model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model)
- [Models in Claude Code](https://code.claude.com/docs/en/model-config) and [its costs](https://code.claude.com/docs/en/costs), also for what a short name like `opus` now means
- [Prices](https://platform.claude.com/docs/en/about-claude/pricing)
- For another vendor, only when this computer's own file names it: its own model and price pages.

## 3. The benchmarks, by kind of work

**Before a benchmark counts, check who runs it**, what they sell, whether every model got the same prompt, and how many votes or runs sit behind it. One that names nobody is out. Greptile, Capy, CodeRabbit and Cursor sell tools in the field they test, and orchestrator-bench is one person's project from December 2026, so none of them settles a row alone.

Always compare at the same effort, and with the cost of a task beside the score. A gap smaller than the page's own margin is a tie. A helper reads a page through a smaller model, so open the page yourself for any number that would change a row, and fetch it another way when only a title comes back. These were the pages worth reading on December 30, 2026. Swap one that stopped updating.

| Work | Pages |
|---|---|
| Code in general | [Cursor](https://cursor.com/evals), which has every model at every effort, [Artificial Analysis in Claude Code](https://artificialanalysis.ai/agents/coding-agents/claude-code), whose charts need a browser, [Vals](https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation), [orchestrator-bench](https://github.com/josemanosalvas/orchestrator-bench) for one model planning and another building |
| Reviews | [Greptile](https://github.com/greptileai/validation-bench/tree/main/results), [Capy](https://capy.ai/research/frontier-review), [CodeRabbit](https://www.coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review) |
| React and web apps | [Next.js](https://nextjs.org/evals), [React Bench](https://www.reactbench.com), [Arena, web](https://arena.ai/leaderboard/code/webdev) |
| 3D and games | The boards below |
| Small jobs | [Model tiers](https://github.com/laurigates/claude-plugins/tree/main/docs/benchmarks/2026-12-model-tiers), which tries the cheapest model on edits |

### 3D and games

| Work | Boards | Ahead on December 30, 2026 |
|---|---|---|
| Games, web 3D and environments | [Three.js Eval](https://threejseval.com/ranking) and [Arena, 3D](https://arena.ai/leaderboard/code/3d) | Opus 5.6 by 25 points on the first, both at `high`, for twice Astra's cost. Astra by 21 on the second, both at `max`, for less. No clear leader |
| Detailed modeling, like in Blender | [Intelligence, Blender](https://intelligence.ai/leaderboard/code/blender) | Astra, by 159 points over Opus. The row stays on Opus, my pick |
| Cross-check, at `max` only | [Artificial Analysis, 3D](https://artificialanalysis.ai/evaluations/aa-3d) | Astra. Sonnet and Opus tie behind it |

Read the effort, the cost and the number of votes beside each score. A lead inside the error range is a tie, and a new model with a few hundred votes can still move. The last column is what the weekly look back compares with, so rewrite it, with its date, whenever a leader changes.

## 4. Decide

- **A row changes when our own numbers say so, or when two independent tests agree.** One test, or a tie, is a reason to try the other model on a few jobs that one revert takes back, and not to change the row.
- **The cost of a job is all of it**: the build, the review and every repair. The cheaper model wins a tie.
- **I settle design, 3D and games.** For 3D and games, show me what the boards say and what you'd change, and leave the row until I pick. A leaderboard never settles a look.
- **A new model or subscription goes into this computer's own file first**, `~/.local/state/hq/builders.md`, as a row with an end date. It reaches the shared table once it held up and every computer has it.

## 5. Show me

Show only the rows that would change, old beside new, each with its why, its numbers and what the change drops. When none would, say so in one sentence, with the date and the closest call.

## 6. Change it

After my yes, or without asking when one revert takes it back and it takes nothing away that I use:

1. The row and its date in `.claude/references/models.md`, and the roles under it when a model's name changed.
2. What can't read the table: the helper's file in `.claude/agents/`, and `CLAUDE_CODE_SUBAGENT_MODEL` in `.claude/settings.json`. `node --test bin/models.test.mjs` fails until they agree. HQ's own level is in `plugins/tc/skills/hq/restart.sh`.
3. The prices in `bin/token-spend.mjs`, when one changed or a model is new.
4. One dated line on why in `docs/decisions.md`, in place of the one it replaces.
5. The evidence in `~/docs/model-fit/plan.md`, rewritten in place, never a copy of the table.

Take out of `builders.md` any row past its date.
