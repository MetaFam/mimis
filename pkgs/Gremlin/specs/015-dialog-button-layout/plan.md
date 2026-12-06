# Implementation Plan: Consistent Dialog Buttons & a ✘ to Close

**Branch**: `015-dialog-button-layout` (not created; work continues on the current branch) | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/015-dialog-button-layout/spec.md`

## Summary

The shared rule is already in place. The global `form menu` style in `app.css` reverses the row, which puts a red Cancel and then a green action at the bottom right. Rename, the connection-error prompt and Settings break from it only through local styles that fight it (R1).

1. **Layout by deletion**: Remove the local `menu` rules in Rename, ErrorDialog, ConfigDialog and PublishDialog, and the duplicate `.adder menu` block. Add `flex-wrap: wrap` to `form menu`. Swap Rename’s and the prompt’s markup to action-first (R1).
2. **Colors**: Add `add` and `cancel` to Rename, Clear Unselected and the prompt. Lower `button:disabled` to `:where(…)`, and dim a disabled `.add` or `.cancel` with opacity so it stays green or red (R2).
3. **The ✘**: Add one global `dialog > button.close` style, absolute in the corner with its own padding band. Each dialog writes `<button type="button" class="close" aria-label="Close dialog">✘</button>` as its last child, so focus on open is unchanged. Publish’s header ✘ moves to that pattern (R3).
4. **✘ ≡ dismiss**: Each ✘ runs the dismiss button’s own mechanism. Where Cancel was a submit that the handler filtered by `submitter.value`, it becomes `type="button"` and the filters go. That fixes the prompt’s Cancel, which applied the URL (FR-012), and Regex Cancel, which was blocked by a `required` field (FR-015). Settings reverts in `onclose`, so ✘, Cancel, Esc and an outside click all discard edits (R4).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes

**Primary Dependencies**: SvelteKit 3. There are no new dependencies. Invoker commands (`command`/`commandfor`) are already in use (R5).

**Storage**: N/A

**Testing**: Vitest 4 browser mode (Playwright Chromium). A new table-driven `dialogChrome.svelte.test.ts` loads `app.css` and checks the [contract](contracts/dialog-chrome.md) across all 10 dialogs. Dialog-specific cases go in per-component tests (R6).

**Target Platform**: Evergreen browsers (Chromium 135+, Firefox 144+, Safari 26+ for invoker commands)

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: N/A (CSS and markup only)

**Constraints**: Focus on open must not move (FR-011). Dialogs outside the scope must keep their buttons where they are. The Logs and import-log menus rely on `div.spacer` to stay left, and the global rule keeps them there.

**Scale/Scope**: 10 dialogs in 8 components, plus `app.css`. One new shared test file and two new per-component test files (ErrorDialog, FileTree).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Presentation only. Nothing is written, signed or published differently. |
| II. Succinct Code | ✅ | The net change is a deletion: four local `menu` rules, `.adder menu`, ConfigDialog’s auto-margin rule, Publish’s `<header>` styles, and three `submitter.value === 'cancel'` branches (Spider, Regex, Clear), plus the dead one in `doImport`. It adds one global ✘ rule and one button per dialog, with no wrapper component (R3). |
| III. Thorough Tests | ✅ | Tests are written first: the contract table (structure, layout at two widths, color in both schemes, behavior) for every dialog. They also cover the Settings revert on ✘ and Esc, the prompt’s Cancel keeping the URL, Regex Cancel with an empty field, the nested ✘, and keyboard activation. |
| IV. Minimal Comments | ✅ | Two why-comments are expected: in `app.css`, why `flex-start` means *right* under `row-reverse` (R1); and on the ✘ being last, for focus on open (R3). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/015-dialog-button-layout/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── dialog-chrome.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/routes/app.css                         # form menu wraps; .adder menu removed; :where(button:disabled); dimmed .add/.cancel; dialog > button.close
src/lib/components/
├── dialogChrome.svelte.test.ts            # new: the contract, table-driven over all 10 dialogs
├── NewSpot.svelte                         # ✘ (command=close)
├── NewFiles.svelte                        # ✘ (command=close)
├── ImportDirectoryDialog.svelte           # ✘ → close(); Spider Cancel type=button → close(); 'cancel' branches removed
├── FileTree.svelte                        # Regex & Clear: ✘, Cancel type=button, add/cancel on Clear; 'cancel' checks removed
├── FileTree.svelte.test.ts                # new: nested ✘, empty-field Cancel
├── RenameDialog.svelte                    # ✘; Rename before Cancel; add/cancel; local menu rule removed
├── RenameDialog.svelte.test.ts            # ✘ doesn’t rename; focus unchanged
├── ConfigDialog.svelte                    # ✘ & Cancel command=close; revert in onclose; local menu rules removed
├── ConfigDialog.svelte.test.ts            # ✘, Cancel & Esc revert
├── PublishDialog.svelte                   # header ✘ → shared button.close; local menu & header rules removed
├── PublishDialog.svelte.test.ts
├── ErrorDialog.svelte                     # prompt: Ok before Cancel; Cancel type=button → dismiss(); ✘; add/cancel; local menu rule removed
└── ErrorDialog.svelte.test.ts             # new: Cancel & ✘ keep the URL
```

**Structure Decision**: The shared look lives in `src/routes/app.css`, which already holds `button.add`, `button.cancel` and `form menu`. There is no new component. Each dialog adds one `<button class="close">` wired to its own dismiss logic.

## Complexity Tracking

None.
