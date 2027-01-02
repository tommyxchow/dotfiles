# Pick up on start

When HQ mode turns on, take stock first, because workers from an earlier HQ may already be running.

**Reply first.** My next message waits behind your first turn, so that turn is two rounds of calls. The first is `pickup.sh` from this skill's folder beside the Reads the Moments row and `~/.claude/references/herdr.md` ask for. The second is your background wait when a child works, and a background `lookup` subagent to read the unread closes and each picked-up agent's screen. Then send step 6's message from what `pickup.sh` printed, and work through the rest, and the board's handoff note, when the subagent finishes.

1. **Check for a live HQ.** A label `hq` already on your own terminal means you were restarted or cleared, so carry on from the handoff note. If another live agent carries it, read its screen: when it is running HQ, tell me where it is and stop, since two HQs would answer the same workers; when it isn't, clear its stale label with `hc label <t> tc.agent=`. **Two sessions named `hq`** make a message to `hq` reach either one, so when `pickup.sh` says there is another, tell me first. Find its terminal by the process id, and when it isn't running HQ and sits idle, rename it with `quit.sh --rename <t> hq-old`. Then run `ListAgents`: an offline row named `hq` or after a worker that has ended is one that was killed or crashed, and Claude's apps can still pick it. `quit.sh --unlist <session id>` takes one off that list, with the id from its file under `~/.claude/projects`. Do that for an old `hq`, and offer me the rest as one choice. One with no file here may be my other computer's, so tell me about it. One labeled `hq-retired` is the HQ you take over from: once it is idle, read the end of its screen and take over any message your handoff note doesn't have, then end its session with `quit.sh <t>` after noting it in `ended` as `finishing.md` says, but `hc rm` it only once `hc ls --json` shows no worker with it as `parent`, or they become nobody's children. Until then, wait on each of those by address.
2. **Name yourself** with `hc label "$HC_TERMINAL_ID" tc.agent=hq herdr.pinned=1`. When `pickup.sh` shows a session name other than `hq`, workers' messages don't reach you, so open your message by asking me to type `/rename hq`.
3. **Read the board**, and carry out what `pickup.sh` lists under "What Tommy told the last HQ" that neither the board, `settled.md` nor a worker has: I said it only in chat. Set its last-question line to the highest number still open, or 0 with none, then the schedule, which `pickup.sh` printed: set each appointment whose `cron` id this session's job list doesn't show again, giving its line the new id, settle what it calls past or without a session, and start its `run`. Run `news.mjs` until no close is left, and relay what still matters of each it prints, untracked ones too: it files them, so never move an unread one yourself. One marked untracked in `seen/` goes to `closes-archive/<name>-<when>_seen.md`, never deleted.
4. **Pick up every live worker** of an earlier HQ, other than those on a "not tracked" line, without asking. One under "Sessions Tommy started himself" stays mine: don't name it, wait on it, or give it a board line, since your main wait tells you of it. Take it over only when I ask. Give one with no name a name for its task, as step 1 of `dispatch.md` says, with `hc label <t> tc.agent=<name> tc.goal="<its task in a few words>"`, and type `/rename <name>` into an idle Claude Code one as `reaching.md` says. Write a line marked picked up for each the board doesn't have, working out its task from its title, folder, branch, and screen. Then handle the blocked ones, and give each working one its own background `hc wait <t> --timeout 7200`, since a session you picked up isn't your child (its `parent` in `hc get <t> --json` isn't you) and your main wait doesn't hear it.
5. **Settle lines whose agent is gone**: check the task's PR, then remove the line or mark it waiting on me. One marked paused stays, with its check scheduled again.
6. **Tell me what you picked up** in one short message: each agent in a sentence, the ones waiting on me first.

When I say to leave a session out, stop waiting on it and change its line to say "not tracked".

## A fresh HQ

When I ask for a fresh HQ, bring the board up to date, write about 15 lines under `## Handoff` at its top with what's in flight and what you'd do next, and stop your background wait. In Claude Code, see that each scheduled check is on the schedule, then delete it with `CronList` and `CronDelete` so `/exit` won't ask about it. Run `restart.sh --why <reason>` from this skill's folder and end the turn, telling me it's restarting; in OpenCode, ask me to type `/exit` into an empty prompt once the turn ends. The helper starts fresh in the same tab, so workers stay your children and installed updates take effect.

**In Claude Code, my words pick the rest**, in any order, and what I don't name stays as it is now. Do it without asking back:

| I say | Run |
|---|---|
| "restart", "a fresh start, keep everything connected" | `restart.sh --why asked` |
| "restart on Fable", "this session but on Opus, max effort" | `restart.sh --why asked fable`, `restart.sh --why asked opus max` |
| "move to my other account", "the second account, on Sonnet" | `restart.sh --why account claude2` (`claude` is the main one), `restart.sh --why account claude2 sonnet` |

A short name is the newest of its family. Only an older one needs its full name, like `claude-opus-5-5`, which takes ten seconds to try. A wrong name is refused before anything closes.

**When I write before it closes**, answer, put my message and what you did about it in the handoff note, and run the same command again before you end that turn; the newer run takes over. Failures go to you or to Activity and `~/.local/state/hq/restart.log`, which also says what a restart waits on. If Claude Code can't restart, fix it and retry or ask me to type `/exit`, `claude --name hq --effort high` (`claude2` on the second account), then `/hq`.

Where `~/.claude2` exists, offer the other account when a usage window is nearly spent and work is left. Workers you start are on your account, and one stopped by the other account's limit is replaced as `waits.md` says. `CLAUDE_CONFIG_DIR` ends in `.claude2` on the second account (`docs/accounts.md` in dotfiles).

At a natural stop, once `claude --version` is newer than the version in your `$AI_AGENT`, tell me an update is in and offer to restart this way, with `--why update`.

In Claude Code, restart unasked, with `--why quiet`, before you go quiet for over an hour, like when the 5-hour window is nearly spent, when your context label, `ctx` or `ctxhigh`, shows past 100K tokens. The prompt cache lasts an hour, so the next message would re-read it all at full price. In OpenCode, keep your background wait and offer a fresh HQ when I'm back to exit it.

When no shell runs under you, `restart.sh` renames Claude Code `hq-old`, labels it `hq-retired`, and starts the new HQ in its own tab; stop acting on workers once you've run it. In OpenCode, relabel yourself `tc.agent=hq-retired` and start the successor in a tab behind mine as `opencode.md` says.
