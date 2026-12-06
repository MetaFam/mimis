# Research: Drag a Spot’s Own Content to Another Spot

## R1. Why the drop says “The dragged item doesn’t say what it is or where it’s from.”

**Finding**: Two causes reach the same `throw` in `dropGenerator().target`’s drop handler ([src/lib/index.ts](../../src/lib/index.ts)):

1. `ownTile()` in [FileBrowser.svelte](../../src/lib/components/FileBrowser.svelte) sets `drag: null`, so the `⨷` row and tile never get `use:dragAs`, `data-kind`, `data-id` or `data-from`. In the table layout the row’s `<a>` is still natively draggable, so a drag starts, `drug` stays `null`, and the drop throws.
2. `source()` records `evt.target` as the dragged element. When a table row is grabbed by its name, `evt.target` is the row’s `<a>`, not the `<tr>` carrying the `data-*` attributes, so the drop throws for a Spot row as well.

**Decision**: Make `⨷` a drag source for its best Content (`data-kind="content"`, `data-id` = the Content’s id, `data-from` = the Spot holding it). Record `evt.currentTarget` (the element the action is attached to) in `source()`, so a drag that starts on any descendant reads the entry’s attributes.

**Alternatives considered**: Marking the row’s `<a>` `draggable="false"` fixes only the link case and leaves other descendants exposed. Walking up from `evt.target` with `closest('[data-kind]')` duplicates what `currentTarget` already gives.

## R2. Telling whether the best Content is the user’s own

**Finding**: Each listed Content carries `spot`, the layer holding it. `layersOf()` rows in [listing.ts](../../src/lib/server/listing.ts) already mark a layer `own` when it is a start Spot reached by `CONTAINS` alone (`keyedAfter()`): the user’s own Spot at that path, not a mounted layer.

**Decision**: `Listing` gains `own: Id | null`, the id of that own layer, set in `assembleListing()`. `⨷` is draggable when the listing isn’t published and `best.spot === here.own`.

**Alternatives considered**: Comparing with `layers[0]` is wrong when the path passes through a mounted link, since the first layer is then another author’s Spot. Looking up owners per Content, as `rankingAt()` does, costs a query per Content on every listing (SC-003). A per-Content `own` flag changes the shape of every Content, children’s included, for one entry’s use.

## R3. Ranking a moved Content first

**Finding**: `relinkContent()` in [moves.ts](../../src/lib/server/moves.ts) calls `hold()` in [edits.ts](../../src/lib/server/edits.ts), which adds the `AS` edge with `after` = the last holding’s uuid. Ranking is a linked list (`rank()` in [rank.ts](../../src/lib/rank.ts)): the head has no `after`.

**Decision**: `hold()` takes `first?: boolean`. When it is set, the new edge has no `after`, and the previous head’s edge gets `after` = the moved Content’s uuid. `relinkContent()` passes `first: true`, so every Content move (from `⨷` or screen B, per clarification Q1) ranks first. The other callers (new uploads in `edits.ts`, fixtures in `testing.ts`) still append last.

**Alternatives considered**: Calling `arrange()` after `hold()` reads every holding twice and rewrites more edges than the one head change needs. A separate `lead()` helper would duplicate `hold()`’s edge creation.

**Merged view**: `overlay()` is unchanged. When the destination’s own head is a proxy `P` of a lower layer’s `X`, the own ranking becomes `[M, P, …]` and `M` joins `P`’s group, shown just before `X`’s place: below `[Y, X, Z]` merges to `[Y, M, P, Z]`. The spec’s FR-007/SC-002 promise first place only where the own Contents rank first.

**Note**: This supersedes spec 004’s FR-020 placement (“ranked last beside a Content of its type”). The test `ranks it last beside a Content of its type (FR-020)` in [moves.test.ts](../../src/lib/server/moves.test.ts) flips to ranking first.

## R4. Drops onto the same Spot (any drag)

**Finding**: Dropping `⨷` on its own entry already does nothing (`moves: false` returns early). Dropping it on the listing’s background resolves `to` to the listed Spot, equal to `from`, and `moveContent` throws `400 The Content is already in that Spot.`

**Decision**: The drop handler returns without moving, refreshing or erroring when `to === from`, for Spots and Contents alike. The server check stays for direct calls.

## R5. Telling the user why a drop failed

**Finding**: `onDrop` is an async event listener, so what it throws becomes an unhandled promise rejection. Nothing in `src` listens for `unhandledrejection`, so neither the fallback message nor a server refusal (`assertOwned`, `409` name taken) reaches the screen. The page shows errors through `errorMsg`, set by the `onerror` prop that FileBrowser and Breadcrumbs already take.

**Decision**: `dropGenerator` takes `onerror?: (msg: string) => void`. `onDrop` wraps its work in `try`/`catch` and reports `isHttpError(err) ? err.body.message : err.message` through it. It rethrows when no `onerror` is given, as FileBrowser’s own handler does. FileBrowser passes its `onerror` to every `dropGenerator` it makes (the page’s and each entry’s), and Breadcrumbs passes its own. The fallback text becomes “This can’t be dropped here.” (FR-009).

**Alternatives considered**: A global `unhandledrejection` listener would also catch unrelated failures and gives no place to choose wording. Returning silently on an unreadable drag would satisfy “unchanged” but not “tell the user”.

## R6. Concurrency

`hold()` reads the head then writes inside the move’s transaction, as it already does for the tail. The known risk of stale reads in a has()+property() pattern is unchanged by this feature. Two simultaneous moves into one Spot can leave two heads, and `rank()` still gives them one order by uuid. No new locking.
