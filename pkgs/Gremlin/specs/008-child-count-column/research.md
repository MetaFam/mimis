# Research: Child Count Column

## R1 — What “how many children” counts

**Decision**: A listed Spot’s count is the number of entries its own screen A listing would show: the distinct names of the visible `CONTAINS` and `MOUNT` links (those with a `path`) across every Spot that the name merges and every layer those Spots mount, where a link’s uuid is shown only by its highest-precedence layer (FR-013 of spec 005).

**Rationale**: Spec US2 and FR-002 require the count to agree with what opening the Spot shows. `assembleListing()` builds that listing from `visibleLinks()`, which applies the uuid rule over layers in precedence order and then merges by name. Counting by the same rule makes the two agree by construction.

**Alternatives considered**:
- Count the Spot’s own outgoing `CONTAINS` edges in the graph (`inV().out('CONTAINS').count()`): cheap, but it misses mounted layers, same-named Spots in other layers, and mounts, so it disagrees with the listing (rejected by US2).
- Distinct names after deduplicating by uuid in the graph, without precedence: nearly right, but which name a renamed link shows depends on precedence. A link renamed onto a sibling’s name in a higher layer would be miscounted (spec 005 renames).

## R2 — Where the count is computed

**Decision**: `listingAt()` computes it, so each `Child` of a `Listing` carries a `childCount`. The count is part of the `listing` query’s answer.

**Rationale**: The count can never be staler than the row it sits on. Every `listing({ path }).refresh()` already in the app refreshes it with no extra bookkeeping, which keeps US2’s guarantee and FR-007 (the count arrives with its row). The listing already knows each child’s Spots and their precedence keys, which are the starting points the count needs.

**Alternatives considered**:
- A separate `childCounts` query fetched only by the table layout. It would spare the icons layout the cost, but every place that refreshes a listing would also have to refresh it, or the counts could disagree with the rows. The table would also wait on two queries.
- Computing it in `assembleListing()`. That function is pure and is shared with `fsEntries.ts` (the editor’s file system), which has no use for counts.

## R3 — How to count without one listing per child

**Decision**: Use one batched traversal per listing. Gather every listed child’s Spots as `Located` starts, each keyed `[...layer.key, SEGMENT]` with `own` as `resolveSpots()` would set it. Walk `withMounts()` from all of them at once. For each layer reached, project its start, its precedence key, and its visible links as `{ uuid, path }` only, with no Contents. Then group the rows by start in JavaScript, and count each child with the same uuid rule `visibleLinks()` uses.

**Rationale**: This takes one round trip whatever the number of children, ships two small strings per grandchild, and reuses the existing precedence machinery (`withMounts`, `precedence`, `compareKeys`, the uuid rule). Grouping by start keeps each child’s precedence ranking separate, even when two children share a mounted layer.

**Alternatives considered**:
- `listingAt()` for every child: N round trips, each fetching Contents that the count doesn’t need.
- Counting in the graph with `group().by(start)`: the uuid rule depends on comparing precedence keys, which Gremlin can’t do mid-traversal (the same reason `resolveSpots()` steps one segment per traversal).

## R4 — Sharing the uuid rule

**Decision**: Extract the loop in `visibleLinks()` that walks layers in precedence order and skips a uuid that a higher layer already showed into a helper. `visibleLinks()` (listing, renames) and the counter both use it. `layerRows()`’s re-keying of rows after their start likewise becomes a helper, which the count traversal shares.

**Rationale**: Principle II (reuse over duplication). A second copy of FR-013’s rule could drift from the listing’s.

## R5 — Cost

**Decision**: Add a perf test in the style of `publish.perf.test.ts`: 100 listed Spots that contain 10 each, and 1 that contains 1,000. It checks that `listingAt()` with counts finishes within 0.1 s plus the time without them (SC-003) on the test JanusGraph. If it fails, the fallback is to count a child whose name merges a single Spot with no mounted layers using an in-graph `count()`, which needs no precedence. That keeps the batched walk for the merged cases only.

**Rationale**: The common case is a folder in one layer. Measuring first avoids a speculative optimization (Principle II).

## R6 — Display

**Decision**: Screen A’s table gets a `Children` column after `Choices`, with the class `count` like Choices and Size, so it is right-aligned with tabular numerals (FR-005). Every row shows a number; a Spot that contains nothing shows `0` (FR-004).

**Rationale**: It matches the existing count columns, and with no new CSS. Choices sits beside it, so what a Spot holds and what it contains read side by side.
