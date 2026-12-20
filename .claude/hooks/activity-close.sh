#!/usr/bin/env bash
# Claude Code end-of-turn hook: writes a finished task's closing message into the
# activity log, and a usage limit that stopped a turn. Most turns are neither, so
# they end here, before Node starts. settings.json runs it on Stop and
# StopFailure with "async", so no turn waits for it. What counts, and which
# sessions are left out, is in bin/activity.mjs.
input=$(cat)
case "$input" in *Checks*:* | *rate_limit*) ;; *) exit 0 ;; esac
activity="$HOME/.local/bin/activity"
[ -f "$activity" ] && command -v node >/dev/null || exit 0
printf '%s' "$input" | node "$activity" close
