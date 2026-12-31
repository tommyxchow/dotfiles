# Installing things

Read this before you offer or install a tool or library, suggest a service or an account, start a Bun project, ask about a new dependency or a pinned package, or install a release newer than three days, and when the wait fails an install, as the global instructions say.

## Which ones to offer

- **A new third-party tool is personal only until I say it's fine at work.** Say what it sends and to whom when you offer it, and in this setup's own repo give it a `personal` row in `outside-tools.txt`. On a work computer, never offer or install one that's personal only or missing from that list, unless the work copy's `work-tools.txt` says fine, and use what's there instead, like Chrome or the built-in search.
- **Offer only one that's maintained and does the job well**, and among several, pick by who's behind it: the platform's or framework's own team, then people with a proven record in that exact area, like long-time maintainers of respected projects or engineers and designers known for that work, then a widely used one with years of releases. For sign-ins, money, encryption, or stored data, years of wide use come before a name. Take an unknown author only when nothing else fits, and after reading the code. Say who makes it and why they're credible when you offer it.
- **A service or an account goes by the same bar**: a free way first, then one that's still really popular today, and no sign-up at some random site.
- **Check its official page or registry entry first, and install only from there**: the exact name, the publisher, the license, recent releases, open issues, and open advisories, since lookalike packages are a common attack. A strong name doesn't skip this.
- **A new client-side dependency** comes with its bundle cost when you ask me about it.
- **Before you move a pinned or patched package**, look for the reason, which is usually in the commit or AGENTS.md.

## Getting past the three-day wait

The wait is there because a hijacked release is usually caught by then. The dotfiles installer sets it on each machine for Bun and npm, and for pnpm where it's installed.

- **A Bun project carries the wait itself**, so it holds on other machines too: its own `bunfig.toml` says `minimumReleaseAge = 259200` under `[install]`.
- **When I ask for the newest of something**, run `release-check <name>` first and install nothing it stops. Then exempt each `name@version` it names: `--minimum-release-age-excludes` in Bun, or, in a repo that's on pnpm, `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, since pnpm's flag lasts one run.
- **When a lockfile that's already there fails the wait in pnpm**, set `pnpm_config_minimum_release_age=1440` for that command.
