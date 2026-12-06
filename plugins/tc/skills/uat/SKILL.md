---
name: uat
description: 'Checks a finished change in a real browser or on a device, the way a user would meet it, and fixes what it finds. Use when the user says uat on its own, uat with a task or worker name, or a sentence whose point is to run that check. A mention of uat while discussing the step does not turn it on, and "UAT feedback" is notes pasted after the user''s own testing, which go to pr. The ask-once question before a change ships belongs to the global UI rules, not this skill. Not a code review (review) or a PR readiness check (pr).'
argument-hint: "[<what to check>]"
---

# UAT

This is the formal browser and device check the global UI rules name. Only this check marks a criterion as checked in a browser or on a device, and its evidence is what a PR cites, so a look taken while building doesn't count as it.

Saying `uat` turns the check on for the task. A visible simulator or emulator, or a plugged-in phone, may start now. The global rules for a browser still apply: a tab of your own, my tabs left alone, and nothing printed from a signed-in page beyond the one thing you need.

1. **Pick what to check.** When a ledger exists, the `pr` skill's list of acceptance criteria with their evidence, cover its browser and device criteria that haven't been checked in a browser or on a device. Without one, cover the task's acceptance criteria that a user meets on a screen.
2. **Drive each one the way a user would**, including the states the change touches: empty, loading, error, and success, realistic worst-case data, and the keyboard path, at the sizes and themes the UI reference lists under "Before a screen is done". Read the browser console, failed requests, and the emulator log as you go, since a new error there is a finding even when the screen looks right.
3. **Fix what is off through the normal loop**, then drive it again until the criterion holds. A fix that changes behavior goes back through `tdd`, and a visual fix goes straight in.
4. **Record the evidence.** When a PR is open, refresh its evidence through `pr`: what was driven, where, and a screenshot for anything visual. Otherwise the close is the record.

Report in the global Communication voice: what was checked and holds, what was fixed, and what is still off or couldn't be reached, with the steps I'd follow by hand for those.
