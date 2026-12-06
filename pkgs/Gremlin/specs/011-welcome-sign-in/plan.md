# Implementation Plan: Welcome, Sign-In, & Published Links

**Branch**: `011-welcome-sign-in` (not created; work continues on the current branch) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/011-welcome-sign-in/spec.md`

## Summary

Two changes to what a visitor without a session can do.

1. **Welcome instead of a dead end.** A boundary in the root layout catches the 401 that every session-bound query throws, & renders a welcome view instead. The view explains Mïmis & has a wallet sign-in button. Signing in resets the boundary, so the visitor lands where they were going. One mechanism covers first visits, deep links, `/graph`, & sessions that expire (R1, R2).
2. **Published links.** `mïmis://<address>@<device>/path/`, also written `mimis://` or `web+mimis://`, opens at `/path/?author=…&device=…`.
   - The page shows the file in its folder, read-only, as rebuilt from that device’s latest signed Update, & needs no session (R3, R4).
   - The reading is split out of `rebuild()` into a cached, per-head reader. It folds only the Spots on the path & their children, so a link costs the depth of the view, not the size of the tree (R5).
   - The existing file view renders the result through an optional `published` prop that swaps its data source & leaves out editing (R6, R7).
   - Mounts are listed, not merged in (FR-018).
   - A link with no device, or one the author doesn’t have, opens a conglomeration: the path read in every one of the author’s devices’ latest trees, with the folders merged by name & every file listed with its device (R13).
   - Authors can copy both forms of a link, & the site can register as the browser’s `web+mimis` handler (R8, R9).

## Technical Context

**Language/Version**: TypeScript 6, Node 24, Svelte 5 runes with async templates

**Primary Dependencies**: SvelteKit 3 (remote functions, `<svelte:boundary>`), `viem` / `@wagmi/core` / Reown AppKit (SIWE), `@ipld/dag-cbor`, `multiformats`, `valibot`, `gremlin`. There are no new dependencies.

**Storage**:

- JanusGraph, read-only for this feature: `User` → `Device` → `Updates` → `Update` for heads.
- IPFS through Kubo, for published blocks.
- No schema changes.

**Testing**:

- Vitest 4.
- Server project: real JanusGraph in rolled-back transactions; real DAG-CBOR in `memoryBlocks()`, filled by the real `prepare` / `commit`.
- Client project (Playwright Chromium, `vitest-browser-svelte`): components & the page, with remotes mocked & `SIWE.stub.svelte`.

**Target Platform**: Node server with `ssr = false`; evergreen browsers. Registering a `web+` handler works in Chromium & Firefox; Safari hides the button.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**:

- SC-004: the welcome view appears in ≤ 2 s; it is client-only, with one failed query.
- SC-006: a published link renders in ≤ 3 s. `published.perf.test.ts` checks a 1,000-child folder at depth 3 over a 50-Update chain, cold & warm.
- SC-008: a conglomeration across 10 devices renders in ≤ 3 s, checked in the same perf test.

**Constraints**:

- Published reads never touch the working graph below `Update` (FR-011).
- Requests to Gremlin stay under 64 KiB.
- The reader cache is bounded to 8 heads.
- Inputs are validated before any read (R12).

**Scale/Scope**:

- **New**: `links.ts`, `signin.ts`, `server/published.ts`, `published.remote.ts`, `myDevice.remote.ts`, `Welcome.svelte`, `SessionBoundary.svelte`.
- **Edited**:
  - `rebuild.ts` (reader split), `views.ts` (published parameters), `updates.ts` (device ids are lowercase UUIDs)
  - `SIWE.svelte`, `+layout.svelte`, `[...path]/+page.svelte`, `ConfigDialog.svelte`
  - `FileView`, `FileBrowser`, `Breadcrumbs`, `ChoicesTable`, `VersionsTable` (the `published` prop)
- Each new or edited module gets tests.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
| --------- | ---- | ---------- | ----------- |
| I. Public Collaboration | Public, signed, additive; no private data; no trusted server | ✅ | ✅ Published links show only signed, content-addressed blocks reachable from a recorded Update. Unpublished working state is never exposed (FR-011). Nothing is written. Mounts of others’ trees are named with their creators, not copied in. |
| II. Succinct Code | Smallest correct change; reuse | ✅ | ✅ One boundary replaces per-page session checks. The file view is reused through one prop, not duplicated. `rebuild()` becomes the reader’s full walk rather than a second implementation. Legitimate misses are a result union; corrupt data throws. |
| III. Thorough Tests | Expected path, edges, every error; real graph & encodings | ✅ | ✅ Tests cover link parsing for all three schemes, NFC & decomposed `ï`, mixed case, Unicode & percent-encoded paths, & each rejection; head selection across Devices & received Updates; every `missing` case, with `nearest`; published versus working state; mounts listed but not merged; resolved & unresolved proxies; reader caching & `rebuild()` equivalence; the boundary’s 401-versus-other split; cancelled, rejected & failed sign-in; `author` & `device` surviving navigation; the perf bound. |
| IV. Minimal Comments | Only non-obvious whys | ✅ | ✅ The expected comments cover why links are parsed by hand (the URL parser rejects a non-ASCII scheme), why one `SIWE` is mounted at a time, & why the reader cache never invalidates. |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/011-welcome-sign-in/
├── plan.md              # This file
├── research.md          # Phase 0: R1–R12
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── links.md         # Mïmis link grammar & site URL conversion
│   ├── remotes.md       # published, publishedVersions, myDevice
│   └── ui.md            # layout boundary, Welcome, page & component props
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── lib/
│   ├── links.ts                     # new: parseLink, formatLink, siteURL, publishedOf
│   ├── links.test.ts                # new
│   ├── views.ts                     # queryOf/addressOf keep author & device
│   ├── updates.ts                   # an Update’s device must be a lowercase UUID
│   ├── signin.ts                    # new: noteFor(error), the sign-in notes
│   ├── signin.test.ts               # new
│   ├── views.test.ts
│   ├── server/
│   │   ├── rebuild.ts               # publishedReader(); rebuild() as its full walk
│   │   ├── rebuild.test.ts
│   │   ├── published.ts             # new: headOf, creatorHeads, publishedAt (incl. conglomerations), publishedVersionsAt, readerFor
│   │   ├── published.test.ts        # new
│   │   └── published.perf.test.ts   # new: SC-006
│   ├── remotes/
│   │   ├── published.remote.ts      # new: published, publishedVersions (no session)
│   │   ├── published.test.ts        # new: the remotes’ error paths
│   │   └── myDevice.remote.ts       # new
│   └── components/
│       ├── Welcome.svelte           # new
│       ├── Welcome.svelte.test.ts   # new
│       ├── SessionBoundary.svelte   # new: the 401 boundary, rendered by +layout.svelte
│       ├── SessionBoundary.svelte.test.ts # new
│       ├── SIWE.svelte              # onerror, rejection handling
│       ├── ConfigDialog.svelte      # “Open Mïmis links here”
│       ├── FileView.svelte          # published prop
│       ├── FileBrowser.svelte       # published prop, read-only, mounts & unresolved
│       ├── Breadcrumbs.svelte       # published prop
│       ├── ChoicesTable.svelte      # published prop: no ranking controls
│       └── VersionsTable.svelte     # published prop
└── routes/
    ├── +layout.svelte               # wraps the pages in SessionBoundary
    └── [...path]/
        ├── +page.svelte             # ?link=, published mode, copy links, pasted links
        └── page.svelte.test.ts
```

**Structure Decision**: The existing single SvelteKit app. Server logic goes in `src/lib/server/`, exposed through remote functions in `src/lib/remotes/`. UI is in `src/lib/components/` & `src/routes/`, and tests sit beside the modules they cover, as in every earlier feature.

## Phase 0: Research

See [research.md](research.md). The decisions:

- **R1**: a 401 boundary in the root layout.
- **R2**: one `SIWE` instance, & plain sign-in notes.
- **R3**: link parsing by hand.
- **R4**: a device’s head is its highest-sequence recorded `Update`.
- **R5**: a lazy, cached reader.
- **R6**: the file view reused through a `published` prop.
- **R7**: published versions come from Blob chains.
- **R8**: registering `web+mimis`.
- **R9**: `myDevice` for copying links.
- **R10**: a result union for misses.
- **R11**: no editor change.
- **R12**: unauthenticated reads of immutable public data only.
- **R13**: a conglomeration reads every device’s latest tree at the path, merging folders by name & listing every file with its device.

Nothing is left marked NEEDS CLARIFICATION.

## Phase 1: Design & Contracts

- [data-model.md](data-model.md): the link, the published reference, `PublishedResult` / `PublishedListing` / `Conglomeration`, the reader, & the client’s session states.
- [contracts/links.md](contracts/links.md): grammar, conversions, & rejections.
- [contracts/remotes.md](contracts/remotes.md): `published`, `publishedVersions`, `myDevice`.
- [contracts/ui.md](contracts/ui.md): the boundary, `Welcome`, the page’s URL handling, & the components’ `published` prop.
- [quickstart.md](quickstart.md): automated & manual validation, by user story.

**Post-design Constitution Check**: passes (table above).

## Complexity Tracking

No constitution violations to justify.
