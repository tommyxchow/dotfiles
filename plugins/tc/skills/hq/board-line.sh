#!/usr/bin/env bash
# board-line.mjs, with its words as they were typed: Git Bash would make "/review" a path in its own folder for a Windows program.
cd "$(dirname "$0")" && MSYS2_ARG_CONV_EXCL='*' exec node board-line.mjs "$@"
