# The cloud on this computer

**`~/.config/cloud-sessions.json` says what the cloud is on each computer, and with no file it's off.** HQ and every other session start cloud work only through `plugins/tc/skills/hq/start-cloud.sh`, which reads that file first. It holds one of the first three, with a name beside it if you like:

| The file | What a start does |
| --- | --- |
| `{ "cloud": "claude" }` | Starts a Claude Code session in the cloud. |
| `{ "cloud": "off" }`, no file, or one that can't be read | Starts nothing, and says in one line why and to start the task on this computer. |
| `{ "cloud": { "start": [...], "list": [...] } }` | Runs your own command, below. |
| `"name": "Boxes"` beside any of them | The same, and everything you read says that name: the sidebar's heading, tooltip and cards, what HQ hears, and what a start prints. With none it's "Cloud". |

A name goes where "the cloud" would in a sentence, like "Sessions that run in Boxes", so pick one that reads well there. It's cut at 40 letters with "…", and sooner where the sidebar is narrow. It's only ever shown, never run. The setting for hiding the group is still called `cloud`.

The file is the owner's. `install.sh` never writes it, and a session writes it only when I say so for that computer. To turn Claude's on:

```sh
mkdir -p ~/.config && echo '{ "cloud": "claude" }' >~/.config/cloud-sessions.json
```

A change counts from the next start. Where the cloud is off, the sidebar's Cloud group and HQ's wait say nothing, also of a session that was running when it was turned off. That session goes on by itself, on its own page.

## Where work runs

The order is the same on Windows and a Mac: the cloud wherever this computer has one, GitHub Actions for whole test runs, and this computer only for what needs it. In a personal repo nobody has to ask me first. A session without HQ can offer a long task to the cloud by the same rule.

| The work | With a cloud | Where the cloud is off |
| --- | --- | --- |
| **A task that needs only the repo**, like code, text, a panel's looks, or a second look at a day's work | Cloud | This computer |
| **A whole test run** | GitHub Actions | GitHub Actions |
| **This computer's own files, `~/docs`, a device, emulator or simulator** | This computer | This computer |
| **A graphics card, how smooth something feels, what Windows or macOS does its own way** | This computer | This computer |
| **Landing the cloud's finished branches**, one session at a time, **and putting work live** | This computer | This computer |

Another system in the file takes Claude's place in the middle column. How many sessions run here follows `start-worker.sh`, which looks at the computer's processor and memory before each start.

## How one says where it stands

A session here can't ask one in the cloud what it's doing, so that one says it: `bin/run-js bin/cloud-sessions.mjs note <branch> <step> [--waits] "<a few words>"` leaves a small file on the branch `cloud-notes` of the repo, and the sidebar reads that within three minutes. `start-cloud.sh` asks for it in one sentence at the end of a brief, only in a repo that has both that script and `bin/leak-check.mjs`. In any other the row has no steps, and nothing extra is pushed.

- **`cloud-notes` is never merged and has no history in common with `main`.** Deleting it loses only the steps on screen, and the next note makes it again.
- **A note is public where the repo is.** So it takes plain words only: one with a slash, a file, a link or a session's id isn't left, and the leak check goes over the rest.
- **It never holds up the work.** Two at the same moment both get there, and one that can't be left says so and to go on.

## Plug in another system

`start` and `list` are each a program and its words, as a list. No shell reads them, so write a script as `["bash", "/full/path/start.sh"]` and give full paths, with forward slashes on Windows too. There, name Git's own `C:/Program Files/Git/bin/bash.exe`, since plain `bash` can be the one of WSL. Both run in your home folder.

**`start` gets one JSON object on stdin**, so any text in a brief is safe, whatever its quotes, dollar signs or length:

| Key | What it is |
| --- | --- |
| `brief` | The whole task, with the branch to push to at its end |
| `repo` | The checkout's folder on this computer. Its address is `git -C <repo> remote get-url origin` |
| `branch` | The branch it may push |
| `name`, `goal` | A short slug, and one line on what I get |
| `model`, `effort` | What the start asked for, like `opus` and `high`, to use or leave |

It prints two lines, the new session's id (letters, digits and `_ . : / -`) and the page to open, and ends with 0. Ending by itself with anything else says that nothing was started, so the task is then done here: do that only when it's sure, with the reason on stderr. One that prints no id and page, or is stopped at its five minutes, counts as maybe running, and nothing is started in its place.

**`list` is optional.** With it the sidebar shows the sessions and HQ hears when one waits on me. It's asked about once a minute and has a minute to answer, and four seconds when HQ's stop hook asks. It prints what `cloud-sessions list` prints, with only the sessions that aren't over:

```json
{ "sessions": [{ "id": "box-1", "name": "nav-flicker", "url": "https://box.example/s/1", "state": "needs", "started": 1798225200000 }] }
```

`id`, `name` and `url` have to be there, and every time is in milliseconds. `state` is `needs` when it waits on me and `idle` when its turn is over but its work may not be, which stands last and quiet. Anything else counts as running. These can be left out: `goal`, `branch`, `started`, `since` (when its state last changed), `repo` as `{ host, owner, repo }`, `push` as `{ at, title, url }`, `pr` as `{ number, title, url, draft }`, and `note` as `{ at, step, since, done, waits, says }`, where `step` is `plan`, `build`, `review`, `uat` or `shipped` and `done` the ones behind it.

A small made-up one, for a system with a web API at `box.example`:

```sh
#!/usr/bin/env bash
# start.sh: the JSON goes on as it came, and the answer is {"id": ..., "page": ...}.
answer=$(curl -fsS -H 'Content-Type: application/json' --data-binary @- https://box.example/sessions)
# Only no connection (6, 7) or a plain no (22) is sure to have started nothing.
case $? in 6 | 7 | 22) exit 1 ;; esac
jq -r '.id, .page' <<<"$answer"
exit 0
```

```json
{ "cloud": { "start": ["bash", "/home/me/box/start.sh"], "list": ["curl", "-fsS", "https://box.example/sessions"] } }
```

Try it with `cloud-sessions which`, which says `another`, and `cloud-sessions list`.

## The lock

The file only holds back what goes through `start-cloud.sh`. Claude Code has its own ways in, like `claude --cloud`, `/autofix-pr`, `/schedule` and an agent on its own machine, and the file stops none of them.

- **For a whole organization**, an owner turns cloud sessions off in [Claude Code's admin settings](https://claude.ai/admin-settings/claude-code). Claude Code then [refuses to start one](https://code.claude.com/docs/en/errors#cloud-sessions-are-disabled-by-your-organizations-policy) on every computer signed in to it. This is the only full lock.
- **For one computer there's none.** Claude's docs say "[Cloud sessions have no per-device managed settings key](https://code.claude.com/docs/en/managed-settings)" (read 2026-12-26). `disableRemoteControl` is about something else: reaching a session here from a phone.
- **Deny rules come closest there**: `Bash(claude --cloud *)`, `Agent(isolation:remote)` and `RemoteTrigger` under `permissions.deny`, in that computer's managed settings so they stay out of this repo. They stop an accident and not a determined try, since a [rule on a command's words](https://code.claude.com/docs/en/permissions) misses the same command written another way. Nobody has tried these three here.
