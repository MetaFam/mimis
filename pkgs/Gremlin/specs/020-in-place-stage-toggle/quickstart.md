# Quickstart: In-Place Stage Toggle

## Prerequisites

- `docker compose up -d janusgraph` (the tests and the app need it on `ws://localhost:8182/gremlin`), with the schema applied: `scripts/janus-schema.sh`.
- `.env.local` with the JanusGraph credentials, as for any other feature.
- A wallet that can sign in, for the manual steps.

## Automated checks

```bash
pnpm vitest --run --project client src/lib/components/PublishDialog.svelte.test.ts
pnpm vitest --run --project server src/lib/pendingTree.test.ts src/lib/server/staging.test.ts src/lib/remotes/stage.test.ts
pnpm vitest --run --project server src/lib/server/staging.perf.test.ts   # SC-002, server share
pnpm run lint && pnpm run check
```

All pass. The dialog tests cover each acceptance scenario of US1–US3 against [contracts/publish-dialog.md](contracts/publish-dialog.md); the node tests cover [contracts/stage.md](contracts/stage.md).

## Manual walk-through

1. `pnpm dev`, sign in, and make a few hundred pending Spots, e.g. by dropping a directory of files into a folder.
2. Open **Publish**. **Expect**: one nested list, no Staged/Unstaged headings, staged rows ticked, the four buttons above and below the list.
3. Click a row's checkbox in the middle of the list. **Expect**: a spinner in place of the box at once; nothing moves; the box comes back ticked within about a second.
4. Click five rows quickly. **Expect**: five spinners at once, settling one by one, all ticked.
5. Ctrl-click (⌘-click on macOS) a folder's checkbox. **Expect**: spinners on the folder and its pending descendants only; all end in the folder's new state. Fold the folder first and repeat: it stays folded.
6. Press **Unselect All** at the bottom, then **Select All** at the top. **Expect**: spinners on every changing row; the other buttons disabled until they settle.
7. Note which rows are ticked, change several, press **Cancel**, and reopen **Publish**. **Expect**: the rows are ticked exactly as noted.
8. Change a row and close with **✘**, then reopen. **Expect**: the change is kept.
9. Stop JanusGraph (`docker compose stop janusgraph`), click a row, then start it again. **Expect**: the box comes back as it was, with an error message.
10. With a screen reader, tab to a checkbox and press Space. **Expect**: focus stays on it while busy, and its new state is announced once saved.
