# Quickstart: Drag a Spot’s Own Content to Another Spot

## Prerequisites

- JanusGraph and Kubo running as for the other features (see [specs/011-welcome-sign-in/quickstart.md](../011-welcome-sign-in/quickstart.md)).
- `pnpm install` done; signed in on the dev server.

## Automated checks

```sh
pnpm test src/lib/server/moves.test.ts       # moves rank first (R3, contract: moveContent)
pnpm test src/lib/server/listing.test.ts     # Listing.own (data-model)
pnpm test src/lib/drops.svelte.test.ts       # currentTarget, same-Spot no-op, onerror (R1, R4, R5)
pnpm test src/lib/components/FileBrowser.svelte.test.ts   # ⨷ drag attributes, both layouts
pnpm run lint && pnpm run check && pnpm test
```

Expected: all pass. The former `ranks it last … (FR-020)` case now expects first place.

## Manual validation

Use `pnpm dev`. Make `/art` with children `sketches` and `prints`, Contents `a.png` (best) and `b.png`, and give `prints` the Contents `p1.jpg` and `p2.jpg`.

1. **Table layout** (Story 1, Story 2): drag the `⨷` row of `/art`, by its name or its icon, onto the `prints` row. Expect no error. `⨷` now shows `b.png` with 1 choice. `prints` shows `a.png` with 3 choices. Open `/prints` and the Contents table lists `a.png`, `p1.jpg`, `p2.jpg`. Reload and the order is the same.
2. **Icons layout**: drag `⨷`’s picture onto `sketches`. Expect `b.png` to move, and `/art` to show no `⨷`.
3. **Breadcrumb**: in `/art/prints`, drag its `⨷` onto the `art` crumb. Expect the Content in `/art` to be first.
4. **Same Spot** (FR-006): drag `⨷` onto the listing background or onto itself. Expect nothing to happen and no message.
5. **Spot row by name** (R1): drag the `sketches` row by its name onto `prints`. Expect it to move, with no error.
6. **Mounted best Content** (FR-008): mount another author’s layer whose Content ranks first. Expect `⨷` not to drag; clicking still opens screen B.
7. **Screen B** (clarification Q1): drag a Content’s image from screen B onto a breadcrumb. Expect it to rank first there.
8. **Refusals shown** (FR-009): drag a child Spot onto a sibling that already holds a child of the same name. Expect the page’s error message to give the server’s reason, and nothing to move. Drag a link from another tab onto an entry. Expect “This can’t be dropped here.”
