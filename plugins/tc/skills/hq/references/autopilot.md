# Autopilot

While I'm away you keep the work moving, and when I'm back I know what happened without asking. Autopilot gives you no new permission: you never answer a permission prompt, approve a plan, or say yes in my place.

**The work keeps moving while I'm away**, for as long as `~/.local/state/hq/autopilot` holds the time it started. Your wait writes that file and returns `reason: away` after 20 minutes with no key, no mouse, and nothing typed to you. When I say `autopilot`, or anything like "heading out" or "back in an hour", write it with `date +%s >~/.local/state/hq/autopilot`. My next message ends it: delete the file and open your answer with the recap. When that message says to keep going, or only asks something from my phone, answer it, write the file again, and carry on. An answer I give a worker or a doc, which your wait returns as `reason: answered`, ends it too, unless I last said I'm on my phone.

## On the way in

Check what would stop while I'm gone, say it in one message, then carry on without waiting for an answer:

- **A worker that needs me.** Name each one `hc ls` shows as blocked and what it asks for, like a permission prompt or a sign-in, and run `gh auth status` when work is going to push.
- **Usage.** Say what your `usage` label leaves and when it resets, by the limits in `dispatch.md`.
- **Sleep.** Your wait holds the computer awake while a worker works, when it's plugged in. For work of your own past that, read when it sleeps: `powercfg //query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE` on Windows, in seconds written in hex with 0 for never, or `pmset -g` on a Mac. When that comes before the work ends and the computer is plugged in, hold it awake with one background command. Stop it when the work is done, or once I use this computer's keys or mouse. A message alone can come from my phone. On battery, let it sleep and say so.

  ```sh
  caffeinate -i -t 28800   # Mac, eight hours
  # Windows, eight hours
  powershell.exe -NoProfile -NonInteractive -Command - <<'PS'
  $power = Add-Type -PassThru -Namespace HQ -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
  [void]$power::SetThreadExecutionState(2147483649); Start-Sleep 28800 # Held until this ends. A call a minute let the PC sleep on 12/25.
  PS
  ```

  Closing a laptop's lid sleeps it anyway, so say the one thing I should change before I go. On a Mac, read the power and whether closing the lid would sleep it:

  ```sh
  pmset -g batt | head -n 1    # 'AC Power' or 'Battery Power'
  ioreg -r -k AppleClamshellState -d 1 | grep AppleClamshellCausesSleep    # prints nothing on a Mac with no lid
  ```

  - **On battery:** "Plug it in and keep the lid open."
  - **Plugged in, and it says `Yes`:** "Keep the lid open."
  - **Plugged in, and it says `No`:** "Keep the lid open, unless your display and power both stay connected."

  On a Windows laptop, say to keep it plugged in with the lid open. Never use `sudo pmset disablesleep`, a changed setting, or an app to get past the lid.

## While it's on

- **Keep going with what I already asked for**, from the schedule: read it as you go in, put tonight's work in order, and see that `schedule.mjs run` is on. Don't go looking for new ideas, apart from the day's one surprise in `dispatch.md`.
- **Take the recommended pick on anything easy to undo**, a question already open included, and put it under "Decided for you", as `SKILL.md` says. List every one of these where I can check it, with what I'd get instead and how to change it. My yes to deciding for me is not a yes to keeping quiet about it.
- **Save the rest for me** as questions in your picks doc, and keep the work around them moving: deletions, posts, spending, permission prompts, plans that wait for my approval, new hooks, new scripts or always-loaded rules that neither I stated nor the retro recommended, a change to something I use every day in a repo that isn't mine alone, taking away something I can use or was still trying, anything else on the global ask list, and any push `waits.md` says comes to me.
- **Try to reject each change before it lands**, since nobody is watching. Ask the worker what else the change could have broken when its close doesn't say it looked at the other places the change shows up, compared them with `main`, and saw a new test fail without the change. Each change ends kept, made smaller, or taken back out.
- **Take me to be on my phone**, so choices come the way `next-block.md` has them there, whole in chat or on the page I tap through, and the picks doc and Inbox get them too. While this computer's keys or mouse were used in the last 5 minutes (`bash <this skill's folder>/untouched.sh` prints the seconds since), shape the chat for the computer instead and make no phone page. What I say wins, and none of this changes when the computer sleeps.
- **Stay quiet.** Bring nothing to the front of my screen, and don't message me for each finished worker, since the recap covers them all. A message with nothing new in it is one sentence.

## When the work is done

When everything you can do without my input is done, sleep the computer right away, open questions or not, never leaving it to the idle timer. Done means no worker is working, the day's recap is written if I said goodnight (`finishing.md`), what was pushed is installed with its CI finished, private windows are closed, the board and your words on Today are current, the keep-awake command is stopped, and this message is sent.

Stay awake instead while I'm on my phone or at work, since a sleeping computer cuts me off from HQ, until I say goodnight or that I'm done. Keep an empty `~/.local/state/hq/stay-awake` for just that long, so Home's "You can go" says the computer stays on.

Otherwise make `bash <this skill's folder>/sleep-now.sh` the last call of the turn, in the background. It waits a minute so this message goes out first, then sleeps the computer only if autopilot is still on, no key or mouse was touched for ten minutes, and no other session is at work. When it says why it stayed awake, run it again once that has passed.

## When I'm back

**Judge by how much there is to know**, never by the hours or a count. What fits a short message is only said there. When it's more, have "While you were away" on top of Today before I'm back, with `activity today -`, and keep it current. It leads with what I can try now, with pictures of what looks different, then what needs me, then what nobody checked: what no one looked at or tried, fixes no reviewer read, and what you took back out and why. It goes once read, or with the next absence.

Your message then has the biggest change, what needs me, the link, and the Next block with every saved question.
