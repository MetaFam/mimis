# Implementation Plan: Create Missing Root

**Branch**: `018-create-missing-root` (not created; work continues on `master`) | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/018-create-missing-root/spec.md`

## Summary

Today, only the first user to sign in after the server starts gets a root made, because `verifyBase()` keeps one flag for everyone. Some readers, such as `notices`, never ask for a root at all (R1).

- `base()` takes its address and source as arguments.
- `verifyBase(address)` keeps one promise per address, shared while it's in flight and dropped if it fails (R2).
- A new `ownAddress()` gives a request its session address after verifying that address's root. Every remote or endpoint that works on the caller's own tree uses it in place of `getSessionAddress`, and `writeLayer()` is built on it.

There's no schema change. Users known only through received Updates get their root the same way (R4).

## Technical Context

**Language/Version**: TypeScript 6, Node 24

**Primary Dependencies**: SvelteKit 3 remote functions and gremlin-javascript. There are no new dependencies.

**Storage**: JanusGraph, with no new labels or keys (see [data-model.md](data-model.md)).

**Testing**: Vitest 4, server project:

- `janusgraph.test.ts` for `base` and `verifyBase`, in a rolled-back transaction;
- `notices.test.ts` and `stage.test.ts` for the wiring (R5).

**Target Platform**: The SvelteKit Node server

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: A first sign-in reaches `/` in under 2 s (SC-002). After that, one root check per user per process, then none.

**Constraints**:

- One server process (R3).
- No root is made without a session (FR-006).
- An existing root is never replaced (FR-004).

**Scale/Scope**:

- Changed: `janusgraph.ts`;
- 14 call sites: 10 in `src/lib/remotes/` and 4 in `src/routes/api/fs/[...path]/+server.ts`;
- three test files.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | It only adds an empty root and never removes or rewrites anything. No private data. |
| II. Succinct Code | ✅ | It replaces a boolean with a `Map` and adds one small function, `ownAddress`. It removes `checkedBase` and two separate `verifyBase()` calls. There's no cross-process locking until it's needed (R3). |
| III. Thorough Tests | ✅ | Tests are written first. They cover every row of the contract tables: a new user, a received-only user, a returning user, two users in a row, concurrent first calls, a failure followed by a retry, the memo, a visitor and a 401. |
| IV. Minimal Comments | ✅ | One why-comment: the memo shares in-flight promises so a user's first requests make one root (R2). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/018-create-missing-root/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── roots.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/server/
├── janusgraph.ts            # base({ source, address }), verifyBase(address, source), ownAddress(), writeLayer
└── janusgraph.test.ts       # base & verifyBase
src/lib/remotes/
├── notices.remote.ts        # ownAddress()
├── notices.test.ts          # new user gets [], visitor makes nothing
├── stage.remote.ts          # ownAddress({ throw: true })
├── stage.test.ts            # new user can stage
├── pending.remote.ts        # ownAddress; drops verifyBase()
├── ranking.remote.ts        # ownAddress ×2; drops verifyBase()
├── preparePublish.remote.ts, commitPublish.remote.ts, renameSpot.remote.ts,
├── resolveMount.remote.ts, myDevice.remote.ts   # ownAddress({ throw: true })
└── upsertSpot.test.ts       # unchanged mock of writeLayer still holds
src/routes/api/fs/[...path]/+server.ts           # ownAddress({ throw: true }) ×4
```

**Structure Decision**: Everything about roots stays in `janusgraph.ts`, beside `mergeDevice`, `layerOf` and `writeLayer`, which already own them. A separate module would need `janusgraph.ts` to import it for `writeLayer`, and it would import `janusgraph.ts` back.

## Complexity Tracking

None.
