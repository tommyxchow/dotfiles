# shellcheck shell=bash
# Sourced by the guards that hold only for an hq worker. under_hq succeeds when
# this terminal has an ancestor in herdr-core that carries the label tc.agent=hq
# or tc.agent=hq-retired: hq is the parent of every worker and every session a
# worker hands off to, a worker is the parent of a terminal it starts, and a
# retired HQ keeps its workers. A worker's own terminal carries no tc.agent label.
# HQ itself, the user's own sessions, and anything outside the Herdr app return 1.
# 2 means it can't tell, since hc or jq is missing or a lookup failed.
#
# hc ls, not hc get: hc get on a worker marks its news seen, which can take a
# finish HQ's wait hasn't reported yet. The walk up the parents stops after
# 20, in case of a loop. HQ itself passes, even a successor started under the HQ
# it replaced, which relabels itself hq-retired and keeps its workers.
under_hq() {
  local hq retired all answer
  [ -n "$HC_TERMINAL_ID" ] || return 1
  hq=$(hc ls --label tc.agent=hq --json) && retired=$(hc ls --label tc.agent=hq-retired --json) && all=$(hc ls --json) || return 2
  # An answer with no list of terminals is a failed lookup, and jq then fails too.
  answer=$(jq -rs --arg me "$HC_TERMINAL_ID" '
    if length == 3 then . else error("hc said nothing") end
    | map([.terminals[]]) as [$hq, $retired, $all]
    | ($all | map({key: .address, value: (.parent // null)}) | from_entries) as $parents
    | [limit(21; $me | recurse($parents[.] // empty))][1:] as $above
    | all($hq[]; .address != $me) and any(($hq + $retired)[]; .address as $a | any($above[]; . == $a))' \
    <<<"$hq $retired $all") || return 2
  case "${answer%$'\r'}" in true) ;; false) return 1 ;; *) return 2 ;; esac
}
