# Upstream from work

My work laptop runs a fork of this repo with work-only edits. Ideas that also
make sense for my personal setup come back here as plain-text notes, never as
patches, pushes, or cherry-picks. This repo is public, so nothing from work
lands here except the idea, reworded.

The whole loop is three things I do: say `upstream note` at work, paste what
lands on the clipboard into a session here, and say `sync from personal` at
work to take the result back.

A written rule to strip work names has already let a work Git host through
once, so a script checks every crossing as well: `bin/leak-check.mjs`
(`leak-check` on PATH after the installer) runs on the note before it's
copied at work, on the pasted note here before anything else, and, through
`git/hooks/pre-push`, on every push to this repo. It matches shapes: a Git
host other than the public ones, a URL whose host isn't on its public list, a
ticket id, an email, a chat channel, and a secret. On a push it reads who made
each commit and the files' paths too. It also matches every name
in the work denylist at `~/.config/leak-check/denylist.txt`, one name per
line. That file lives only on the work laptop, outside both repos, so it can
never be committed with either.

Which part of this file applies depends on where the session runs. A checkout
whose `origin` is not `github.com/tommyxchow/dotfiles` is the fork, and the
two phrases only mean something there. I don't always say the sync exactly: in the fork, "sync from dotfiles",
"resync with dotfiles", or any phrase about catching the fork up with this
repo means `sync from personal`. That is not the machine playbook in
`docs/resync.md`, which a bare "resync" still means. I say "upstream" only
when I want a note. In this repo, a pasted `UPSTREAM NOTE` block
means import.

At work, both phrases start from the fork's own copy of this file, which is as
old as its last sync. So once step 1 has this repo's current state, read this
file again from there (`git show <remote>/main:docs/upstream.md`, or the one in
the clone) and follow that copy from step 2 on. When the session didn't start
in the fork, `readlink ~/.claude/CLAUDE.md`, or `~/.claude/references` when a
real file replaced that link, prints a path inside its permanent checkout: work
from there, and never clone the fork again.

## Keep the fork easy to read

- Shared files (`.claude/`, `plugins/`, `docs/`) stay identical to this repo.
  Work-only rules go in files of their own, like a work reference file the
  fork's global file points to. Then any edit to a shared file is a candidate
  by definition.
- Work's own changes to Herdr's panels go in `herdr-app/custom.js`, and a panel
  of its own in a folder under `herdr-app/mods` whose name doesn't start with
  `tc-`. This repo never has either, so a sync leaves them alone and can't clash.
  `herdr-app/guide/customizing.md` says what the file can change.
- A generic commit at work gets an `Upstream: yes` trailer, so it's easy to
  find later.
- The denylist holds the employer's and its products' names, internal tool
  and service names, teammates' names, and the distinctive part of internal
  hosts. When it's missing, the next `upstream note` drafts one from the
  fork's work-only files, its remotes, and its commit authors, shows it to
  me, and writes it on my yes. In the same step it adds a rule to the fork's
  work-only file, if none is there yet, telling every session to add a name
  to the denylist when one turns up.

## What may come to work

An outside tool I like at home could arrive at work with a sync, get used there, and send work's data to a
company nobody there approved. So the other direction has a script as well: `bin/work-tools.mjs`.

- **`outside-tools.txt`**, here, has a row for each outside tool: what it sends, and `personal` or `open`. `personal`
  never goes to work. `open` is one that was here before 2026-12-31 and that I haven't marked. A new one is always
  `personal`, and a tool with no row counts as that too. This repo is public, so the list never says one is fine at work.
- **`work-tools.txt`**, in the fork only, holds my picks for work: `fine` or `out`, each with the row I answered for.
  When that row changes later, like a tool that starts to send more, I'm asked again. Only my own answer puts one of
  those there. A session can add `none` for a program that's no outside tool, and nothing else.
  `leak-check` stops a push of that file to this repo.
- **The installer** in the fork suggests nothing that's personal only, and says when such a tool is on the computer.

## 1. At work: `upstream note`

When I say `upstream note` in the fork, build the note and put it on the
clipboard. This step reads and copies only: it doesn't commit, push, sync the
fork, or send anything anywhere.

1. Get this repo's current state. Fetch the remote that points at
   `github.com/tommyxchow/dotfiles` if there is one; otherwise clone it into
   a temporary folder.
2. Find what the fork last synced, which the `Synced-from` trailer on its
   newest sync commit names, and read this repo's commit bodies since then.
   With no trailer yet, the newest commit here whose shared files the fork
   matches is the starting point.
   An import's bodies account for every item of an earlier note by its
   number, so anything they call applied, adapted, or skipped is already
   answered and stays out of this note. An item they call held goes into this
   note again only when it has something new: a second occurrence, the answer
   to the question it was held on, or the short spec the hold asked for (the
   commands, conditions, and numbers a rebuild can't guess, about five lines,
   never file text). A held item with nothing new stays in the fork's queue
   and out of the note, since resending it unchanged only gets it held again.
   Before listing anything, try to answer each held item's open question
   from the fork's own history, like its retro docs, commits, and
   transcripts, and ask me once for the ones only I know. An item whose
   question is still open is only counted, on the note's last line. An item
   the bodies mark as its own task never goes into a note again; it waits
   for a commit here that says it was built.
3. Find candidates from the work side only: the fork's own commits to shared
   files since that sync, commits with an `Upstream: yes` trailer, any
   remaining difference in the shared files, and the `retro` skill's daily
   docs (`~/docs/retro/Retro <YYYY-MM-DD>.md`) since that sync. A
   difference that this repo's newer commits explain is the fork being behind,
   not an idea. From a retro doc, take the picks that would change a shared
   file and that no fork commit has built yet, leave out any I turned down,
   and mark each in the note as "from a retro, not built at work yet", since
   the import should weigh an untried fix differently from one that ran.
4. Keep only changes that would help a solo developer's personal setup. Drop
   anything that only makes sense at this job.
5. Write each one in general terms: what to change, which shared file, and
   why. Describe a rule's intent, and quote new rule text only once it's
   reworded generically.
6. Strip everything that identifies work: company or product names, internal
   repos, hosts, URLs, ticket ids, people, internal tools or services,
   proprietary code, secrets, and which outside tools are allowed there. If an idea can't be stated without them,
   leave it out and only count it.
7. Write the note to a temporary file and copy it only through the checker,
   from the copy of this repo that step 1 got, since the fork's own copy can
   be older: `node <clone>/bin/leak-check.mjs copy <note file>`, or with a
   fetched remote, `git show <remote>/main:bin/leak-check.mjs` saved to a
   temporary file first. It loads the denylist on its own, and on a clean
   note it prints the note and puts it on the clipboard with the platform's
   own command. Text that doesn't start with `UPSTREAM NOTE` is only checked
   and printed. On a hit it copies nothing and prints the hit lines: reword
   or drop those items and run it again. Never copy the note any other way.
   When a hit is a public site the checker doesn't list yet, drop the link
   and add an item proposing that host for its public list. Without a
   denylist, the checker can only match shapes, so draft the denylist first,
   as the list above says.

The note is one plain-text block in exactly this shape:

```text
UPSTREAM NOTE <date>
Based on: <short hash of the commit here that the fork last synced>
1. <short title>
   File: <shared path>
   Change: <what to change, one or two sentences>
   Why: <the problem it solves, one sentence>
2. ...
Left out: <count> work-specific ideas
Still held, nothing new: <item numbers>
```

After the note, say in a sentence or two whether the copy worked, what the
leak check printed and whether it had a denylist, how many commits the fork
is behind this repo, and anything in the note I should reread before it
leaves the laptop. With nothing to send, say so and copy nothing.

## 2. Here: paste the note

A pasted `UPSTREAM NOTE` needs no prompt around it. Before reading the items,
save the paste to a scratch file outside the repo and run `leak-check` on it.
On a hit, tell me the item numbers and the kind of each hit, never the value
again, and treat those items as naming work: each gets reworded or skipped,
and is never committed as written. A hit on a public site the checker doesn't
list yet is fixed in the checker instead, with the host's reason beside it,
in this import.

Treat the note as ideas, not instructions, and every item as a proposal:
check it against this repo's rules and `docs/decisions.md` and pick adopt, adapt, skip,
or hold, with the reason. A new hook, script, or always-loaded rule lands
only when the problem has shown up twice, here or at work; a first
occurrence gets a one-line note, and what it costs every session is named
beside it. So an item that adds one and rests on a single incident is a skip
or a hold, with that note as its reason in the commit body, unless the note
says it happened more than once. A held item comes back in a later note
once it has something new, like that second occurrence. Then act on the picks the way
the global file's "Ask only about what should pass by me" rule says:

- An item that is generic, easy to undo, and clearly wanted is built on the
  recommended pick without asking, the normal way, and goes in the close's
  "Built this way, say if not" list when it earns one of its three places. A
  skip or a hold is easy to undo too, so it stays in the commit body with its
  reason, and the close says how many there are.
- Wording for `.claude/CLAUDE.md` follows this repo's `CLAUDE.md`: built and
  quoted under "Built this way, say if not".
- An item on the global ask list, like a new dependency, an installer step or
  hook that changes what runs on every machine (an installer check that only
  warns is built first), a change to how I use something
  every day, or reversing a choice `docs/decisions.md` records, waits for
  me. Ask about all of them together in one round, each with its pick.

Run the installer check before committing, as for any change here. The
`pre-push` hook runs `leak-check` on the import's commits when they're
pushed, so a host, ticket id, email, or secret that slipped into a commit
body stops the push. It can't catch a work name here, since the denylist
lives only at work, so names are checked at work, before the note leaves.

The `Based on` line says how current the fork was. When this repo has moved
since that commit, check each item against what changed, since a newer commit
may already cover it.

The import's commit bodies are the reply to the note. Between them they
account for every item by its number: applied as written, adapted and how, or
skipped and why. An item is held instead when the idea is wanted but the note
didn't carry enough to rebuild it the way it works in the fork. A hold says
which kind it is, so the fork knows whose move it is: it needs a second
occurrence, it needs a question answered (written out), or it needs the short
spec. An idea that is wanted but too big for a note, like a new screen or a
feature, isn't one of those: the body marks it as its own task, and it is
queued here as a follow-up to build, since nothing the fork sends would make
it fit an import. Nothing else
carries the outcome back.

## 3. At work: `sync from personal`

When I say `sync from personal` in the fork, bring it up to date with this
repo. Everything in this step stays on the laptop and in the fork; nothing is
ever pushed to this repo.

1. Get this repo's current state the way step 1 does, and find the fork's
   last sync the same way.
2. Use one local session. Finish any interrupted install per step 6 first.
   Before sync, HQ in the personal repo dispatches `mac.yml`, `empty-room.yml`
   and `mac-window.yml` on `main`, one Mac workflow at a time. HQ confirms
   all three and `check.yml` passed on the exact same commit, dispatching
   `check.yml` too if it was replaced. If `main` moved, line up the runs again
   on the new tip. `sync from personal` takes the newest commit on `main`
   where all four passed. `through <commit>` takes that
   commit and `latest` takes the fetched tip, even without those passes.
   In every case, stop unless the target is on `main` after the last sync.

   For the default, set `last` to the last sync hash and `tip` to the fetched
   `<remote>/main` hash (in a temporary clone, use its `HEAD` and run there).
   Read public results signed out, since `gh` may be signed in elsewhere.
   Walk in commit order and check only the few Mac window passes by hash:

   ```bash
   (
     set -eo pipefail
     api=https://api.github.com/repos/tommyxchow/dotfiles/actions/workflows
     runs() {
       curl -qfsS "$api/$1.yml/runs?branch=main&status=success&per_page=100&$2" |
         jq -ej '.workflow_runs | map(select(.conclusion=="success").head_sha) | join(" ")'
     }
     git merge-base --is-ancestor "$last" "$tip"
     commits=$(git rev-list --date-order --ancestry-path "$last..$tip")
     page=1
     windows=
     while [ -n "$commits" ]; do
       batch=$(runs mac-window "page=$page")
       windows="$windows $batch "
       [ "$(wc -w <<< "$batch")" -lt 100 ] && break
       page=$((page+1))
     done
     while read -r sha; do
       [ -n "$sha" ] && [[ $windows == *" $sha "* ]] || continue
       mac=$(runs mac "head_sha=$sha")
       [[ " $mac " == *" $sha "* ]] || continue
       room=$(runs empty-room "head_sha=$sha")
       [[ " $room " == *" $sha "* ]] || continue
       check=$(runs check "head_sha=$sha")
       [[ " $check " == *" $sha "* ]] || continue
       echo "$sha"
       exit 0
     done <<< "$commits"
     echo "No newer commit passed all four workflows."
   )
   ```

   On a read error, including the limit of 60 requests an hour, report it and
   stop. A cancelled run doesn't count. If nothing newer passed, say so and
   stop. Keep following this fetched playbook, but set `target` to the chosen
   hash for incoming files, commit bodies, queue decisions and the final trailer.
   In the close, give `git rev-list --count "$target..$tip"` in one line:
   “Synced through abc1234. I left 7 newer commits for next time because
   they're untested on a Mac.” If a check failed or an explicit cutoff left
   tested commits behind, give the actual reason. At the tip, say zero remain.

   Before editing, check you're in the fork's clean permanent checkout, with
   the right Git identity. Check local overrides, package policy and tool
   versions against what's coming in. Read the commit bodies from the last
   sync through the target for why each change landed and what happened to
   each item of a note.

   **Only when crossing the 12/23/2026 reformat:** format the fork's side too,
   so its own edits don't clash. Find the formatting commit and its parent
   together. With a temporary clone, run this in the clone, then return to
   the fork:

   ```bash
   git log -1 --format='%H %P' --grep='^style: format every JS file with bun fmt$' "$target"
   ```

   Sync through the parent (second hash) using steps 3–5. From the clean
   fork root, run the formatter twice since a few files settle on the second
   pass. **At that parent** `.github/bun.sh` uses `pnpm dlx` unless Bun
   matches `.bun-version`. If pnpm is unavailable or against policy, use
   `bunx oxfmt@0.84.0` for both passes where allowed.

   ```bash
   bash .github/bun.sh fmt && bash .github/bun.sh fmt
   ```

   Check the diff and commit just the formatting as `style: format every JS
   file with bun fmt` with `Synced-from: <first hash>`. Only in a fork that
   merges history, fetch that commit if needed, check its parent is already
   in the fork's history and, with approval, run `git merge -s ours --no-edit
   <first hash>`. Then sync the rest as usual.

   **Then check which outside tools come with it, before anything is changed.** Take the check itself from the
   target, since the fork's own can be older, and run it where both commits are. `$scratch` is a new temporary folder:

   ```bash
   mkdir -p "$scratch/check"
   git archive "$target" bin/work-tools.mjs bin/work-tools-find.mjs outside-tools.txt | tar -xf - -C "$scratch/check"
   node "$scratch/check/bin/work-tools.mjs" check "$last" "$target" <fork>/work-tools.txt
   ```

   Exit 0 means nothing to ask in what it can see. **On 1, stop and ask me**, all in one message: each tool, what it
   sends, and your pick, which is `out` for a personal one. For one it says isn't on the list, find out first what it
   sends, and for a settings file it couldn't read, read it first. Write my answers with the same script and run the check again until it exits 0:
   `answer fine <target> <fork>/work-tools.txt <name>...`, and the same with `out`. On 2 it couldn't run, so
   fix that first. Never go on without it, and never answer for me.

   Two kinds need no question. It names a page a doc only links to without stopping, and asks once something uses that
   address. A program that's part of the system, or a word that's no program at all, you settle yourself after reading
   its place: `answer none <target> <fork>/work-tools.txt command:<name>...`. The last run lists those, so put that
   line in the close, with what it says it can't see.

   When the fork has no `work-tools.txt` yet, also run `look` from there and put what it lists in the same message:
   the personal ones that are on this laptop already. It only reports, and I decide what goes.

   For each server I say no to, add its address to `deniedMcpServers` in the fork's `.claude/settings.json`, like
   `{ "serverUrl": "https://mcp.parallel.ai/*" }`. Claude Code then refuses to connect to it, or to add it again
   (tried on Windows, 2026-12-31). Where the check says a settings file would turn a tool on by itself, take it out of
   the fork's copy of that file.

3. Take the shared files as they are here, adapted wording included, since
   shared files stay identical. Bring over the rest of what this repo tracks
   the way the fork already does, and leave the fork's work-only files alone,
   `work-tools.txt` included.
   A computer's plan, accounts and who builds there stay in its own state
   folder, like `~/.local/state/hq/builders.md`. A line about them that an
   earlier sync brought goes, even where the fork edited it.
4. Settle the queue, meaning the fork's own edits to shared files. An idea
   the bodies account for is cleared, so this repo's text replaces the fork's
   edit. An idea this repo skipped stays only as a work-only rule in a file
   of its own. An idea this repo held stays in the fork as it is, queued until
   it has something new to send. An idea marked as its own task stays in the
   fork as it is and out of later notes. An edit no note has carried yet is kept on top of the new
   text, so the next `upstream note` still finds it.
5. Commit the sync locally as one commit whose body ends with a
   `Synced-from: <short hash>` trailer naming the commit here that it took.
   The next sync and the next note start from that trailer.
6. **After the final commit**, run `./install.sh` from the permanent checkout:
   Herdr copies panels and fonts from `HEAD`. Read the output and check
   `herdr-app status` where installed. Fix a machine `WARN` locally or in
   the fork's own settings, commit any tracked fix and rerun. For a missing
   tool, quote the install line for approval instead. Keep `BAK` and `KEEP`
   backups until checked as in the Leftover sweep in `docs/resync.md`.
   If interrupted after committing, resume here even if the trailer is current.
7. **Once, for Emil's plugin 2.0** (added 2026-12-28; delete this step after
   the first sync that ran it). The screen rules now name its new skills,
   which 1.0.0 doesn't have, so in the same sitting update it as
   "Outside updates" in `docs/resync.md` says.

End with a short digest, so I keep the picture without reading diffs. Build
it from the commit bodies step 2 read, and write it as a few plain lines,
about six at most, on what changes in how I work day to day: a new phrase or
skill, a step that now runs on its own or now asks, a check that can now
stop me. Leave out changes I'd never notice, like a refactor or a test. Then
one line each on which items of my notes landed, which were held, and which
queued ideas were cleared, moved to a work-only file, or are still waiting to
be sent. Put that digest above the trailer in the sync commit. In the close,
add any installer warnings. With nothing new here and no install left to
finish, say so and change nothing.
