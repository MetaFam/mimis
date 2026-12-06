# Research: Cascade Stage Toggle

## R1 — Where the subtree is found

**Decision**: The dialog collects the ids itself. A new pure `below(spots, path)` in `src/lib/pendingTree.ts` returns the pending Spots whose path strictly extends `path`. The dialog runs it over `[...staged, ...unstaged]` and sends `stage({ ids: [spot.id, ...below], staged })` through the existing command.

**Rationale**: `pending()` already gives the dialog every pending Spot with its full path, in both sections, and it is refreshed when the dialog opens and after every stage. So the subtree needs no graph traversal, and searching both lists covers descendants in the other section, folded rows and context gaps (FR-002) at no extra cost. The `stage` schema already takes a list of ids, so the command's interface does not change.

**Alternatives considered**: A server-side `{ id, staged, subtree: true }` variant would also catch a descendant that became pending after the dialog loaded. That race is harmless: the new Spot just keeps its default unstaged state and shows up on the next refresh. The variant would add a schema branch and a second subtree walk for no visible gain. Walking the `Row` tree from `nest()` was also rejected, because each section has its own tree and would miss descendants in the other one.

## R2 — Detecting the modifier

**Decision**: Replace the checkbox's `onchange` with `onclick` and read `evt.ctrlKey || evt.metaKey`. For the keyboard, an `onkeydown` handler on the checkbox catches Space with Ctrl or ⌘, calls `preventDefault()`, and stages with the cascade (FR-008).

**Rationale**: `change` is a plain `Event` and carries no modifier keys, while `click` is a `MouseEvent`. Clicking the label text forwards a click to the checkbox, and Chromium copies the original modifiers onto it. Firefox's click synthesized from a keyboard Space is not guaranteed to carry them, so Space is handled explicitly instead. Calling `preventDefault()` on the `keydown` stops the browser from activating the checkbox natively, so it does not also toggle. ⌘ (`metaKey`) covers macOS, where Ctrl-click opens the context menu and never fires `click`.

**Known limitation**: By default, macOS uses ⌃Space to switch input sources and ⌘Space for Spotlight. Some Linux input methods also take Ctrl+Space. Where the OS takes the key, the cascade is unavailable from the keyboard, and pointer users are unaffected. If that matters, the spec can add Ctrl/⌘+Enter, which has no default on a checkbox outside a form. This plan does not add it.

**Alternatives considered**: Tracking the modifier state globally from `keydown` and `keyup` would be more code, and it goes stale when focus leaves the window. Putting `pointerdown` on the label would miss keyboard use entirely.

## R3 — The checkbox shows the server's state

**Decision**: The `onclick` handler calls `evt.preventDefault()`, so the browser reverts the native toggle. The box changes only when `lists = pending()` brings back the new state.

**Rationale**: FR-006 requires the rows to show their previous states after a failure. Svelte 5's `checked={…}` remembers the last value it set and skips setting the same value again. So once a box has toggled itself natively, a failed stage leaves it showing the wrong state, which is already true of plain clicks today. If the native toggle is canceled, the DOM never moves ahead of the data. The cost is that the tick appears when the server answers rather than right away. That is the same moment the row moves to the other section anyway.

**Alternatives considered**: Re-fetching `pending()` on failure doesn't help, because the value Svelte would set is the same `false` it set before. Using `bind:checked` with a local mirror state would add state for a value the server already owns.

## R4 — Server cost and atomicity

**Decision**:

1. In `stageSpots`, call `assertOwned` only for ids that are not in the user's pending set. The 400 for staging a Spot that isn't pending stays.
2. The `stage` remote runs `stageSpots` inside `inTransaction`, so writes of more than 100 ids, which `writeAll` splits across requests, commit together.

**Rationale**: `pendingSpots({ address })` comes from `treeOf`, which walks `CONTAINS` from the user's own root. Every pending id is therefore in the user's tree by construction, and `assertOwned` adds nothing for those ids. It does cost an `ownersOf` traversal per id, run one after another, which is roughly 1,000 round trips for a large import and would break SC-002. All the checks already run before any write, so a refusal (403 or 400) changes nothing. `writeAll` sends 100 writes per request, so without a transaction a failure on a later request would leave earlier batches committed, which breaks FR-006. `inTransaction` already exists, and it rolls back and swallows the close error when a commit fails.

**Alternatives considered**: Running `assertOwned` in parallel with `Promise.all` would still cost a traversal per id. Raising `WRITES_PER_REQUEST` runs into the server's 64 KiB request limit. The `{ all: true }` path benefits from the transaction too, and its behavior doesn't change.

## R5 — The hint (FR-009)

**Decision**: Give each pending row's `<label>` a `title`: “Ctrl- or ⌘-click to set everything below too”.

**Rationale**: The hint is visible on hover and read by assistive technology, and it adds nothing to the row's layout. It goes on every pending row, not only those with children in the same section, because a row's descendants may be shown only in the other section.
