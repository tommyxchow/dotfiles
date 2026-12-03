#!/usr/bin/env bash
# Prints every process as "<pid> <parent pid> <command line>", so hq's hooks can
# walk a process's ancestors. On Windows, Git Bash's ps sees only MSYS
# processes, and the chain from hc.exe up to claude.exe runs through native
# ones, so it asks Win32_Process instead. Portable to bash 3.2 on macOS.
case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    powershell.exe -NoProfile -NonInteractive -Command \
      'Get-CimInstance Win32_Process | ForEach-Object { "{0} {1} {2}" -f $_.ProcessId, $_.ParentProcessId, $_.CommandLine }' |
      tr -d '\r'
    ;;
  *) ps -A -o pid= -o ppid= -o args= ;;
esac
