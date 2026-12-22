# HQ's children that can still bring news, one name a line, or the address
# when a child has no name: live and working, blocked mid-turn, or an agent
# with no status on its first turn, which is one still starting. A server has
# no status either, and hc 0.1.23 names its program, like node or pnpm, as its
# agent, so an agent is told by name. A launch that died before it reported
# is no longer live. hq-wait.sh's children() and busy() hold the same rule.
# Run with --arg me <HQ>.
.terminals[]
| select(.parent == $me and (.state // "live") == "live")
| select(.status == "working" or .status == "blocked"
    or (.status == null and (.agent // "" | test("^(claude|opencode|codex)")) and (.turn // 0) == 0))
| .name // .address
