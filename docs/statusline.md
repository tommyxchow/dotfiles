# Statusline

`.claude/statusline-command.sh` is my Claude Code statusline: location as
`repo:worktree branch`, model with its effort, context in
tokens over the auto-compact limit, the 5h and 7d rate-limit windows, and
session cost when it is real money. The
installer links it and `settings.json` already runs it (see `README.md`), so a
new machine needs nothing else. This file is the design notes behind the
script.

## Output format

```
healthy   frosty main | Opus 5.6 medium | 30% 120K/400K | 5h 24% 3h 10m · 7d 42%
worktree  frosty:my-feature feat/add-auth | Opus 5.6 medium | 30% 120K/400K | 5h 24% 3h 10m · 7d 42%
stressed  frosty main | Opus 5.6 medium fast | 93% 372K/400K cold | 5h out 1h 48m · 7d 88% 4d 6h | $1.42
```

**Every number is "used", so bigger is always worse.** An earlier version
showed context as used and the rate-limit windows as remaining, which put two
opposite scales behind the same `NN%` shape: a high number and a low number both meant trouble,
four tokens apart. One direction means one mental model and one color function.

**Structure comes from spacing and tier, color is reserved for attention.** A
healthy line is entirely uncolored: gray marks everything structural (separators,
labels, and secondary values like the branch and the reset countdowns), and what
you actually read sits in the default foreground. Orange or red anywhere means
something wants attention, so it's findable without reading the line.

- **`frosty main`**: where you are, then the branch a tier down in gray. Shows
  the project alone if not in a repo; the whole segment drops if there's no dir.
  Inside the Herdr desktop app (`HC_TERMINAL_ID` set) it is left out, and git
  isn't asked, because the sidebar already shows the repo and branch; that
  line starts at the model.
- Inside a **worktree** it becomes **`frosty:my-feature feat/thing`**: repo bound
  to the worktree by a gray `:`, branch still held off by the space. The dir
  basename in a worktree is the worktree, not the repo, so without the prefix a
  worktree would look like an unrelated project.
- **Two rules keep the three names apart.** The branch is never joined with
  punctuation, because branch names carry their own slashes and a path-style
  joiner (`frosty/my-feature@feat/thing`) puts two kinds of slash in one token so
  neither reads. And the repo binds with `:` rather than `/`, so the only `/`
  left on the segment is the branch's own.
- The repo comes from `workspace.repo.name` (the `origin` remote), falling back
  to the dir basename, then dropping out entirely when there's no origin and the
  basename is already the worktree name. The worktree name is `worktree.name`
  (present only in a Claude Code worktree session) falling back to
  `workspace.git_worktree` (populated for any worktree, Claude's included, so it
  only means "made by hand" once `worktree.name` has come back empty).
- A `--worktree` session names its branch `worktree-<name>`, which would print
  the worktree name twice. That case **drops the branch**, since the place has
  already said it.
- **`Opus 5.6 medium`**: model name, then effort in gray, from the live `/effort`
  (`low` / `medium` / `high` / `xhigh` / `max`; Ultracode reports as `xhigh`).
  The full window is left out, and the display name's `(… context)` suffix
  with it: auto-compact comes long before it, so the size that matters is the
  limit after the bar (12/24). Effort is session config, so it sits apart from
  the numbers that move. A `fast` follows it in fast mode, which bills at a
  higher rate.
- **`30% 120K/400K`**: context used, first as a percentage for the quick read,
  in the same shape as the rate-limit windows, then in gray as tokens from
  `total_input_tokens` over the auto-compact limit, the point where the
  conversation actually gets summarized. It needs no label, since the token
  count is what tells it apart from the labeled `5h` and `7d` windows. Both
  come from the same token count, and only the percentage takes a color: orange
  at 80% of a limit below the window, or 50% of an uncapped window of 1M or
  more, the soft ceiling hq and the Herdr sidebar also use, and red under 50K
  tokens of room, which is 75% on a 200K window and 88% on a 400K limit (see
  Color thresholds).
- **Where the limit comes from.** Claude Code reports only the model's window
  and passes nothing about the limit, so the script works it out in Claude
  Code's own order: the `CLAUDE_CODE_AUTO_COMPACT_WINDOW` variable (tokens, or
  `500k` or `0.5M`); then a saved `autoCompactWindow` in user, project, then
  local settings, where a later file wins and a model's `modelSettings` entry
  beats the top-level key; then the `auto` value. A set value below 100K counts
  as 100K, as it does in Claude Code. Since 2.1.334, `auto` is about 400K on
  current 1M models. Claude Code gets it from a server flag
  (`tengu_glimmering_blanket`) and caches it per model under
  `cachedGrowthBookFeatures` in `~/.claude.json`, so a change Anthropic makes
  shows up with no edit here; like Claude Code, the script ignores a flag
  value outside 300K to 1M. Without the flag, as on Vertex or with telemetry
  off, Claude Code falls back to a built-in 400K for its own models (checked in
  the 2.1.334 binary) unless the model is listed in
  `lowerAutoWindowKeptProfiles`, from picking "Keep 1M", and so does the
  script. The flag is undocumented and may move; then the limit reads 400K on
  Claude models until this is updated. A first-party account outside the
  rollout also reads 400K, though it really compacts at the full window.
  Claude Code keeps a session at the full window when it was already past
  `auto` as the value arrived, like a long conversation resumed after the
  update, so context 50K or more past an `auto` value reads against the full
  window; the margin keeps one large final turn, which can carry a session a
  little past its limit just before compaction, reading red. The
  one source a script can't see is a per-launch `--autocompact` flag, so a
  session started with one still reads against `auto`; hq starts its workers
  without it.
- **`cold`**: the prompt cache has expired (`prompt_cache.warm` is false), so
  the next message re-caches the whole conversation. It shows only from 50K
  tokens, where that re-cache costs enough to matter, and it's the moment a
  `/clear` is worth considering when the history isn't needed.
- **`5h 24% 3h 10m · 7d 42%`**: 5-hour and 7-day rate-limit windows **used**.
  Uncolored below 75, orange at 75, red at 90. Pro/Max only, and only after the
  first API response of a session.
- **Time until reset** (`1h 48m` / `4d 6h`, gray) always follows the 5-hour
  window, since when it resets shapes the next few hours (my pick, 2026-12-21).
  The weekly one shows it only at 75 or above, or spent, so the line stays
  short. Neither shows it when it is missing or already past.
- A **spent window reads `5h out 1h 48m`** in red rather than a percentage.
  Official docs still say `used_percentage` is 0–100
  ([statusline](https://code.claude.com/docs/en/statusline)). The script clamps
  display at 100 and treats **over** 100 as `out`, so `100%` means full and
  `out` means past the documented range (a payload over 100 has been seen).
  Nothing in the payload exposes credit balance or whether extra usage is even
  enabled, so the statusline can't say more than this.
- **Names are clipped with `…`**: 24 chars each for the project, worktree, and
  branch. The branch is cut at its start, like `…umber-formats-and-dates`,
  since branches share a prefix and differ at the end. A ticket-id branch is easily long enough to wrap the line, and
  wrapping is far worse than losing part of a name you already know.
- **`$1.42`**: `cost.total_cost_usd`, the client-side session estimate (not the
  real bill), two decimals, gray. `/clear` resets it to $0; a rate-limit window
  resetting does not. It appears **only when tokens are actually being billed**:
  a window reading `out` (usage drawing on credits) or no `rate_limits` in the
  payload at all (API-key pricing), counted only after the first response,
  since rate limits arrive with it and a fresh session would otherwise show
  `$0.00`. Inside the subscription allowance the figure
  isn't money, so a permanent one would just be a number to ignore. It covers
  the whole session at list rates, so a window that flips to `out` mid-session
  reveals a figure that includes what you spent before credits started.

## Herdr labels

In the Herdr desktop app the script also writes five labels on its terminal
with `hc label`: `model`, the live model's name, so it follows `/model`;
`effort`; and the context as `30% 120K/400K`, the same text as the statusline,
under `ctx` or `ctxhigh`, clearing the one that doesn't apply. The fourth,
`usage`, carries the rate-limit segment without its colors, like
`5h 82% 1h 48m · 7d 40%`, so hq can hold new work back on a nearly
spent window. The sidebar doesn't show it. It is empty on API pricing, which
sends no rate limits, and hq skips the check then. The fifth, `limits`, has the
same windows for the Home page's usage chart, as `5h:82:1766273400 7d:40:1766613600`:
percent used, then when it resets in epoch seconds, which `usage` says for the
week only from 75%.
The model never sees its own statusline, so this is how an `hq` session reads
a worker's context and effort, with `hc get <terminal> --json`. The sidebar's
agents list shows the context next to each agent, and the model and effort on
a row with nothing else to say. Labels have no TTL and end
with the terminal. For OpenCode 2, which has no statusline hook, the
`opencode/tc-context` plugin writes the same labels after each turn, except
`usage` and `limits`, since OpenCode has no rate-limit data to publish.

Context goes out under one of two names. It is `ctxhigh` once a session passes
80% of an auto-compact limit below its window, which with `auto` at 400K is
most sessions, or a soft ceiling of 50% on an uncapped window of 1M tokens or
more, and `ctx` otherwise; the agents list colors `ctxhigh`. Anthropic documents that quality drops as
context fills but publishes no threshold, so 50% is a judgment call: 500K
tokens is already two and a half full 200K windows of history, every turn re-
sends all of it, and the flag only suggests a `/compact` at the next break, so
an early one costs little. hq watches it for its own terminal; its workers
compact on their own on `auto`, near 400K, or 250K for those on trial
(`docs/decisions.md`), and a
capped session reports `ctxhigh` from 80% of its cap, which leaves time to
compact on purpose first. A smaller window has no soft ceiling and never
reports `ctxhigh`, because auto-compact handles it well enough. The flag marks where a `/compact` at the next break
starts paying off, not where the window runs out.

The label write runs in the background, so the statusline never waits on
`hc`. It runs only when a label changed since this session last wrote them, or
two minutes have passed, since another program in the terminal can clear them.

## Few programs, on purpose

One `jq` reads the input, the three settings files and `~/.claude.json`, and
the script starts nothing else but `git`, `hc`, and once a `mkdir` for the
folder that remembers the last labels. Claude Code cancels a line it
is still drawing when a newer update arrives, and a cancel that lands while Git
Bash is starting a program leaves that program frozen for good. A line that
started 33 programs in 0.4 seconds left 75 frozen `jq`s in a few hours
(2026-12-21); this one starts 6 in 0.1. It can still happen, only much less
often, so a new `$(...)` or a second `jq` here has a cost.

## Requirements (cross-platform)

Needs `bash`, `jq`, and `git`:

- **macOS/Linux**: native bash (works on stock bash 3.2) + `brew install jq` /
  `apt install jq`. git is already present.
- **Windows**: runs under **Git Bash**, which ships all of these, so no
  PowerShell version is maintained.

The reset times are worked out in `jq` from its own clock, since `date` formats
them differently on GNU and BSD.

## Wiring

`settings.json` runs the linked script with `bash` on every platform, so no
exec bit is needed:

```json
"statusLine": {
  "type": "command",
  "command": "bash \"$HOME/.claude/statusline-command.sh\"",
  "refreshInterval": 60
}
```

`refreshInterval` re-runs the script on a timer on top of the event triggers
(new assistant message, `/compact`, permission-mode change, vim-mode toggle,
session start). Without it the reset countdowns freeze while the session sits
idle, showing whatever was true at the last message. 60s keeps them honest.

## Color thresholds

Context gives each color one meaning. Orange is the soft ceiling, a
percentage that only windows of 1M or more and capped sessions have, because it tracks how full the conversation is and matches the
`ctxhigh` label above. Red is auto-compact's deadline, which Claude Code derives
from the window minus reserved output rather than a fixed percentage, so red
trips on the tokens left: 50K of room is the same amount of work on any
window, while 75% used is 50K on a 200K window and 250K on a 1M one.

|        | Context                                     | Rate-limit window   |
| ------ | ------------------------------------------- | ------------------- |
| low    | none                                        | none                |
| orange | 80%+ of a limit, or 500K+ of an uncapped 1M | 75%+ used           |
| red    | under 50K left                              | 90%+ used, or `out` |

"None" is the terminal's default foreground, not a gray: uncolored values stay
fully legible, they just carry no signal. Green and yellow are gone entirely,
since a healthy value now says nothing rather than saying "green".

**One gray, ANSI bright black (`\033[90m`)**, covers everything structural:
labels, separators, and the secondary annotations (the worktree repo prefix,
the model's effort, the context's token count, the reset times, the cost). An earlier version
split this into two tiers, but in a healthy line the second tier landed on
exactly one token, so it read as a stumble rather than a hierarchy.

It's the terminal's own muted slot rather than a hex, so it resolves through
the active theme rather than assuming one. The tradeoff is that the exact
contrast depends on the palette. It should land near the 3:1 that a glanceable annotation wants,
deliberately below the AA text threshold, but a palette with an unusually dark
bright-black will need `\033[38;2;153;153;153m` (`#999999`) instead.

Claude Code's own equivalent is the `inactive` theme token ("secondary text such
as hints, timestamps, and disabled items"; `subtle` covers faint borders). The
built-in presets don't publish concrete values for it, so bright black is not a
guaranteed match. To make the two provably identical, override the token to the
same slot rather than guessing a hex, in `~/.claude/themes/<name>.json`:

```json
{ "base": "dark", "overrides": { "inactive": "ansi:blackBright" } }
```

An earlier version gave the location an accent color to anchor the line. Spacing
and the gray tier already separate place from branch, so the hue did nothing
the layout didn't, and without it a colored token on this line always means
attention, with no exceptions.

Codes: gray `\033[90m`, orange `\033[38;5;208m`, red `\033[38;2;187;106;122m`.
