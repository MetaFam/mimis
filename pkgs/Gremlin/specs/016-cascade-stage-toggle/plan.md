# Implementation Plan: Cascade Stage Toggle

**Branch**: `016-cascade-stage-toggle` (not created; work continues on the current branch) | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/016-cascade-stage-toggle/spec.md`

## Summary

A Ctrl-click or ⌘-click on a pending row's include checkbox in Publish sets that Spot and every pending Spot below it to the clicked Spot's new state.

1. **Subtree on the client**: A new `below(spots, path)` in `pendingTree.ts` picks the descendants from both sections of the dialog's `pending()` lists. The dialog sends them through the unchanged `stage({ ids, staged })` (R1).
2. **Modifier**: `FoldingList` swaps `onchange` for `onclick`, reading `ctrlKey || metaKey`, and adds a `keydown` handler for Ctrl/⌘+Space. Both call `onstage(spot, cascade)` (R2).
3. **The box follows the server**: The click handler cancels the native toggle, so a failed stage leaves every box as it was (R3, FR-006).
4. **Server**: `stageSpots` skips `assertOwned` for pending ids, which are owned by construction, and the `stage` remote wraps the call in `inTransaction` so writes split across requests commit together (R4).
5. **Hint**: A `title` on each pending row's label (R5).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes

**Primary Dependencies**: SvelteKit 3 remote functions, gremlin-javascript, and Valibot. There are no new dependencies.

**Storage**: JanusGraph. The existing `staged` property is unchanged.

**Testing**: Vitest 4: node tests against a real JanusGraph in a rolled-back transaction (`staging.test.ts`, a new `staging.perf.test.ts`), unit tests (`pendingTree.test.ts`), and browser mode in Chromium (`PublishDialog.svelte.test.ts`).

**Target Platform**: Evergreen browsers. ⌘ covers macOS.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: A 1,000-Spot cascade shows its result within 2 s (SC-002).

**Constraints**: All or nothing (FR-006). A plain click is unchanged (FR-005). Requests stay under the 64 KiB limit, which `writeAll` already batches for.

**Scale/Scope**: 5 source files (`pendingTree.ts`, `FoldingList.svelte`, `PublishDialog.svelte`, `staging.ts`, `stage.remote.ts`), 3 test files extended, and 1 new perf test.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Staging is a private flag for the user's own pending Spots. Nothing is published, signed or destroyed differently. |
| II. Succinct Code | ✅ | One small pure function, one handler swap and one keydown handler. The command interface is reused. The server change removes redundant ownership traversals. |
| III. Thorough Tests | ✅ | Tests are written first. `below()` covers prefix-by-segment (`doc` vs `docs`), the root, order and Unicode names. The server tests cover mixed states, a refused id among many leaving nothing staged, and 1,000 ids under 2 s against real JanusGraph. The dialog tests cover Ctrl-click, ⌘-click, a label click, Ctrl+Space, a plain click, folded descendants, descendants in the other section, a context gap, and the boxes after a failure. |
| IV. Minimal Comments | ✅ | Expected why-comments: why pending ids skip `assertOwned` (R4), and why the click's toggle is canceled (R3). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/016-cascade-stage-toggle/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── cascade-stage.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── pendingTree.ts                       # + below(spots, path)
├── pendingTree.test.ts                  # below(): segments, root, order, Unicode
├── components/
│   ├── FoldingList.svelte               # onclick + keydown → onstage(spot, cascade); cancel native toggle; title hint
│   ├── PublishDialog.svelte             # onstage → ids from below() over staged ∪ unstaged
│   └── PublishDialog.svelte.test.ts     # ctrl/⌘/label/keyboard cascade, plain click, folded, cross-section, failure
├── remotes/
│   └── stage.remote.ts                  # stageSpots inside inTransaction
└── server/
    ├── staging.ts                       # assertOwned only for ids outside the pending set
    ├── staging.test.ts                  # mixed states; refused id ⇒ nothing changes
    └── staging.perf.test.ts             # new: 1,000 ids < 2 s
```

**Structure Decision**: The subtree is derived in `pendingTree.ts`, beside `nest()`, which already models the same paths. The UI change is confined to the two components that already handle staging, and the server keeps its one `stage` command.

## Complexity Tracking

None.
