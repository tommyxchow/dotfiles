#!/usr/bin/env bash
# Run from a checkout: bash install-upgrade.test.sh [old commit]
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
set -eo pipefail
cd "$(dirname "$0")"
here="$PWD"
# In a shallow checkout Git shows the oldest tree as an addition. In a full
# one start when the installer first had Herdr mods to carry forward.
old="${1:-$(git log --reverse --format=%H -- herdr-app/mods | sed -n '1p')}"
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  echo "Shallow checkout: the upgrade test can only cover versions in the available history."
fi
git log -1 --format='Upgrading from %h (%cs)' "$old"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/dotfiles"
home="$tmp/home"
unset XDG_CONFIG_HOME XDG_DATA_HOME HC_TERMINAL_ID CLAUDE_CODE_REMOTE GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig"
NODE_BIN="$(type -P node)"
JQ_BIN="$(type -P jq)"
BUN_BIN="$(type -P bun || true)"
export NODE_BIN JQ_BIN BUN_BIN
git_folder="$(dirname "$(type -P git)")"
PATH=/usr/bin:/bin:/mingw64/bin
command -v git >/dev/null || PATH="$PATH:$git_folder" # Git for Windows has it in another folder in some versions, as on GitHub's.
. "$here/install-test-home.sh"

# Only file transforms run. In particular, never let the engine refresh,
# read-ahead or history helpers talk to an app, even through a native exe.
cat > "$tmp/stubs/node" <<'STUB'
#!/bin/bash
case "$1" in
  -e|*/make-layout.mjs|*/set-keys.mjs|*/check-themes.mjs|*/bearded.mjs|*/custom.mjs) exec "$NODE_BIN" "$@" ;;
esac
STUB
printf '#!/bin/bash\nexec "$JQ_BIN" "$@"\n' > "$tmp/stubs/jq"
printf '#!/bin/bash\nif [ "$1" = --version ]; then echo "herdr-app 0.1.99"; fi\n' > "$tmp/stubs/herdr-app"
printf '#!/bin/bash\necho null\n' > "$tmp/stubs/npm"
printf '#!/bin/bash\nexit 1\n' > "$tmp/stubs/reg"
chmod +x "$tmp/stubs"/*

# Keep the same checkout path across the pull. The installer uses Git's
# deletion history to distinguish retired mod files from a user's own files.
checkout() {
  mkdir "$tmp/tree"
  # Skip hundreds of icon copies, keeping every icon the update drops.
  git -c core.autocrlf=false archive "$1" -- . ':!fonts' ':!.github' ':!*.svg' ':!*.test.*' | tar -xf - -C "$tmp/tree"
  if [ "$1" != HEAD ]; then
    git diff --no-renames --diff-filter=D --name-only "$1" HEAD -- 'herdr-app/mods/*.svg' |
      while IFS= read -r icon; do git show "$1:$icon" > "$tmp/tree/$icon"; done
  else
    cp "$here"/install*.sh "$tmp/tree/"
    cp "$here/herdr-app/install-mods.sh" "$tmp/tree/herdr-app/"
  fi
  if [ -d "$repo" ]; then
    mv "$repo/.git" "$tmp/tree/"
    rm -rf "$repo"
  else
    git init -q "$tmp/tree"
  fi
  mv "$tmp/tree" "$repo"
  mkdir -p "$repo/fonts" "$repo/.github"
  # The layout lists font folders. Leave them empty so no font is registered.
  git ls-tree -d --name-only HEAD:fonts | while IFS= read -r family; do
    mkdir "$repo/fonts/$family"
    : > "$repo/fonts/$family/empty"
  done
  # Use only a local Bun, without the repo wrapper's download.
  printf 'exec "$BUN_BIN" "$@"\n' > "$repo/.github/bun.sh"
  git -C "$repo" add -f -- herdr-app fonts
  git -C "$repo" -c core.hooksPath=/dev/null -c user.name=test -c user.email=test@example.test commit -qm snapshot --allow-empty
}

run() {
  echo "$1 ($SECONDS s)"
  if ! install "$tmp/plain.gitconfig" > "$tmp/$1.log" || [ "$(tail -1 "$tmp/$1.log")" != Done. ]; then
    tail -15 "$tmp/$1.log"
    exit 1
  fi
  sed -n 's/^ *WARN  */WARN /p' "$tmp/$1.log" | sort > "$tmp/$1.warn"
}

seed() {
  mkdir -p "$home/AppData/Roaming" "$home/AppData/Local" "$home/herdr-app/layouts"
  echo '{"theme":"dark"}' > "$home/.claude.json"
  # Retired panels stay until their replacements have a working layout.
  cat > "$home/herdr-app/layouts/main.json" <<'JSON'
{"id":"main","children":[
  {"id":"sidebar-top","content":{"mod":"sheet-side","props":{"part":"top"}}},
  {"id":"sidebar-lists"},
  {"id":"sidebar-footer","content":{"mod":"sheet-side","props":{"part":"foot"}}},
  {"id":"tabs","size":{"px":40},"content":{"mod":"sheet-tabs"}},
  {"content":{"mod":"sheet-pane"}},{"content":{"mod":"files"}},{"content":{"mod":"changes"}}
]}
JSON
}

mods() {
  (cd "$home/herdr-app/mods" && find . ! -type d | sort)
}

snapshot() {
  "$NODE_BIN" - "$home" "$repo" <<'JS'
const fs = require("node:fs");
const [home, repo] = process.argv.slice(2);
// The Bearded themes come from GitHub without VS Code, and one that didn't arrive is made by the next install (bearded.mjs).
const themes = `${home}/herdr-app/themes`, note = `${themes}/bearded.made`;
const fetched = new Set([note]);
if (fs.existsSync(note)) for (const name of Object.keys(JSON.parse(fs.readFileSync(note)))) fetched.add(`${themes}/${name}.json`);
function walk(path) {
  if (fetched.has(path)) return;
  const stat = fs.lstatSync(path);
  if (stat.isSymbolicLink()) {
    console.log(path, fs.realpathSync(path));
  } else if (stat.isDirectory()) {
    console.log(path);
    for (const name of fs.readdirSync(path).sort()) walk(`${path}/${name}`);
  } else {
    console.log(path, require("node:crypto").createHash("sha256").update(fs.readFileSync(path)).digest("hex"));
  }
}
walk(home);
walk(`${repo}/.git/hooks`);
walk(`${repo}/AGENTS.md`);
const settings = JSON.parse(fs.readFileSync(`${home}/.claude/settings.json`, "utf8"));
const commands = JSON.stringify([settings.hooks, settings.statusLine]);
for (const [,file] of commands.matchAll(/(?:\$HOME|~)\/(\.(?:claude|local)\/[\w./-]+)/g)) {
  fs.statSync(`${home}/${file}`);
}
if (JSON.parse(fs.readFileSync(`${home}/.claude.json`)).theme !== "dark") throw Error("lost personal theme");
JS
}

checkout "$old"
seed
run old
test -n "$(mods)"
mv "$home" "$tmp/saved"
mkdir -p "$repo/.git/hooks" # Git makes none where its templates aren't installed, as on GitHub's Linux.
mv "$repo/.git/hooks" "$tmp/old-hooks"
checkout HEAD
mkdir -p "$repo/.git/hooks"
seed
run fresh
test -s "$home/herdr-app/layouts/tc.json" || { grep -B15 'WARN  herdr-app tc layout' "$tmp/fresh.log"; exit 1; }
mods > "$tmp/fresh.mods"
test -s "$tmp/fresh.mods"
rm -rf "$home" "$repo/.git/hooks"
mv "$tmp/old-hooks" "$repo/.git/hooks"
mv "$tmp/saved" "$home"
for step in upgrade repeat; do
  run "$step"
  comm -13 "$tmp/fresh.warn" "$tmp/$step.warn" > "$tmp/extra"
  if [ -s "$tmp/extra" ]; then cat "$tmp/extra"; exit 1; fi
  mods > "$tmp/$step.mods"
  diff -u "$tmp/fresh.mods" "$tmp/$step.mods"
  snapshot > "$tmp/$step.state"
done
diff -u "$tmp/upgrade.state" "$tmp/repeat.state"
echo "Upgrade and repeat passed ($SECONDS s)"
