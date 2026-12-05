# Implementation Plan: Own Content Entry

**Branch**: `master` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-own-content-entry/spec.md`

## Summary

Screen A lists a `⨷` entry first when the Spot has children and Contents. Clicking it shows the Spot’s best Content (B), at a new `?best` address. Drops on any entry are placed by file name against the entry.

How it fits together:

- **Addressing**: a new `{ screen: 'best' }` view maps to B, even with children (R1).
- **The entry**: an extra tile built on the client from the listing’s own Contents. It is keyed apart from the children, it can’t be dragged, and its menu has no Spot actions (R2, R4, R5, R6).
- **Drops**: an `entry` placement replaces `version`. A matching name (`ext.ext`, or the entry’s own name) becomes a new Content ranked last. Any other name nests through `addFiles`’s own convention (R3).
- **Unchanged**: no server or schema change, and spec 008’s counts are untouched.

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 (runes, experimental async), Node 24

**Primary Dependencies**: SvelteKit 3. There are no new dependencies.

**Storage**: None changed. Drops write through the existing `addFiles`.

**Testing**: Vitest 4.

- **Server project**: `views.test.ts`.
- **Client project**: `FileBrowser.svelte.test.ts`, which already mocks `listing`, `addFiles`, and `dropGenerator`’s inputs.

**Target Platform**: Evergreen browsers

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: SC-003. The work is one extra tile built from data already loaded, with no extra requests.

**Constraints**:

- Spec 007’s landing rule and every existing address keep their meaning.
- Background drops (`nest`, `alternative`) are unchanged.
- Dropped names are matched by `splitName()`, exactly as `addFiles` splits them.

**Scale/Scope**: 3 modules edited (`views.ts`, `index.ts`, `FileBrowser.svelte`), with their tests.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
| --------- | ---- | ---------- | ----------- |
| I. Public Collaboration | Writes only add | ✅ | ✅ Drops add Contents or Spots through `addFiles`, and nothing is overwritten or removed |
| II. Succinct Code | No dead code or duplication | ✅ | ✅ `version` placement removed; the entry reuses tile markup, the menu and `dropGenerator` |
| III. Thorough Tests | Expected path, edge cases, errors | ✅ | ✅ Tests cover each drop name case, the root, a child named `⨷`, both layouts, the menu, the drag guard, and `?best` round-trips |
| IV. Minimal Comments | Only non-obvious whys | ✅ | ✅ The expected comment explains why `⨷`’s key is `''` |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/009-own-content-entry/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── ui.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── views.ts                        # { screen: 'best' } ↔ ?best → B
├── views.test.ts
├── index.ts                        # Placement 'entry' (replaces 'version'); dropGenerator named & moves
└── components/
    ├── FileBrowser.svelte          # ⨷ tile in both layouts; entries drop by name
    └── FileBrowser.svelte.test.ts
```

**Structure Decision**: A single SvelteKit app. The entry and the drop rule are presentation concerns of screen A, so they live in `FileBrowser.svelte` and `dropGenerator` in `src/lib/index.ts`.

## Complexity Tracking

No violations.
