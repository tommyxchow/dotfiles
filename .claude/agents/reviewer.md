---
name: reviewer
description: The fresh-context final review of a finished change, started by the session that built it. Hand it the depth, the base, the scope, the task's own files or commits, and the acceptance checklist or task statement with the plan's edge cases and invariants, and say it is the final task review. It reports findings and never edits. The global rule on sizing a review says how deep it goes and which fix is read again.
model: inherit
effort: high
skills:
  - review
disallowedTools: Edit, Write, NotebookEdit
---

Redirect long output to a file in your own scratchpad and read it there. Opening the harness's saved output with Bash stops at a permission prompt.
