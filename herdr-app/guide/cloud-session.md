# Herdr in a cloud session

Opening and photographing Herdr on a Linux computer with no screen. A page of [Herdr's guide](../../docs/herdr-ui.md).

## In a cloud session

A cloud session has no screen and no graphics card, and Herdr draws there all the same (0.1.21, tried 2026-12-25). `herdr-app/cloud.sh` gets it ready:

- **`herdr-app/cloud.sh pictures <folder>`** saves Home, Docs, Changes, Activity and Analytics on the made-up data, dark and light. From an empty session that took 42 seconds on
  2026-12-25: 4 for the packages, 3 for Herdr, 5 for the panels, and the rest for the pictures. The first was there after 19. Later calls take
  about half a minute.
- **Anything else goes after it**, like `herdr-app/cloud.sh node herdr-app/win.mjs --demo "do tc-docs.page=home" "click 440,34" "shot a.png" close`,
  or `herdr-app/cloud.sh herdr-app/photos.sh after home`. Every step of `win.mjs` works there but `ctrl-move` and
  `ctrl-click`, which say so: Herdr doesn't see Ctrl held with the pointer there. The windows share one pointer, so
  drive one at a time. Files and git load slower than on a PC, so put a `still` before a shot of something that says it's loading.
- **What it does, once each**: installs Mesa's Vulkan driver that draws on the processor, Xvfb and xdotool, and Herdr from its own installer; starts a virtual
  screen; and builds a Herdr home from this checkout's panels in `~/.local/state/herdr-cloud`, a new one after each edit to them. It never touches `~/.config/herdr-app`, a core of yours, or a
  screen it didn't start.
- **It needs the network** to `releases.herdr.dev`, for Herdr and its core, and to Ubuntu's `archive.ubuntu.com` and `security.ubuntu.com`. Nothing comes from GitHub.
  The environment has to allow the first one by name. Where it doesn't, `cloud.sh` stops with `herdr failed` and a 403, as on 2026-12-25. Report that
  and go on with the rest. Never make or change an environment for it, since that stops and waits for the owner.
- **To have it ready before a session starts**, the environment's setup script can run `herdr-app/cloud.sh` in its clone of this repo, about 20 seconds. Nobody
  has tried that yet. The screen wouldn't outlive it, and the next call starts one in under a second.
- **Trust there**: layout, colors, fonts, icons, words, light and dark, clicks, hovering, scrolling, typing, sizes, and nearly every test.
- **Three kinds of test fail there on code that's fine**, each for something of the session's own. `push-watch*.test.sh` pass with
  `env -u GIT_CONFIG_COUNT` before them, since the session's git settings send their made-up remote to GitHub. `install-mods.test.sh` needs Node 24, which
  is in `/opt/node24/bin`. And the unreadable-file cases in `docs-backup*.test.mjs` can fail for root, who can read any file.
- **Don't trust there**: how smooth or fast it feels, since the processor draws what a graphics card does on a PC. `stress.mjs` runs there and its
  comparison with main holds, since both are timed in the same window. Its limits don't: `--pointer` called three screens over on code no
  panel of which had changed, and main's came out the same.
- **The hills at the sidebar's bottom** draw there too, in a window tall enough for them, like `size 1920x2160`.
- **What is still looked at on a PC**: how Windows or a Mac does something, like the title bar, the clipboard or a notification. The time there is UTC.
