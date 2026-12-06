# Implementation Plan: Users Directory Program

**Branch**: `017-users-program` (not created; work continues on `master`) | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/017-users-program/spec.md`

## Summary

`/Mïmis/users/` lists every known user. A path through it opens that user's published tree, keeping the `/Mïmis/users/<address>/` prefix in the URL.

1. **Graph**: Two unowned singletons, a system `Spot` and a `Program{script: 'users'}` linked by `CONTAINS{path: 'users'}`, made on first use (R1).
2. **Resolving**: `published` and `publishedVersions` take an optional `author`. Without one, a `Mïmis` path goes through a new `locate()`:
   - it follows the system folder's `CONTAINS` edges, then runs the Program's script on the rest of the path;
   - a `list` answer gives `{ entries }`;
   - a `walk` answer feeds the unchanged published view, with a new optional starting uuid (R2, R6).
3. **Scripts**: These are modules in `src/lib/programs/`, found with `import.meta.glob` and validated with Valibot. A refusal is an `HttpError` and shows as a plain message (R4). `users.ts` lists `Users −INCLUDES→ User` and walks by lowercase, uppercase or checksummed address (R5).
4. **Root**: The `listing` remote appends a `system` `Mïmis` row with no menu, drag or drop. A new `reservedAt()` refuses `Mïmis` as a root name in `mergePath`, `renameSpot` and `relinkSpot` (R7).
5. **Client**: `publishedOf(params, path)` gives `{ device? }` for author-less `Mïmis` paths, and `queryOf` drops a missing author. `FileBrowser` renders `entries`, `refused` and `missing: 'spot'`. Everything else already follows `published` (R2). No session is needed (R3).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes, Node 24

**Primary Dependencies**: SvelteKit 3 remote functions, gremlin-javascript, Valibot, and viem (`getAddress`, already a dependency). There are no new dependencies.

**Storage**: JanusGraph: a new `Program` label and two singleton vertices. Published trees on IPFS are read through `publishedReader`.

**Testing**: Vitest 4:

- server tests against a real JanusGraph in a rolled-back transaction: `programs.test.ts`, `src/lib/programs/users.test.ts`, and the published, listing, names, renames and moves tests;
- a new `programs.perf.test.ts`;
- client browser-mode tests for `FileBrowser` and the page, which covers breadcrumbs.

**Target Platform**: The SvelteKit server and evergreen browsers

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: 10,000 users listed in under 2 s (SC-002). A walk adds less than 0.5 s over the same published link (SC-003).

**Constraints**:

- Only installed scripts run.
- The system nodes are never published (FR-013) and never owned.
- `/Mïmis/` is read-only (FR-012).
- The URL keeps the full path (FR-014).

**Scale/Scope**:

- New files: `server/programs.ts`, `programs/users.ts`, and their tests.
- Changed: `published.ts` (`from`), `rebuild.ts` (`reader.at` from a uuid), `published.remote.ts`, `listing.remote.ts`, `listing.ts` (`Child.system`), `names.ts`, `janusgraph.ts` (`mergePath`), `renames.ts`, `moves.ts` (`relinkSpot`), `links.ts`, `views.ts`, `FileBrowser.svelte`, `Breadcrumbs.svelte`, `+page.svelte`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Walks show only signed, published trees (Q2). The system nodes are unowned and never published, and nothing private is stored. The list of addresses is public data. |
| II. Succinct Code | ✅ | It reuses the published view whole rather than adding a parallel remote family (R2). The Program abstraction and the optional walk uuid are required by the spec (FR-002 to FR-007, SC-005), so they aren't speculative. The uuid start is about 5 lines over an existing index (R6). The script map is one `import.meta.glob`. |
| III. Thorough Tests | ✅ | Tests are written first. They cover every row of the contract tables, Unicode (NFC and NFD `Mïmis`), address case (lower, upper, checksum, bad checksum, short, no `0x`), received-only users, never-published users, a missing uuid, an uninstalled script, a malformed answer, a throwing script, 10,000 users, and the client renderings. |
| IV. Minimal Comments | ✅ | Expected why-comments: the system Spot has no owner, so commands are refused (R1); `INCLUDES` is used rather than a label scan (R5); and `import.meta.glob` is how Vite bundles dynamic imports (R4). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/017-users-program/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── programs.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── programs/
│   ├── users.ts                         # new: list Users, walk by address
│   └── users.test.ts                    # new
├── server/
│   ├── programs.ts                      # new: SYSTEM, system singletons, scripts map, locate()
│   ├── programs.test.ts                 # new: entries, walks, missing, uninstalled & malformed scripts
│   ├── programs.perf.test.ts            # new: SC-002, SC-003
│   ├── published.ts                     # publishedAt/publishedVersionsAt `from`; Missing 'spot'
│   ├── rebuild.ts                       # reader.at(path, from?)
│   ├── listing.ts                       # Child.system
│   ├── janusgraph.ts                    # mergePath → reservedAt
│   ├── renames.ts                       # renameSpot → reservedAt
│   └── moves.ts                         # relinkSpot to a root → reservedAt
├── remotes/
│   ├── published.remote.ts              # optional author → locate; entries/refused; nearest prefix
│   ├── published.test.ts                # extended
│   ├── listing.remote.ts                # root gets the Mïmis row
│   └── upsertSpot.test.ts               # new: mergePath refuses Mïmis at the root
├── names.ts                             # reservedAt
├── links.ts                             # publishedOf(params, path)
├── views.ts                             # queryOf without author
└── components/
    ├── FileBrowser.svelte               # entries, refused, missing 'spot'; system row inert; author-only reference
    └── Breadcrumbs.svelte               # entries/refused hold nothing (tested in page.svelte.test.ts)
src/routes/[...path]/+page.svelte        # publishedOf with path
```

**Structure Decision**: Program resolution lives in `src/lib/server/programs.ts`, beside `published.ts`, which it feeds. Scripts get their own `src/lib/programs/` folder, which is also what restricts which scripts can run. The client keeps treating the URL path as the source of truth and reuses the published view.

## Spec Deviation

- **Session**: The spec's assumption that `/Mïmis/users/` needs a session is replaced by R3. It is public, like published links, and shows the sign-in banner to visitors. `spec.md`'s Assumptions are updated to match.

## Complexity Tracking

None.
