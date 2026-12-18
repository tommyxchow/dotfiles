# Data and migrations

Read this before writing a migration, a query, a mutation, or a hand-run data script, as the global instructions say. The global file keeps expand, migrate, contract for shapes another deploy still reads; this file covers the data inside one database.

- **Migrations can't lose data.** Backfill or remap before tightening `NOT NULL` or a type cast, never drop an enum value that rows still use, and make a destructive change in steps: add, backfill, switch reads, then drop. Don't wrap every DDL statement in `IF [NOT] EXISTS`, so a migration that meets an unexpected state fails loudly; an idempotent wrapper is only for replaying a renumbered migration. On a merge conflict in migrations, keep the base branch's and regenerate your own on top.
- **A hand-run data script lands whole or not at all.** It runs as one transaction, with its checks inside it raising on failure, since a script that half-runs leaves data no migration expects.
- **Soft deletes.** Filter deleted rows on every soft-deletable table in a join, not only the main one, and cascade a soft delete to children in the same transaction.
- **Caps say what they cut.** A capped list, scan, or payload says it is incomplete, with `hasMore`, a cursor, or "at least N", instead of dropping rows silently, since a silent cap looks like complete data.
