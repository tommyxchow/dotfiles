# Which model does which work

Read this before you start a session, a worker or a helper that doesn't carry its own model, and when I ask which model fits a job. Find the row for the kind of work, and pass its model and effort yourself.

**What wins, in this order:**

1. A model or effort I name, for the work I named it for.
2. This computer's own rows in `~/.local/state/hq/builders.md`. Look for that file each time. A row there goes before the row here for the same work until its end date, and past that date it no longer counts. No file means this table alone: use no other provider, and never ask for or offer a sign-in to one.
3. This table. When two rows fit, the riskier one wins, so a small fix to how typed words are saved is a risk to words.

| Work | Model | Effort | When it falls short | Since |
|---|---|---|---|---|
| HQ, and deciding what gets done | Opus | `high` | `xhigh` | 2026-12-23 |
| Risks to words or data, sign-ins, permissions, security, deletions, migrations | Opus | `high` | `xhigh` | 2026-12-30 |
| Plans, research, and hard or unexplained bugs | Opus | `high` | `xhigh`, or built another way | 2026-12-30 |
| Design and frontend that decides how a screen looks | Opus | `high` | Built another way | 2026-12-30 |
| Games, web 3D and environments | Opus | `high` | `xhigh`, or built another way | 2026-12-30 |
| Detailed 3D modeling, like in Blender | Opus | `high` | `xhigh`, or built another way | 2026-12-30 |
| Other design and frontend, like how a screen behaves | Opus | `medium` | `high` | 2026-12-30 |
| The wording of instruction files | Opus | `medium` | `high` | 2026-12-30 |
| A clear brief with a check that can judge it: a fix whose cause is known, logic with a test, a script, a mechanical edit, landing a small finished branch | Sonnet | `medium` | Redone on Opus | 2026-12-30 |
| The standing worker for one-line edits | Sonnet | `low` | Sonnet at `medium` | 2026-12-31 |
| Anything else, the daily retro included | Opus | `medium` | `high` | 2026-12-30 |
| Final review of an ordinary change, `reviewer-quick` | Sonnet | `medium` | `reviewer-deep` reads the risky part | 2026-12-30 |
| Final review of what nothing takes back, `reviewer-deep` | Opus | `high` | | 2026-12-05 |
| A cold look at a finished screen, `critic` | Opus | `high` | | 2026-12-05 |
| Work that only gathers, `lookup`: a survey, a code map, a measurement, a doc read, describing a picture | Sonnet | `low` | Sonnet at `medium` | 2026-12-31 |
| One small edit repeated over many files, when a script can't do it | Sonnet | `low` | Sonnet at `medium` | 2026-12-31 |
| One small step that edits nothing, repeated over many items, like sorting or labeling | Haiku | `high` | Sonnet at `low` | 2026-12-31 |
| A helper started with no model, `CLAUDE_CODE_SUBAGENT_MODEL` | Sonnet | its own default | Name the model, by its row | 2026-10-01 |
| A second opinion from Fable, when I say `ask Fable` | Fable | its own default | A fresh Opus, also where the account has no Fable | 2026-12-19 |

**Claude designs and builds anything I look at**, whatever else a computer has, since I prefer it by far.

**Helpers follow the table too.** `lookup`, `critic` and the two reviewers carry their row's model and effort, and a test fails when one differs. For any other helper, pass the model, and the effort where the harness takes one, since this table is me asking for that effort. Haiku can say it's done when it isn't, so give it nothing to edit and check a few of its answers. The one for ask Fable gets a short brief and only the files it needs.

**When work falls short**, the same model gets one try at fixing it. Then go up as the row says, never round and round on the same one, start the next of its kind there, and say so in the close. That's how the table learns.

**The roles.** Other files name a role instead of a model: the daily driver is Opus 5.6, the middle model Sonnet 5.6, the cheapest Haiku 5.5, and the top one Fable 5.2, which works only when I name it. When I give a role to another vendor's model, read its name in that role's rows.

**When I ask to check, refresh or update the models**, in any words, for all of it or one kind of work like 3D, or name a model to use or stop using on this computer, follow `docs/models.md` in dotfiles. `docs/decisions.md` there says why each row is what it is.
