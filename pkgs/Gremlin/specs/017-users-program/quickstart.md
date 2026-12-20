# Quickstart: Users Directory Program

## Prerequisites

- JanusGraph and Kubo running, as for the existing server tests.
- `pnpm install` done.

## Automated

```sh
npx vitest run --project server src/lib/programs/ src/lib/server/programs.test.ts src/lib/server/published.test.ts src/lib/remotes/published.test.ts src/lib/server/listing.test.ts src/lib/names.test.ts src/lib/server/renames.test.ts src/lib/server/moves.test.ts src/lib/links.test.ts
npx vitest run --project server src/lib/server/programs.perf.test.ts   # 10,000 users listed < 2 s; walk overhead < 0.5 s (SC-002, SC-003)
npx vitest run --project client src/lib/components/FileBrowser.svelte.test.ts 'src/routes/[...path]/page.svelte.test.ts'
pnpm run lint && pnpm run check
```

What to expect: every acceptance scenario in [spec.md](../spec.md) has a test, and the tables in [contracts/programs.md](contracts/programs.md) pass.

## Manual (dev server)

1. Sign in as A. `/` lists `Mïmis/` last, with no ⋮ menu, and it can't be dragged or dropped on.
2. Try to add a folder named `Mïmis` at `/`. It's refused as the system's folder. Add one inside `/docs/`, where it's fine.
3. Open `/Mïmis/`, which lists `users/`. Open `/Mïmis/users/`, which lists A and every other known address, checksummed.
4. As B, publish `/docs/guide/intro`, then add `/docs/draft` without publishing it.
5. As A, open `/Mïmis/users/<B lowercase>/docs/guide/` and then the checksummed form. Both list `intro`, and `/Mïmis/users/<B>/docs/` doesn't list `draft`.
6. Open a file there, and use the breadcrumbs. The URL keeps `/Mïmis/users/<B>/`, and nothing offers to edit.
7. Change one letter's case in B's checksummed address. The page says it isn't a valid address. Change a digit instead. The page says no such user is known.
8. Sign out, then reopen step 5's URL. It shows the folder with the sign-in banner above it.
