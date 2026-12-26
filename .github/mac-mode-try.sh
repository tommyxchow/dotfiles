#!/usr/bin/env bash
# Tries Mac mode for real between two of GitHub's computers, which .github/workflows/mac-mode.yml starts by hand.
#   mac-mode-try.sh mac [minutes]   sets the Mac's half up, presses the button, and once the PC is done turns it off by its menu.
#                                   Then it opens it again for each part and kills that one, and looks for what's still open.
#   mac-mode-try.sh pc [minutes]    sets the PC's half up, gets in, starts a program, takes pictures of the simulator, and
#                                   waits to be let go. With minutes it first stays that long and counts how often it lost the Mac.
# They find each other in $MEETING, a git address both can push to. Never run it on a computer someone uses.
set -u
[ -n "${GITHUB_ACTIONS:-}" ] || { echo "mac-mode-try.sh: this runs on GitHub's computers only" >&2; exit 2; }
role=$1 minutes=${2:-0}
repo="$(cd "$(dirname "$0")/.." && pwd)"
home="$HOME/.local/state/mac-mode"
export PATH="$HOME/.local/bin:$PATH" HERDR_TELEMETRY=0
mm() { node "$repo/mac-mode/mac-mode.mjs" "$@"; }
bad=0
ok() { printf 'ok    %s\n' "$1"; }
no() { printf '::error::%s\n' "$1"; bad=1; }
check() { local what=$1; shift; if "$@"; then ok "$what"; else no "not so: $what"; fi; }
group() { printf '::group::%s\n' "$1"; }
end() { echo '::endgroup::'; }
# until_ <seconds> <command...>
until_() { local last=$((SECONDS + $1)); shift; until "$@"; do [ "$SECONDS" -lt "$last" ] || return 1; sleep 1; done; }
note() { git ls-remote "$MEETING" "refs/mac-mode/$1" | grep -q .; }
# A picture as text, since a session that reads this log can't always fetch the run's files.
picture() { printf 'PICTURE %s ' "$1"; base64 < "$2" | tr -d '\r\n'; echo; }

if [ "$role" = pc ]; then
  group "Set up the PC"
  export HC_SESSION=mac-mode-try
  printf '%s\ny\nn\ny\ny\n' "$MEETING" | mm setup || no "setup failed"
  end
  group "Wait for the Mac"
  until_ 5400 note open && ok "the Mac opened" || no "the Mac never opened"
  end
  group "Get in"
  (echo y; sleep 20000) | mm > mm.log 2>&1 &
  until_ 400 grep -q 'simulator is at\|be shown\|Mac mode is off\|answer' mm.log; cat mm.log
  check "Herdr has the Mac" grep -q 'In Herdr it' mm.log
  # Nothing here waits for ever, and each says when it began.
  hc() { date -u "+%T hc $1 $2" >&2; timeout -k 5 120 hc "$@" < /dev/null; }
  hc machine ls
  check "a command runs on the Mac through Herdr" grep -q Darwin <(hc exec --on mac uname -a)
  hc run --bg --on mac --name job sleep 3000
  check "a program started there from here runs" grep -q job <(hc ls --table)
  conf="$home/ssh_config"
  ssh_="ssh"; [ "${OS:-}" != Windows_NT ] || ssh_=/c/Windows/System32/OpenSSH/ssh.exe
  mac() { date -u +%T >&2; timeout -k 5 60 "$ssh_" -n -F "$conf" mac-mode "$@"; }
  check "the Mac's desktop is what it's in" grep -q Aqua <(mac launchctl managername)
  check "it reaches the keychain" grep -q FAKE-value <(mac security find-generic-password -s mac-mode-try -w)
  "${ssh_}" -V
  ssh-keygen -q -t ed25519 -N '' -f other
  sed "s|IdentityFile .*|IdentityFile \"$(pwd -W 2>/dev/null || pwd)/other\"|" "$conf" > other_config
  timeout -k 5 60 "$ssh_" -n -F other_config mac-mode echo in > other.log 2>&1; cat other.log
  check "another key is turned away" grep -q 'Permission denied (publickey)' other.log
  end
  group "The simulator"
  url=$(sed -n 's/.*simulator is at //p' mm.log | tail -1 | tr -d '\r')
  echo "at ${url%%token=*}…"
  mkdir -p shots && (cd shots && npm init -y >/dev/null && npm install --no-fund --no-audit --silent playwright-core@1.57.0)
  cat > shots/shot.cjs <<'JS'
const { chromium } = require("playwright-core");
const [url, ...steps] = process.argv.slice(2);
const { execFileSync } = require("node:child_process");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 760, height: 900 } });
  await page.goto(url, { waitUntil: "commit", timeout: 90000 });
  await page.getByText("live", { exact: true }).waitFor({ timeout: 90000 });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: "awake.jpg", type: "jpeg", quality: 45 });
  const mac = (line) => { try { return execFileSync(steps[0], ["-n", "-F", steps[1], "mac-mode", line], { encoding: "utf8", timeout: 60000 }); } catch (error) { return String(error.stderr); } };
  // The nearest thing here to a shut lid: the Mac runs on with its screen off.
  console.log(mac("pmset displaysleepnow; sleep 4; xcrun simctl openurl booted https://example.com; sleep 12; pmset -g log | grep -i 'display is turned' | tail -2"));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: "display-off.jpg", type: "jpeg", quality: 45 });
  await browser.close();
})();
JS
  (cd shots && timeout -k 5 330 node shot.cjs "$url" "$ssh_" "$conf") && { picture simulator-awake shots/awake.jpg; picture simulator-display-off shots/display-off.jpg; } || no "no picture of the simulator"
  end
  if [ "$minutes" -gt 0 ]; then
    group "Stay for $minutes minutes"
    lost=0 last=$((SECONDS + minutes * 60)) said=$SECONDS
    while [ "$SECONDS" -lt "$last" ]; do
      mac true 2>/dev/null || { lost=$((lost + 1)); echo "$(date -u +%T) lost it"; }
      [ "$SECONDS" -lt "$((said + 600))" ] || { said=$SECONDS; echo "$(date -u +%T) still in, lost $lost times"; }
      sleep 30
    done
    cat mm.log
    echo "RESULT after $minutes minutes: $lost of $((minutes * 2)) looks failed, and the standing connection ended $(grep -c 'connection ended' mm.log) times"
    end
  fi
  group "Let go"
  address=$(sed -n 's/ *HostName //p' "$conf" | tr -d '\r')
  mac touch mac-mode-pc-done
  until_ 300 grep -q 'Mac mode is off' mm.log && ok "it says the Mac is off" || no "it never said the Mac is off"
  cat mm.log
  check "Herdr no longer has the Mac" [ -z "$(hc machine ls --json | grep '"name":"mac"')" ]
  check "nobody answers at the address" [ -z "$(timeout -k 5 30 cloudflared access ssh --hostname "$address" < /dev/null 2>/dev/null | head -c 4)" ]
  mm status
  mm; [ $? = 3 ] && ok "asked again, it says so and stops" || no "it didn't stop"
  end
  exit "$bad"
fi

app="$HOME/Applications/Mac Mode.app"
ui() { osascript -e "tell application \"System Events\" to tell process \"Mac Mode\" to $1" 2>&1; }
shot() { screencapture -x "$1.png" && sips -s format jpeg -s formatOptions 55 --resampleWidth "${2:-1100}" "$1.png" --out "$1.jpg" >/dev/null && picture "$1" "$1.jpg"; }
# Opened since the last press: one that was killed has "opened" as its last word too.
is_open() { tail -n "+$((lines + 1))" "$home/log.txt" 2>/dev/null | grep -q opened; }
press() {
  lines=$(cat "$home/log.txt" 2>/dev/null | wc -l)
  open "$app"
  # The first time, and after it ended without being told to, it asks.
  # A click that comes before the box is ready does nothing, so it goes on until there's no such button.
  local clicked=
  for _ in $(seq 40); do
    is_open && break
    if ui 'click button "Turn On" of window 1' | grep -q '^button Turn On'; then clicked=1; elif [ -n "$clicked" ]; then break; fi
    sleep 0.5
  done
  until_ 150 is_open
}
# What's left of it, but this script and what it calls.
left() { ps -A -o pid=,command= | grep -E "cloudflared|caffeinate|mac-mode.mjs|sshd|serve-sim|Mac Mode" | grep -v -E "grep|mac-mode-try|/usr/libexec|sshd-keygen"; }
gone() { [ -z "$(left)" ]; }
answers() { [ "$(perl -e "alarm 25; exec @ARGV" cloudflared access ssh --hostname "$1" < /dev/null 2>/dev/null | head -c 4)" = SSH- ]; }
address() { git -c core.hooksPath=/dev/null fetch -q "$MEETING" +refs/mac-mode/open:refs/mac-mode/open && git show refs/mac-mode/open:note.json; }

group "Set up the Mac"
sw_vers
curl -fsSL --retry 3 https://releases.herdr.dev/app/install.sh -o install-herdr.sh && sh install-herdr.sh || no "Herdr didn't install"
until_ 600 note pc || no "the PC never left its key"
printf '%s\ny\ny\ny\ny\ny\ny\n' "$MEETING" | mm setup || no "setup failed"
ls -la "$home" "$app/Contents" "$app/Contents/Resources"
codesign -dv "$app" 2>&1 | head -5
security add-generic-password -a me -s mac-mode-try -w FAKE-value
end
check "nothing is open after setup" gone

group "Press the button"
open "$app"; sleep 4; shot asks
press && ok "it's open" || { no "it didn't open"; cat "$home/log.txt"; left; }
pmset -g assertions | grep caffeinate
lsof -nP -iTCP -sTCP:LISTEN | grep -v -E 'rapportd|ControlCe'
sudo launchctl print system/com.openssh.sshd | grep state
sleep 2; ui 'click menu bar item 1 of menu bar 1'; sleep 1; shot menu; ui 'key code 53'
end

group "Wait for the PC to be done"
until_ $((minutes * 60 + 1500)) [ -f "$HOME/mac-mode-pc-done" ] && ok "the PC is done" || no "the PC never got done"
end
group "Turn it off"
was=$(address | sed -n 's/.*"address": "\(.*\)".*/\1/p')
ui 'click menu bar item 1 of menu bar 1'; ui 'click menu item "Turn Off" of menu 1 of menu bar item 1 of menu bar 1'
until_ 60 gone && ok "nothing is left" || { no "something is left"; left; mm off; }
answers "$was" && no "it still answers" || ok "nobody answers at its address"
address; cat "$home/log.txt"; ls "$home"
check "it closed by itself, with its key gone" [ ! -e "$home/authorized_keys" ]
check "its note says so" grep -q '"closed"' <(address)
xcrun simctl list devices booted | grep Booted
end

pid_of() {
  case "$1" in
    "the button") pgrep -f 'MacOS/Mac Mode' ;;
    "the program that holds it open") pgrep -f 'mac-mode.mjs hold' ;;
    "the tunnel") pgrep -x cloudflared ;;
    "the shell beside the tunnel") pgrep -f 'exec 3<&0.*cloudflared' | head -1 ;;
    "what keeps it awake") pgrep -x caffeinate ;;
    "both the button and the program") pgrep -f 'MacOS/Mac Mode|mac-mode.mjs hold' ;;
  esac
}
for part in "the button" "the program that holds it open" "the tunnel" "the shell beside the tunnel" "what keeps it awake" "both the button and the program"; do
  group "Kill $part"
  gone || mm off
  press || { no "it didn't open again"; tail -3 "$home/log.txt"; left; end; continue; }
  was=$(address | sed -n 's/.*"address": "\(.*\)".*/\1/p')
  until_ 60 answers "$was" && ok "it answers at $was" || no "it doesn't answer before the kill"
  kill -9 $(pid_of "$part")
  sleep 5
  [ "$part" != "the tunnel" ] || shot says-why
  # Its last words are in a box that waits for OK, which opens nothing.
  ui 'click button "OK" of window 1' >/dev/null
  until_ 30 gone && ok "nothing is left" || { no "something is left"; left; }
  answers "$was" && no "it still answers" || ok "nobody answers at its address"
  tail -n 1 "$home/log.txt"
  end
done
group "Turn it off while its box is open"
# The last one was killed, so it asks before it opens.
gone || mm off
open "$app"
until_ 20 ui 'get name of button "Turn On" of window 1' >/dev/null; shot asks-again
mm off
until_ 20 gone && ok "the box went away with it" || { no "something is left"; left; }
end
group "Take it away"
echo y | mm uninstall
check "the app is gone" [ ! -e "$app" ]
check "its folder is gone" [ ! -e "$home" ]
check "its notes are gone" [ -z "$(git ls-remote "$MEETING" 'refs/mac-mode/open' 'refs/mac-mode/mac')" ]
end
exit "$bad"
