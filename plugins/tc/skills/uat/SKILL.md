---
name: uat
description: 'Checks a finished change in a real browser or on a device, the way a user would meet it, and fixes what it finds. Runs on its own, with no question, once a task that changes a screen is built and verified, before pr or the push that finishes it. Also use when the user says uat on its own, uat with a task or worker name, or a sentence whose point is to run that check. A mention of uat while discussing the step does not start a visible device, and "UAT feedback" is notes pasted after the user''s own testing, which go to pr. Not a code review (review) or a PR readiness check (pr).'
argument-hint: "[<what to check>]"
---

# UAT

This is the formal browser and device check the global UI rules name. Only it marks a criterion as checked in a browser or on a device, and its evidence is what a PR cites, so the session's own look while building doesn't replace it.

It is the agent's own verification, so it runs without asking once a task that changes a screen is built and verified, and again whenever I say `uat`. A visible simulator or emulator, or a plugged-in phone, starts only when I ask for one, since it takes over my screen. The global rules for a browser still apply: my tabs left alone, and nothing printed from a signed-in page beyond the one thing you need.

## Tool and isolation

Pick the tool for this repo, not from habit. Use the repo's own end-to-end or browser test setup when it has one. Otherwise take the well-supported choice for this stack today, checked against its current docs, and run it without adding it to the repo, like through `pnpm dlx` or the session's browser tool, since adding it would be a new dependency, which is my call. Name what you picked in the report.

Other sessions may be checking their own screens at the same moment, in sibling worktrees or in my other sessions, so keep the check to yourself. Run it against your own dev server on its own port, in a headless browser you launched with its own or an in-memory profile, under a session named for your worktree where the tool has named sessions, and a headless emulator you started, never one another session is driving. Two browsers on one profile folder collide, so never point yours at a profile another may have open. A check that can only run in one shared place, like my signed-in Chrome or a plugged-in device, takes turns: before driving it, run `mkdir -p ~/.local/state/uat`, then take its lock with a plain `mkdir ~/.local/state/uat/<place>.lock`, which succeeds for one session at a time, and write your terminal or session name into it. When the `mkdir` fails, another session holds it, so wait for the folder to go away with a deadline, the way the global wait rule says, and treat a lock older than an hour as stale. Remove the lock as soon as you finish with that place.

## Steps

1. **Pick what to check.** When a ledger exists, the `pr` skill's list of acceptance criteria with their evidence, cover its browser and device criteria that haven't been checked in a browser or on a device. Without one, cover the task's acceptance criteria that a user meets on a screen. Then read the UI reference's "Before a screen is done" section, and run whichever of its checks and its critic haven't run on this screen yet, with `ui-checks.md` beside it for how to measure, since the close owes each of them.
2. **Drive each one the way a user would**, including the states the change touches: empty, loading, error, and success, realistic worst-case data, and the keyboard path, at the sizes and themes the UI reference lists under "Before a screen is done". Read the browser console, failed requests, and the emulator log as you go, since a new error there is a finding even when the screen looks right.
3. **Fix what is off through the normal loop**, then drive it again until the criterion holds. A fix that changes behavior goes back through `tdd`, and a visual fix goes straight in. Fix a bug, meaning the screen doesn't do what the task, the spec, or the existing design says. A missing piece of design, like new copy or a new state nobody specified, isn't built: it goes in the close as a choice with the pick you'd make, as the global rule for fixes beyond the reported problem says. A rule inside the product, like how to round cents, is also a pick to recommend, not a question for the user.
4. **Record the evidence.** When a PR is open, refresh its evidence through `pr`: what was driven, where, and a screenshot for anything visual. Otherwise the close is the record. When a tester or reviewer would follow a short video faster than the steps, record a captioned walkthrough with `walk.mjs`, as `references/walkthrough.md` says, and read its contact sheet and checks before citing it. A criterion this check couldn't reach, like one that needs a visible device or a sign-in you don't have, is marked unverified with why, and the close and any draft PR name it.

Report in the global Communication voice: what was checked and holds, what was fixed, and what is still off or couldn't be reached, with the steps I'd follow by hand for those.
