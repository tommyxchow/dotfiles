# Shell and search gotchas

Before saying something isn't there, quote shell globs, since zsh's "no matches found" looks like no result, and find TypeScript callers with a text search too, since the LSP tool's first lookup can miss files (claude-code#76870). Build lists with plain words, `tr`, or `xargs`, never zsh flags like `${(f)...}`, which Claude Code's shell parser can't read, so it stops to ask.
