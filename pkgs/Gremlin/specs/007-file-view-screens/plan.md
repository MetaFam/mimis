# Implementation Plan: File View Screens

**Branch**: `master` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-file-view-screens/spec.md`

## Summary

The file view shows one of five screens at a Spot:

- **A**: its Spots, as icons or a table
- **B**: its best Content
- **C**: its Contents table
- **D**: one Content, or one version of it
- **E**: a Content's versions

How it fits together:

- **State**: a single `View` union replaces the `showContents` boolean and rides in the address's query. A pure `screenOf(listing, view)` decides between A and B from what the Spot holds, and falls back to C with a notice when the address names something that's gone (R1–R3).
- **Versions**: they come from a new `versions` query, which walks a Content's `PREVIOUS` chain (R4). The listing's `Content` gains a version count for C (R5).
- **Menu**: Ctrl+Left Click opens the item menu on every platform by way of `navigateOnClick`'s new `menu` callback. The menu gains "Contents" and "Versions" (R6).
- **Shown Content**: B and D share a new `ContentView`, whose image or caption links to C, or to E when it shows a version (R7).
- **Unchanged**: no graph schema change, and no live updates.

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 (runes, experimental async), Node 24

**Primary Dependencies**: SvelteKit 3 remote functions, Valibot, and gremlin-javascript. There are no new dependencies.

**Storage**: JanusGraph, read-only for this feature. Blob data is on IPFS, shown through `toHTTP()`.

**Testing**: Vitest 4.

- **Server project**: `views.ts`, `navigateOnClick`, and `versions.ts`, the last against JanusGraph in a rolled-back transaction.
- **Client project** (Playwright Chromium): `FileView`, `VersionsTable`, and the page.

**Target Platform**: Evergreen browsers on Linux, Windows, and macOS, plus touch devices (long-press).

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: Moving between B and D needs no extra request. C loads `ranking` as it does today. E is one request, and so is D when it shows a version, to check the cid. Adding the version count adds one `count()` per Content to the listing traversal.

**Constraints**:

- `?contents` addresses keep working.
- Content and version addresses must survive publish and rebuild, so they use the uuid and the cid, not graph ids.
- `query` remotes only, so GET can reach them.
- Drag-to-rank and drop placement are unchanged (FR-009, FR-018).

**Scale/Scope**:

- 2 new components, 2 new server/remote modules, 1 new pure-module expansion (`views.ts`).
- 6 edited components or modules, plus their tests.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
| --- | --- | --- | --- |
| I. Public Collaboration | Public, attributable, append-only | ✅ It reads only | ✅ The history Principle I keeps is now visible (E). Nothing is written, and versions show their author and published state. |
| II. Succinct Code | Smallest correct expression; reuse | ✅ | ✅ One `View` replaces a boolean, and `screenOf()` replaces `showsContents()`. B and D share `ContentView`. The versions lookup reuses `listingAt` and `ownersOf`. `navigateOnClick` gains one option instead of four new handlers. A broken chain throws rather than being coerced. |
| III. Thorough Tests | Tests first; edge cases; every error | ✅ Planned | ✅ quickstart.md maps every FR and story to a test. The edge cases covered are an empty Spot, a Spot with both children and Contents, Unicode, proxies, the unpublished overwrite, stale addresses, and every modifier. Every thrown error (404, branch, unreached Blob, no current Blob) is tested. Traversals run against JanusGraph in a rolled-back transaction. |
| IV. Minimal Comments | Only a non-obvious *why* | ✅ | ✅ The expected comments: why macOS still needs the `contextmenu` path (R6), why a video's caption is the link (R7), and why the chain is ordered in JS (BFS `repeat()`, R4). |
| Tech: remote functions | Valibot input; queries for GET | ✅ | ✅ `versions` is a Valibot-validated `query` |
| Workflow gate | lint, check, and test pass before merge | ✅ | ✅ quickstart.md, “Automated” |

There are no violations.

## Project Structure

### Documentation (this feature)

```text
specs/007-file-view-screens/
├── plan.md
├── research.md          # R1–R10
├── data-model.md        # View, Screen, Content.versions, Version
├── quickstart.md
├── contracts/
│   ├── ui.md            # views.ts, navigateOnClick, components, screens
│   └── versions.md      # versions query remote
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── views.ts                              # View, SPOTS, viewOf, queryOf, screenOf (was CONTENTS, showsContents)
├── views.test.ts                         # NEW
├── index.ts                              # navigateOnClick gains `menu`
├── index.test.ts                         # NEW: navigateOnClick modifiers
├── server/
│   ├── listing.ts                        # contentsOf/rankedContents: `versions` count
│   ├── listing.test.ts                   # version counts
│   ├── versions.ts                       # NEW: versionsOf(), versionsAt()
│   └── versions.test.ts                  # NEW
├── remotes/
│   └── versions.remote.ts                # NEW: versions query, a thin wrapper over versionsAt()
└── components/
    ├── FileBrowser.svelte                # screens A–E via screenOf; item menu entries
    ├── FileView.svelte                   # view binding
    ├── FileView.svelte.test.ts           # breadcrumb landing
    ├── FileBrowser.svelte.test.ts        # US1–US4 screens, menu, drops
    ├── Breadcrumbs.svelte                # facet toggles View
    ├── ChoicesTable.svelte               # row → D, Versions column, row menu
    ├── ContentView.svelte                # NEW: B & D display
    ├── VersionsTable.svelte              # NEW: E
    └── VersionsTable.svelte.test.ts      # NEW: US4
src/routes/[...path]/
├── +page.svelte                          # view ⇄ address
└── page.svelte.test.ts                   # US5
```

**Structure Decision**: The single SvelteKit app, as in the earlier features. The pure logic (`views.ts`, `navigateOnClick`) and the graph read (`versions.ts`) are kept out of components so the server project can test them without a browser.

## Complexity Tracking

There are no constitution violations to justify.
