# Quickstart: Cascade Stage Toggle

## Prerequisites

- JanusGraph and Kubo running, as for the existing server tests.
- `pnpm install` done.

## Automated

```sh
pnpm vitest --run src/lib/pendingTree.test.ts                     # below(): prefix by segment, root, order, Unicode names
pnpm vitest --run src/lib/server/staging.test.ts                  # mixed states, refused id ⇒ nothing changes
pnpm vitest --run src/lib/server/staging.perf.test.ts             # 1,000 ids staged & unstaged < 2 s (SC-002)
pnpm vitest --run src/lib/components/PublishDialog.svelte.test.ts # ctrl/⌘ click, Ctrl+Space, folded, cross-section, failure
pnpm run lint && pnpm run check
```

What to expect: every scenario in [spec.md](../spec.md) User Stories 1–3 has a test, and the cases in the [contract](contracts/cascade-stage.md) tables pass.

## Manual (dev server)

1. Sign in, then make changes under `/docs/`, `/docs/guide/`, `/docs/guide/intro/`, `/docs/api/`, and `/art/`. Open **Publish**.
2. Ctrl-click (⌘-click on macOS) the `docs/` checkbox. All four `docs` rows move to Staged; `art/` stays put.
3. Ctrl-click `docs/` in Staged. All four go back.
4. Plain-click `docs/`. Only `docs/` moves.
5. Fold `docs/`, then Ctrl-click it. Its hidden rows move too, and it stays folded.
6. Tab to `docs/`'s checkbox and press Ctrl+Space. The subtree cascades. Where the OS takes Ctrl+Space or ⌘+Space, see the known limitation in [research.md](research.md) R2.
7. Hover a checkbox. The hint appears.
8. Repeat steps 2 and 6 in Firefox. The label click and the keyboard both cascade.
9. Stop JanusGraph, then Ctrl-click `docs/`. An error shows, and every box keeps its previous state.
