# Model table: which model does what, kept current

Check whether `.claude/references/models.md` still names the best model for each kind of work, and change only the rows that should change. The table is what every session picks from. This file is only how to update it.

Run it when I ask to check or refresh the models in any words, or say a model is out, a price changed or I got another subscription. When I only name a model to use or stop using on this computer, go straight to [that part](#when-i-name-a-model-on-this-computer). It should take under 15 minutes. Do the judging yourself, on the model this session runs on, and give the gathering in steps 1 to 3 to `lookup` helpers in one turn, each with its links and the shape to report back: model, effort, score, cost, and the day the page was read.

If I named one kind of work or one model, check only the rows it could change.

## 1. Our own numbers first

- `token-spend 14` has the share and cost by model and by helper. It can take over a minute, so start it in the background first.
- `~/.local/state/hq/model-jobs.jsonl` records each Claude worker's goal, model history, effort, minutes, list-price dollars, review reports and messages after its first close (`after`). A later `correction` replaces the record for the same `session` when read. `pending: true` means still working. Leave it out until a later record ends it.
- Run `token-spend jobs since YYYY-MM-DD` from the start of the period to catch missed jobs and follow-ups. A sweep accepts a completed close or more than two hours since the last answer. Say when there are still no recent records. Sort jobs by goal, and read `after` to distinguish repairs from more work. Two jobs on one `branch` are often a redo.
- `token-spend trial 14` reads setup usage and jobs matched by hand, including OpenCode. `--jobs` skips the usage scan and `--text` prints the short summary. The Claude count covers logged sessions in the period, excluding older handwritten rows without a session ID.
- `~/.local/state/hq/model-job-evidence.jsonl` holds `session`, `start` (milliseconds), `minutes`, `job` (public label), `group` (`tests`, `tools` or `screens`), `externalReviews`, `confirmed`, `repairs` (commit IDs) and `checks` (run `id` and `conclusion`). Omit unknown outcomes.
- The retros in `~/docs/retro/` say which model's work came back with a fault later. A row that keeps falling short is the best reason to change it.
- `docs/decisions.md` says why each row is what it is, and on which day a trial is judged.

Under eight jobs of a kind is too few to judge by. Say the count instead.

**When a new model is out and a row is close, offer to replay our own jobs on it.** Take about eight finished ones of that kind, start each from the commit before its fix, and judge it by the tests that fix added. It's the one test nobody else can run for us. Say what it would cost first, from those jobs' `dollars` times the two models' prices, and wait for my yes. At December 2026's averages eight jobs came to about $50 on Sonnet at `medium` and $95 on Opus at `medium`.

## 2. What the vendor says

- [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) and [choosing a model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model)
- [Models in Claude Code](https://code.claude.com/docs/en/model-config) and [its costs](https://code.claude.com/docs/en/costs), also for what a short name like `opus` now means
- [Prices](https://platform.claude.com/docs/en/about-claude/pricing)
- For another lab, its own model and price pages, when this computer's own file names it or its row under [Other labs](#other-labs) is due.

## 3. The benchmarks, by kind of work

**Before a benchmark counts, check who runs it**, what they sell, whether every model got the same prompt, and how many votes or runs sit behind it. One that names nobody is out. Cursor belongs to SpaceX, which makes Grok, so its CodeBench never counts as independent for Grok. Greptile, Capy, CodeRabbit and Cursor sell tools in the field they test, and orchestrator-bench is one person's project from December 2026, so none of them settles a row alone. Neither does Frontier3D, by Million, which also makes React Bench: it names its people, and 60 vetted reviewers play every game blind from the same briefs, but it doesn't say which effort a model ran at or how many votes each one has.

Always compare at the same effort, and with the cost of a task beside the score. A gap smaller than the page's own margin is a tie. A helper reads a page through a smaller model, so open the page yourself for any number that would change a row, and fetch it another way when only a title comes back. These were the pages worth reading on December 30, 2026. Swap one that stopped updating.

| Work | Pages |
|---|---|
| Code in general | [Cursor](https://cursor.com/evals), which has every model at every effort, [Artificial Analysis in Claude Code](https://artificialanalysis.ai/agents/coding-agents/claude-code), whose charts need a browser, [Vals](https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation), [orchestrator-bench](https://github.com/josemanosalvas/orchestrator-bench) for one model planning and another building |
| Reviews | [Greptile](https://github.com/greptileai/validation-bench/tree/main/results), [Capy](https://capy.ai/research/frontier-review), [CodeRabbit](https://www.coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review) |
| React and web apps | [Next.js](https://nextjs.org/evals), [React Bench](https://www.reactbench.com), [Arena, web](https://arena.ai/leaderboard/code/webdev) |
| 3D and games | The boards below |
| Small jobs | [Model tiers](https://github.com/laurigates/claude-plugins/tree/main/docs/benchmarks/2026-12-model-tiers), which tries the cheapest model on edits |

### 3D and games

| Work | Boards | Ahead on January 1, 2027 |
|---|---|---|
| Games, web 3D and environments | [Three.js Eval](https://threejseval.com/ranking) and [Arena, 3D](https://arena.ai/leaderboard/code/3d) | Grok 5 at `max` leads the first with 2347, now ranked on 442 battles. Opus 5.6 has 2274 and Astra 2251, both at `high`, and Opus costs twice as much. Astra by 21 on the second, both at `max`, for less. Between those two, no clear leader |
| Whole games | [Intelligence, Godot](https://intelligence.ai/leaderboard/code/godot-game-dev), the nearest to Unreal, and Frontier3D (`frontier-3d.com`) | Split. Astra by 166 on the first, where Opus's effort isn't named. Opus by 129 on the second, where the error ranges overlap, for $112 and 326 minutes a game against $13 and 40 |
| Detailed modeling, like in Blender | [Intelligence, Blender](https://intelligence.ai/leaderboard/code/blender) | Astra, by 158 points over Opus. The row stays on Opus, my pick |
| Cross-check, at `max` only | [Artificial Analysis, 3D](https://artificialanalysis.ai/evaluations/aa-3d) | Astra. Sonnet and Opus tie behind it |

Read the effort, the cost and the number of votes beside each score. A lead inside the error range is a tie, and a new model with a few hundred votes can still move. The last column is what the weekly look back compares with, so rewrite it, with its date, whenever a leader changes.

### Other labs

The best model of each lab I'd use, beside Claude at the effort with about the same score. It's read again when a big model comes out and in the weekly look back, and a changed row gets its new day.

| Lab | Best now | Ahead at | Where Claude stays ahead | Checked |
|---|---|---|---|---|
| OpenAI | GPT-6.3 Astra | Blender: 1574 at `max`, Opus 1416 at an effort the board doesn't name ([Intelligence](https://intelligence.ai/leaderboard/code/blender)). Time on code: `medium` has 50.0 in 8.1 minutes, Sonnet `medium` 50.2 in 15.4 ([coding index](https://artificialanalysis.ai/agents/coding-agents)) | Code: Opus `low` has 57.5 for $1.56, Astra `max` 55.3 for $6.20 (coding index) | 2027-01-01 |
| Grok (SpaceXSI) | Grok 5, in a closed beta and Grok's Ultra plan | Time: `medium` has 57 in 3.4 minutes, Opus `low` 59 in 4.4. Office work: 1726 and 1614 ([both](https://artificialanalysis.ai/models/comparisons/grok-5-vs-claude-opus-5-6)). Web 3D: see above | Code a maintainer would accept: Opus `low` 54.3%, Grok `medium` 45.2% (same page) | 2027-01-01 |
| Google | Gemini 4 Neon | Only CodeBench: 65.4% at `xhigh` for $10.67, Opus `max` 63.9% for $15.62 ([Cursor](https://cursor.com/evals)) | Cost and time: Opus `low` has 59 for $1.44 in 4.4 minutes, Neon `high` 57 for $4.36 in 14.5 ([general index](https://artificialanalysis.ai/models/comparisons/gemini-4-neon-vs-claude-opus-5-6)) | 2027-01-01 |
| Best open model | DeepSeek V4.1 Flash | Price, by a little: `max` has 49.0 for $0.43, Sonnet `low` 48.5 for $0.51 (coding index) | Time there: 12.9 minutes and 19.4. Web apps: Sonnet passes 27%, DeepSeek 4% ([Next.js](https://nextjs.org/evals)) | 2027-01-01 |

These are for knowing when to switch. A session still uses only what its own computer's `builders.md` names.

### Three scores

They say at a glance which model is best for my kinds of work, out of 100. They're for knowing, and never change a row by themselves.

**Public tests:**

| 2027-01-01 | Opus 5.6 | Grok 5 | Astra 6.3 |
|---|---|---|---|
| Everyday coding | 95 | 92 | 87 |
| 3D and games | 79 | not scored | 89 |
| Chat and learning | 100 | 81 | 65 |

**Under five points apart is a tie**, since FrontierCode has only 132 tasks and luck alone can move a score that much. So Opus and Grok tie on coding. Scores compare only the models in the table: the best one on a part gets all its points, so they all move when a new model leads.

- **Everyday coding**, all at `high`: 50 FrontierCode, would a maintainer accept the code; 20 Terminal-Bench, like scripts and this setup; 20 minutes and 10 dollars a task. All on Artificial Analysis, [Opus beside Grok](https://artificialanalysis.ai/models/comparisons/grok-5-vs-claude-opus-5-6) and [beside Astra](https://artificialanalysis.ai/models/comparisons/gpt-6-3-astra-vs-claude-opus-5-6). No web board has Grok 5 yet. When [Next.js](https://nextjs.org/evals) does, give it 20 of FrontierCode's 50. There Opus passes 42% and Astra 19%.
- **3D and games**: 30 Frontier3D, 25 Godot, 15 Blender, and 10 each for Three.js Eval, Arena and Artificial Analysis, all linked under [3D and games](#3d-and-games). Opus and Astra run at the same effort only on the last three. The lead hangs on Godot: without it the two tie. Grok 5 is on one of the six boards. No Unreal test has these versions: Real Unreal Bench (`unrealbench.dev`) and UnrealBench (`philolabs.ai`) stop at older ones.
- **Chat and learning**, all at `high`, on the same two pages as coding: 50 AA-Omniscience, which takes points off for made-up facts; 30 HLE-Diamond, hard questions; 20 seconds to a full answer. Nothing here tests looking things up on the web, or how well a model teaches.

**My own work:** no score yet. It needs eight jobs of one kind from each of two models, and the most we have matched is six Opus and four Astra, on screens. Astra's older jobs had no times, and another model reviewed them. Grok 5 has never run here, and chat leaves no record. Once there are eight, being right the first time counts half, and the time to a first version and the whole job's cost a quarter each. It stays beside the public score, never blended, and counts more where the two disagree.

Numbers and weights live in `docs/model-scores.mjs`. To redo them, put in the fresh numbers and the day, run `node docs/model-scores.mjs`, and copy its table here. That's part of every refresh and of the weekly look back.

## 4. Decide

- **A row changes when our own numbers say so, or when two independent tests agree.** One test, or a tie, is a reason to try the other model on a few jobs that one revert takes back, and not to change the row.
- **The cost of a job is all of it**: the build, the review and every repair. The cheaper model wins a tie.
- **I settle design, 3D and games.** For 3D and games, show me what the boards say and what you'd change, and leave the row until I pick. A leaderboard never settles a look.
- **A new model or subscription goes into this computer's own file first**, `~/.local/state/hq/builders.md`, as a row with an end date. It reaches the shared table once it held up and every computer has it.
- **Another lab's model becomes the main one in three steps:** it's ahead of Claude in two independent tests, then in the replay from step 1, which waits for my yes to its cost, and then I'm offered the switch.

### When I name a model on this computer

Saying in plain words that I want to use a model here, or stop using one, is enough. The shared table never changes for it.

1. **Check that it runs here** with one tiny prompt, a Claude model in Claude Code and any other in OpenCode. If it doesn't, write nothing and say what it needs.
2. **Pick the kinds of work it gets** from Other labs and the boards. How a screen looks, 3D and games go to it only when I said so. Read on the seller's page whether it trains on what I send, and if it does, say so and give it nothing private.
3. **Write those rows into `~/.local/state/hq/builders.md`**, in the table's columns with `Until` as the last one. That's the day its plan ends, or four weeks from now. Make the file if it's missing, and never commit it.
4. **Show me the rows.** To stop using a model, take its rows out, and Claude has that work back.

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
