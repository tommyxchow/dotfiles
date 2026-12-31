# Two Claude accounts

I have a second Claude account for the days the first one's usage runs out. **`claude` is the main account and `claude2` the second.** Either can carry on what the other began, HQ included.

This is only for my personal computers, never for work. Where `~/.claude2` doesn't exist, the installer links nothing, the `claude2` command included, and everything runs on the one account.

Claude Code keeps an account's sign-in in its own folder, `~/.claude` or, for `claude2`, `~/.claude2` ([its docs](https://code.claude.com/docs/en/authentication#log-in-with-multiple-accounts)). `install-accounts.sh` links the rest of the second folder to the main one, so there is one of everything else:

| Shared | Each account's own |
| --- | --- |
| Settings, the global file, references, the status line | The sign-in, `.credentials.json` |
| Skills, agents, hooks, plugins | `.claude.json`: MCP servers, folder trust, and what `/config` keeps there |
| Conversations, memory, plans, rewind and prompt history | Connectors, and an MCP server's own sign-in |
| Which sessions are open now | Claude's cloud: GitHub and its environment |

Sharing the conversations and the open sessions isn't in Claude Code's docs. It was tried on 2.1.358 on Windows (2026-12-27): the second account resumed one of the main one's, and both list the same open sessions. If an update breaks it, take those links out of `ACCOUNT_HISTORY`, and each account keeps its own from then on.

## Why this way

Checked against the docs and what others do on 2026-12-27. A folder for each account is the way Claude Code's docs give for staying signed in to two at once. The public [claude-code-multiple-accounts](https://github.com/MehmetSert/claude-code-multiple-accounts) links nearly the same folders.

- **`/login` in the one folder** needs no setup, and everything on this computer follows. It lost since it takes a browser sign-in each way, stops Remote Control, and leaves only one account usable at a time. It's still the fallback if a link here ever breaks.
- **Account switcher apps** handle the sign-ins themselves, which isn't worth trusting one with.

Claude Code stops before a conversation goes on under another account, since that account then holds its history. `claude2` turns that off with `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG`, the official setting, since both accounts are mine. Coming back with plain `claude --resume` still asks, and "don't ask again" there ends it.

## Moving to the other account

- **Any session:** `/exit`, then `claude2 --resume` in the same tab, and pick it.
- **HQ, with usage left:** say to move HQ to the second account. It writes its handoff note and restarts there by itself (`restart.sh --why account claude2`), and `restart.sh --why account claude` brings it back. A model or effort can go along, like "the second account, on Sonnet".
- **HQ, with none left:** in its tab, `/exit`, then `claude2 --resume hq`. It's the same conversation in the same terminal, so its workers stay its own.
- **Workers:** one that HQ starts is on HQ's account. One that was stopped by the other account's limit is replaced the usual way, with a fresh session in its worktree.
- **OpenCode** has its own sign-in, so it's the same from either.
- **The cloud** is only set up on the main account, so on the second one the work runs on this computer.

In PowerShell, quote a bare `--`, as in `claude2 mcp add x '--' npx y`. PowerShell takes an unquoted one out before `claude2` sees it.

## On a new computer

1. `mkdir ~/.claude2`, then `./install.sh`, before the first sign-in, so there's no history to bring over.
2. Run `claude2` and sign in.
3. Add the MCP servers, and trust each repo the first time `claude2` opens there.

A second account that already has conversations of its own keeps them, and the installer says so in a `NOTE`. To share from then on, close every session on it, move its files into the same folders under `~/.claude` without writing over any, and rerun. The installer never does this itself: two versions that tried could each lose words when a session was open or the install stopped halfway.
