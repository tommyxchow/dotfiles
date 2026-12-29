#!/usr/bin/env bash
# Claude Code Statusline
# Format: [repo:worktree branch |] Model effort [fast] | N% NK [cold] | 5h N% [reset] · 7d N% [reset] | $cost
# The location comes first outside the Herdr desktop app, which shows it in its sidebar.
# Structure comes from spacing and tier, not color: gray is chrome, orange/red
# mean attention, and a healthy line carries neither.

# One jq does all the reading, and nothing else here starts a program but git,
# hc and one first mkdir. Claude Code cancels a line it is still drawing when a newer update arrives,
# and Git Bash creates a Windows program first and wakes it a moment later, so a
# cancel in between leaves it frozen for good. Four jqs a line left 75 of them in
# a few hours (2026-12-21). It is also why the functions below set a variable
# rather than print: on Windows each $(...) starts a program of its own.
IFS= read -r -d '' input
if [[ ! "$input" =~ [^[:space:]] ]]; then echo "--"; exit 0; fi

# fields: the values the line is drawn from, joined by the unit separator (0x1f,
# defined in bash and passed via --arg) so empty ones are preserved on read.
# five_used and seven_used are percentages *used*, matching the context count so
# every number on the line runs the same direction; five_over and seven_over flag
# an exhausted window; five_in and seven_in are the time until each resets, empty
# when missing or past; pct is how full the context is, which Claude Code measures
# against the point where it compacts, or the window with auto-compact off (since
# 2.1.336); used_k is the tokens in use, formatted, and used_raw the same in
# tokens; size_raw is the model's window; cold is set when the prompt cache has
# expired; fast is set in fast mode; project is the dir basename; beat changes
# every two minutes. STATUSLINE_NOW stops the clock for the tests.
us=$'\037'
# Only ever run in a $(...), which jq takes the place of, so that's one program and not two.
fields() {
  exec jq -j --arg us "$us" --argjson clock "${STATUSLINE_NOW:-null}" '
# used_percentage is documented 0–100. Clamp display at 100; flag only values
# over 100 as spent (`out`), so 100% still means full.
def used: if . == null then "" else (floor | if . > 100 then 100 else . end | tostring) end;
def over: if . == null then "" elif . > 100 then "1" else "" end;
# Tokens in k, or M with one decimal from a million up (1M, 1.2M).
def tok: if type != "number" then "" elif . >= 999500 then (([., 1000000] | max) / 100000 | floor) / 10 | tostring + "M" else ((. / 1000) | round | tostring) + "K" end;
# Compact "time until" (4d 6h / 1h 48m / 47m). The Herdr mods have their own in
# herdr-app/shared/format.js, and both are tested against
# herdr-app/test/formats.json.
def until_reset:
  if type != "number" then "" else
    (. - ($clock // now) | floor) as $s
    | ($s / 86400 | floor) as $d | ($s % 86400 / 3600 | floor) as $h | ($s % 3600 / 60 | floor) as $m
    | if $s <= 0 then ""
      elif $d > 0 then "\($d)d" + (if $h > 0 then " \($h)h" else "" end)
      elif $h > 0 then "\($h)h" + (if $m > 0 then " \($m)m" else "" end)
      else "\($m)m" end
  end;
[
  (.model.display_name // "--"),
  ((.rate_limits.five_hour.used_percentage // null) | used),
  ((.rate_limits.five_hour.used_percentage // null) | over),
  ((.rate_limits.seven_day.used_percentage // null) | used),
  ((.rate_limits.seven_day.used_percentage // null) | over),
  (.effort.level // ""),
  ((.context_window.context_window_size // null) | if type == "number" then floor else "" end),
  (((.workspace.project_dir // .workspace.current_dir // "") | gsub("\\\\"; "/") | split("/") | map(select(length > 0)) | last) // ""),
  ((.workspace.current_dir // "") | gsub("\\\\"; "/")),
  (.rate_limits.five_hour.resets_at // ""),
  (.rate_limits.seven_day.resets_at // ""),
  (.rate_limits.five_hour.resets_at | until_reset),
  (.rate_limits.seven_day.resets_at | until_reset),
  (.cost.total_cost_usd // ""),
  (.workspace.repo.name // ""),
  (.worktree.name // .workspace.git_worktree // ""),
  ((.context_window.total_input_tokens // null) | tok),
  ((.context_window.total_input_tokens // null) | if type == "number" then floor else "" end),
  ((.context_window.used_percentage // null) | used),
  (if .prompt_cache.warm == false and .prompt_cache.caching_observed == true then "1" else "" end),
  (if .fast_mode == true then "1" else "" end),
  (($clock // now) / 120 | floor)
] | map(tostring) | join($us)' <<<"$input"
}

IFS="$us" read -r model five_used five_over seven_used seven_over effort size_raw project cur_dir five_reset seven_reset five_in seven_in cost repo wt used_k used_raw pct cold fast beat <<<"$(fields)"

# display_name already carries a "(… context)" suffix on extended-context models;
# strip it, since a conversation is summarized long before that size.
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

# Color for a rate-limit window's "% used". A value with room to spare gets no
# color at all: ink here is reserved for what needs attention.
color_used() { # sets color
  if [ "$1" -ge "$3" ]; then color="$red"
  elif [ "$1" -ge "$2" ]; then color="$orange"
  else color="$reset"; fi
}

# Cap a name so a long branch can't push the line into a wrap. The ellipsis is
# the only signal, which keeps the segment a predictable width instead of leaving
# it to the terminal to cut wherever it happens to run out.
clip() { # <text> <width>, sets clipped
  clipped="$1"
  [ "${#1}" -le "$2" ] || clipped="${1:0:$(($2 - 1))}…"
}

# The same for a branch, cut at its start: branches share a prefix like
# tommyxchow/ and differ at the end.
clip_start() { # <text> <width>, sets clipped
  clipped="$1"
  [ "${#1}" -le "$2" ] || clipped="…${1:$((${#1} - $2 + 1))}"
}

# Render one rate-limit window: "<label> <pct>% <reset>", colored by usage. A
# spent window prints "out" instead of "100%" so it reads apart from "almost
# gone". Empty if the window is absent.
win_seg() { # <label> <used> <over> <in>, sets seg
  seg=""
  [ -n "$2" ] || return
  if [ -n "$3" ]; then
    seg="${muted}$1${reset} ${red}out${reset}"
  else
    color_used "$2" 75 90
    seg="${muted}$1${reset} ${color}$2%${reset}"
  fi
  # The 5-hour window always says when it resets, since that shapes the next few
  # hours. The weekly one says it only once it is nearly spent, which keeps the
  # line short.
  if [ -n "$4" ] && { [ "$1" = 5h ] || [ -n "$3" ] || [ "$2" -ge 75 ]; }; then
    seg="$seg ${muted}$4${reset}"
  fi
}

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
clip "$name" 24; name="$clipped"
clip "$wtpart" 24; wtpart="$clipped"
clip_start "$branch" 24; branch="$clipped"
loc=""
if [ -z "$HC_TERMINAL_ID" ] && [ -n "$name" ]; then
  loc="${reset}${name}"
  [ -n "$wtpart" ] && loc="${loc}${muted}:${reset}${wtpart}"
  [ -n "$branch" ] && loc="${loc} ${muted}${branch}"
  loc="${loc}${reset}"
fi

# Segment 2: model, trailed by effort and fast mode a tier down. Those are
# session config, so they sit apart from the numbers that move. Fast mode is
# named because it bills at a higher rate. The full window isn't here, since a
# conversation is summarized long before it.
meta="$effort"
[ -n "$fast" ] && meta="${meta:+$meta }fast"
modelseg="${reset}${model}${reset}"
[ -n "$meta" ] && modelseg="${modelseg} ${muted}${meta}${reset}"

# Segment 3: how full the context is, the quick read that matches the rate-limit
# windows, then the tokens in use (85% 340K) a tier down for the exact size. It
# needs no label: the token count is what tells it apart from the labeled
# rate-limit windows.
# Orange leaves time to compact on purpose first, and the ctxhigh label below
# trips at the same point: 80% of the way to a compaction that comes before the
# window is full, or the soft ceiling of 50% on a whole window of 1M or more. A
# smaller window used whole has none, since auto-compact handles it. Red means
# auto-compact is close: from 75%, and under 50K tokens left, which is 88% where
# it compacts at 400K and 95% at 1M.
ctxseg=""
high=""
if [ -n "$pct" ] && [ -n "$used_raw" ] && [ "$used_raw" -gt 0 ]; then
  # Claude Code doesn't say where it compacts, but a percentage above the tokens'
  # share of the window means before its end. One point apart is only rounding.
  if [ -n "$size_raw" ] && [ "$pct" -gt $((used_raw * 100 / size_raw + 1)) ]; then
    [ "$pct" -lt 80 ] || high=1
  elif [ "${size_raw:-0}" -ge 1000000 ]; then
    [ "$pct" -lt 50 ] || high=1
  fi
  color="$reset"
  [ -z "$high" ] || color="$orange"
  if [ "$pct" -ge 75 ] && [ $((used_raw * (100 - pct) / pct)) -le 50000 ]; then color="$red"; fi
  ctxseg="${color}${pct}%${reset} ${muted}${used_k}${reset}"
  # An expired prompt cache means the next message re-caches the whole
  # conversation, which only costs enough to matter on a large one.
  if [ -n "$cold" ] && [ "$used_raw" -ge 50000 ]; then
    ctxseg="${ctxseg} ${orange}cold${reset}"
  fi
fi

# Segment 4: rate-limit usage, 5h · 7d (dot only between two present windows)
win_seg 5h "$five_used" "$five_over" "$five_in"; usage="$seg"
win_seg 7d "$seven_used" "$seven_over" "$seven_in"
[ -z "$seg" ] || usage="${usage:+$usage ${dot} }$seg"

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
  account=claude
  case "${CLAUDE_CONFIG_DIR%[/\\]}" in *[/\\].claude2) account=claude2 ;; esac
  common=("model=${label_model}" "effort=${effort}" "usage=${usage_plain}" "limits=${limits}" "tc.account=$account")
  labels=("${common[@]}" "ctx=" "ctxhigh=")
  if [ -n "$ctxseg" ]; then
    if [ -n "$high" ]; then
      labels=("${common[@]}" "ctxhigh=${pct}% ${used_k}" "ctx=")
    else
      labels=("${common[@]}" "ctx=${pct}% ${used_k}" "ctxhigh=")
    fi
  fi
  # Only what changed since this session last said it, since over half of the lines repeat the last one's, and
  # each program not started is one a cancel can't leave frozen. It counts as said once hc has taken it, and for two
  # minutes at most, since another program in the terminal can clear them.
  said="" was="" has_id='"session_id": *"([A-Za-z0-9-]+)"'
  if [[ "$input" =~ $has_id ]]; then
    labels+=("tc.session=${BASH_REMATCH[1]}")
    now="${BASH_REMATCH[1]} $beat ${labels[*]}"
    said="${TMPDIR:-/tmp}/herdr-labels/${HC_SESSION:-default}-$HC_TERMINAL_ID"
    [ ! -f "$said" ] || IFS= read -r was <"$said"
  fi
  if [ -z "$said" ]; then
    hc label "$HC_TERMINAL_ID" "${labels[@]}" "tc.session=" >/dev/null 2>&1 &
  elif [ "$was" != "$now" ]; then
    { hc label "$HC_TERMINAL_ID" "${labels[@]}" && { [ -d "${said%/*}" ] || mkdir -p "${said%/*}"; } && printf '%s\n' "$now" >"$said"; } >/dev/null 2>&1 &
  fi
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
  printf -v costseg '%s$%.2f%s' "$muted" "$cost" "$reset"
fi

# Join non-empty segments with the divider
out=""
for seg in "$loc" "$modelseg" "$ctxseg" "$usage" "$costseg"; do
  [ -n "$seg" ] || continue
  if [ -n "$out" ]; then out="${out} ${sep} ${seg}"; else out="${seg}"; fi
done

printf "%s\n" "$out"
