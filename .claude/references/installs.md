# Installing things

Read this before you offer or install a tool or library, suggest a service or an account, start a Bun project, ask about a new dependency or a pinned package, or install a release newer than three days, and when the wait fails an install, as the global instructions say.

## Which ones to offer

- **Offer only a well-known, widely used, maintained one**, and prefer one with years of use behind it. A good newer one can still be offered after a harder look, at who makes it and how its bugs get handled.
- **A service or an account goes by the same bar**: a free way first, then one that's still really popular today, and no sign-up at some random site.
- **Check its official page or registry entry first, and install only from there**: the exact name, the publisher, recent releases, and open advisories, since lookalike packages are a common attack.
- **A new client-side dependency** comes with its bundle cost when you ask me about it.
- **Before you move a pinned or patched package**, look for the reason, which is usually in the commit or AGENTS.md.

## Getting past the three-day wait

The wait is there because a hijacked release is usually caught by then. The dotfiles installer sets it on each machine for Bun and npm, and for pnpm where it's installed.

- **A Bun project carries the wait itself**, so it holds on other machines too: its own `bunfig.toml` says `minimumReleaseAge = 259200` under `[install]`.
- **When I ask for the newest of something**, run `release-check <name>` first and install nothing it stops. Then exempt each `name@version` it names: `--minimum-release-age-excludes` in Bun, or, in a repo that's on pnpm, `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, since pnpm's flag lasts one run.
- **When a lockfile that's already there fails the wait in pnpm**, set `pnpm_config_minimum_release_age=1440` for that command.
