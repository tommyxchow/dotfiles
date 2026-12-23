# shellcheck shell=bash
# Sourced by the guards that hold only for an hq worker. under_hq succeeds when
# this terminal has an ancestor in herdr-core that carries the label tc.agent=hq
# or tc.agent=hq-retired: hq is the parent of every worker and every session a
# worker hands off to, a worker is the parent of a terminal it starts, and a
# retired HQ keeps its workers. A worker's own terminal carries no tc.agent label.
# HQ itself and the user's own sessions fail, and so does every doubt: outside the
# Herdr app, without jq or hc, or when a lookup fails.
#
# hc ls, not hc get: hc get on a worker marks its news seen, which can take a
# finish HQ's wait hasn't reported yet. The walk up the parents stops after
# 20, in case of a loop. HQ itself passes, even a successor started under the HQ
# it replaced, which relabels itself hq-retired and keeps its workers.
under_hq() {
  local hq retired all answer
  [ -n "$HC_TERMINAL_ID" ] && command -v jq >/dev/null 2>&1 && command -v hc >/dev/null 2>&1 || return 1
  hq=$(hc ls --label tc.agent=hq --json 2>/dev/null)
  [ -n "$hq" ] || return 1
  retired=$(hc ls --label tc.agent=hq-retired --json 2>/dev/null)
  all=$(hc ls --json 2>/dev/null)
  answer=$(jq -rs --arg me "$HC_TERMINAL_ID" '
    map([.terminals[]?]) as [$hq, $retired, $all]
    | ($all | map({key: .address, value: (.parent // null)}) | from_entries) as $parents
    | [limit(21; $me | recurse($parents[.] // empty))][1:] as $above
    | all($hq[]; .address != $me) and any(($hq + $retired)[]; .address as $a | any($above[]; . == $a))' \
    <<<"$hq ${retired:-null} ${all:-null}" 2>/dev/null)
  [ "${answer%$'\r'}" = true ]
}
