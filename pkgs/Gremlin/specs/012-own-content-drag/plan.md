# Implementation Plan: Drag a Spot’s Own Content to Another Spot

**Branch**: `012-own-content-drag` (not created; work continues on the current branch) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-own-content-drag/spec.md`

## Summary

The `⨷` entry (spec 009) can’t be moved. In the table layout it drags as a bare link, and the drop fails with “The dragged item doesn’t say what it is or where it’s from.” The same failure also hits Spot rows grabbed by their name, because the drag records the link and not the row (R1).

1. **Make `⨷` a drag source for its best Content** in both layouts: `data-kind="content"`, with the Content’s id and the Spot holding it. It is draggable only when that Spot is the user’s own, which `Listing` now reports as `own` (R2), and never in a published view.
2. **Read drags from the element that carries the data**: `source()` records `evt.currentTarget`, so a drag that starts on a row’s link still reads the row (R1).
3. **Rank moved Contents first**: `hold()` takes `first`, and `relinkContent()` uses it. Every Content move, from `⨷` or from screen B, puts the moved Content at the head of the destination’s ranking (R3, clarification Q1).
4. **Quiet no-ops and refusals the user sees**: a drop of any item onto the Spot it came from does nothing (R4). Drop errors, which today vanish as unhandled rejections, go to the page’s error message through a new `onerror` option on `dropGenerator`. An unidentifiable drag says “This can’t be dropped here.” and a server refusal gives its own reason (R5).

## Technical Context

**Language/Version**: TypeScript 6, Node 24, Svelte 5 runes with async templates

**Primary Dependencies**: SvelteKit 3 (remote functions), `gremlin`, `valibot`. There are no new dependencies.

**Storage**: JanusGraph. No schema changes; only the `after` property on existing `AS` edges is written differently (see [data-model.md](data-model.md)).

**Testing**:

- Vitest 4.
- Server project: real JanusGraph in rolled-back transactions ([moves.test.ts](../../src/lib/server/moves.test.ts), [listing.test.ts](../../src/lib/server/listing.test.ts)).
- Client project (Playwright Chromium): [drops.svelte.test.ts](../../src/lib/drops.svelte.test.ts) and [FileBrowser.svelte.test.ts](../../src/lib/components/FileBrowser.svelte.test.ts), with remotes mocked.

**Target Platform**: Node server with `ssr = false`; evergreen browsers (HTML5 drag & drop).

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: Listings no slower (spec 009 SC-003). `Listing.own` is derived from rows already fetched, with no extra query. A move adds at most one edge write.

**Constraints**: Commands only from POST (already so for `moveContent`). Ownership checks are unchanged (`assertOwned`).

**Scale/Scope**: About 6 source files and 4 test files.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | A move adds and retires `AS` edges as before. Published edges still leave `REMOVED` markers. Others’ layers can’t be dragged from (FR-008), and the server still refuses them. |
| II. Succinct Code | ✅ | It reuses `hold()` (one flag), the existing `drag` slot on tiles, and layer rows already marked `own`. There is no new helper or remote. |
| III. Thorough Tests | ✅ | Tests are written first for: head insertion into an empty Spot, a one-item Spot, and a many-item Spot; source relinking; `Listing.own` for own, mounted, and through-link paths; drag from a row’s descendant; same-Spot no-op; the new message; `⨷` attributes in both layouts, and their absence when the best Content is mounted or the view is published. |
| IV. Minimal Comments | ✅ | Comments explain only the why, e.g. why `currentTarget` rather than `target`. |

**Post-design re-check**: ✅ No violations; Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/012-own-content-drag/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── drag-and-move.md # Phase 1
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/lib/
├── index.ts                         # source(): currentTarget; target(): same-Spot no-op, onerror, new message
├── server/
│   ├── edits.ts                     # hold({ first })
│   ├── moves.ts                     # relinkContent → first: true
│   └── listing.ts                   # Listing.own from layer rows
└── components/
    ├── FileBrowser.svelte           # ownTile(): drag as content when best.spot === here.own; onerror to every dropGenerator
    └── Breadcrumbs.svelte           # onerror to its dropGenerator

tests (co-located):
├── src/lib/server/moves.test.ts     # FR-020 case flips to first; head cases
├── src/lib/server/edits.test.ts     # hold({ first })
├── src/lib/server/listing.test.ts   # Listing.own
├── src/lib/drops.svelte.test.ts     # descendant drag, no-op, message, content move
└── src/lib/components/FileBrowser.svelte.test.ts  # ⨷ attributes (replaces “keeps ⨷ from being dragged”)
```

**Structure Decision**: A single SvelteKit app, with tests next to their sources as in earlier features. No new modules.

## Cross-spec effects

- Spec 004 FR-020 (a moved Content ranks last beside one of its type) is superseded: moved Contents rank first.
- Spec 009 FR-008 is revised as the spec’s FR-011 states. Its test `keeps ⨷ from being dragged as a Spot` becomes “drags ⨷ as its best Content, never as a Spot”.

## Complexity Tracking

None.
