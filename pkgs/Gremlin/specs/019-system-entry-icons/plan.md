# Implementation Plan: System Entry Icons

**Branch**: `019-system-entry-icons` (not created; work continues on `master`) | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/019-system-entry-icons/spec.md`

## Summary

The feature has three parts.

1. **System pictures (R1, R2)**:
   - two files in the system's folder, `/Mïmis/icons/home` and `/Mïmis/icons/users`, seeded from `well.svg` and `users.svg`;
   - shown by the entry sharing each one's name, with `home` for `Mïmis` itself.
2. **User pictures (R3)**:
   - A GET endpoint, `/api/picture/[...path]`, runs `locate`. For a walk, it reads the owner's published root and redirects to its best Content if that is an image, or answers `404`.
   - Program entry tiles use it with `loading="lazy"` and a folder-icon fallback.
3. **Program listings as tiles (R4)**, plus moving `toHTTP` into its own module (R5).

Spec 017's system folder gains `icons`, and stays ownerless and read-only. Making `Mïmis` a mount in each root was considered and not adopted (R7).

**Changed 2026-12-20**: the system pictures were two settings until then. The parts of this plan and of tasks.md that name `mimisIcon`, `usersIcon` or `systemIcon` describe that version; see research R1 and R2.

## Technical Context

**Language/Version**: TypeScript 6, Node 24, Svelte 5 runes

**Primary Dependencies**: SvelteKit 3 (remote functions, `+server.ts`), gremlin-javascript and Valibot. There are no new dependencies.

**Storage**:

- **JanusGraph**: no new labels or keys.
- **Settings**: two new keys.

See [data-model.md](data-model.md).

**Testing**: Vitest 4.

- **Server project**, against a real JanusGraph in rolled-back transactions, with real Update encodings through `publishTree` and `memoryBlocks`:
  - `index.test.ts`: `toHTTP`'s new module;
  - `icons.test.ts`: `systemIcon`;
  - `programs.test.ts`: `pictureOf`;
  - `published.test.ts`: unchanged, as the guard for the `publishTree` extension;
  - the endpoint's `server.test.ts`: every row of [contracts/pictures.md](contracts/pictures.md), and a second Program;
  - `programs.perf.test.ts`: the listing time is unchanged, and 20 pictures resolve within 2 s.
- **Client project**:
  - `FileBrowser.svelte.test.ts`: tiles, pictures, lazy loading and the fallback;
  - `ConfigDialog.svelte.test.ts`: the new fields.

**Target Platform**: The SvelteKit Node server and evergreen browsers

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**:

- `/Mïmis/users/` names are as fast as now (SC-002).
- Pictures in view appear within 2 s, at one walk and one root read per visible user.

**Constraints**:

- **Off the site's origin**: pictures never load from it (R3).
- **Published only**: no unpublished state is shown (FR-010).

**Scale/Scope**:

- **New**:
  - `src/lib/gateway.ts`;
  - `src/routes/api/picture/[...path]/+server.ts` and its test;
  - `src/lib/icons.test.ts`.
- **Changed**:
  - `env.ts` and `settings.svelte.ts`;
  - `ConfigDialog.svelte`;
  - `icons.ts`, `index.ts` and `names.ts`;
  - `programs.ts` and `testing.ts`;
  - `FileBrowser.svelte`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Pictures are read from signed, published Updates only. Nothing private is stored. The system pictures are per-browser settings, not content. |
| II. Succinct Code | ✅ | No new graph structure, and 017's system folder is unchanged. Laziness and fallback are `loading="lazy"` and one `error` handler. The endpoint reuses `locate` and `publishedAt` with no copied walk code. One `layout` snippet serves both listing kinds. `toHTTP` moves rather than being duplicated (R5). |
| III. Thorough Tests | ✅ | Tests are written first. They cover every endpoint response, including each thrown status, several devices, several root Contents, a walk to a uuid, a second Program, both layouts, the fallback and the settings. |
| IV. Minimal Comments | ✅ | Two why-comments. The endpoint redirects rather than streams (R3). `fallback` is only for computed entries (R4). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/019-system-entry-icons/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── pictures.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/env.ts                                   # PUBLIC_MIMIS_ICON, PUBLIC_USERS_ICON
src/lib/
├── settings.svelte.ts                       # mimisIcon, usersIcon (R1)
├── gateway.ts                               # toHTTP, moved (R5)
├── index.ts (+ test)                        # re-exports toHTTP
├── icons.ts, icons.test.ts                  # systemIcon (R2)
├── names.ts                                 # USERS (R2)
├── components/
│   ├── ConfigDialog.svelte (+ test)         # "Icons" fieldset
│   └── FileBrowser.svelte (+ test)          # layout snippet, entryTile, fallback, lazy, system rows (R4)
└── server/
    ├── programs.ts (+ test, perf test)      # USERS in systemSpot, pictureOf (R2, R3)
    └── testing.ts                           # publishTree root contents
src/routes/api/picture/[...path]/
├── +server.ts                               # GET → 302 | 404 (R3)
└── server.test.ts
```

**Structure Decision**: `pictureOf` stays in `programs.ts` beside `locate`, which the endpoint pairs it with. The endpoint is a `+server.ts` rather than a remote, because an `<img src>` needs a plain GET URL. Name constants stay in `names.ts`, which both the client and the server import.

## Complexity Tracking

None.
