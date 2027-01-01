# What the tests of try.sh share, which are in parts so they can run side by side:
#   try.test.sh         the private home and its window
#   try-settings.test.sh what the window takes, how it closes by itself, and its layouts
#   try-starts.test.sh  a private core that doesn't start as it should
#   try-ends.test.sh    ending the core and the app, and hc
# Each case runs try.sh against a fake ~/.config/herdr-app and a stub herdr-app
# whose window is "open" while a marker file exists. settle.test.mjs covers shot.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

fail() {
  printf 'FAIL  %s\n' "$1"
  failed=1
}
pass() { printf 'ok    %s\n' "$1"; }

# The person's home, with an installed tc-changes the repo copy replaces.
src="$tmp/source"
mkdir -p "$src/mods/tc-changes" "$src/mods/agents" "$src/layouts" "$src/themes"
printf 'old\n' > "$src/mods/tc-changes/main.js"
printf '{}\n' > "$src/mods/agents/mod.json"
printf 'typings\n' > "$src/mods/agents/gpui-kit.d.ts"
# As the installer links badge.mjs. Git Bash makes a copy instead.
printf 'linked\n' > "$tmp/linked.mjs" && ln -s "$tmp/linked.mjs" "$src/mods/agents/linked.mjs"
printf '{ "id": "root", "children": [{ "id": "sidebar" }], "link_handlers": ["tc-docs"] }\n' > "$src/layouts/tc.json"
printf '{ "font_size": 14 }\n' > "$src/settings.json"
printf '{ "global": { "f2": "tab.rename" }, "terminal": { "ctrl-shift-c": "terminal.copy", "ctrl-insert": { "command": "terminal.copy" }, "ctrl-shift-v": "terminal.paste" } }\n' > "$src/keys.json"
printf '{\r\n  "layout": "tc",\r\n  "frame.welcomed": "finished",\r\n  "tc.home.work": { "reviews": [{ "title": "a real pull request" }] },\r\n  "tc.docs.list": [{ "title": "a real doc" }],\r\n  "tc.docs.needs": [{ "title": "a real ask" }],\r\n  "tc.docs.reads": [{ "title": "a real read" }],\r\n  "tc.projects": { "names": { "a real session": "api" } },\r\n  "tc.side.tab-agents": [{ "name": "a real tab" }],\r\n  "tc.tabs.asks": { "t1": "a real question" },\r\n  "comments::C:/work/api": [{ "text": "a draft" }],\r\n  "tc.side.stopped": [{ "name": "a real name", "says": "a real question" }],\r\n  "tc.of-next-month": "a real list",\r\n  "tc.docs.font": { "font": "allo" },\r\n  "tc.wrapLines": false,\r\n' > "$src/shared.json"
printf '  "tc.docs.comments": { "A": { "list": [], "drafts": [{ "text": "a docs draft" }] } },\r\n  "tc.docs.answers": { "A": { "from": null, "said": { "20": { "pick": "a", "sent": 5 }, "21": { "note": "an unsent note" }, "22": { "pick": "b", "note": "an unsent change", "sent": null, "was": { "pick": "a", "sent": 4 } }, "23": "odd", "24": { "note": "an unsent copied note", "sent": 6, "copied": true }, "25": { "note": "an unsent edit", "sent": null, "was": { "note": "an unsent copied one", "sent": 6, "copied": true } } } }, "B": { "held": true, "sending": 5, "sendId": "side-a", "goes": { "20": 5 }, "next": { "at": 5 }, "went": { "20": {} }, "words": "an unsent half", "lost": {} }, "C": "odd", "D": { "said": [1] } },\r\n  "tc.side.answers": { "open": ["7"], "said": { "7": { "pick": "b", "note": "an unsent board note" } }, "links": {}, "wrote": [{ "note": "an unsent line" }], "lost": [{ "to": "a real session" }], "out": { "hq": { "to": "a real one" } }, "sending": { "hq": 5 }, "lines": [{ "key": "7|a real asker" }] }\r\n}\r\n' >> "$src/shared.json"
printf '{ "spaces": ["the person'"'"'s"] }\n' > "$src/view.json"

# The repo's mod folder and the shared files the installer puts beside it.
repo="$tmp/repo/herdr-app"
mkdir -p "$repo/mods/tc-changes" "$repo/shared"
printf '{ "name": "tc-changes" }\n' > "$repo/mods/tc-changes/mod.json"
printf 'import { fade } from "./shared/fade.js"; // new\n' > "$repo/mods/tc-changes/main.js"
printf 'test\n' > "$repo/mods/tc-changes/panel.test.mjs"
printf 'export {};\n' > "$repo/shared/fade.js"
printf 'export {};\n' > "$repo/shared/unused.js"
printf 'import { wait } from "../agents/wait.mjs";\n' > "$repo/mods/tc-changes/look.mjs"
mkdir -p "$repo/mods/agents" && printf 'export const wait = 1;\n' > "$repo/mods/agents/wait.mjs"

# The stub's window is open while $tmp/open exists, which it makes once all the rest is written; status prints $tmp/status.json.
stub="$tmp/herdr-app"
cat > "$stub" <<EOF
#!/bin/bash
case "\${1:-}" in
  --version) echo 'Herdr 0.1.20' ;;
  "") printf '%s\n' "\$HERDR_APP_HOME" >> "$tmp/opened"
      printf '%s|%s\n' "\${HC_SESSION:-}" "\${HC_TERMINAL_SOCKET:-}" > "$tmp/app-core"
      printf '%s|%s\n' "\${GH_CONFIG_DIR##*/}" "\${GH_TOKEN:-}" > "$tmp/app-github"
      # As the try-safe mod does once it has made its swap.
      [ -f "$tmp/no-swap" ] || : > "\$HERDR_APP_HOME/try-safe/ready"
      : > "$tmp/open"
      # Like the real app on macOS, keep running after the window closes, until it's stopped. A suite that was stopped can't, so it ends in five minutes.
      while [ -f "$tmp/linger" ] && [ "\$SECONDS" -lt 300 ]; do sleep 0.1; done ;;
  status) [ -f "$tmp/open" ] || exit 2; cat "$tmp/status.json" ;;
  do) [ "\$2" = window.close ] && rm -f "$tmp/open" ;;
  check) echo check >> "$tmp/checks"; if grep -q broken "\$2/main.js"; then echo "main.js:1: SyntaxError: unexpected token"; exit 1; fi ;;
esac
EOF
chmod +x "$stub"
printf '{ "layout": "tc", "errors": [] }\n' > "$tmp/status.json"
: > "$tmp/opened"

# The stub hc keeps one file per live terminal in $tmp/cores/<session>, holding the
# command that started it, and a core's id in its state folder as a real one does. It logs
# every call with the session and the address variables it was given.
hc_stub="$tmp/hc"
mkdir -p "$tmp/cores"
cat > "$hc_stub" <<EOF
#!/bin/bash
printf '%s|%s|%s\n' "\${HC_SESSION:-}" "\${HC_SOCKET:-}\${HC_TERMINAL_SOCKET:-}\${HC_TERMINAL_ID:-}" "\$*" >> "$tmp/hc.log"
core="$tmp/cores/\${HC_SESSION:-person}"
state="\${XDG_STATE_HOME:-$tmp/state}/herdr-core/\${HC_SESSION:-default}"
# Told to look for its config somewhere else, it finds no socket there.
[ ! -f "$tmp/socket-in-config" ] || [ -n "\${XDG_CONFIG_HOME:-}" ] || core="$tmp/cores/person"
case "\$1" in
  run) if [ ! -d "\$core" ] && { [ -f "$tmp/half-up" ] || [ ! -f "$tmp/hc-broken" ]; }; then
         mkdir -p "\$core" "\$state"; printf '{ "id": "%s" }\r\n' "\${core##*/}" > "\$state/core.json"
       fi
       [ ! -f "$tmp/hc-broken" ] || { echo "no core here"; exit 1; }
       new=t1; while [ -e "\$core/\$new" ]; do new=\${new}1; done
       printf '%s\n' "\$*" > "\$core/\$new"; printf '{"address":"%s"}\r\n' "\$new"
       [ ! -f "$tmp/then-socket" ] || mv "$tmp/then-socket" "$tmp/socket-in-config"
       [ ! -f "$tmp/then-silent" ] || mv "$tmp/then-silent" "$tmp/answers" ;;
  ls) printf '{"terminals":['; sep=; for t in "\$core"/*; do [ -e "\$t" ] || continue
         [ "\$2" != --label ] || grep -qF -- "--label \$3" "\$t" || continue; printf '%s{"address":"%s"}' "\$sep" "\${t##*/}"; sep=,; done; printf ']}\r\n' ;;
  kill) rm "\$core/\$2"; [ ! -f "$tmp/kill-then-socket" ] || mv "$tmp/kill-then-socket" "$tmp/socket-in-config" ;;
  # Each core's id is its folder's name, as a real core's id is its own. A name with
  # no core gets the words of hc 0.1.23 on Windows. \$tmp/answers says how many looks
  # still get an answer, or with a minus how many go without one first.
  server) if [ "\$2" = stop ]; then [ ! -f "$tmp/no-stop" ] || exit 5; rmdir "\$core"; exit; fi
          left=; [ ! -f "$tmp/answers" ] || read -r left < "$tmp/answers"
          case "\$left" in
            0) echo '{"error":{"kind":"unavailable","message":"the core did not answer"}}' >&2; exit 5 ;;
            -1) rm "$tmp/answers"; exit 5 ;;
            -*) echo "\$((left + 1))" > "$tmp/answers"; exit 5 ;;
            ?*) echo "\$((left - 1))" > "$tmp/answers" ;;
          esac
          # On a Mac and on Linux the question itself starts a core that isn't there.
          [ ! -f "$tmp/asking-starts" ] || [ -d "\$core" ] || { mkdir -p "\$core" "\$state"; printf '{ "id": "%s" }\n' "\${core##*/}" > "\$state/core.json"; }
          [ -d "\$core" ] || { echo '{"error":{"hint":"open Herdr","kind":"unavailable","message":"the Windows core is not reachable: The system cannot find the file specified. (os error 2)"}}' >&2; exit 5; }
          # \$tmp/looks-then-socket: how many more answers come before a socket is set.
          if [ -f "$tmp/looks-then-socket" ]; then
            read -r left < "$tmp/looks-then-socket"
            if [ "\$left" = 1 ]; then rm "$tmp/looks-then-socket"; touch "$tmp/socket-in-config"; else echo "\$((left - 1))" > "$tmp/looks-then-socket"; fi
          fi
          live=0; for t in "\$core"/*; do [ ! -e "\$t" ] || live=\$((live + 1)); done
          printf '{"core":{"id":"%s"},"live":%s,"finished":0}\r\n' "\${core##*/}" "\$live" ;;
esac
EOF
chmod +x "$hc_stub"
# The shell runs inside a terminal of the person's core, as an agent's does.
unset XDG_CONFIG_HOME GH_CONFIG_DIR
export GH_TOKEN=FAKE-TOKEN
export HC_TERMINAL_SOCKET=person.sock HC_TERMINAL_ID=t9 HC_SOCKET=person.sock
# down deletes the private core's state folder, so that is a fake one too.
if command -v cygpath >/dev/null 2>&1; then
  export LOCALAPPDATA="$(cygpath -w "$tmp/state")"
else
  unset LOCALAPPDATA
  export XDG_STATE_HOME="$tmp/state"
fi
mkdir -p "$tmp/cores/person" "$tmp/state/herdr-core/default"
touch "$tmp/cores/person/t9"

export TRY_LINE="$tmp/line"
# up is done before the window it started is there, and what's looked at right after it is written by then.
try() {
  local code end
  # The shell stand-in runs directly unless the case supplies a bundle and its launcher.
  TRY_SHOW="${TRY_SHOW:-1}" HERDR_APP="$stub" TRY_HC="$hc_stub" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" "$@"
  code=$?
  if [ "$1 $code" = "up 0" ]; then
    end=$((SECONDS + 60))
    until [ -f "$tmp/open" ] || [ "$SECONDS" -ge "$end" ]; do sleep 0.05; done
  fi
  return "$code"
}

dir="$tmp/try"
home="$dir/home"
