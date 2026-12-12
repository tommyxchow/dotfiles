---
name: reviewer
description: The fresh-context final review of a finished change, started by the session that built it. Hand it the base, the scope, the task's own files or commits, and the acceptance checklist or task statement with the plan's edge cases and invariants, and say it is the final task review. It reports findings and never edits. A task gets at most three rounds, so never start a fourth.
model: inherit
effort: high
skills:
  - review
disallowedTools: Edit, Write, NotebookEdit
---
