# Implementation Plan: In-Place Stage Toggle

**Branch**: `020-in-place-stage-toggle` (not created; work continues on `master`) | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/020-in-place-stage-toggle/spec.md`

## Summary

The Publish dialog's Staged and Unstaged sections merge into one nested list where a toggled row never moves. Its checkbox turns into a spinner until the change is saved. Ctrl-click cascades as in 016. Two identical button bars, Cancel, Select All, Unselect All, and Publish, replace the mass-toggle checkbox and Close, and Cancel undoes the dialog's changes.

1. **Faster saves**: The `stage` command stops re-walking the tree to refresh `pending()` for every click, which measured ≈200 of ≈420 ms at 1,001 pending Spots. The dialog applies each saved change to its own copy of the list instead (R1, R2).
2. **One list, no moves**: `spots` is a `$state` copy of every pending Spot, nested once. A save only flips `staged`, so rows keep their DOM and position (R2).
3. **Spinner in place**: a saving row's checkbox stays focused with `aria-busy`/`aria-disabled`, and CSS draws the existing animated `spinner.svg` in its box (R4).
4. **Serial queue**: each change shows its spinners at once and joins a one-at-a-time chain of `stage()` calls, avoiding JanusGraph lock contention while keeping the UI responsive. Each step decides, when it runs, which Spots still need changing, and catches its own failure (R3).
5. **One `stage` shape**: `{ stage: Id[], unstage: Id[] }` in one transaction serves clicks, cascades, Select All, Unselect All, and Cancel's undo. `{ ids, staged }` and the unused `{ all: true }` go (R5).
6. **Cancel**: diff against the state captured on open (or after a publish), and send it as one change, then close. ✘ and Escape close without undo (R6).
7. **Buttons**: one snippet rendered above and below the list (R7). Folds are keyed by path alone (R8).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes (`$state`, `$derived`, snippets, `SvelteMap`)

**Primary Dependencies**: SvelteKit 3 remote functions (`command`, `query`), Valibot, and gremlin-javascript. There are no new dependencies.

**Storage**: JanusGraph. The existing `staged` property on Spot vertices is unchanged.

**Testing**: Vitest 4: browser mode in Chromium (`PublishDialog.svelte.test.ts`), plus node tests against a real JanusGraph in rolled-back transactions (`staging.test.ts`, `stage.test.ts`, `staging.perf.test.ts`, `pendingTree.test.ts`).

**Target Platform**: Evergreen browsers. ⌘ stands in for Ctrl on macOS.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: The spinner shows within 0.1 s of a click (SC-001). A single change at 1,000 pending Spots is saved and shown within 1 s (SC-002). Ten rapid clicks all land (SC-003).

**Constraints**: Cascades, Select All, Unselect All, and Cancel are all or nothing (FR-014, FR-016, FR-020). Focus is never lost during a save (FR-011). Requests stay under the 64 KiB Gremlin limit, which `writeAll` already batches for.

**Scale/Scope**: 4 source files change (`PublishDialog.svelte`, `FoldingList.svelte`, `stage.remote.ts`, `staging.ts`), as do 5 test files. `pendingTree.ts` is reused unchanged.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Staging stays a private flag on the user's own pending Spots. Nothing is published, signed, or destroyed differently, and Cancel only restores flags. |
| II. Succinct Code | ✅ | The net code shrinks on the server: one refresh and two input variants are removed, and one variant is added. The client replaces the two-section loop and mass-toggle checkbox with one list and one snippet rendered twice. There are no new abstractions or dependencies, and the existing animated spinner is reused. |
| III. Thorough Tests | ✅ | Tests come first, per R9. Every acceptance scenario gets a browser test with deferred `stage` promises. The node tests run against real JanusGraph: both lists in one transaction, a refused id rolling back both sides, and schema refusals. A perf test covers 1,000 pending. Edge cases include rapid repeat clicks, overlapping cascades, Unicode names and the root row. |
| IV. Minimal Comments | ✅ | Expected why-comments: the serial queue (lock contention, R3), `aria-disabled` rather than `disabled` (focus, R4), and why `stage` no longer refreshes `pending()` (R1). |

**Post-design re-check**: ✅ No violations. The design adds no layers, and the contracts shrink the `stage` interface.

## Project Structure

### Documentation (this feature)

```text
specs/020-in-place-stage-toggle/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── stage.md
│   └── publish-dialog.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── pendingTree.ts                       # unchanged; nest() over the merged list
├── pendingTree.test.ts                  # + interleaved staged & unstaged siblings
├── components/
│   ├── PublishDialog.svelte             # one list; spots/start/saving/queue state; actions snippet ×2; Cancel undo; no #check-all, no Close
│   ├── PublishDialog.svelte.test.ts     # rewritten for one list; spinner, queue, cascade, bars, Cancel, failure
│   └── FoldingList.svelte               # saving prop → aria-busy/aria-disabled + spinner CSS; drop section prop
├── remotes/
│   ├── stage.remote.ts                  # { stage, unstage } schema; no pending().refresh()
│   └── stage.test.ts                    # new input; refusals; no refresh
└── server/
    ├── staging.ts                       # stageSpots({ stage, unstage }) in one pass
    ├── staging.test.ts                  # both lists at once; refused id ⇒ nothing changes
    └── staging.perf.test.ts             # + one Spot at 1,000 pending < 1 s
```

**Structure Decision**: The change stays inside the dialog, its row component, and the one `stage` command they use. `pending()` and `nest()` are reused as they are.

## Complexity Tracking

None.
