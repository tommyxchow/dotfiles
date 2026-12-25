#!/usr/bin/env bash
# Type checks the code of Herdr's pages (herdr-app/tsconfig.json says which files). It must stay portable to Git Bash on Windows
# and bash 3.2 on macOS.
#   .github/type-check.sh          every error, or a line that says there's none
#   .github/type-check.sh types    only gets Herdr's types, for an editor
# What Herdr offers a page comes from Herdr itself, each time: the app writes its types beside a mod it checks. So they're always those of
# the version that's installed. With none, as on GitHub, it's the release the app updates itself to, once its checksum fits.
# It ends with 75 when Herdr's types couldn't be had, which says nothing of the code.
here=$(cd "$(dirname "$0")" && pwd) && cd "$(git rev-parse --show-toplevel)" || exit 1
to=herdr-app/types/gpui-kit.d.ts
app=${HERDR_APP:-herdr-app}
releases=${HERDR_RELEASES:-https://releases.herdr.dev/app/latest.json}
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT

fetch() { curl -fsSL --connect-timeout 10 --max-time 60 --retry 2 "$@"; }
# What the release has for this Linux: its address and its checksum.
download() {
  [ "$(uname -s)" = Linux ] && fetch "$releases" -o "$tmp/latest.json" || return
  read -r url sum <<<"$(node -p 'const its = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).targets["linux-" + process.argv[2]]; its.url + " " + its.sha256' "$tmp/latest.json" "$(uname -m)")"
  [ -n "$sum" ] && fetch "$url" -o "$tmp/app.tar.gz" || return
  [ "$(node -p 'crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex")' "$tmp/app.tar.gz")" = "$sum" ] ||
    { echo "type-check: $url isn't what the release says it is" >&2; return 1; }
  mkdir "$tmp/app" && tar -xzf "$tmp/app.tar.gz" -C "$tmp/app" && app=$(find "$tmp/app" -type f -name herdr-app) && [ -x "$app" ]
}
# In a home of its own and with a mod that does nothing, so nothing of yours is read. The check of that mod fails, after the types are there.
write_types() {
  mkdir "$tmp/home" "$tmp/mod" && echo 'export default class {}' >"$tmp/mod/main.js" || return
  HERDR_APP_HOME=$tmp/home "$app" check "$tmp/mod" >"$tmp/said" 2>&1
  [ -s "$tmp/mod/gpui-kit.d.ts" ] || { cat "$tmp/said"; return 1; }
  mkdir -p "${to%/*}" && mv "$tmp/mod/gpui-kit.d.ts" "$to.$$" && mv "$to.$$" "$to" # Whole at once, for another check that reads it.
}

{ command -v "$app" >/dev/null || download; } && write_types ||
  { echo "type-check: couldn't get Herdr's types, so nothing was checked: install Herdr, or look at whether releases.herdr.dev answers" >&2; exit 75; }
[ "$1" != types ] || exit 0
bash "$here/bun.sh" check -p herdr-app/tsconfig.json --no-pretty --all >"$tmp/found" 2>&1
end=$?
cat "$tmp/found"
[ "$end" = 0 ] || exit "$end"
echo "No type errors, against the types of $("$app" --version | tr -d '\r')."
