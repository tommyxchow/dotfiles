# Mac mode

One press on a MacBook opens it to one PC for a day at most, with its lid shut and its charger in. One press closes it again. Everything in it is free and none of it needs an account, apart from the private GitHub repo the two computers find each other in.

`install.sh` never touches this. A computer gets it only when someone runs its setup there.

## Setting it up

Each step says what it does, and asks before it changes anything outside its own folder.

1. **On the PC:** `node mac-mode/mac-mode.mjs setup`. It ends with a code of twelve letters and digits.
2. **On the Mac:** the same command. It shows the PC's code to compare, builds the button into `~/Applications/Mac Mode.app`, and ends with a code of its own.
3. **The first `mac-mode` on the PC** asks whether that's the Mac's code.

Both ask for the same private repo, as `owner/name`. Only this computer's settings hold it. Both need Node and git, the Mac also Xcode and Bun, and a git that can push to that repo without asking.

## Using it

- **On the Mac, open Mac Mode.** The menu bar shows the hours left, and its menu has Turn Off. Then plug it in and shut the lid.
- **On the PC, run `mac-mode`.** The Mac becomes the machine `mac` in Herdr, and its iPhone simulator opens in a browser tab. Leave that terminal open. Ctrl+C lets go.
- **When it's off, `mac-mode` says so and why**, and takes the machine out of Herdr again.
- `mac-mode log` on the Mac says when it was open and when the PC came in. `mac-mode uninstall` takes it all away.

**While it's on, the PC can do everything your account on the Mac can.** That's the point of it, and it's what the button says the first time.

It turns itself off after 24 hours, after 8 minutes unplugged, when its internet stays down for 8 minutes, when the Mac slept, and when the button or any part of it stops. After a restart it's off, and the next press asks first.

## How it works

```
 PC                                   Mac
 ssh ── cloudflared ── Cloudflare ── cloudflared ── hold ── sshd, one for each connection
                                                     │
        both read a git ref in a private repo        ├─ caffeinate -s
                                                     └─ held by the button's app
```

- **`hold` is the door** (`mac.mjs`). It listens on 127.0.0.1 alone and hands each connection to an `sshd -i` of its own. Every byte goes through it, so killed at any moment, there's nothing left to connect to and whoever was in is out. Remote Login stays off, and no admin password is needed.
- **sshd takes one key and nothing else.** The key's line has an `expiry-time`, so even a copy that's left behind is worth nothing after the day.
- **The path is a Cloudflare quick tunnel**, whose address is new each time. Someone who learns it meets sshd and needs the PC's key. Cloudflare carries what ssh has already encrypted.
- **The PC pins the Mac's own key** at setup. Anyone else answering at the address is refused before anything is sent.
- **The note is a git ref**, `refs/mac-mode/open`. It isn't a branch, and each note replaces the last. It holds the address, when it closes, and later why it closed.
- **The simulator's page listens on the Mac's own 127.0.0.1** and comes through the ssh connection. It asks for a token too, so another page in the PC's browser can't read it.
- **Each part has a watcher** that ends it when `hold` is gone, since macOS has nothing of its own for that.

Agents you started in Herdr on the Mac keep going after it's off, as Herdr always does. They're no way in, and they pause when the Mac sleeps.

## What isn't certain

- **Whether `caffeinate -s` holds an M1 with its lid shut.** One app maker's test had an M5 stay up on its charger for minutes, and other guides say it can't. The mode notices a sleep, closes when the Mac wakes, and says so.
- **Cloudflare calls these tunnels "for testing and development"** and promises no uptime. Its terms don't mention ssh.

## On the real Mac, in this order

1. **Lid shut for two hours.** Charger in, nothing else plugged in, press the button, run `mac-mode` on the PC, shut the lid. The PC should still be in after two hours. If the Mac slept, opening the lid shows a box that says when.
2. **Only if it slept:** `sudo pmset -a disablesleep 1` before the button, and the same two hours. It needs your password and **stays on after a crash or a restart**, so the Mac won't sleep in a bag until you run `sudo pmset -a disablesleep 0`. Mac mode never runs it.
3. **The simulator with the lid shut.** The tab on the PC should keep moving when you tap in it.
4. **The screen locked, and the VPN on at both ends.** It should connect as before.
5. **Unplug it, lid open.** The menu says when it turns off, 8 minutes later. With the lid shut it falls asleep at once, and says so when you open it.
6. **Restart while it's on**, with "Reopen windows when logging back in" ticked. Mac Mode shouldn't be running after you sign in, and `mac-mode` on the PC says it's off.
7. **Your own folders, lid shut.** Run `hc exec --on mac ls Documents` on the PC. macOS may ask on the Mac's own screen whether that's allowed, so do it once with the lid open first and say yes there.
8. **A session in Herdr.** Start Claude Code on the machine `mac` from the PC's window. It should be signed in as it is on the Mac.

## Changing it

`node --test mac-mode/mac-mode.test.mjs` runs both halves on one computer, with the real sshd and small stand-ins for what only a Mac or the internet has. `.github/mac-mode-try.sh` is the real thing between two of GitHub's computers, by hand: `gh workflow run mac-mode.yml`.
