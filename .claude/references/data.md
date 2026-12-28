# Data and migrations

Read this before writing a migration, a query, a mutation, or a hand-run data script, as the global instructions say. The global file keeps expand, migrate, contract for shapes another deploy still reads; this file covers the data inside one database.

- **Migrations can't lose data.** Backfill or remap before tightening `NOT NULL` or a type cast, never drop an enum value that rows still use, and make a destructive change in steps: add, backfill, switch reads, then drop. Don't wrap every DDL statement in `IF [NOT] EXISTS`, so a migration that meets an unexpected state fails loudly; an idempotent wrapper is only for replaying a renumbered migration. On a merge conflict in migrations, keep the base branch's and regenerate your own on top.
- **A hand-run data script lands whole or not at all.** It runs as one transaction, with its checks inside it raising on failure, since a script that half-runs leaves data no migration expects.
- **Two people saving the same record.** A check-then-write runs in one transaction with `SELECT … FOR UPDATE`. A save from a page that may be stale sends the version it opened with, and the server locks the row, re-reads it, and compares before writing.
- **One clock per mutation.** A mutation reads the current time once and passes it to every write it makes, since separate `now()` calls give one action several timestamps and break ordering and "changed together" checks.
- **`LIKE` input.** Escape `%`, `_`, and the escape character in user input before it goes into `LIKE` or `ILIKE`. Parameters stop injection, but a parameterized `%` still matches everything.
- **Soft deletes.** Filter deleted rows on every soft-deletable table in a join, not only the main one, and cascade a soft delete to children in the same transaction.
- **Count the rows a first page loads, not only its requests.** Batching one request per row can still fetch the whole list. A long list fetches details for the rows in view and a few ahead, while totals and sorting still cover the whole set.
- **Caps say what they cut.** A capped list, scan, or payload says it is incomplete, with `hasMore`, a cursor, or "at least N", instead of dropping rows silently, since a silent cap looks like complete data.
