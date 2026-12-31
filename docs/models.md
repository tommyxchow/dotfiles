# Model table: which model does what, kept current

Check whether `.claude/references/models.md` still names the best model for each kind of work, and change only the rows that should change. The table is what every session picks from. This file is only how to update it.

Run it when I say check the model table, or that a model is out, a price changed or I got another subscription. It should take under 15 minutes. Do the judging yourself, on the model this session runs on, and give the gathering in steps 1 to 3 to `lookup` helpers in one turn, each with its links and the shape to report back: model, effort, score, cost, and the day the page was read.

If I named one kind of work or one model, check only the rows it could change.

## 1. Our own numbers first

- `token-spend 14` has the share and cost by model and by helper.
- `~/.local/state/hq/model-jobs.jsonl` and the retros in `~/docs/retro/` say what was redone, and which model's work came back with a fault. A row that keeps falling short is the best reason to change it.
- `docs/decisions.md` says why each row is what it is, and on which day a trial is judged.

Under eight jobs of a kind is too few to judge by. Say the count instead.

## 2. What the vendor says

- [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) and [choosing a model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model)
- [Models in Claude Code](https://code.claude.com/docs/en/model-config) and [its costs](https://code.claude.com/docs/en/costs), also for what a short name like `opus` now means
- [Prices](https://platform.claude.com/docs/en/about-claude/pricing)
- For another vendor, only when this computer's own file names it: its own model and price pages.

## 3. The benchmarks, by kind of work

Always compare at the same effort, and with the cost of a task beside the score. A gap smaller than the page's own margin is a tie. These were the pages worth reading on December 30, 2026. Swap one that stopped updating.

| Work | Pages |
|---|---|
| Code in general | [Artificial Analysis in Claude Code](https://artificialanalysis.ai/agents/coding-agents/claude-code), [Cursor](https://cursor.com/evals), [Vals](https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation), [orchestrator-bench](https://github.com/josemanosalvas/orchestrator-bench) for one model planning and another building |
| Reviews | [Greptile](https://github.com/greptileai/validation-bench), [Capy](https://capy.ai/research/frontier-review), [CodeRabbit](https://www.coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review) |
| React and web apps | [Next.js](https://nextjs.org/evals), [React Bench](https://www.reactbench.com), [Arena, web](https://arena.ai/leaderboard/code/webdev) |
| 3D and games | [Three.js Eval](https://threejseval.com/ranking), [Arena, 3D](https://arena.ai/leaderboard/code/3d), [Artificial Analysis, 3D](https://artificialanalysis.ai/evaluations/aa-3d), [Blender](https://intelligence.ai/leaderboard/code/blender) and [SketchAgent](https://sketchagent.dev) for modeling |
| Small jobs | [Model tiers](https://github.com/laurigates/claude-plugins/tree/main/docs/benchmarks/2026-12-model-tiers), which tries the cheapest model on edits |

## 4. Decide

- **A row changes when our own numbers say so, or when two independent tests agree.** One test, or a tie, is a reason to try the other model on a few jobs that one revert takes back, and not to change the row.
- **The cost of a job is all of it**: the build, the review and every repair. The cheaper model wins a tie.
- **My taste settles design, 3D and games**, whatever a leaderboard says. A row I set by name changes only when I say so.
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
