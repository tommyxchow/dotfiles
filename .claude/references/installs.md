# Getting past the three-day wait

Read this before you start a Bun project or install a release newer than three days, and when the wait fails an install, as the global instructions say. The wait is there because a hijacked release is usually caught by then. The dotfiles installer sets it on each machine for Bun and npm, and for pnpm where it's installed.

- **A Bun project carries the wait itself**, so it holds on other machines too: its own `bunfig.toml` says `minimumReleaseAge = 259200` under `[install]`.
- **When I ask for the newest of something**, run `release-check <name>` first and install nothing it stops. Then exempt each `name@version` it names: `--minimum-release-age-excludes` in Bun, or, in a repo that's on pnpm, `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, since pnpm's flag lasts one run.
- **When a lockfile that's already there fails the wait in pnpm**, set `pnpm_config_minimum_release_age=1440` for that command.
