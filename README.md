# Effect Workflow SQLite locking repro

Minimal reproduction for SQLite-backed `@effect/workflow` / `@effect/cluster` usage with a long-lived runner process and concurrent client polling/cancel access.

## Reproduction

```bash
npm install
npm run repro
```

## Expected

Concurrent workflow control-plane access against the same SQLite store should not emit storage-read warnings or `PersistenceError` failures.

## Actual

The repro emits `Could not read messages from storage` warnings from `@effect/cluster`, with `PersistenceError` wrapping `SqliteError: database is locked`, while one process owns the workflow runner and other processes poll or signal the same workflow.

The script exits non-zero after it detects the locking warning:

```text
{"ok":false,"message":"reproduced SQLite persistence warning under concurrent workflow access","sawLockedWarning":true,"sawPersistenceWarning":true}
```

## Versions

- `@effect/workflow`: `0.18.0`
- `@effect/cluster`: `0.58.0`
- `@effect/sql-sqlite-node`: `0.52.0`
- `effect`: `3.21.0`
- Node.js: `v24.14.0`
- OS: `Darwin 25.2.0 arm64`

## Related Issue

Pending.
