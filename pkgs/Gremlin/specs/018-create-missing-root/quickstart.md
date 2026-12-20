# Quickstart: Create Missing Root

## Prerequisites

- JanusGraph and Kubo running, as for the existing server tests.
- `pnpm install` done.

## Automated

```sh
npx vitest run --project server src/lib/server/janusgraph.test.ts src/lib/remotes/notices.test.ts src/lib/remotes/stage.test.ts src/lib/remotes/upsertSpot.test.ts
pnpm run lint && pnpm run check
```

What to expect: the rows of the tables in [contracts/roots.md](contracts/roots.md) and [data-model.md](data-model.md) each have a passing test.

## Manual (dev server)

1. Start the dev server and sign in as A. `/` lists A's tree.
2. Without restarting, sign out and sign in with a wallet that has never been used here. `/` lists only `Mïmis/`, and there's no "No root Spot" message.
3. Add `/notes/`. It appears, and it isn't in A's tree when you sign in as A again.
4. As the new user, open Publish. It shows no changes, or `notes/`, and no error.
5. Restart the server, sign in as the new user, and check that `/notes/` is still there.
