# Pick up on start

When HQ mode turns on, take stock first, because workers from an earlier HQ and sessions I started by hand may already be running.

**Reply first.** My next message waits behind your first turn, so that turn is two rounds of calls. The first is `pickup.sh` from this skill's folder beside the Reads the Moments row and `~/.claude/references/herdr.md` ask for. The second is your background wait when a child works, and a background `lookup` subagent to read the unread closes and each picked-up agent's screen. Then send step 6's message from what `pickup.sh` printed, and work through the rest, and the board's handoff note, when the subagent finishes.

`pickup.sh` only reads. It prints the handoff note, your label, session name, and context, other terminals labeled `hq` or `hq-retired`, the board's size, where the sidebar's Inbox and the board disagree, the pushes to `main` that CI failed today or yesterday and hasn't passed since, each close file and whether the board tracks it, every live agent, your waits, my open PRs with the ones no board line carries, and the machine's free disk and memory.

1. **Check for a live HQ.** A label `hq` already on your own terminal means you were restarted or cleared, so carry on from the handoff note. If another live agent carries it, read its screen: when it is running HQ, tell me where it is and stop, since two HQs would answer the same workers; when it isn't, clear its stale label with `hc label <t> tc.agent=`. One labeled `hq-retired` is the HQ you take over from: end its session with `quit.sh <t>` after noting it in `ended` as `finishing.md` says, but `hc rm` it only once `hc ls --json` shows no worker with it as `parent`, or they become nobody's children. Until then, wait on each of those by address.
2. **Name yourself** with `hc label "$HC_TERMINAL_ID" tc.agent=hq herdr.pinned=1`. When `pickup.sh` shows a session name other than `hq`, workers' messages don't reach you, so open your message by asking me to type `/rename hq`.
3. **Read the board**, set its last-question line to the highest number still open, or 0 with none, and schedule each dated reminder whose `cron` id this session's job list doesn't show, writing the new id on its line. Relay each close the board tracks, and each one marked live with no board line, and move it to `closes/seen/`; delete the ones marked untracked.
4. **Pick up every live agent** other than you, `hq-retired`, and those on a "not tracked" line, without asking. Give one with no name a name for its task, as step 1 of `dispatch.md` says, with `hc label <t> tc.agent=<name>`, and type `/rename <name>` into an idle Claude Code one as `reaching.md` says. Write a line marked picked up for each the board doesn't have, working out its task from its title, folder, branch, and screen. Then handle the blocked ones, and give each working one its own background `hc wait <t> --timeout 7200`, since a session you picked up isn't your child (its `parent` in `hc get <t> --json` isn't you) and your main wait doesn't hear it.
5. **Settle lines whose agent is gone**: check the task's PR, then remove the line or mark it waiting on me.
6. **Tell me what you picked up** in one short message: each agent in a sentence, the ones waiting on me first.

When I say to leave a session out, stop waiting on it and change its line to say "not tracked".

## A fresh HQ

When I ask for a fresh HQ, hand off, since a fresh one follows these rules better than one that has compacted many times. Bring the board up to date, write a note of about 15 lines at its top, under a heading that starts `## Handoff`, saying what is mid-flight and what you'd do next, and stop your background wait. Then run `bash <this skill's folder>/restart.sh`, tell me in a line that you're restarting, and end the turn. It closes this session and starts a new HQ in the same tab, in Claude Code or OpenCode, so your workers stay your children and an installed update is used, which `/clear` doesn't do. When it can't, it says why, at once or in a message to you, or in Activity and `~/.local/state/hq/restart.log`. Fix that and try again, or tell me to type `/exit`, `claude --name hq`, and then `/hq`.

At a natural stop, once `claude --version` is newer than the version in your `$AI_AGENT`, tell me an update is in and offer to restart this way.

Restart unasked too before you go quiet for over an hour, like when the 5-hour window is nearly spent, when your context label, `ctx` or `ctxhigh`, shows past 100K tokens. The prompt cache lasts an hour, so the next message would re-read it all at full price.

When no shell runs under you, `restart.sh` renames this session `hq-old`, labels it `hq-retired`, and starts the new HQ in a tab of its own, so stop acting on workers once you've run it. In OpenCode it can't, and says so: relabel yourself `tc.agent=hq-retired`, then start the successor in a tab behind mine, as `herdr.md` says, on your own model, with the `hq` skill and the board's path in its first prompt.
