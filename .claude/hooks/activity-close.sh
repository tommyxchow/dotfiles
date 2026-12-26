#!/usr/bin/env bash
# Claude Code end-of-turn hook: writes a finished task's closing message into the
# activity log, and a usage limit that stopped a turn. Most turns are neither, so
# they end here, before Bun starts. settings.json runs it on Stop and
# StopFailure with "async", so no turn waits for it. What counts, and which
# sessions are left out, is in bin/activity.mjs.
input=$(cat)
case "$input" in *Checks*:* | *rate_limit*) ;; *) exit 0 ;; esac
activity="$HOME/.local/bin/activity"
[ -f "$activity" ] || exit 0
# The repo's own, which is there before the installer links it. Only by a full address, as the installer links it: any other is looked
# for in the folder the session is in, whose code never runs here.
case "$(readlink "$activity")" in /*) run_js="$(dirname "$(readlink "$activity")")/run-js" ;; *) exit 0 ;; esac
printf '%s' "$input" | "$run_js" "$activity" close
