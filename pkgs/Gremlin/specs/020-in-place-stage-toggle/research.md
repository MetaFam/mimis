# Research: In-Place Stage Toggle

## R1 — Where a toggle's time goes

**Measured** (local JanusGraph, 1,001 pending Spots seeded flat by `seedWide`, 3 runs each):

| Step | Time |
| --- | --- |
| `pendingSpots()` (one walk of the user's tree) | 195–214 ms |
| `stageSpots({ ids: [one] })` (its own `pendingSpots()` + one write) | 213–229 ms |

A click today costs: `stageSpots` (≈220 ms) + the `stage` command's `void pending().refresh()`, which re-walks the whole tree for the single-flight response (≈200 ms) + the client re-nesting both sections and moving the row's DOM between two `FoldingList`s. Real trees are deeper and hold Contents, so both walks grow with the tree, not with the click.

**Decision**: The `stage` command stops refreshing `pending()`. The dialog keeps its own copy of the pending Spots and applies each saved change to it (R2). One tree walk per click remains, inside `stageSpots`, where it checks the ids are pending (016 R4).

**Rationale**: Halves the server time per click and removes the cross-section DOM move. The dialog already knows exactly what changed: the ids it sent and the state it asked for.

**Alternatives considered**:

- `pending().set(next)` from the command, computing `next` from the list `stageSpots` already read: saves the second walk, but still ships the whole list back on every click and re-renders it; the dialog doesn't need it.
- Dropping `stageSpots`' `pendingSpots()` check too: a further ≈200 ms, but the check is what lets 016 skip `assertOwned` per id and refuse staging Spots with nothing to publish. Out of scope; SC-002's 1 s budget holds with it.
- Who else reads `pending()`: `+page.svelte` only asks whether anything is unpublished, which staging never changes, and it refreshes on its own; `commitPublish` and `ranking` keep their refreshes.

## R2 — The dialog's own state & one list

**Decision**: On open, the dialog awaits `pending()` once and copies `[...staged, ...unstaged]`, sorted by path as `pendingSpots` already sorts, into a `$state` array. It renders one `FoldingList` over `nest(spots)`. A saved change sets `staged` on the affected entries; nothing is re-fetched or re-nested by position, and `FoldingList` keys rows by name, so no row moves (FR-001, FR-005, FR-009).

**Rationale**: The merged list (Clarification Q1) means staging no longer decides where a row sits, so the only thing a save changes is a checkbox.

**Alternatives considered**: Keeping the `{ staged, unstaged }` shape from `pending()`: every toggle would move an entry between arrays and re-nest; nothing reads the split any more. `pending()` keeps returning it, as `+page.svelte` uses it.

## R3 — Many clicks in a row

**Decision**: Each click marks its rows as saving at once, then joins a client-side queue: one `stage()` call at a time, in click order. A row already saving ignores clicks on itself (FR-007). Each queued step works out, when it runs, which of its Spots still differ from the state it asks for, and sends only those (FR-013); so a Ctrl-click covering a descendant still saving from an earlier click toward the opposite state leaves it in the cascade's state, as the spec's edge case requires. Each step catches its own failure, so one failed save doesn't stop the ones queued after it.

**Rationale**: Parallel `stage` transactions each read the whole pending set and write `staged` properties; on the BerkeleyDB-backed JanusGraph, concurrent transactions over overlapping vertices deadlock or fail on lock contention (see the repo's notes on transaction conflicts). Serialising on the client keeps the UI unblocked (SC-003) while the server sees one write at a time. In-order application also makes the final state the last click's.

**Alternatives considered**:

- Parallel requests with server retry: more code, still contention, and out-of-order completion.
- Coalescing queued clicks into one request per batch: fewer round trips, but needs merging opposite intents for the same row and splitting a failure back to its clicks. Revisit only if SC-003 fails.

## R4 — The spinner in place, without losing focus

**Decision**: While saving, the checkbox stays in the DOM and focused, with `aria-busy="true"`, `aria-disabled="true"`, and `aria-describedby` pointing at a visually hidden “Saving…” element in its row; CSS hides its box (`appearance: none`) and draws `src/assets/spinner.svg`, already animated, in the same box through a relative `url()`. The click handler returns early for a busy row. When the save lands, the attributes and the description go and `checked` takes the new state, which assistive technology announces on the focused checkbox (FR-006, FR-007, FR-011). The description is there because screen readers don't reliably announce `aria-busy` on its own.

**Rationale**: Swapping the `<input>` for an `<img>` would drop focus to `<body>` and break Space-toggling; `disabled` also blurs it in most browsers. `aria-disabled` keeps it focusable while saying it can't be used.

**Alternatives considered**: A separate `<img>` beside a visually hidden checkbox: two elements to keep in step, and the row's width shifts.

## R5 — One `stage` input for every case

**Decision**: `stage` takes `{ stage: Id[], unstage: Id[] }`, at least one non-empty, applied in one transaction. A click, a Ctrl-click, Select All, and Unselect All fill one side; Cancel's undo fills both (FR-020). The `{ ids, staged }` and `{ all: true }` inputs go: nothing in the app sends `all` since 016's mass toggle sent ids, and Select All now sends the ids it shows spinners for.

**Rationale**: Cancel needs staging & unstaging in one all-or-nothing change; one shape covering both is smaller than adding a third variant beside two (Principle II).

**Alternatives considered**: Two `stage` calls for Cancel: not atomic, so a failure between them leaves a half-undone dialog. Keeping `{ all: true }` for Select All: it would stage Spots that became pending after the dialog opened, which the user never saw and which show no spinner.

## R6 — Cancel

**Decision**: The dialog records each pending Spot's `staged` when the list loads, and again after a successful publish, as the starting state. Cancel waits for the queue to drain, then sends the Spots whose current state differs from their starting state, staged ones back to unstaged and vice versa, as one `stage` call with every affected row saving. On success it closes the dialog; on failure it stays open with the message (FR-020, FR-021). A Spot toggled there and back matches its start and is left alone. Since the dialog only ever changes its own copy by its own saves, Spots changed in another tab never differ and are left alone too.

**Rationale**: Clarification Q2. Diffing against the start, rather than replaying an undo log, is the smallest correct expression.

**Alternatives considered**: Undoing on ✘ and Escape as well: then staging could never be kept for a later publish; ✘ and Escape keep closing without undo (FR-022).

## R7 — Two button bars

**Decision**: One `{#snippet actions()}` rendered above and below the list, each with Cancel, Select All, Unselect All, and Publish as `type="button"` buttons calling the same functions. The comment form stays at the bottom, and Enter in it still publishes. Disabled states derive from the dialog's state: `saving.size > 0`, `busy`, and counts of staged and unstaged entries (FR-013 – FR-018).

**Rationale**: A snippet guarantees the bars are identical (FR-015) with no duplicated markup.

## R8 — Folds in one list

**Decision**: Fold state is keyed by path alone, and `FOLD_OVER` compares against each row's `pending` count from `nest()` over the merged list. `FoldingList` loses its `section` prop; its `id` defaults to `fold` (FR-004).

## R9 — Tests

**Decision**:

- `PublishDialog.svelte.test.ts` (browser): `stage` mocked with deferred promises, so a test can assert the spinner state (`aria-busy`), that no row's position or order changes, the order of queued calls, the ignored second click, Ctrl-click spinners on the subtree only, failure restoring the boxes, both button bars, their disabled states, Cancel's single diffed call and close, Cancel's failure keeping the dialog open, and ✘ not calling `stage`. Existing two-section assertions are rewritten for one list.
- `pendingTree.test.ts`: `nest()` over a merged list where staged & unstaged siblings interleave.
- `staging.test.ts`, `stage.test.ts` (node, real JanusGraph, rolled back): `{ stage, unstage }` in one transaction, a refused id leaving both sides unchanged, empty input refused by the schema.
- `staging.perf.test.ts`: a one-Spot `stageSpots` at 1,000 pending under 1 s (SC-002, server share).
