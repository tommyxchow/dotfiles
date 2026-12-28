# Leaving HQ working overnight

**Plugged in, lid open, tell HQ "heading out".** That's the same on a Mac and on Windows, and the screen can turn off or lock.

1. **Plug it in and leave the lid open.** At a desk, a MacBook's lid can be closed while a display, a keyboard, a mouse and power are all connected.
2. **Say "heading out" to HQ in Herdr.** It answers with anything that would stop the work: a session waiting on me, a sign-in, how much usage is left, or a computer that would fall asleep. Fix those before I go.
3. **Leave Herdr open and walk away.** If I forget to say it, HQ notices after 20 minutes without a key or the mouse, but a computer set to sleep sooner than that can fall asleep first.
4. **Say goodnight when I'm done for the day.** While I sleep, HQ has the day's retro run, which writes that day's recap and at most one tip for me in Today. When I forget, it does that in the morning.
5. **In the morning, wake it and say anything to HQ.** I get one short message. When a lot happened, it links "While you were away" at the top of Today, which has the rest.

While I'm gone, HQ keeps going with what I already asked for, picks its own recommendation on anything easy to undo, and saves the rest as questions. It never approves something in my place. When only my answers are left, it puts the computer to sleep right away instead of waiting for the usual timer. If I'm still following along on my phone, I say so, and it stays awake until I say goodnight.

**On battery or in a bag, let it sleep.** The work picks up when I open it. For something that has to run anyway, push first, then tell HQ to start it in the cloud, which it does with `start-cloud.sh`. That's a new session with a copy of the repo, not my own setup. Where [the cloud is off](cloud.md), it runs here, so the computer stays awake and plugged in for it.

## How it works

A computer falls asleep in two ways. **The idle timer** runs out when nobody touches it, and a program can hold that off, which is what HQ does while it works. **Closing the lid** is an order to sleep, and the same hold [doesn't stop it](https://developer.apple.com/library/archive/qa/qa1340/_index.html).

A Mac makes one exception: with power and a display connected, a closed lid doesn't count. That's why mine runs closed at the desk and sleeps once it's unplugged. Apple's [setup for it](https://support.apple.com/en-us/102501) also asks for a keyboard and a mouse. The idle timer still runs there, so HQ holds it off too.

| | MacBook | Windows laptop |
| --- | --- | --- |
| **Plugged in, lid open** | Works all night | Works all night |
| **Plugged in, lid closed, with a display** | Works all night | Sleeps, unless [its lid setting](https://support.microsoft.com/en-us/windows/experience/power-battery/shut-down-sleep-or-hibernate-your-pc) says otherwise |
| **Plugged in, lid closed, no display** | Sleeps | Sleeps, the same way |
| **On battery, lid open** | Can sleep at the first pause | Sleeps when its timer runs out |

A desktop has no lid, so it only needs step 2.

- **A locked or dark screen isn't sleep.** The work goes on behind it.
- **Claude Code holds off the timer by itself on a Mac**, but only while it's working, and it lets go when it stops to ask something. On Windows it [doesn't always](https://github.com/anthropics/claude-code/issues/96679). So HQ keeps its own hold on both.
- **`sudo pmset -a disablesleep 1` keeps a closed MacBook awake even on battery, and I don't use it.** It isn't in Apple's manual, it reportedly stays on after a restart, and a Mac awake in a bag gets hot. HQ never runs it. If it's ever on, `sudo pmset -a disablesleep 0` turns it off.
- **`caffeinate -s` isn't a way around the lid either.** It only counts on a charger, Apple's own developer notes call that kind of hold unsupported, and I found no test that ran a whole night.
