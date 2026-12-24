---
name: reviewer
description: The fresh-context final review of a finished change, started by the session that built it. Hand it the base, the scope, the task's own files or commits, and the acceptance checklist or task statement with the plan's edge cases and invariants, and say it is the final task review. It reports findings and never edits. Run it once per task, and again only after a serious finding, as the global completion rule says, three rounds at most.
model: inherit
effort: high
skills:
  - review
disallowedTools: Edit, Write, NotebookEdit
---
