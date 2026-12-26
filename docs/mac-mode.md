# Mac mode: where it stands

Verdict: paused on 2026-12-26 before any of it was built. This is the design and what the reading turned up, so a later session can go on from here. Delete it if the plan is dropped.

One press on a MacBook opens it to one PC for a day at most, with its lid shut, and one press closes it again.

## Before going on

Read `MSliwa01/macsim` on GitHub (MIT) first. It's said to do the building, the simulator and keeping the Mac awake over ssh, for Linux. Nobody has read it for this yet. Take what fits instead of writing it again.

## What was checked

- **Herdr can take the Mac as a machine by a command.** From the help of 0.1.21: `hc machine add --temp --name mac --via "<ssh and its arguments>"` gets one shell line added as its last argument, and on Windows it's a program with its arguments, with no shell. `--temp` marks it as short-lived. Not tried against a second computer.
- **A quick tunnel needs no account, but Cloudflare calls it "for testing and development"**, with no promise that it stays up, and its docs only show web pages. Guides carry ssh over it with `cloudflared access ssh`. Not tried, and neither is whether one holds for hours.
- **`caffeinate -s` with the lid shut is unproven.** A summary of one app maker's test on macOS 26.4.1 says a closed MacBook on its charger kept running, and slept 6 seconds after the lid closed on battery. Other guides say it doesn't hold a lid at all. `docs/overnight.md` says the same as those, so whatever a real test shows goes there too.
- **`serve-sim` listens on 127.0.0.1 unless told otherwise**, from its source. Without `--require-token`, any page open from a `localhost` port can read the simulator, so use that flag. The package is `@expo/serve-sim`; the plain `serve-sim` on npm is an older one from another repo.
- **Whether the simulator draws with the screen off** isn't answered anywhere found. Try it on GitHub's Mac with the display put to sleep, then on a real one with its lid shut.

## The design, none of it built or tried

- **The door is a program, not a setting.** One supervisor on the Mac listens on 127.0.0.1 and starts `sshd -i` for each connection. If it dies there's nothing left to connect to, so a crash closes the way in by itself. Remote Login stays off.
- **sshd takes one key**, with no passwords, and the key's line carries `expiry-time`, so it's worth nothing after the day even if something is left running.
- **Each part ends with the supervisor.** `caffeinate -w` watches it, and `cloudflared` runs under a small shell that stops it once the supervisor's pipe closes. The app holds the supervisor the same way.
- **It closes** by hand, at 24 hours by either clock, after some minutes on battery, when a part dies, and when the Mac has slept. It notices the sleep as a gap in its own clock once it wakes, closes, and says that's why.
- **The app runs only while the mode is on.** Opening it turns the mode on, and its menu has the hours left and Turn Off. After a restart, a sign-out or a crash the next opening asks first, since macOS can open apps again by itself.
- **The address goes in a git ref of its own** in a private repo, `refs/mac-mode/open`, pushed with plain git. That leaves the repo's branches and history alone, works with any git host, and a test can use a folder. The repo's name is a setting.
- **Both sides pin each other at setup.** The PC keeps the Mac's host key and refuses another one, and both show a short code to compare. The address has to look like a `trycloudflare.com` name before it goes near a command.
- **The PC's command stays open while it's connected**, holding the simulator's port. When the way in closes, it says why and takes the machine out of Herdr.

## First on a real Mac

1. **Plugged in, mode on, lid shut for two hours.** It should still answer. If it slept, it should close on waking and say so.
2. **Only if it slept:** the same with `sudo pmset -a disablesleep 1`. That needs an admin password and stays set after a crash, so it has to be put back with `sudo pmset -a disablesleep 0`.
