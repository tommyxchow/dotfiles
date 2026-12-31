#!/usr/bin/env bash
# For hq-wait.sh, which starts it as `hold-awake.sh <its pid> <file>`: holds this
# computer awake while a worker works. The wait keeps "<its pid> work" in <file>
# while a child works, and "<its pid> rest" once none does or as it ends with
# news. At work this holds as long as that wait lives. At rest it holds 15
# minutes more, the gap until HQ starts the next wait (a guess, on the long side).
# A later wait takes the file and holds by itself, so this one goes a minute
# after. It goes at once when the wait was killed, which leaves "work" with no
# process, and when the file is gone, which sleep-now.sh sees to. Windows holds
# nothing on battery (hold-awake.ps1), and caffeinate -s counts on AC only.
# Works with Git Bash and bash 3.2.
pid="$1" file="$2"
linger="${HQ_HOLD_LINGER:-900}" handover="${HQ_HOLD_HANDOVER:-60}" every="${HQ_HOLD_EVERY:-10}"

# What holds watches this process and ends with it, however this one ends.
system=$(uname -s)
case "$system" in
  MINGW* | MSYS* | CYGWIN*) read -r me </proc/$$/winpid ;;
  Darwin) ;;
  *) exit 0 ;;
esac
# Started again if it ever dies, since nothing else would notice that the computer is no longer held.
held=""
hold() {
  [ -n "$held" ] && kill -0 "$held" 2>/dev/null && return
  case "$system" in
    Darwin) caffeinate -s -w $$ </dev/null >/dev/null 2>&1 & ;;
    *) powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$(cygpath -w "${0%.sh}.ps1")" "$me" </dev/null >/dev/null 2>&1 & ;;
  esac
  held=$!
}

until=""
# Only a file that's gone ends it at once: a read that lands as the wait writes it comes back empty.
while [ -e "$file" ]; do
  hold
  by="" how=""
  { read -r by how <"$file"; } 2>/dev/null
  if [ "$by" = "$pid" ] && [ "$how" = work ]; then
    kill -0 "$pid" 2>/dev/null || break
    until=""
  elif [ "$by" = "$pid" ]; then
    [ -n "$until" ] || until=$((SECONDS + linger))
  elif [ -n "$by" ]; then
    [ -n "$until" ] && [ "$until" -le $((SECONDS + handover)) ] || until=$((SECONDS + handover))
  fi
  [ -z "$until" ] || [ "$SECONDS" -lt "$until" ] || break
  sleep "$every"
done
