#!/usr/bin/env bash
# Claude Code Statusline
# Format: [repo:worktree branch |] Model window effort [fast] | N% NK/limit [cold] | 5h N% [reset] · 7d N% [reset] | $cost
# The location comes first outside the Herdr desktop app, which shows it in its sidebar.
# Structure comes from spacing and tier, not color: gray is chrome, orange/red
# mean attention, and a healthy line carries neither.

input=$(cat)
if [ -z "$(printf '%s' "$input" | tr -d '[:space:]')" ]; then echo "--"; exit 0; fi

# Pull all fields in one jq pass, joined by the unit separator (0x1f, defined in
# bash and passed via --arg) so empty fields are preserved on read. five_used and
# seven_used are percentages *used*, matching the context count so every number
# on the line runs the same direction; five_over and seven_over flag an
# exhausted window; size is the context window formatted (1M / 200K) and size_raw
# the same value in tokens, which the context red scales its trip point from;
# used_k is the context in use, formatted the same way; cold is set when the
# prompt cache has expired; fast is set in fast mode; project is the dir basename
# and project_dir the whole path, where project settings live.
us=$'\037'
IFS="$us" read -r model model_id five_used five_over seven_used seven_over effort size size_raw project project_dir cur_dir five_reset seven_reset cost repo wt used_k used_raw cold fast <<EOF
$(jq -r --arg us "$us" '
# used_percentage is documented 0–100. Clamp display at 100; flag only values
# over 100 as spent (`out`), so 100% still means full.
def used: if . == null then "" else (floor | if . > 100 then 100 else . end | tostring) end;
def over: if . == null then "" elif . > 100 then "1" else "" end;
# Tokens in k, or M with one decimal from a million up (1M, 1.2M).
def tok: if type != "number" then "" elif . >= 999500 then (([., 1000000] | max) / 100000 | floor) / 10 | tostring + "M" else ((. / 1000) | round | tostring) + "K" end;
[
  (.model.display_name // "--"),
  (.model.id // ""),
  ((.rate_limits.five_hour.used_percentage // null) | used),
  ((.rate_limits.five_hour.used_percentage // null) | over),
  ((.rate_limits.seven_day.used_percentage // null) | used),
  ((.rate_limits.seven_day.used_percentage // null) | over),
  (.effort.level // ""),
  ((.context_window.context_window_size // null) | tok),
  ((.context_window.context_window_size // null) | if type == "number" then floor else "" end),
  (((.workspace.project_dir // .workspace.current_dir // "") | gsub("\\\\"; "/") | split("/") | map(select(length > 0)) | last) // ""),
  ((.workspace.project_dir // .workspace.current_dir // "") | gsub("\\\\"; "/")),
  ((.workspace.current_dir // "") | gsub("\\\\"; "/")),
  (.rate_limits.five_hour.resets_at // ""),
  (.rate_limits.seven_day.resets_at // ""),
  (.cost.total_cost_usd // ""),
  (.workspace.repo.name // ""),
  (.worktree.name // .workspace.git_worktree // ""),
  ((.context_window.total_input_tokens // null) | tok),
  ((.context_window.total_input_tokens // null) | if type == "number" then floor else "" end),
  (if .prompt_cache.warm == false and .prompt_cache.caching_observed == true then "1" else "" end),
  (if .fast_mode == true then "1" else "" end)
] | map(tostring) | join($us)' <<<"$input")
EOF

# Claude Code can report a 200K window on a 1M session, which pegs context at
# 100% with 800K left. Any of these means the real window is 1M.
if [[ "$model_id" == *"[1m]" || "$model" == *"(1M context)"* ]] ||
   { [ -n "$used_raw" ] && [ -n "$size_raw" ] && [ "$used_raw" -gt "$size_raw" ]; }; then
  size_raw=1000000
  size="1M"
fi

# Claude Code's used_percentage and context_window_size always describe the
# model's full window, and nothing in the input names the auto-compact limit,
# so work it out in Claude Code's own order. 340K of a 400K limit is nearly out
# of room, however calm 34% of 1M looks. The one source a script can't see is
# the per-launch --autocompact flag, which is why hq sets the variable too.
#   1. CLAUDE_CODE_AUTO_COMPACT_WINDOW: tokens, or with a k or M suffix, like
#      500k or 0.5M.
#   2. A saved autoCompactWindow in user, project, then local settings: a later
#      file wins, and in one file the model's modelSettings entry beats the
#      top-level key. "auto" falls through.
#   3. The auto value, which Claude Code caches per model in ~/.claude.json
#      from a server flag. Undocumented, so it may move.
#   4. Without that flag, as on Vertex or with telemetry off, Claude Code's
#      built-in auto for its own models: 400K (checked in 2.1.334), unless the
#      model was kept at its full window when the change was announced. A
#      first-party account outside the rollout also lands here, and reads 400K
#      where it really compacts at the full window.
# Claude Code holds a session at its full window when it was already past the
# auto value as that arrived, like a long conversation resumed after the
# update, so context well past an auto value means the full window applies.
# The 50K margin keeps one large final turn, which can carry a session a
# little past its limit just before compaction, reading red.
# Settings and the flag key models by canonical id, so drop the [1m] tag, a
# provider's prefix and version suffix, and a release date.
model_key="${model_id%%\[*}"
model_key="${model_key%%@*}"
model_key="${model_key##*anthropic.}"
[[ "$model_key" =~ ^(.*)-v[0-9]+:[0-9]+$ ]] && model_key="${BASH_REMATCH[1]}"
[[ "$model_key" =~ ^(.*)-[0-9]{8}$ ]] && model_key="${BASH_REMATCH[1]}"

limit_raw=""
from_auto=""
# Claude Code trims the variable and reads a decimal before the suffix.
cap=""
[ -n "${CLAUDE_CODE_AUTO_COMPACT_WINDOW:-}" ] && cap=$(printf '%s' "$CLAUDE_CODE_AUTO_COMPACT_WINDOW" | tr -d '[:space:]')
if [[ "$cap" =~ ^([0-9]+(\.[0-9]+)?)([kKmM]?)$ ]]; then
  case "${BASH_REMATCH[3]}" in
    k | K) multiplier=1000 ;;
    m | M) multiplier=1000000 ;;
    *) multiplier=1 ;;
  esac
  limit_raw=$(awk -v n="${BASH_REMATCH[1]}" -v m="$multiplier" 'BEGIN { printf "%d", n * m }')
  # Claude Code ignores a value under one token rather than flooring it.
  [ "$limit_raw" -lt 1 ] && limit_raw=""
fi

if [ -z "$limit_raw" ]; then
  saved=""
  # One file at a time, so a broken file loses only its own value.
  for f in "$HOME/.claude/settings.json" "$project_dir/.claude/settings.json" "$project_dir/.claude/settings.local.json"; do
    [ -f "$f" ] || continue
    value=$(jq -r --arg k "$model_key" '(try .modelSettings[$k].autoCompactWindow catch null) // .autoCompactWindow // empty' "$f" 2>/dev/null)
    if [[ "$value" =~ ^[0-9]+$ ]] || [ "$value" = "auto" ]; then saved=$value; fi
  done
  [[ "$saved" =~ ^[0-9]+$ ]] && limit_raw=$saved
fi

# Claude Code raises a set value below its 100K minimum to the minimum.
[ -n "$limit_raw" ] && [ "$limit_raw" -lt 100000 ] && limit_raw=100000

if [ -z "$limit_raw" ] && [ -f "$HOME/.claude.json" ]; then
  auto=$(jq -r --arg k "$model_key" '
    .cachedGrowthBookFeatures.tengu_glimmering_blanket as $flag
    | if $flag == null then
        (if any(.lowerAutoWindowKeptProfiles[]?; . == $k) then "kept" else "none" end)
      else
        ($flag.windows // {} | .[$k] // .default // empty)
      end' "$HOME/.claude.json" 2>/dev/null)
  # Claude Code ignores a flag value outside 300K to 1M.
  if [[ "$auto" =~ ^[0-9]+$ ]] && [ "$auto" -ge 300000 ] && [ "$auto" -le 1000000 ]; then
    limit_raw=$auto
    from_auto=1
  elif [ "$auto" = "none" ] && [[ "$model_key" == claude-* ]]; then
    limit_raw=400000
    from_auto=1
  fi
fi

if [ -n "$from_auto" ] && [ -n "$used_raw" ] && [ "$used_raw" -ge $((limit_raw + 50000)) ]; then
  limit_raw=""
fi

# A limit at or above the window changes nothing, since Claude Code caps it
# there. Below it, the context segment measures against the limit.
limit="$size"
capped=""
if [ -n "$limit_raw" ] && [ -n "$size_raw" ] && [ "$limit_raw" -lt "$size_raw" ]; then
  # Rounded like the tokens beside it, so 399,600 reads 400K in both.
  if [ "$limit_raw" -ge 999500 ]; then limit="1M"; else limit="$(((limit_raw + 500) / 1000))K"; fi
  capped=1
else
  limit_raw="$size_raw"
fi

# display_name already carries a "(… context)" suffix on extended-context models;
# strip it so the size isn't stated twice.
model="${model% (*)}"

# Current git branch for the session's directory (empty if not a repo). The
# Herdr desktop app's sidebar already shows the repo and branch, so inside it
# the location segment is left out and git isn't asked.
branch=""
if [ -z "$HC_TERMINAL_ID" ] && [ -n "$cur_dir" ]; then
  branch=$(git -C "$cur_dir" rev-parse --abbrev-ref HEAD 2>/dev/null)
fi

reset=$'\033[0m'
# One gray for everything structural, so the muting reads as a system rather than
# as a second tier applied to whichever token happened to get it. Nothing on a
# healthy line is colored: structure comes from spacing and tier, and ink is
# reserved for what needs attention.
#
# Bright black (the terminal's own muted slot) rather than a hex, so it tracks
# the terminal theme instead of assuming one. Claude Code calls its equivalent
# token "inactive"; the built-in presets don't publish a value for it, so this
# doesn't match the UI by construction. To make it exact, override the token to
# the same slot in ~/.claude/themes/<name>.json: {"base":"dark","overrides":
# {"inactive":"ansi:blackBright"}}.
muted=$'\033[90m'
orange=$'\033[38;5;208m'
red=$'\033[38;2;187;106;122m'

sep="${muted}|${reset}"
dot="${muted}·${reset}"

# Color for a "% used" value, shared by every percentage on the line so a bigger
# number always means worse and a colored one always means the same thing. A
# value with room to spare gets no color at all: ink here is reserved for what
# needs attention. Callers pass their own trip points, since context red scales
# to the window's headroom while a rate-limit window only matters near
# exhaustion.
color_used() {
  if [ "$1" -ge "$3" ]; then printf '%s' "$red"
  elif [ "$1" -ge "$2" ]; then printf '%s' "$orange"
  else printf '%s' "$reset"; fi
}

# Cap a name so a long branch can't push the line into a wrap. The ellipsis is
# the only signal, which keeps the segment a predictable width instead of leaving
# it to the terminal to cut wherever it happens to run out.
clip() {
  if [ "${#1}" -gt "$2" ]; then printf '%s…' "${1:0:$(($2 - 1))}"; else printf '%s' "$1"; fi
}

# The same for a branch, cut at its start: branches share a prefix like
# tommyxchow/ and differ at the end.
clip_start() {
  if [ "${#1}" -gt "$2" ]; then printf '…%s' "${1:$((${#1} - $2 + 1))}"; else printf '%s' "$1"; fi
}

# Compact "time until" formatter (seconds -> e.g. 4d 6h / 1h 48m / 47m). The
# Herdr mods' own is in herdr-app/shared/format.js, and both are tested against
# herdr-app/test/formats.json.
fmt_dur() {
  local s=$1 d h m
  d=$((s / 86400)); h=$(((s % 86400) / 3600)); m=$(((s % 3600) / 60))
  if [ "$d" -gt 0 ]; then
    if [ "$h" -gt 0 ]; then printf '%dd %dh' "$d" "$h"; else printf '%dd' "$d"; fi
  elif [ "$h" -gt 0 ]; then
    if [ "$m" -gt 0 ]; then printf '%dh %dm' "$h" "$m"; else printf '%dh' "$h"; fi
  else
    printf '%dm' "$m"
  fi
}

# Relative time until a reset epoch (empty if missing or already past)
reset_in() {
  local d
  [ -n "$1" ] || return
  d=$(( $1 - now ))
  [ "$d" -gt 0 ] && fmt_dur "$d"
}

# Render one rate-limit window: "<label> <pct>% <reset>", colored by usage. A
# spent window prints "out" instead of "100%" so it reads apart from "almost
# gone". Empty if the window is absent.
win_seg() {
  local label=$1 used=$2 over=$3 in=$4
  [ -n "$used" ] || return
  if [ -n "$over" ]; then
    printf '%s%s%s %sout%s' "$muted" "$label" "$reset" "$red" "$reset"
  else
    printf '%s%s%s %s%s%%%s' "$muted" "$label" "$reset" "$(color_used "$used" 75 90)" "$used" "$reset"
  fi
  # The 5-hour window always says when it resets, since that shapes the next few
  # hours. The weekly one says it only once it is nearly spent, which keeps the
  # line short.
  if [ -n "$in" ] && { [ "$label" = 5h ] || [ -n "$over" ] || [ "$used" -ge 75 ]; }; then
    printf ' %s%s%s' "$muted" "$in" "$reset"
  fi
}

now=$(date +%s)
five_in=$(reset_in "$five_reset")
seven_in=$(reset_in "$seven_reset")

# Segment 1: location, "<place> <branch>", where place is the project, or
# "repo:worktree" inside a worktree. The dir basename in a worktree is the
# worktree, not the repo, so a worktree would otherwise read as an unrelated
# project.
#
# Two rules keep the three names apart. The branch is separated by a space and a
# tier drop, never by a joiner: branch names carry their own slashes
# (feat/add-auth), so anything path-shaped puts two kinds of slash in one token and
# neither reads. And the repo binds to the worktree with ":" rather than "/", so
# the only "/" left on the segment is the branch's own.
# The worktree only becomes a suffix when there's a name to prefix it with. With
# no repo and no usable dir basename it stands alone as the place, rather than
# hanging off an empty prefix and being dropped with it below.
name="$project"
wtpart=""
if [ -n "$wt" ]; then
  if [ -n "$repo" ]; then name="$repo"; wtpart="$wt"
  elif [ -n "$project" ] && [ "$project" != "$wt" ]; then wtpart="$wt"
  else name="$wt"; fi
fi
# A branch named after its worktree, or "worktree-<name>" as a `claude
# --worktree` session names it, would print the worktree name twice and say
# nothing the place hasn't already said.
if [ -n "$wt" ] && { [ "$branch" = "$wt" ] || [ "$branch" = "worktree-$wt" ]; }; then branch=""; fi
name=$(clip "$name" 24)
wtpart=$(clip "$wtpart" 24)
branch=$(clip_start "$branch" 24)
loc=""
if [ -z "$HC_TERMINAL_ID" ] && [ -n "$name" ]; then
  loc="${reset}${name}"
  [ -n "$wtpart" ] && loc="${loc}${muted}:${reset}${wtpart}"
  [ -n "$branch" ] && loc="${loc} ${muted}${branch}"
  loc="${loc}${reset}"
fi

# Segment 2: model with its full context window (Opus 5.6 1M), trailed by
# effort and fast mode a tier down. The window belongs to the model, so it sits
# with the name; effort and fast mode are session config, so they sit apart
# from the numbers that move. Fast mode is named because it bills at a higher
# rate.
meta="$effort"
[ -n "$fast" ] && meta="${meta:+$meta }fast"
modelseg="${reset}${model}${size:+ $size}${reset}"
[ -n "$meta" ] && modelseg="${modelseg} ${muted}${meta}${reset}"

# Segment 3: context used as a percentage of the auto-compact limit, the quick
# read that matches the rate-limit windows, then the tokens over the limit
# (85% 340K/400K) a tier down for the exact size. Both come from the same token
# count. It needs no label: the token count is what tells it apart from the
# labeled rate-limit windows.
# Orange is the soft ceiling of 50% on an uncapped window of 1M or more,
# where compacting at the next break pays off; the ctxhigh label below trips at
# the same point. A smaller window has no soft ceiling, since auto-compact
# handles it, so 101 keeps orange from ever tripping there; a session capped
# below its window is the exception, set below. Red means auto-compact is
# close, so it trips on room left rather than percentage: under 50K tokens,
# which is 75% on a 200K window, 88% on a 400K limit, and 95% on 1M.
# Anything smaller or unreported keeps 75 rather than scaling past it.
ctxseg=""
pct=""
if [ -n "$used_raw" ] && [ "$used_raw" -gt 0 ] && [ -n "$limit_raw" ] && [ "$limit_raw" -gt 0 ]; then
  pct=$(( used_raw * 100 / limit_raw ))
  # A capped session can sit just past its limit until the compaction lands.
  [ "$pct" -gt 100 ] && pct=100
  ctx_orange=101
  ctx_red=75
  if [ "$limit_raw" -ge 1000000 ]; then
    ctx_orange=50
  fi
  # A capped session compacts at its limit, so orange (and ctxhigh) trips at
  # 80% to leave time to compact on purpose first; red keeps the 50K rule.
  [ -n "$capped" ] && ctx_orange=80
  if [ "$limit_raw" -gt 200000 ]; then
    ctx_red=$(( 100 - 50000 * 100 / limit_raw ))
  fi
  ctxtext="${used_k}"
  [ -n "$limit" ] && ctxtext="${ctxtext}/${limit}"
  ctxseg="$(color_used "$pct" "$ctx_orange" "$ctx_red")${pct}%${reset} ${muted}${ctxtext}${reset}"
  # An expired prompt cache means the next message re-caches the whole
  # conversation, which only costs enough to matter on a large one.
  if [ -n "$cold" ] && [ -n "$used_raw" ] && [ "$used_raw" -ge 50000 ]; then
    ctxseg="${ctxseg} ${orange}cold${reset}"
  fi
fi

# Segment 4: rate-limit usage, 5h · 7d (dot only between two present windows)
usage=""
for w in "$(win_seg 5h "$five_used" "$five_over" "$five_in")" "$(win_seg 7d "$seven_used" "$seven_over" "$seven_in")"; do
  [ -n "$w" ] || continue
  if [ -n "$usage" ]; then usage="${usage} ${dot} ${w}"; else usage="$w"; fi
done

# The same windows for the Home page's usage chart (tc-docs), as "5h:82:<reset> 7d:40:<reset>" with
# the reset in epoch seconds: the words above leave the week's out until it is nearly spent.
limits=""
for w in "5h:$five_used:$five_reset" "7d:$seven_used:$seven_reset"; do
  case "$w" in *::*) ;; *) limits="${limits:+$limits }$w" ;; esac
done

# In the Herdr desktop app, publish the agent's model, effort, context, and the
# account's usage as labels on its terminal, so the agents list shows the
# first three and hq reads all four with `hc get`. The model is the live one,
# so it follows `/model`.
# The model itself never sees this line. Context goes out as `ctxhigh` instead
# of `ctx` once it reaches the orange point above, so the threshold lives here
# rather than in the mod. Usage is segment 4 without its colors, like
# "5h 82% 1h 48m · 7d 40%", so hq can warn before starting a worker on a nearly
# spent window. It is empty on API pricing, which sends no rate limits. Labels
# have no TTL; they end with the terminal, and `key=` clears one. It runs in
# the background because the statusline must never wait on hc.
if [ -n "$HC_TERMINAL_ID" ] && command -v hc >/dev/null 2>&1; then
  [ "$model" = "--" ] && label_model="" || label_model="$model"
  # Quoted, so the escape codes' "[" matches literally instead of as a glob.
  usage_plain="${usage//"$muted"/}"
  usage_plain="${usage_plain//"$reset"/}"
  usage_plain="${usage_plain//"$orange"/}"
  usage_plain="${usage_plain//"$red"/}"
  common=("model=${label_model}" "effort=${effort}" "usage=${usage_plain}" "limits=${limits}")
  labels=("${common[@]}" "ctx=" "ctxhigh=")
  if [ -n "$pct" ]; then
    if [ "$pct" -ge "$ctx_orange" ]; then
      labels=("${common[@]}" "ctxhigh=${pct}% ${ctxtext}" "ctx=")
    else
      labels=("${common[@]}" "ctx=${pct}% ${ctxtext}" "ctxhigh=")
    fi
  fi
  hc label "$HC_TERMINAL_ID" "${labels[@]}" >/dev/null 2>&1 &
fi

# Segment 5: estimated session cost, client-side and reset by /clear. Shown
# only when tokens are actually being billed: a spent window means usage is
# drawing on credits, and no rate-limit data at all means API pricing. Inside
# the subscription allowance the number isn't money, so it stays hidden. Rate
# limits only arrive with the first response, so "no rate-limit data" counts
# only once a response has filled the context; before that a fresh subscription
# session would read as API pricing and show $0.00.
costseg=""
if [ -n "$cost" ] && [ -n "$used_raw" ] && [ "$used_raw" -gt 0 ] && { [ -n "$five_over" ] || [ -n "$seven_over" ] || [ -z "$five_used$seven_used" ]; }; then
  costseg="${muted}\$$(printf '%.2f' "$cost")${reset}"
fi

# Join non-empty segments with the divider
out=""
for seg in "$loc" "$modelseg" "$ctxseg" "$usage" "$costseg"; do
  [ -n "$seg" ] || continue
  if [ -n "$out" ]; then out="${out} ${sep} ${seg}"; else out="${seg}"; fi
done

printf "%s\n" "$out"
