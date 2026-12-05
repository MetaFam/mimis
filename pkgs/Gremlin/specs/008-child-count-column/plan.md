# Implementation Plan: Child Count Column

**Branch**: `007-file-view-screens` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-child-count-column/spec.md`

## Summary

Screen A’s table gains a “Children” column, giving how many entries each listed Spot would show if opened.

How it fits together:

- **Where it’s counted**: `listingAt()` puts a `childCount` on every `Child`, so the count arrives with its row, and every existing listing refresh refreshes it too (R2).
- **How it’s counted**: one batched traversal per listing. It starts from every child’s Spots, keyed as `resolveSpots()` keys a step, follows their mounted layers, and ships only each layer’s link uuids and names (R3).
- **The rule**: a child’s count applies the listing’s own uuid-shadowing rule and merge by name, extracted from `visibleLinks()` so both share it (R1, R4).
- **Display**: the table adds one `count`-classed cell per row (R6).
- **Unchanged**: no schema change, and no change to the icons layout or screens B–E.

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 (runes, experimental async), Node 24

**Primary Dependencies**: SvelteKit 3 remote functions and gremlin-javascript. There are no new dependencies.

**Storage**: JanusGraph, read-only for this feature.

**Testing**: Vitest 4.

- **Server project**: `listing.test.ts` against JanusGraph in rolled-back transactions, plus a new `listing.perf.test.ts`.
- **Client project**: `FileBrowser.svelte.test.ts`.

**Target Platform**: Evergreen browsers (the column is plain table markup).

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: SC-003. One extra traversal per listing, shipping a uuid and a name per grandchild; the perf test measures it (R5).

**Constraints**:

- The count must equal the child’s own listing length (SC-001), so it must follow the listing’s precedence rules exactly.
- `assembleListing()` stays pure and shared with `fsEntries.ts`.
- Test fixtures of `Listing` gain the required field.

**Scale/Scope**:

- 1 server module (`listing.ts`) extended, 1 component (`FileBrowser.svelte`) edited.
- Listing fixtures updated where typed as `Listing` or `Child`: `views.test.ts`, `FileBrowser`, `FileView`, and the page test.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
| --------- | ---- | ---------- | ----------- |
| I. Public Collaboration | Reads only; layers are counted, never copied | ✅ No writes | ✅ Counts read others’ layers through existing mounts |
| II. Succinct Code | No duplicated rules or speculative paths | ✅ | ✅ The uuid rule and start re-keying are shared, not copied (R4); the fast path is deferred until the perf test asks for it (R5) |
| III. Thorough Tests | Expected path, edge cases, errors; real JanusGraph | ✅ | ✅ Counts are checked against real listings across mounts, shared names, renames, moved links, cycles, and Unicode; plus a perf test and UI tests |
| IV. Minimal Comments | Only non-obvious whys | ✅ | ✅ The one why worth noting is the per-start grouping (shared layers rank per child) |

No violations, so Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/008-child-count-column/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── listing.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── server/
│   ├── listing.ts                  # childCount on listingAt()’s children; shared uuid rule & re-keying
│   ├── listing.test.ts             # counts vs child listings; edge cases
│   └── listing.perf.test.ts        # new: SC-003
├── views.test.ts                   # fixtures
└── components/
    ├── FileBrowser.svelte          # “Children” column in screen A’s table
    ├── FileBrowser.svelte.test.ts  # column tests; fixtures
    └── FileView.svelte.test.ts     # fixtures
src/routes/[...path]/page.svelte.test.ts  # fixtures
```

**Structure Decision**: This is a single SvelteKit app. The count lives with the listing it summarizes, in `src/lib/server/listing.ts`, and the remote query passes it through unchanged.

## Complexity Tracking

No violations.
