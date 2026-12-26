#!/usr/bin/env bash
# Type checks the code of Herdr's pages (herdr-app/tsconfig.json says which files). It must stay portable to Git Bash on Windows
# and bash 3.2 on macOS.
#   .github/type-check.sh          every error, or a line that says there's none
#   .github/type-check.sh types    only gets Herdr's types, for an editor
# What Herdr offers a page comes from Herdr itself, each time: the app writes its types beside a mod it checks. So they're always those of
# the version that's installed. With none, as on GitHub, it's the release the app updates itself to, once its checksum fits.
# A release that's newer than the panels are made for can bring errors of its own, which are no push's fault. So where the newest one finds
# some, the one they're made for decides: with none there it only warns. An installed Herdr is never let off, so whoever pushes next from
# a computer that has the update meets them, and they don't stay.
# It ends with 75 when Herdr's types couldn't be had, which says nothing of the code.
here=$(cd "$(dirname "$0")" && pwd) && cd "$(git rev-parse --show-toplevel)" || exit 1
to=herdr-app/types/gpui-kit.d.ts
app=${HERDR_APP:-herdr-app}
releases=${HERDR_RELEASES:-https://releases.herdr.dev/app/latest.json}
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT

fetch() { curl -fsSL --connect-timeout 10 --max-time 60 --retry 2 "$@"; }
# download <release>: what it has for this Linux, by its address and its checksum.
download() {
  rm -rf "$tmp/app" && [ "$(uname -s)" = Linux ] && fetch "$1" -o "$tmp/release.json" || return
  read -r url sum <<<"$(bash "$here/../bin/run-js" -p 'const its = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).targets["linux-" + process.argv[2]]; its.url + " " + its.sha256' "$tmp/release.json" "$(uname -m)")"
  [ -n "$sum" ] && fetch "$url" -o "$tmp/app.tar.gz" || return
  [ "$(bash "$here/../bin/run-js" -p 'require("crypto").createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex")' "$tmp/app.tar.gz")" = "$sum" ] ||
    { echo "type-check: $url isn't what the release says it is" >&2; return 1; }
  mkdir "$tmp/app" && tar -xzf "$tmp/app.tar.gz" -C "$tmp/app" && app=$(find "$tmp/app" -type f -name herdr-app) && [ -x "$app" ]
}
# In a home of its own and with a mod that does nothing, so nothing of yours is read. The check of that mod fails, after the types are there.
write_types() {
  rm -rf "$tmp/home" "$tmp/mod" && mkdir "$tmp/home" "$tmp/mod" && echo 'export default class {}' >"$tmp/mod/main.js" || return
  HERDR_APP_HOME=$tmp/home "$app" check "$tmp/mod" >"$tmp/said" 2>&1
  [ -s "$tmp/mod/gpui-kit.d.ts" ] || { cat "$tmp/said"; return 1; }
  mkdir -p "${to%/*}" && mv "$tmp/mod/gpui-kit.d.ts" "$to.$$" && mv "$to.$$" "$to" # Whole at once, for another check that reads it.
}

none() { echo "type-check: couldn't get Herdr's types, so nothing was checked: install Herdr, or look at whether releases.herdr.dev answers" >&2; exit 75; }
check() { bash "$here/bun.sh" check -p herdr-app/tsconfig.json --no-pretty --all >"$tmp/$1" 2>&1; }
version() { "$app" --version | tr -d '\r'; }
# The newest Herdr that a panel was made for or brought up to (docs/resync.md).
made_for() {
  bash "$here/../bin/run-js" -p 'const its = fs.readdirSync("herdr-app/mods").flatMap((mod) => { try { return JSON.parse(fs.readFileSync(`herdr-app/mods/${mod}/mod.json`, "utf8")).cloned_from?.version ?? []; } catch { return []; } });
    its.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1) ?? ""' 2>/dev/null
}

# The types of the version the panels are made for.
older() { local for; for=$(made_for) && [ -n "$for" ] && download "${releases%/*}/$for/manifest.json" && write_types; }

fetched=
command -v "$app" >/dev/null || { download "$releases" && fetched=1; } || none
write_types || { [ -n "$fetched" ] && older; } || none
[ "$1" != types ] || exit 0
if check found; then
  cat "$tmp/found"
  echo "No type errors, against the types of $(version)."
  exit
fi
newest=$(version) for=$(made_for)
if [ -n "$fetched" ] && [ -n "$for" ] && [ "${newest##* }" != "$for" ]; then
  # With no answer about that one nobody can say whose they are, which is no word against the code either.
  older || { cat "$tmp/found"; none; }
  if check found-before; then
    cat "$tmp/found"
    echo "::warning::type-check: the errors above are new with $newest. The panels are made for $for and have none with it, so this passes: fix them where that Herdr is installed."
    exit
  fi
  mv "$tmp/found-before" "$tmp/found"
fi
cat "$tmp/found"
exit 1
