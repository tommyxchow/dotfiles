# Branches and worktrees

Read this before making a branch or a worktree, or when I name a parent to stack on, as the global instructions say. The global file keeps when work gets a branch, which env files a fresh worktree gets, and what a session may not do while others share the repo.

- **Look for a branch to join first.** A small, related ask goes on the branch already open for it, as the global bundling rule says, instead of a new one.
- **The branch's name** is the ticket id when there is one, in uppercase with its hyphen, like `ABC-123`. With no ticket, it is the GitHub username (`gh api user -q .login`), a slash, and a lowercase kebab-case phrase, like `tommyxchow/test-branch`. Keep the phrase short unless that makes it vague.
- **Where the worktree goes.** Inside the Herdr desktop app, `herdr-terminals.md` says how to make one. Elsewhere, use the harness's own worktree command, then continue in that checkout. Never `git worktree add` into a folder I didn't open. A harness with neither branches in place and says so.
- **When I name a parent to stack on**, usually partway through, rebase this branch onto it and set the PR's base to it.
