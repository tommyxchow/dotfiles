#!/usr/bin/env bash
# Prints every process as "<pid> <parent pid> <command line>", so hq's hooks can
# walk a process's ancestors. On Windows, Git Bash's ps sees only MSYS
# processes, and the chain from hc.exe up to claude.exe runs through native
# ones, so it asks Win32_Process instead. Portable to bash 3.2 on macOS.
#
# With --full, for orphans.sh, it prints tab-separated
# "<pid> <parent pid> <age in seconds> <name> <working folder> <command line> <start>"
# instead, with folders in forward slashes and no trailing slash. A parent pid
# of 0 or 1 means the parent has ended: macOS hands an orphan to launchd (1),
# and process-table.ps1 prints 0 for a Windows parent whose number was reused.
# $HQ_OS holds what uname says when a script that runs several of these asked already.
self=${0//\\//}
case "$self" in */*) here=$(cd "${self%/*}" && pwd) ;; *) here=$PWD ;; esac
HQ_OS=${HQ_OS:-$(uname -s)}

if [ "$1" != --full ]; then
  case "$HQ_OS" in
    MINGW* | MSYS* | CYGWIN*)
      powershell.exe -NoProfile -NonInteractive -Command \
        'Get-CimInstance Win32_Process | ForEach-Object { "{0} {1} {2}" -f $_.ProcessId, $_.ParentProcessId, $_.CommandLine }' |
        tr -d '\r'
      ;;
    *) ps -A -o pid= -o ppid= -o args= ;;
  esac
  exit
fi

case "$HQ_OS" in
  MINGW* | MSYS* | CYGWIN*)
    powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass \
      -File "$(cygpath -w "$here/process-table.ps1")" |
      awk 'BEGIN { FS = OFS = "\t" } { gsub(/\r/, ""); gsub(/\\/, "/", $5); sub(/\/$/, "", $5); print }'
    ;;
  *)
    # comm goes last in its own listing, since a name like "Google Chrome
    # Helper" holds spaces, and lsof gives each process's working folder.
    {
      lsof -w -d cwd -Fn 2>/dev/null | sed -e 's/^p/cwd /' -e 's/^n/at /' | grep -E '^(cwd|at) '
      LC_ALL=C ps -A -o pid= -o lstart= | sed 's/^ */start /'
      ps -A -o pid= -o args= | sed 's/^ */args /'
      ps -A -o pid= -o ppid= -o etime= -o comm= | sed 's/^ */proc /'
    } | awk '
      $1 == "cwd" { pid = $2; next }
      $1 == "at" { sub(/^at /, ""); folder[pid] = $0; next }
      $1 == "start" && NF == 7 { start[$2] = $3 $4 $5 $6 $7; next }
      $1 == "args" { line = $0; sub(/^args [0-9]+ */, "", line); gsub(/\t/, " ", line); args[$2] = line; next }
      $1 == "proc" {
        # etime is [[dd-]hh:]mm:ss.
        n = split($4, part, /[-:]/)
        seconds = part[n] + part[n - 1] * 60
        if (n >= 3) seconds += part[n - 2] * 3600
        if (n >= 4) seconds += part[n - 3] * 86400
        name = $0
        sub(/^proc +[0-9]+ +[0-9]+ +[^ ]+ +/, "", name)
        sub(/.*\//, "", name)
        at = folder[$2]
        if (at != "/") sub(/\/$/, "", at)
        printf "%s\t%s\t%d\t%s\t%s\t%s\t%s\n", $2, $3, seconds, name, at, args[$2], start[$2]
      }'
    ;;
esac
