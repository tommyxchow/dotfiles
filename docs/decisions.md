# Decisions

Verdict: nothing for you; this records why the setup is the way it is.

Read this before changing `.claude/settings.json`, a plugin, a model setting, or a hook, and at the other moments the repo's `CLAUDE.md` names. Each entry is a choice I made, or a trap a session already fell into, with its reason. An audit that finds one of these is looking at a decision, not drift. What a session can break in passing stays in `CLAUDE.md`, and ideas I turned down are in `docs/audit.md` under "Rejected, don't propose again".

## Settings, models, and hooks

- **Don't add `permissions.deny` or `autoMode` rules for destructive commands.**
  Auto mode already ships soft blocks that are better than anything written
  here: one rule names `rm -rf`, `git reset --hard`, `git clean -fd[x]`,
  `git restore .` and `git stash drop` plus the PowerShell, Python and Node
  spellings, another names force pushing and remote-history rewrites. Check
  `claude auto-mode defaults` before concluding something is missing.
  A `deny` rule matches a literal command prefix, so it covers one spelling and
  nothing else, and `Bash(git push --force*)` would also match
  `--force-with-lease` that restacking needs.
  The one `autoMode` entry is an `environment` note, kept with `"$defaults"`
  so the built-ins and their updates stay: worktrees under `~/.herdr/worktrees`
  belong to their repo. Don't name my GitHub account there as trusted source
  control, since on a work machine that would clear pushes of company code to a
  personal repo; the built-ins already trust the repo a session starts in. Turn
  down `/auto-mode-setup` and its "Teach auto mode" offer: it has little to
  add, and choosing "replace" when it asks drops `"$defaults"`, which freezes
  the built-ins at today's text.

- **The `Read` rules in `permissions.deny` keep agents out of my personal
  folders and browser profiles (2026-12-22, my pick).** Downloads stays open so
  I can hand a file over. They're a guardrail, not a wall: a script, or a path
  held in a shell variable, still gets through.
  Moving the personal folders to `permissions.ask` was tried the same day and
  left out: in auto mode Read and Grep then prompt, but `cat` and
  `Get-Content` read the folder without asking, where the deny rules block
  both (2.1.357, headless on Windows). Shell ask rules on the folder names
  still let some spellings through. Try again once a `Read` ask rule covers
  shell reads too.
  Since 2026-12-25 (my pick) the same list holds the files with my sign-ins
  for GitHub, Cloudflare, Claude, and OpenCode, and any `.env.production`.
  Read, Grep, `cat`, `cp`, and `Get-Content` are refused there, while `gh` still
  signs in and `wrangler` still reads its own file, since a program's own
  reads aren't checked (2.1.358 on Windows). A shell search over a whole folder still reads them.
  A plain `.env` stays open, because a deny also stops the copy a fresh
  worktree needs.
  Since 2026-12-26 (443a, my pick) it also holds the login folders `.ssh`,
  `.aws`, `.gnupg` and `.kube`, Docker's, netrc's and git's password files, and
  key and certificate files by kind anywhere, like `*.pem`, `*.key` and
  `id_ed25519`. I asked to keep it to what Claude Code's docs recommend, so
  there is no hook, script or `autoMode` line behind it, and `.npmrc` and
  public files like `.crt` and `.pub` outside `.ssh` stay readable. A `.pem`
  that is public or a test's, like Flutter's `dummy-cert.pem`, is refused too.
  The second account's sign-in is there since 2026-12-27.

- **Two Claude accounts share everything but the sign-in (2026-12-27, my ask:
  "share as much as possible").** `docs/accounts.md` has what's shared and how
  to switch. Teaching each script to read two folders lost: about ten places
  read `~/.claude`, and the next one would forget the second.

- **The `GIT_CONFIG_*` lines in the settings `env` block keep git's manual out
  of my browser (2026-12-22, my pick).** On Windows `git <command> --help`
  opens a page in Chrome even with its output thrown away. These set
  `help.format` to `man` for Claude Code sessions only, so git prints an error
  there and my own `git help` still opens the page. On macOS `man` is already
  the default. A script that sets its own `GIT_CONFIG_COUNT` replaces them.
  OpenCode has no setting for this, only a plugin hook.

- **`cleanupPeriodDays` is 90, so a chat can be opened again months later
  (2026-12-31, my ask: "what if I want to see a session or something, like
  maybe a month later").** The default is 30. It covers more than chats: Claude
  Code also keeps their helpers' chats, long tool output, pasted pictures, the
  copies behind `/rewind`, and each session's scratch folder in Temp as long
  ([its list](https://code.claude.com/docs/en/claude-directory#cleaned-up-automatically)).
  What it already deleted doesn't come back. On this PC a very busy week leaves
  12 to 14 GB of chats and a quiet one under 1 GB, so I guess about 35 GB for 90 days at
  the usual pace, and 170 GB only if every week were that busy. Scratch is far
  bigger, 73 GB that day, so a daily pass over it has to end it sooner.

- **What Claude's sessions leave in Temp is deleted for good after 14 days
  (2026-12-31, my yes).** It runs inside the daily count, with no job of its
  own, by the rules at the top of `bin/old-scratch.mjs`. Only pictures, films,
  fonts, compiled files and what a session's commands printed go. Four deep
  reviews found over twenty ways earlier versions could lose something, before
  any of them ran, and each cut left out what they came from. Repos, packages
  and all text stay whole, since telling a saved one from an unsaved one kept
  going wrong. OpenCode's folders stay too: they can have any name, so a chat
  can mean one without a sure way to tell. Both take room, so each is worth
  its own way later. A folder with Blender's work in it, or whose chat
  mentions it, stays whole, since one picture can take hours there. So does
  one whose chat Claude Code has deleted, as nothing says what made it. Before loosening a rule, run the test that hides precious
  things in random places (`SEED=<n>` repeats one).

- **`claudeMdExcludes` in `.claude/settings.json` stops the global file
  loading twice.** A session started outside this checkout already has the
  global file through the home link, and the first file it reads in here
  loaded the repo's `.claude/CLAUDE.md` as a second copy, about 16,000 tokens
  (checked 2026-12-06 with a `claude -p` startup in a worktree: 77,967 tokens
  with two copies, 61,610 with one). Patterns match the absolute path by
  folder name: the first holds on any machine whose checkout is named
  `dotfiles`, the second for worktrees under `.../worktrees/dotfiles/<slug>/`,
  which is where Herdr puts them and every `hq` worker starts. A session
  started in this checkout loads one copy either way.

- **`disableSkillShellExecution` in `.claude/settings.json` stops a skill
  from running a command just by loading (2026-12-21, my pick).** shadcn's
  skill starts with one that runs `npx shadcn@latest`, so each load ran
  whatever npm published that day, the reason Chrome's skill was dropped.
  The setting covers every user, project, and plugin skill and custom
  command, and only Claude Code's bundled skills and managed ones are exempt
  ([settings reference](https://code.claude.com/docs/en/settings-reference#disableskillshellexecution)).
  On that date shadcn's was the only installed skill with such a line. So a
  first-party skill never uses that syntax: it tells the session to run the
  command instead. The skill's text still suggests `npx shadcn@latest` for
  later steps, and a line in `.claude/references/ui.md` points sessions at
  the project's own copy.

- **Settings key order.** Keep `.claude/settings.json` in the order Claude
  Code itself writes, and put a new key where it would. When it saves a
  setting it writes the whole file in that order, so a key put elsewhere moves,
  and the diff shows a removed line. On 12/23 four sessions read that as
  `disableSkillShellExecution` being lost, while it was on the whole time.
  `jq .<key> ~/.claude/settings.json` says whether a setting is there. To find
  the order, copy the file to a throwaway `CLAUDE_CONFIG_DIR` and turn a plugin
  off there with `claude plugin disable`, which rewrites it.

- **Models are set by alias, and effort stays at each model's default, except Opus 5.5 at `high`.**
  `model` is `opus`, the one model every plan and
  machine of mine has. Opus 5.6 leads Artificial Analysis at 65, with Fable 5.2
  at 62 (checked 2026-12-21). Fable also sits outside the Pro plan, takes at most half of Max's weekly limit, and
  a work machine may not have it at all, so it is never the saved default.
  On a plan that includes it, start the session with `claude --model fable`,
  not `/model fable`, which saves it into `.claude/settings.json`. `advisorModel` stays unset, and
  Claude Code turns the advisor off for everyone from January 2027, so this
  sentence can go then. Aliases follow the newest release of each family, so a new model
  needs no edit here. Pin a version or add a suffix like `[1m]` only when the model docs
  say the bare alias falls short. They do for `haiku` on Amazon Bedrock and
  Google Cloud's Agent Platform, where it resolves to Haiku 4.5, so a machine
  on one of those pins `ANTHROPIC_DEFAULT_HAIKU_MODEL` in its own settings, and
  the installer warns when it is missing. From Claude Code 2.1.354 `sonnet`
  means Sonnet 5.6 there too, except in Bedrock's EU and Asia Pacific regions,
  which can stay on 4.5 (checked 2026-12-21). Anywhere else, take out an
  `ANTHROPIC_DEFAULT_SONNET_MODEL` set before then, since it holds the machine
  on an older Sonnet. The one saved
  effort is `modelSettings.claude-opus-5-5.effortLevel` at `high`, my choice
  (2026-12-01), since Opus 5.5 defaults to `medium`. It is keyed to that model,
  so a newer Opus behind the `opus` alias starts at its own default until I
  pick again. Every other model runs at its own default, which keeps sessions
  cheaper and faster, and the review agents set their own. Any other
  `modelSettings` entry or top-level `effortLevel` or `autoCompactWindow` that
  appears is a
  `/effort`, `/model`, or `/autocompact` write-back; discard it unless I say
  to keep that level. A stray top-level `effortLevel` does more harm here than elsewhere:
  inside this checkout that file is also project settings, and a project-level
  `effortLevel` overrides every model's own default. This covers saved
  settings only: `hq` picks a worker's effort per launch with `--effort`,
  which lasts one session and writes nothing back, and passes no
  `--autocompact`, since Claude Code's `auto` setting already compacts near
  400K on 1M models (2.1.334, 2026-12-01).
  **Shortening a worker's chat sooner was tried and dropped (2026-12-27).** With
  the window at 250K instead of 400K, a step cost $0.104 against $0.109 in
  thirteen sessions without it, about 5% less, or 8% at `high`. Two of the seven
  that had it were shortened nine times, and a shortened chat can forget
  something and do it over. Whether they redid work wasn't settled, so the small
  saving didn't earn a rule. `start-worker.sh --shorten` still does it for one
  worker, through `CLAUDE_CODE_AUTO_COMPACT_WINDOW`.
  **One table says which model does what (2026-12-30).** "this model table should
  be like what every session or what HQ refers to every time it spins up a new
  session". It's `.claude/references/models.md`, and the global file, HQ's
  `dispatch.md` and the `review` skill point at it, where each had its own copy
  that drifted. A computer's own `~/.local/state/hq/builders.md` goes before it,
  and `docs/models.md` is the routine that updates it, a runbook and not a skill,
  since a skill's description loads in every session. It names roles beside
  today's Claude model, so another vendor's model can take one when I name it.
  **3D, games and web 3D run on Opus at `high`, the same day**: "for now, let's
  settle on Opus 5.6, and then I will manually like mention Astra if needed".
  Detailed modeling, like in Blender, has a row of its own. Astra leads there
  (1578 against 1419 on Intelligence's board, 2026-12-30), and it stays on Opus
  all the same, with Astra when I name it. "I'll want to know which models are best
  overall at 3D work and be updated with that", so the weekly look back opens
  those boards.
  **The other labs get a dated list in `docs/models.md`, never rows in the table
  (2026-12-31).** "I'll be using whichever model is the best", and it "usually"
  is Claude. So the list shows when that changes, and a model I name on one
  computer goes into that computer's `builders.md`.
  **Three scores of my own sit under that list (2027-01-01)**: "a new metric for
  me", for everyday coding, 3D and games, and chat and learning. Chat counts the
  seconds to an answer and not the minutes of an agent's task, since that's the
  wait in a chat. Godot is in the 3D one, as the nearest to Unreal. CodeBench
  stays out, since Cursor and Grok have one owner.
  The pairings follow Artificial Analysis's score and cost per task,
  where Opus 5.6 scores above Fable 5.2 at every level and costs less
  (2026-12-21), so one model is both the daily driver and the top one, and HQ runs on it too
  (my pick, 2026-12-23). HQ runs at `high`, since I bring it my tougher
  questions (2026-12-23, open to a veto): `restart.sh` passes it, and keeps
  one I picked by hand. It was `medium`, as its steps are mostly short relays.
  Fable is only for a worker I name it for, or a second opinion I ask it for
  (2026-12-26), since I probably won't
  use it again until Fable 5.3 is out, and this is looked at again then. A task
  that falls short on Opus goes a level up in effort, or is built another way.
  Read 2026-12-26, score and cost per task: Opus 5.6 has 58.7 at $1.44 on
  `low`, 58.9 at $1.62 on `medium` and 61.2 at $2.20 on `high`, and Sonnet 5.6
  has 49.1 at $0.74 on `medium` and 54.2 at $1.42 on `high`.
  **Sonnet does more of the work (2026-12-30).** "I want to use Claude Sonnet
  mostly ... Trying to be more mindful and balance of usage". It builds, at
  `medium`, what has a clear brief and a check, and at `medium` too it does every
  review that isn't `deep`. Opus keeps the rows it has in the table. This replaced a
  trial of six small Sonnet jobs from 2026-12-26, before it had its six.
  **Lookups and small edits left Haiku for Sonnet at `low` (2026-12-31).** In two
  weeks 87 lookups on Haiku at `high` took a median of 3.7 working minutes at
  $0.22 each, and 20 on Sonnet, nearly all at `high`, took 2.3 at $0.81. On
  [Artificial Analysis](https://artificialanalysis.ai/leaderboards/models) Haiku
  at `high` has 26 in 7.9 minutes and Sonnet at `low` 46 in 2.8, and on
  [CodeBench](https://cursor.com/evals) they have 37.5% and 48.5%. Haiku keeps
  steps that edit nothing and repeat many times, where its price counts most.
  Reviews ran at `low` for a few hours, and I picked `medium` the same evening. All
  read that day: [Greptile's test](https://github.com/greptileai/validation-bench/blob/main/results/claude-5.6.md)
  ran Claude Code three times on 168 pull requests, and Sonnet found 37.6% of
  known issues at `low` for $0.20 and 66.5% at `medium` for $0.43, though its
  `low` also used the lighter review mode.
  [Capy](https://capy.ai/research/frontier-review/claude-sonnet-5-6) counted 1.57
  and 1.70 bugs a pull request at $0.28 and $0.30, within its margin of error.
  [CodeRabbit](https://www.coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review)
  found 70.3% at both. [Anthropic](https://platform.claude.com/docs/en/build-with-claude/effort)
  says Sonnet at `low` "checks its work less". HQ compares it with our own
  numbers on 2027-01-06.
  **The retro judges it from 2027-01-13, after two weeks**, on two counts. What
  reviewers cost is `token-spend 14`, "By helper". In the two weeks before, on
  Opus, it was $2,271 for 1,197 reviews, $1.90 each and 16% of all spend. Bugs
  passed are the digest's fixes of a change from the 48 hours before whose `Checked:`
  line names a review, Sonnet's beside Opus's. Sonnet keeps the reviews if they
  cost less and it passed no more bugs a review. Its builds are judged by cost
  and rework, which is another round of a request or a fix within 48 hours.
  **Who builds is a setting of each computer (2026-12-29).** After a sync,
  HQ on another computer took my own PC's plan as its rule and asked for an
  OpenAI sign-in. So the shared files say Claude builds everything, and a
  computer with another plan or a trial says so in
  `~/.local/state/hq/builders.md`, which no sync carries. The Astra paragraph
  below is my own PC's.
  **Astra builds there, and Claude runs HQ and reads its work (2026-12-27), until
  that PC's OpenAI plan ends on January 27, 2027.** I ran HQ on GPT-6.3 Astra and GPT-6.2
  Sol in OpenCode for a day. They answered as fast as Opus, but I had to ask
  again on 19 of 160 messages, against 3 of 170 with Opus, and finished workers
  sat open. Why that was mostly the models' managing, and not my typing, is in
  `~/docs/openai-hq/plan.md`. So "I basically only want to use Astra for focused
  coding tasks", and for 3D only when I name it (2026-12-30). `medium` is
  its best value on code, and `low` drops it from 45 to 23 on FrontierCode, where
  Opus has about 54, which is why Opus reads last. When the plan ends, this
  paragraph goes with Astra's parts of that `builders.md`.
  What its work came to from 2026-12-27 to 2026-12-30: within two days another
  session fixed lines from 33 of its 76 screen commits of December 28, and from 24 of
  Claude's 76 that day. With logic it was 10 of 90, and 10 of Claude's 50. Three of its
  tries at saving typed words were held as unsafe and a fourth took nine rounds. Claude
  got two of three such jobs live in one or two rounds and half of the third, so
  that stays with Opus. A first review found something in most jobs of both, so
  that count can't tell them apart.
  The pairings also follow
  Anthropic's effort docs (2026-11-15): Haiku runs at
  `high`, not the `xhigh` those numbers favored, because Anthropic's notes
  say Haiku at `xhigh` can end a turn with no visible text, which reaches
  `hq` as an empty close. Recheck them when a model in a role changes.
  `promptCacheTtl` is `1h` (2026-10-04) because API and Vertex billing default
  the main conversation's cache to 5 minutes, and a pause past that, like an
  hq worker waiting on me, re-caches the whole conversation. A subscription
  already gets the hour, so the key only matters for paid usage there.
  **HQ's Claude workers get `5m` instead (2026-12-30).** `start-worker.sh`
  passes it, so HQ and the chats I open keep the hour, and so does a session
  resumed by hand. A worker rarely pauses past five minutes, and an hour's write
  costs 1.6 times a five-minute one, on a subscription's limits or paid per use.
  Most longer pauses were a turn that ended while its own tests or CI ran, so
  it stays in the turn and runs `wait-for --job`, which returns within 225
  seconds, under the five minutes. Ending the turn at each check-in instead
  would have woken HQ every time. For that wait to stay in the foreground, a
  worker's commands move to the background at 240 seconds, not 60. **CI is no
  longer waited for in the turn (2026-12-31)**: 12 of 17 closes came 8 to 28
  minutes after the install for it. A CI result that lands after the close still reads the chat again. `--cache 1h` is for a
  worker that goes back and forth with me, and it's picked only at the start,
  since changing it writes the whole chat again. `token-spend pauses` shows
  what the pauses and check-ins cost.
  **Check-ins may turn out to be unneeded.** Five minutes is the shortest the
  cache lasts, not the longest. On 2026-12-30 two idle workers with no check-in
  still read theirs after 9 and 13 minutes, while past helper chats lost it past
  five. They stay until a week of `token-spend pauses` shows how often a
  worker's long pause reads the chat again.

- **The hooks in `.claude/settings.json` are ours and stay.** What each one
  does and its test are in the README's Hooks table. A long foreground command
  has no hook: `CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` moves it to the
  background after 60 seconds. That replaced `foreground-wait-guard.sh` on
  2026-12-19, since it covers builds and tests too. It leaves two gaps the hook caught: a
  wait chunked into timeouts under 60 seconds, and a wait in a subagent.
  Reverting the removal commit brings the hook back.
  Every guard reads its input with `cat`, since Git Bash has no `/dev/stdin`
  when Claude Code pipes it. A guard with a long `jq` program
  keeps it in a `.jq` file beside it. Before a command, one hook runs,
  `guards.sh`, which starts a guard only when the command holds its words
  (2026-12-21). It replaced a hook per guard, which on Windows started 24
  programs before every command. Claude Code's own `if` filter lost: it runs a
  hook anyway on many heredocs and loops, and once for each pattern, so a
  command it can't read would have started as many as before.
  The merge guard refuses what the agent can put right and asks me only about a
  step to judge, or a missing `jq` or `gh` (2026-12-22): an ask about anything
  else was a prompt I couldn't judge.
  Since 2026-12-28 a guard that fails partway blocks the command instead of
  letting it run, since a `jq` that didn't start on a full computer would have let
  a merge through unasked. Only a command whose words started a guard, or one that
  arrived cut off, can be stopped that way. `onFailure: "block"` covers a hook
  that can't start or runs out of time, which does stop any command.
  The December 28 pick adds one HQ Stop check for evidence and links.
  It skips unreadable inputs and remembers reported board numbers and the
  session ID. The missed-question reminder stays off: even after ignoring
  short questions and turns with a new request, it flagged more than one
  human turn in ten in a week’s replay. The other HQ hooks stay advisory:
  `wait-guard.sh` always exits 0, and `save-close.sh` exits 1 only when it
  can't save a close. `activity-close.sh` is `async`, so it can take its time:
  nothing waits for it, and its output is never shown. In `opencode/cli.json`, keep
  `"plugins": ["./tc-context"]`, which is ours: OpenCode 2 runs none of these
  hooks, and that plugin does their desktop-app and `hq` jobs there.

- **What runs all day on Windows starts as few programs as it can (2026-12-25).**
  The antivirus looks at every program that starts, and in Git Bash each
  `$(...)`, pipe, and `( )` is one more. So a script on a timer, in a hook, or
  in every session reads a file with `read` or `$(<file)`, matches text with
  `case` or `[[ ]]`, hands a function's answer back in a variable, and asks
  `git`, `jq`, or `gh` one question for several answers. One that runs now and
  then stays the way it reads best. The antivirus itself stays as it is: no
  exclusion, no Dev Drive, no changed setting (my pick of 2026-12-21).

- **`~/docs` keeps its older versions in a local git history (2026-12-20, my
  pick; since 2026-12-31 a doc's top lists what was new in each).** `bin/docs-history.mjs` saves at the end
  of a turn. A commit from where reports are filed lost, since most docs are
  written straight to the folder and a plain session files nothing, and a
  watcher lost, since it is one more program to keep running. The history sits
  in `~/.local/state/docs-history`, with only a `.git` file in `~/docs`,
  because the Docs page watches that folder and all below it and would reload
  on every save. It has no remote, so a plain push goes nowhere,
  since docs can hold private notes (its one copy is the next entry), and it
  runs without my git settings, so signing, `fsmonitor`, or a machine-wide
  hook can't stop a save. A deleted doc stays readable there, so a secret
  written into one has to be rotated, not only deleted. The hook is `async`,
  which Claude Code ignores on `Interrupt` and stops early when a `claude -p`
  run exits; the next turn in any session saves what that one missed. A save
  says "by" a session only for a doc its turn wrote with an edit tool. One a
  command wrote, and every one from OpenCode or Codex, says only whose turn ended.
  Codex saves too since 2026-12-31 (my 30a), through its documented `Stop`
  hook in `codex/hooks.json`, the one part of Codex this repo manages. A second
  command there runs `picture.mjs --check` on the docs the turn wrote, and has
  Codex go on once to fix them. It waits for that one, since a background
  hook's words reach only me. Which docs a turn wrote is read from its
  transcript, a format Codex doesn't promise: when it changes, the check goes
  quiet and the saves go on.
  A picture replaced or deleted over a month ago is dropped once a day
  (2026-12-21, my pick), since pictures are nearly all of its size. Dropping
  one means writing the history again, so commit ids in it change; words, and
  every picture still in the docs, stay.

- **The docs and memory notes get a second copy in a private GitHub repo, only
  where I switched it on (2026-12-23, my 170a).** Nothing on this PC backed them
  up. It drops keeping them off GitHub. `bin/docs-backup.mjs` starts from the
  docs history's hook once a day, in the background, so there is no new hook or
  scheduled job. It is off until `docs-backup on <owner/repo>` is run on a
  machine, and what that saves holds only for that machine's own id, because my
  work Mac runs these same files and its docs must never go there. Before each
  send it asks GitHub whether the repo is still private. The docs and the notes
  are two branches, so the notes never show in the Docs page and their folders
  stay where Claude Code keeps them. Each send is one new commit of the files as
  they are, in a git folder of its own, so it takes the docs' size again on this
  disk and older versions go back only by the day. Sending the docs history
  itself lost: its commit messages name every file and session, the ones left
  out too, and its daily trim gives commits new ids, which made Git send nearly
  every picture again (measured 2026-12-23). A file that's left out after it
  was sent goes from the copy, while the days before still have it. `status`
  names it until I run `docs-backup start-over <branch>`, which drops every older
  day of that branch and can't be undone. It did that by itself until 2026-12-24,
  so one new word on the list could erase them all. A failed send is one line in the
  Activity log, and it tries again two hours later at the earliest.

- **The docs' daily jobs run while I'm away (2026-12-25, my ask).** Packing took
  9.5% of the processor and the antivirus after it more, while I worked. So
  packing, the send to GitHub and the trim run one after the other at low
  priority, once nobody has touched the computer for ten minutes or HQ's
  autopilot is on. `bin/when-away.mjs` is the one check for that. A turn's end
  starts one waiter when something is due, so there's no new hook or scheduled
  job. A job two days late runs anyway, so GitHub's copy can be two days older
  than before. The save at each turn's end stays, since that keeps the words.

- **Pictures are packed tighter in place, and the backup carries only the ones
  something names (2026-12-25).** The backup had reached 1.2 GB in three days,
  with 588 MB from one of them. `bin/docs-pictures.mjs` packs each PNG with every
  pixel, name and time as it was. The backup never waits for
  it: a new picture goes once it's packed, or as it is after three days. On 49 real ones that took 55% of the room. Lossless WebP
  took 36% and lost, since every file would need a new name and the Activity log,
  reports and specs name the old one. WebP at quality 96 took 33% and changes
  colored words a little. A sheet from `picture.mjs` hardly shrinks, since Chrome
  packs it well already. The backup leaves out the working shots no doc, log or
  note of HQ's names, the photos only a sheet's spec names, and light copies,
  which are drawn again. They stay on this computer, so a dead disk would take
  them. A packed picture has another git id, and `was.json` ties it to the one it
  had, so one that must stay off GitHub still does.

- **The activity log and HQ's notes go to that repo too, with work kept out by
  line (2026-12-24, my 255a).** Only this PC has them, and they hold what I
  asked for, picked and why. They're a third branch, `state`, of the log and its
  reports, HQ's board, notes and closes, and the retro's trend, without old
  copies. One day of the log is one file, so an entry about work is left out by
  itself, with its later lines and its report, and the day still goes. A list on
  the PC, `work-words`, says what is about work, since the words can't be in this
  public repo. In this branch `leak-check`'s shapes and anything that can't be
  read as text stay back too. Holding those shapes in the docs as well lost: they
  match a few harmless docs there, which would then stop being saved. A computer
  refuses a repo that holds another one's copy, and a home folder copied to
  another computer sends nothing and shows nothing in Herdr.

- **A new release waits three days in Bun, pnpm and npm, and uv and Homebrew
  have no wait on purpose (three days is my pick of 2026-12-25, over one).** In
  a study of the year's hijacks three days would have stopped 95% of the
  well-known packages, against 87% for one. Those are the ones hijackers go
  for, so none is always exempt; asking for the newest exempts one version.
  pnpm checks a lockfile against the wait too, before an install and before each
  script, `minimumReleaseAgeStrict` on or off. So its flag lets a version in for
  one run and the next one fails on it (11.29.1), which is why an exception goes
  in the project's `minimumReleaseAgeExclude`.
  A wait in uv's own settings makes `uv lock --check` fail in every project whose
  lockfile was made without one, and Homebrew has turned the setting down. The
  skill scanner, the one thing here that uses uv, has its own fixed date.

- **Bun is the package manager here and in my repos, and pnpm isn't needed any
  more (2026-12-24, "I just want to get off of pnpm completely").** A repo whose
  lockfile is another manager's still uses that one, which `package-guard` holds
  to. `bun add -g` puts commands in `~/.local/bin`, since Bun's own folder isn't
  on PATH when winget or Homebrew installed it. Bun leaves out an optional
  package its wait holds back and says nothing, so `release-check` asks for those
  by name.

- **The Claude Code sandbox stays off.** It doesn't run on native Windows, where
  I use this setup. On macOS or Linux it would be real OS-level containment
  that auto mode's classifier doesn't replace, so turn it back on if one of
  those becomes a daily machine.

- **OpenCode 2 replaces the `cli.json` link when it saves a setting.** A
  toggle in its UI, like turning tabs on, writes a regular file over the
  installer's link. The installer's `BAK` line for that path is the sign:
  copy the backup's new settings into `opencode/cli.json` and rerun it.

## The global file and the web file

- **Two lanes, picked by what a mistake costs (2026-12-31, on trial to 2027-01-07).**
  I said: "it just seems like we are waiting longer than I expected", "I want
  to get the fast feedback, fast changes". Of 445 asks that week, a quarter
  were live within an hour. Waiting was 35% of session time, and two thirds of
  that was for a review. I read 20 reviews by what they found: all nine on
  careful work held something that could lose, leak, delete, or wrongly send,
  and none of the eleven on other work did. So quick work is live first and read
  once after, and careful work keeps every check. It replaced sizing each
  review by harm, and sending finished work together within an hour, which I
  picked on 2026-12-22 to get fewer CI notices; now only the newest push waits.
  It failed if quick work comes back broken more often, if anything quick loses,
  leaks, or deletes, or if its middle time from ask to live isn't under 60
  minutes. Then revert this commit. The work fork waits for the trial's end.
  Small, similar asks share a worker since "we shouldn't be spinning up one by
  one agents for little small things". Over three days a new worker took 9.9
  minutes and 227K new tokens to its first edit (the middle of 94), and one
  given a next part 4.7 minutes and 75K (the middle of only 9).
  A change that only got rebased isn't checked whole again. On 12/31, 17 of 255
  checks repeated one that had passed, about 3 minutes each, and the only one
  that failed had an edit of its own. So there's no queue for landing either: the
  gap left is seconds, and GitHub's merge queue needs an organization's repo.
- **`~/.claude/settings.json` points to `.claude/settings.json`;
  `~/.claude/CLAUDE.md` points to `.claude/CLAUDE.md`.**
  The repo files are canonical: editing them updates the linked files on disk,
  though running sessions may need a reload or restart to load revised
  instructions. OpenCode 2 reads the global text through
  `~/.config/opencode/AGENTS.md` (installer link to `.claude/CLAUDE.md`). From
  v2.3.1 it falls back to `~/.claude/CLAUDE.md` when that link is missing, and
  reads a project `CLAUDE.md` only where no `AGENTS.md` sits beside it, so
  neither copy loads twice (checked in the v2.4.3 binary). In this repo the
  installer also links `AGENTS.md` to the root `CLAUDE.md`. Both links duplicate that
  fallback on current builds and stay for older ones. `.claude/CLAUDE.md` is global, so
  anything specific to this repo belongs in the root `CLAUDE.md` instead.

- **Harness response-style defaults conflict, so `.claude/CLAUDE.md` overrides
  them rather than assuming them.** Claude Code's Default is not the short
  style, Concise is opt-in, and other vendors' models, which run in OpenCode 2,
  can default to terse answers. The
  `IMPORTANT: readable beats brief` line exists so a terse default does not
  win; don't prune it because
  the harness you are testing in already reads fine. Don't move the shared
  Communication rules into a Claude Code output style either: styles are
  Claude-only, so OpenCode 2 would lose them, and
  `keep-coding-instructions` defaults to false, so a style that forgets the
  flag strips coding instructions. `outputStyle` stays unset in
  `.claude/settings.json`.

- **`.claude/CLAUDE.web.md` is the web-chat twin of `.claude/CLAUDE.md`.**
  Nothing loads it: paste it by hand into claude.ai (Settings > Instructions
  for Claude) and grok.com (Customize Grok). When a Communication or External
  writing rule changes in `.claude/CLAUDE.md`, mirror it there if it applies to
  chat. Keep the file paste-clean: no header, no comments. **Hard cap 4000
  characters**, which is grok.com's limit and the tighter of the two; it
  truncates silently past that, so cut a whole rule rather than compressing
  sentences. The installer warns when the file goes over. It leaves out the
  literal-phrase rule on purpose and sets no persona anywhere, because I use
  chat to see each model's default style; an audit that finds those gaps is
  looking at a decision, not drift.

- **The chat file and `vet` set different bars for sources on purpose
  (2026-11-28).** The chat file researches by default and reads several
  independent sources, because chat is where I compare products and make
  picks. `vet` still settles a fact with one good source, since one
  version-matched official page is the right bar for a code fact and it
  already takes a second source for a recommendation. Making two sources its
  default was rejected. The search-tool line in both files names no tool, so
  a machine can use whichever one it has. A personal search server is added
  by hand on each machine and never by the installer or resync, since a work
  machine may not allow it. The chat file has no emoji rule, which keeps it
  under the cap.

- **Where the global file differs from Anthropic's prompting advice, it does so on purpose.**
  Anthropic leans toward prose with little bold, calm emphasis, and saying what
  to do rather than what not to do. The file keeps bold-led lists for three or
  more parallel items that each need a sentence, because I skim down the left
  edge, keeps its one `IMPORTANT` for the reason in the response-style gotcha
  above, and keeps its "don't" lines next to the "looks like this / not like
  this" examples that show the positive shape. An audit that finds these is
  looking at a decision, not drift.

- **The subagents line in `.claude/CLAUDE.md` looks like a duplicate and is not.**
  Claude Code's Agent tool says not to spawn unless asked; that note is about cost
  on the plan, and the file overrides harness defaults.

- **The two Next.js lines stay in `.claude/CLAUDE.md`.** An audit proposed
  moving them to next-template's AGENTS.md, since a stack rule in a
  global file looks out of place. Rejected: tommychow.com and next-template
  are Next.js, globals are the source of truth, and the security line guards
  a bug class that is costly to miss. Don't propose the move again.

## Skills and agents

- **Claude Code and OpenCode 2 are the only harnesses (2026-12-01).** Claude
  models run in Claude Code, and every other model, like Gemini 4 Neon, runs
  in OpenCode 2. A rule that must never bend may also become a Claude Code
  hook, with its text kept for OpenCode.

- **The installer links first-party skills into `~/.claude/skills`.** Claude
  Code and OpenCode 2 both read that path. OpenCode 2 reaches them through
  its `/skills` picker. No build through v2.2.5 reads an
  `opencode/slash` key, so the skills carry none (2026-10-31). Do not copy
  those skills into `~/.config/opencode/skills`, do not enable `tc@chow` on a
  machine that ran the installer or install it on claude.ai (both copies would
  load; see the `tc` entry under Plugins), and do not install `mattpocock-skills` from
  the official marketplace (its `grill-me` collides with ours).

- **Keep shared skills portable Agent Skills** (`name` and `description`
  required). Claude Code-only `context` / `agent` / `background` are fine where
  a skill should fork, and `disable-model-invocation` is read by Claude Code
  and OpenCode 2 (from v2.2.5, checked in the binary), so a manual-only skill
  needs only that key. Whatever such a key enforces has to be written into the skill's own text as well, or
  it only holds where the key is read. Don't put `allowed-tools` on a shared
  skill.

- **The skills were held against what others ship (2027-01-01).** Claude Code's,
  OpenCode's, Cursor's and Anthropic's public review prompts, and a second look by
  Astra. Taken into `review`: read the commit handed over, since 19 of 167 reviews
  said the code moved under them, read each changed function whole, and look at what shows
  before the first read or when it fails. Today's text with these lines wasn't tried.
  Turned down: hiding small findings, a stricter filter, more reviewers at once,
  and `/run` and `/verify` in place of `uat`.
  **Open until 2027-01-07:** an 11% shorter `review` waits on the branch
  `tommyxchow/shorter-review`. On four past changes (`978c8cd8a`, `7c2ee743c`, `6f41d1a46`,
  `721af2c83`) with ten known bugs, it found 3 and the old text 4, one run each, which
  doesn't show it's as good. Two more runs of each text on those four, scored before
  looking at which text it was, settle it.

- **Don't list harness-shipped review, cleanup, or audit skills** in `CLAUDE.md` or in a
  skill body; they arrive and get renamed release to release. Two cases cover
  it. A **name collision**, like the built-in `review` in Claude Code and
  OpenCode 2: OpenCode 2 runs its own command before a same-named skill, so
  typing `/review` there is theirs, while asking in words or `finalize`
  reaches ours in both. In Claude Code 2.1.346 a piped `/review` loaded ours
  (checked 2026-12-14). The name
  stays on purpose; renaming would touch every rule and phrase that routes to
  it. A **different name for stronger tooling**, like a paid cloud review:
  `.claude/CLAUDE.md` says ours run unless I name the built-in or it does
  something ours can't, and the `review` skill defers to tooling the repo
  itself configures. Ours stay because they are the only copies that work in
  both harnesses and read a repo's own rules first. The cloud review can
  be started from a script, but it bills per run, so no session starts it
  unasked.
  The one place such names appear is `skillOverrides` in
  `.claude/settings.json` (2026-12-12), which sets bundled skills that
  overlap ours, like `code-review`, and others I never use (2026-12-17) to
  `user-invocable-only`: the model no longer sees them, so they cost no
  listing and it can't pick one over ours, and I can still type them. It matches by name, so a rename quietly undoes it; an
  audit checks those names still exist.
  `workflow-authoring` stays listed on purpose: hiding it saves about 80 tokens
  of listing but makes Claude Code put the whole guide into its tool
  definitions, 6.6K tokens in every session (measured with `/context` on
  2.1.352, 2026-12-17).

- **`.claude/agents/reviewer-quick.md` and `reviewer-deep.md` are the final review as Claude Code agents.**
  The installer links them into `~/.claude/agents`. They fix what the `review`
  skill otherwise asks the building session to remember: the model and effort
  of their rows in `.claude/references/models.md`, which `bin/models.test.mjs` holds them to, the `review`
  skill preloaded, and no Edit or Write tool. There is no plain `reviewer`
  (2026-12-30), so a builder can't get the wrong one by leaving the depth out.
  How deep a review goes follows the lane, and `pass` says what is read again
  (see the two lanes, under the global file). A `quick` one ran at `high` until 2026-12-30: tried
  at `medium` on two changes, it had missed a slip anyone would see and saved a
  minute, so watch for that on Sonnet at `medium`. Neither has a body, on
  purpose, since a body would replace Claude Code's own system
  prompt. OpenCode 2 reads no such file, so the skill keeps the same asks in
  words. `.claude/agents/lookup.md` sits beside it for the global lookup list:
  read-only, no body, `model: sonnet` at `low` effort. `.claude/agents/critic.md` is the cold look at a finished
  screen (2026-12-05): Opus at `high` effort, since a Sonnet session may have
  built it, read-only, no body. Its instructions live in
  `.claude/references/ui-done.md` under "The critic", which every screen task already reads, so a plain session
  and OpenCode 2 get the same pass in words. Both `lookup` and `critic` set
  `omitClaudeMd: true` (2026-12-06), which saves about 27,000 tokens a run in
  this repo: each takes everything from its prompt, and that section
  tells the caller to hand the critic the repo's instruction file when it
  holds the design language. The reviewers keep the instruction files, since
  they check the change against them. It is not a skill, since it only
  ever runs from that section, and it is not part of `uat`.

- **`measure.mjs` measures a web page by what's drawn (2026-12-31).** It's a
  script in the `uat` folder on the Chrome that `walk.mjs` already starts, so it
  adds no package. Two tools came close, read and not run: `renderlint` (MIT)
  finds cut-off words and overlaps but not edges that nearly line up, and
  `uilint` (MIT, one maintainer) finds those by boxes, which miss where an icon
  is really drawn. Both need Playwright. Look again when one measures the ink. A
  difference over about 6px counts as somebody's choice, or it cries for nothing.
- **`video` watches a video from a link (2026-12-31).** A skill, so the steps
  load only when a video comes up and a session gets there without being told.
  It's commands and no script, since each is one line. An X post's file comes
  from FxTwitter, which `vet` already asks: `yt-dlp` 2026.12.12 got a 403 from
  X on all three of its routes that day. `yt-dlp` and Deno are personal only,
  never for a work copy.

- **`learn` is the learning skill (2026-12-12).** It runs a paced topic
  session, a small build made together (2026-12-26), a debrief of what agents shipped, or a long `deep` course, with
  takeaways in `~/learning/log.md` and course progress in
  `~/learning/deep/`. That folder stays outside this repo on purpose, since
  the repo syncs to the work fork.

- **The `gh`, `hc`, and `herdr-app` skills live in `~/.claude/skills`, not in
  this repo.** `gh` comes from `gh skill install`, and the other two from their
  binary's `--skill`, the copy bundled with the installed version,
  which resync rewrites after each update. `hc` and `herdr-app` print no
  frontmatter, so resync adds it. Do not vendor any of them into
  `plugins/tc/skills`, and do not also install them for opencode.

- **`hex` and `hex-annotate` are written from the Hex program, not `gh skill`
  (2026-12-31).** Hex asked me to update a skill that was current. It compares
  the file byte for byte with the copy built into it, and `gh skill` rewrites
  the header, while the Windows build holds CRLF line ends.
  - *Pressing Hex's own buttons* lost: one of them also writes copies for
    OpenCode, Codex and Pi, and it needs my click after every Hex update.
  - *Keeping `gh skill`* lost, since no setting stops it adding its header.

## Plugins and outside skills

- **An outside tool is personal only until I say it's fine at work (2026-12-31).** I don't want to set something
  up here, like it, resync to work, and have it "leaking data and all that". `outside-tools.txt` marks each one,
  a script stops the sync at any I haven't answered for, and my picks for work live in the work copy alone.
  - *A written step* lost, since one already let a work name through the other way.
  - *Saying here what's fine at work* lost, since this repo is public. So it only ever says personal, or that I
    haven't said, and a home session can't clear a tool for work.
  - *A setting that says "this is a work computer"* lost, since a new laptop could miss it. Where the clone came
    from is already there, and anything that isn't surely home counts as work.
  - *A hook that blocks such a tool in each session* lost, since Claude Code's own `deniedMcpServers` does it.

- **`tc` stays in the marketplace catalog; do not install it on claude.ai.**
  The catalog entry serves machines that install the plugin instead of running
  the installer. On claude.ai the plugin only surfaces in chat; it
  does not update itself from GitHub (a snapshot there still served a retired
  skill two days after the pushes). `.claude/settings.json` keeps
  `syncClaudeAiSkills` and `syncClaudeAiPlugins` at `false` and
  `disableClaudeAiConnectors` at `true`. claude.ai's own skills (docx, pptx,
  xlsx, and the rest) cost about 2,700 tokens of descriptions in every
  terminal session and none is for coding; they still work on claude.ai and
  in the desktop app. A claude.ai plugin would sync down a stale copy, and
  the account's connectors (Google Sheets, Spotify, Claude Docs) would load
  their tools into terminal sessions. If `tc:`-prefixed skills or `tc@synced` show up, that key was lost
  and the plugin is installed on claude.ai: put the key back, uninstall the
  plugin there, and don't add a local override. Each terminal session would
  otherwise load a second, stale copy of the skills.

- **`plugins/doc-links` is a Claude Code mod, linked into `~/.claude/skills`
  (2026-12-24).** Claude Code takes clicks itself in full screen, and it drops
  one on a link to `C:/…` without a word (2.1.358), so doc links in a chat did
  nothing. The mod draws such a link as `file:///C:/…` and hands a plain click
  to Herdr. A Ctrl+click is Herdr's own while it knows the link. It isn't in
  the marketplace catalog, since outside Herdr it only writes the whole
  address and leaves the click to Claude Code. The other ways don't do: no form
  of link alone gets a click from Claude Code to Herdr, and a program set for
  `.md` in Windows isn't asked, since Claude Code shows a file in its folder. To try it without the live links:
  `claude --plugin-dir plugins/doc-links`, with `CLAUDE_CODE_NO_FLICKER=1` for
  a session a script will kill, as two killed within ten seconds turn full
  screen off for the whole computer until `/tui fullscreen`.

- **The `chow` marketplace resolves from GitHub's default branch, not this working
  tree.** That matters for machines that install `tc@chow`
  instead of running the installer. After changing `.claude-plugin/marketplace.json`
  or `plugins/tc/`: push, then `/plugin marketplace update chow`,
  `/reload-plugins`. Local edits to any skill under
  `plugins/tc/skills` are live through `~/.claude/skills` with no push.

- **Emil Kowalski's skills come from his own marketplace as `emil@emilkowalski`.**
  Never vendor, copy, or edit them here, and don't wrap them in the `chow`
  catalog again. They stay on even though this machine rarely does UI work,
  because they are meant for the machines that do. Off but installed is the
  state not to go back to, since the skills then never load. OpenCode 2
  doesn't read Claude Code's plugins, so each machine's own
  `~/.config/opencode/opencode.jsonc` lists the marketplace copy Claude Code
  keeps, `"skills": ["~/.claude/plugins/marketplaces/emilkowalski/skills"]`.
  That file isn't in this repo, so the line is added by hand per machine.

- **Jakub Krehel's skills come from his marketplace as `interfaces@interfaces`
  (2026-12-15, my pick from the work note).** The same rules as Emil's: never
  vendored, on for the machines that do UI work, updated only through
  resync's Outside updates check. Its `afk` and `upskill` build and write
  hooks on their own, and both already start only when typed, so there is no
  `permissions.deny` layer for them, which I turned down. `ui.md` routes
  screen work to four of its skills. OpenCode 2 gets them only once a
  machine's `opencode.jsonc` lists
  `~/.claude/plugins/marketplaces/interfaces/skills` beside Emil's folder,
  added by hand like his.

- **Claude Code's own plan plugin is off, by `cc-plugin-plan@builtin` in the
  settings (2026-12-23, 151a, my pick).** Plans open in Herdr's Docs, and its
  sidebar showed the same plan a second time. To bring it back, take the line
  out, or run `/plugin` and turn it on in the Built-in tab.

- **Cloud sessions get Emil's and frontend-design's skills from the
  environment's setup script, not as plugins (2026-12-11).** Cloud sessions
  don't load user-scope `enabledPlugins`, by design, and the documented
  route, adding plugins on claude.ai, returns no plugins to cloud sessions
  ([anthropics/claude-code#92031](https://github.com/anthropics/claude-code/issues/92031)).
  Once that issue is fixed, setting `syncClaudeAiPlugins` to `true` in the
  setup script and dropping the links is the cleaner route, and it brings
  typescript-lsp too. Until then, the Default environment's setup script,
  which lives in claude.ai's environment settings and not in this repo,
  clones `emilkowalski/skills` and `anthropics/claude-plugins-official` and
  links their skill folders into `~/.claude/skills`. typescript-lsp doesn't
  load there. A cloud session with this repo attached also loads all four
  plugins from project scope (see the scope gotcha in `CLAUDE.md`), so it lists Emil's
  and frontend-design's skills twice, once plain and once as `emil:` or
  `frontend-design:`.

- **Two more outside skills are installed globally through `gh skill`:
  Vercel's `react-best-practices` and shadcn's `shadcn`.** Neither repo has
  a plugin. They live in `~/.claude/skills`, which OpenCode 2 reads too, and
  update on resync only after its Outside updates check, which also covers
  Emil's and Jakub's plugins; that's why their marketplaces don't update
  themselves. Never
  vendor them here. Chrome's `modern-web-guidance` was dropped on 2026-12-02,
  on my pick: its steps run `npx -y modern-web-guidance@latest` on nearly
  every HTML, CSS, or client-side JS task, so each use runs whatever npm
  published that day, which is the case Outside updates exists to stop, and
  the skill's pin covered only its local guide files. Don't reinstall it
  unless it can run from files the update check has read.

- **`chrome-devtools` is the one browser command, and a bare one never reaches
  my Chrome (2026-12-23).** Its settings file is read by every copy of the tool,
  test browsers and a project's MCP server included, so `autoConnect` never goes
  in it: each of those would then open in my signed-in Chrome. My Chrome is the
  named connection `cafe`, started with the flag, as
  `.claude/references/browser.md` says. The command won over its MCP server,
  which starts a copy and asks for a new Allow in every session
  ([ChromeDevTools/chrome-devtools-mcp#1794](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/1794)),
  and over `agent-browser`, whose wait for Allow gives up early and asks again.
  Two of the eight skills in Google's repo are installed, `chrome-devtools-cli`
  and `debug-optimize-lcp`. `cookie-debugging` prints cookies, a skill for
  accessibility is already here, and the plugin starts the MCP server.

## Herdr, editor, and themes

- **`bun fmt` formats the JS at 120 characters, and `bun lint` looks only for
  bugs (2026-12-23, after I said "I'm down to use bun").** Bun 1.5.0 and oxfmt 0.84.0 print the same bytes
  here, so Bun won on speed and on being one tool. Its settings stay in oxfmt's
  and oxlint's own files, which both sides read, so either can take over.
  `.bun-version` pins it: raise it in a commit of its own that also formats, and
  add that commit to `.git-blame-ignore-revs` when it changes many files. No
  type check: `bun check` gave 722 findings on untyped code, and the ones read
  that looked most like a bug weren't one. Shell scripts and docs aren't formatted.

- **Effects and mechanics lean on Herdr's own parts (2026-12-25).** It may ship
  what we'd build, so `herdr-app/guide/look.md` says when ours is worth it. Don't add
  config or a mod for something I can toggle in the UI.

- **Three dark themes and one light (2026-12-31).** I only use Tidy Dark,
  Monokai Black, OLED and Tidy Light. Search and checks cover those four.
  Herdr has no documented way to hide its presets. Keep the existing
  Atom One Dark hide for an unedited, unused copy. Leave the others alone.

- **Made themes match Tidy's steps, not Bearded's own (2026-12-26).** The night's
  looks were tuned in Tidy while I had Monokai Reversed on. Tidy, Monokai Black
  and OLED are the ones to get right. A made dark theme now has cards and menus
  as clear as Tidy's, brighter plain words, and quieter yellows and greens than
  its author's in the panels, not in code. Each private window starts in Tidy, whatever I picked,
  so two sessions' pictures can be compared.

- **Tabs leave 120px of their row to grab the window by (2026-12-21).** With
  15 tabs open there were about 17px left, so the window was hard to move. A
  title line over the tabs would do it too and takes a row from every screen.
  In a narrow row Files and Changes lose their words first, then this gives way.

- **No cards in the corner: a notice is in the row of tabs (2026-12-24).** The
  corner covered the end of what a session prints, and most of what came up
  there was already in the Inbox. An agent that needs you is in the Inbox with
  Herdr's sound, and a Windows or macOS notification while another app is in
  front. A question on HQ's board or in a doc rings the same way, unless you're
  looking at the chat that asks it. While HQ is on autopilot none of it rings,
  then or later, unless autopilot came on by itself and you're at the computer
  again. One that finished has its check and its sound. What's left
  is one line in the empty stretch of the row of tabs: a failure stays until
  it's closed, the rest goes after 5 to 8 seconds. In a full row it's short, and
  its tooltip has the rest.

- **Pointing at a tab never moves another (updated 2026-12-28).** The open
  one used to be 38px wider, so every click moved the tabs after it. Now a
  marked tab can show its × in the mark's place too. A press before the ×
  has shown for 200ms belongs to the tab.

- **A session with no tab opens under a row of ours (2026-12-24).** It says what
  the agents list says: the name, what it's for, the step it's at and since
  when, and what it needs from you in place of what it's for. What its own screen
  already says, like what it's doing this second or its model, stays out, and
  folder and branch are in the tooltip. Its doc, its changes and Keep as tab are
  a press away.

- **Too many tabs get narrower, then the row goes sideways (2026-12-21).** The
  floor is where names still differ, 130px (Docs had 160px until 2026-12-24),
  and the row always rests on whole tabs. A second row would move the page, and
  icons alone would look the same for every agent. In the window a plain wheel
  goes on switching tabs, so only a thumb wheel, a swipe or Shift moves the row.

- **One look for a tab, in the window and in Docs (2026-12-24).** I asked why
  the names end in dots all the time, and said the tabs look like floating text.
  So each has a quiet fill at rest. As of 12/28 even the open tab shows its ×
  only under the pointer, and only then can the last three letters fade.
  A name too long ends in dots at rest. Where another would read the same it skips to
  where the two part, with dots between, since sessions on one task differ at the
  end. The fade is in the letters, not a cover over them, which would show on any
  color behind the row. No letter moves as the × comes: the name is one line at
  rest and under the pointer, and only how strong its letters are changes. So one
  that skips its middle skips it at rest as it has to beside the ×, which costs it
  two letters or so. Turned down: a shorter name made from a doc's title. Only 5 of 98 titles had a colon to cut at, and either
  side of it can be the wrong half.

- **A tab is as wide as its name (2026-12-26).** I saw a doc called "Today" in
  a tab 240 wide with its pin far off, and asked for tabs as small as possible.
  They were all one width for two days, since one long name pushed the others
  along. As of 12/28 the most is 400 instead of 240, the open name gets room
  first, then the widest give way down to 130, and the row goes sideways with
  whole tabs from end to end. A lone doc's title can use the whole row.
  Short names and docs with unsent comments keep extra room for the ×.
  Pinning is in the right-click menu alone. I picked that over a pin on the open
  tab, which cost every tab 28px of empty room or moved the row at each press.
  While the pointer is on the row a tab keeps its width, unless a new one finds no
  room at all. The one that comes where another closed is as wide as that one was,
  so its × is under the pointer. Once the pointer leaves they share the room anew.
  A new name gets its room at once, unless the one before stood for under three
  seconds: then it waits as long, so one that counts up doesn't keep moving the
  others. A pinned doc is only as wide as an icon until it's open (2026-12-31),
  since I go back to one now and then and don't need its name all day. The
  window's tabs pin the same way since that day, HQ from the start, and for real:
  Herdr is told to put them first, so Ctrl and a number match the row.
  It's Zed's row, with VS Code's way of giving in when room runs out and
  Chrome's of waiting for the pointer to leave.

- **Color on a tab says how its work is doing and nothing else (2026-12-21).**
  A soft red tint and a dot need me, a green check finished and I haven't
  looked, amber works, orange went wrong, and the rest is gray. It beat a color
  for each project, since three of a space's six colors already mean a state.
  The tint is 16%: a dot alone was easy to miss, 12% nearly so on black, and at
  24% several in a row felt harsh. Tabs never move by themselves, since one could
  slide under the pointer. The count of all tabs says "2 of 16" instead.

- **The docs that need me are a pile with a Next button (2026-12-21, my pick
  2a).** The count over a doc opens all of them, each with why it's there, and
  Next goes to the one after. An agent that stopped to wait for me comes first,
  then the oldest ask, by when it asked and not when it was last saved. Next
  never clears anything, so it's also how I skip, and a skipped one comes round
  at the end. It beat a button that only says where it goes, and a list that
  stays open beside the doc.

- **Send in a doc also opens the next one (2026-12-24, my pick 295a).** With
  another doc that needs me, the bar's one button sends this doc's answers and
  comments and opens that doc, without waiting for the send. On the last one it
  says Send. It beat Next and Send side by side with one Send for all at the
  end, since that's one press per doc and work starts on each answer at once.
  It stays while a question is open, and on a doc I only comment on. One that
  doesn't go brings its doc back with what I wrote. Going on without sending
  stays on Next in the row at the top.

- **A long Inbox is gone through one question at a time (2026-12-24, built as
  HQ's pick, 250 open).** With three or more to answer, the Inbox has "Go through
  13". Each question comes up in its doc, or on a page of its own when no doc
  asks it, and the doc's own button sends it and opens the next. The bar says "4
  of 13", and has Skip, which brings a question back at the end, and Set aside,
  which puts it away until tomorrow or until its session logs something new.
  Quick ones come first, and one doc's stay together. It beat a card for each
  question where a pick sends at once: that has no room for a note, and a slip
  sends. A look that's live already is marked `(live now)`, and neither it nor
  one set aside counts as needing me.

- **A page beside a terminal has no drag handle, and the terminal keeps its own
  (2026-12-22).** Herdr shows the handle over the middle of a pane's top edge
  and takes every press there, which at half a window was the search or the
  sections button. I use the handle at times, so it isn't off everywhere, and
  moving the row's buttons to the left of the title looked messy with the dots
  on the title. The terminal dropped on the page still swaps with it or goes to
  any side. Two pages with no terminal trade places with Alt+Shift+H, J, K or
  L, or "Swap pane" in Search. Herdr has no command for this, so
  `no-handle.mjs` in `tc-docs` writes `movable` for that pane into the document
  where Herdr keeps its tabs. If an update changes that document, the handle
  comes back and nothing else happens. To undo it, take out `dropHandles`, and
  the pages opened after that have the handle again.

- **A doc has no Mark as done at its top (2026-12-21, my pick 3a).** It stood
  out more than the answers did, and I never knew when to press it. Answers, a
  step or the agent clear a doc by themselves. Since 2026-12-24 no card has the
  button either, nor the room it took. Mark as done is in a doc's "…" menu and
  the lists' right-click menu, for one nothing else will clear.

- **Keep editor helpers in `vscode/`.** I still make rare manual edits and run
  the Flutter debugger, so formatters, linters, debug settings, and themes
  stay. Suggest a drop only for deprecated extensions, secondary AI tools, and
  stacks confirmed dead.

- **A page button shows its page and never closes one (2026-12-21).** Pressing
  it twice used to close a page on half the window, so the same press could do
  two opposite things. That half has its own × instead. Docs always opens its
  list, not the doc it was left on, for the same reason.

- **Theme taste.** Light backgrounds stay near-neutral white, dark ones
  near-black, and every ANSI slot has to be readable against its background.
  Tune the scheme I'm on before proposing another.

- **Home, Agents, Docs and Activity are only in the sidebar (2026-12-21, my
  pick 1a, one job per row).** The bar over all four pages had the same four
  buttons (9a), so on half a window they stood there twice, right beside each
  other. The sidebar says where to go, the row of tabs holds sessions, and the
  row over a page is about that page: Back and Forward, its name, the open docs
  and a doc's tools. What it gives up is going from one page to the next
  without moving to the sidebar. Beside something else in its tab that row is
  drawn in Herdr's own header over the pane, since a bar inside the page made
  two rows there, 76 pixels in place of 32. Alone in its tab there's no header
  (next entry), and the page draws the same row itself.

- **Pane gaps is two looks, each whole (2026-12-24).** The line over the Inbox
  ran up to the pane's round corner and stopped, and I said "there's a gap now
  because the corner gets rounded". With gaps on, panes are cards that nothing
  touches: every line of the sidebar starts and ends where its words do. With
  none, everything is joined: the sheet is square and fills the window, one line
  runs under the whole top row, and one runs beside the sidebar. The open tab
  is the same floating one in both: joined to its pane with none, it cut that
  line, "it just looks weird because the border just disappears and it reappears". Herdr's own Off is half of each, with round corners and a
  margin. The layout has the joined one and each gap takes it back
  (`make-layout.mjs`), and `shared/gaps.js` has the lines.
  Later the same day the line under the sidebar's top row went with gaps on: it
  was level with the card's top edge and stopped 16 pixels before its corner,
  so the two read as one line cut off ("it would cut off, clip"). The first tab
  has 4 pixels beside it with none, as under it, and with gaps stands right on
  its card's edge. Its icon is in one column with the pane's own in both.
  That night the sizes went too, "It could just be like gap or no gap": a
  switch, on at Herdr's 8. A 4 or 12 saved before is on. To have the sizes
  back, revert that commit and pick one again.
  On 12/25 the sidebar's lines went in both (363, "a hybrid mashup best of all
  worlds solution"): space already says where a section ends, and every
  distance is what it was. A list that goes on under a heading or past its end
  fades there.
  Two hours later the lines between the sections came back, "It blends a bit too
  much, it doesn't feel separate sections": Cloud read as one more group of
  Agents. So space parts what's inside a section, and a line parts the sections:
  Inbox, Agents, Cloud, Spaces, Unpushed and Activity, and the headings held at
  the bottom. There's about twice as much room between two of them as between
  Working and Finished, and a section's name is brighter than a group's, which
  Decided and Reads in the Inbox are too. The foot still has no line, since the
  hills end there. Don't take these out again for being lines.
  Later that day gaps got a frame of their own (392a): the sidebar is a raised
  panel in it and the tabs one rounded box, with the light behind both. The
  tabs' row is 8 taller for it, a pane has no outline, and its corners are 8
  round and not Herdr's 11, since the corner of one beside the light is filled
  with one plain color. With no gaps all is joined as before, with the light
  behind the sidebar and the tabs.
- **A session alone in its tab has one row over it, not two (2026-12-24).** The
  strip under the tabs had the same icon, name, mark and × as the open tab. Now
  only the panes of a split have it (`lone` in `make-layout.mjs`), and the
  terminal gets those 32 pixels. What only the strip said is in the row of tabs,
  before Files and Changes: the project and branch, and one ⋯ button to split
  and to copy either. All of it gives way before a tab or a word of Files and
  Changes does. What it gives up: a program that paints its own background, like
  OpenCode with another theme, now sits inside a margin in place of coloring the
  sheet and its tab, since Herdr does that only under a strip.

- **Those four are on the sidebar's top row, by name (2026-12-22, my pick
  82d).** Search is an icon at the row's end, with its shortcut in the tooltip,
  and Docs has its unread number. It replaces 57a, picked the day before: four
  icons with a wide search box after them, which looked odd in the middle of
  the buttons. A row of their own had taken 36 pixels off the lists under it,
  so they stay on this one. All four names need 386 pixels, and mine is
  392 wide. Under that, and beside macOS's own buttons under about
  457, all four are icons with a dot for unread docs, sharing the room evenly,
  and search stays the icon it is. The box used to come back there, which made
  it pop in and out as the sidebar was dragged. In the narrowest sidebar all
  six buttons get a little narrower. Only beside macOS's own buttons, under
  230, do the four get a line of their own.

- **Analytics is the fifth page there (2026-12-25, my pick 1a, and its name is
  mine).** With it all five names need 476 pixels, which the sidebar's 480
  has, and beside macOS's own buttons 547. Under that all five are icons
  together, and none is ever cut short. A narrow window's sidebar still goes
  back to 386, since the terminal needs 90 more pixels there more than the
  icons need their words.

- **The four fill the row (2026-12-22, my words: "use fat buttons or
  something. Fill the space").** Each is a button 32 tall, and
  together they take all the room up to search at every
  width. They were each filled until later that day (next entry). Before, the free room sat between them and search, and where the names
  didn't fit it sat between bare icons. With names, what's left is shared as the
  same padding left and right in all four, 8 to 9 pixels at my width with one
  digit on Docs, measured from what's drawn. Equal widths came first that day,
  with room always kept for two digits, and left Activity 6 and Docs 15. So a
  number that comes, goes or gets a digit moves the row a few pixels, in one
  short slide. Search on a row of its own (Attio, Vercel)
  takes 38 pixels off the lists, and the pages as a list (Linear, ChatGPT,
  Cursor, Devin) 122. The window is moved by the strip over the buttons and
  the room kept beside the tabs.

- **Only the page you're on is filled (2026-12-22, my pick C: "I think C is
  the way to go").** Four fills made four boxes with the open one a shade off
  the rest. Now a fill means "you're here", and it slides to the next page.
  With no page open, like on an agent's tab, none is filled, since the row of
  tabs says where you are. The other three light up under the pointer and when
  pressed, and Tab stops at each with a blue ring. It won over one track with a
  lit segment (Claude's switch), an underline (Slack), icons over small names
  (Slack, Figma, Airbnb), and a glow from the window's top edge like the Inbox's.

- **A doc that asks doesn't open a tab of its own (2026-12-21, part of 1a).**
  Each one used to (12a), named after the doc, and with several asking at once
  the row of tabs filled with names that came and went by themselves. Docs live
  inside one Docs tab. A second tab with the same page closes once it's out of
  sight. That one tab said only "Docs" and a number, until the next entry.

- **The one Docs tab says which doc it's about and that it needs you
  (2026-12-22).** Tommy couldn't tell what a tab called "Docs" was for, or that
  it was waiting. It has the title of the doc in it, and the red dot and tint of
  a session that needs you while that doc asks. A doc that begins to ask while
  the tab is behind another gives the tab its name, and opening the tab lands on
  it, with what was being read a press on Back away. With several, it's the
  newest, and the count of all of them stands beside the dot. The mark goes with
  the answer, not with a look. A doc that's only new has no mark, since the
  Docs button in the sidebar has those. One you left open while it asked keeps
  the tab, and one you went on from doesn't take it again until it asks
  something new, or one open question would pull you off your reading each time.
  A name given by hand stays, with the mark. Two others were drawn: the question
  on a second line, too cramped in a row this low, and a tab split between what
  you were reading and what asks, 140 pixels wider, which pushes every tab after
  it. While the pointer is on the row every tab keeps its width, so a new name
  never moves one from under a press. That ends once it's been still for eight
  seconds, since Herdr doesn't say when a pointer leaves the window.
