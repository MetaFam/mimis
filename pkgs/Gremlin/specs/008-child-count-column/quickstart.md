# Quickstart: Child Count Column

## Prerequisites

- JanusGraph running for the server tests and `pnpm dev` (see `specs/007-file-view-screens/quickstart.md`).
- `pnpm install` done.

## Automated checks

```sh
pnpm exec vitest run --project server src/lib/server/listing.test.ts
pnpm exec vitest run --project server src/lib/server/listing.perf.test.ts
pnpm exec vitest run --project client src/lib/components/FileBrowser.svelte.test.ts
pnpm run lint && pnpm run check
```

What they prove:

- Listing counts equal the length of each child’s own listing, across a mounted layer, a shared name, a link mount, a renamed link (uuid shadowing), a moved link, a mount cycle, and Unicode names (SC-001, US2).
- Counts are direct children only, and `0` for a Spot holding only Contents (FR-003, FR-004).
- The perf test meets SC-003.
- The table shows a “Children” column, right-aligned, after “Choices”. The icons layout and screens C and E show no such column (FR-001, FR-005, FR-006).

## Manual

1. Run `pnpm dev` and open a folder in the table layout (screen A.b).
2. Every row shows a Children number. Open a row with a non-zero count and count its entries: they match.
3. Open a file-only Spot’s row: its Children reads `0`, and its Choices still counts its Contents.
4. Switch to the icons layout: nothing new appears.
5. Mount another user’s tree into a folder and reload the parent: the folder’s count includes the mounted layer’s distinct names.
