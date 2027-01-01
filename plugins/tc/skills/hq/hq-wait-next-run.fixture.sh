# What hq-wait-next-run.test.sh and hq-wait-answers.test.sh share.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

# What a run leaves the next is what HQ was told, so all the rest is still news, however a run ended.
children_now() { children "$@" >"$stub/ls.new"; mv -f "$stub/ls.new" "$stub/ls"; }
row() { echo "{\"ended\":true,\"reason\":\"status\",\"status\":\"$2\",\"terminal\":\"$1\",\"turn\":$3}"; }
hc_says() { local IFS=,; touch "$stub/news-once"; echo "{\"children\":[$*],\"ended\":true,\"reason\":\"children\"}" >"$stub/news.new"; mv "$stub/news.new" "$stub/news"; }
# One that has nothing to say ends by itself, so a case that fails does too.
next_run() { rm -f "$stub/hc.pid"; HQ_WAIT_INNER=5 HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh" 2>/dev/null; }
# A run that sees nothing, up to its time.
quiet_run() { HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null; rm -f "$stub/hc.pid"; }
answer() { jq -nc --arg to "$1" --arg title "$2" --argjson ago "${3:-0}" '(now - $ago) as $at | {id: "x", kind: "decided", title: "Said", answers: [{id: "12", pick: "b", $title, $to}], at: "\($at | floor | todate | rtrimstr("Z")).\("00\([$at * 1000 % 1000 | floor, 1] | max)"[-3:])Z"}' >>"$log/${4:-$(date +%Y-%m-%d)}.jsonl"; }
