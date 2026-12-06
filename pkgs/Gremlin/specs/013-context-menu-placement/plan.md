# Implementation Plan: Keep the Context Menu on Screen

**Branch**: `013-context-menu-placement` (not created; work continues on the current branch) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/013-context-menu-placement/spec.md`

## Summary

The item menu is placed at the pointer by inline `left`/`top` and always grows right and down, so near the right or bottom edge part of it is off screen (R1).

1. **An anchor at the point**: FileBrowser renders a zero-size, fixed, hidden element with a per-instance `anchor-name` (R2, R4). `openMenu()` moves that element to the pointer instead of moving the menu.
2. **CSS chooses the side**: the menu is anchored to it at `top: anchor(top); left: anchor(left)`, with `position-try-fallbacks: flip-inline, flip-block, flip-block flip-inline`, as the user asked. Two `@position-try` rules pin it to a window edge when it fits on neither side (R3).
3. **Fallback**: where `CSS.supports('position-anchor', '--a')` is false, `openMenu()` still writes the point to the menu itself, so it opens as today (R5, FR-008).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes, CSS (anchor positioning)

**Primary Dependencies**: SvelteKit 3. There are no new dependencies.

**Storage**: N/A

**Testing**: Vitest 4 browser mode (Playwright Chromium). Placement is measured with `getBoundingClientRect()` after resizing the viewport with `page.viewport()` from `vitest/browser` (R6).

**Target Platform**: Evergreen browsers. Anchor positioning with `position-try-fallbacks` is Baseline 2026 (Chrome and Edge 128+, Firefox 147+, Safari 26+); older browsers get today’s placement.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: The menu is placed before its first paint, with no script measurement (SC-003).

**Constraints**: Placement through declarative CSS `position-try`, as the user asked (spec Assumptions). Two FileBrowsers may be mounted at once (dual panes).

**Scale/Scope**: One component ([FileBrowser.svelte](../../src/lib/components/FileBrowser.svelte)) and its test file.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Presentation only; no data or authorship changes. |
| II. Succinct Code | ✅ | It replaces two inline-style lines with a moved anchor and one `CSS.supports` branch; placement is a few CSS declarations. There is no positioning library or script measurement. |
| III. Thorough Tests | ✅ | Tests are written first in real Chromium layout for every row of the placement contract; for the long-press opener, the background menu and the Contents-table menu; for two instances not sharing an anchor; and for the fallback path with `CSS.supports` stubbed false. |
| IV. Minimal Comments | ✅ | One why-comment, on why the anchor and not the menu is moved (flips mirror around an anchor). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/013-context-menu-placement/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── menu-placement.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/components/
├── FileBrowser.svelte            # anchor element, openMenu(), menu.context CSS, @position-try rules
└── FileBrowser.svelte.test.ts    # placement tests in “the context menu” describe
```

**Structure Decision**: The change stays inside the component that owns the menu. No shared module is needed: no other component has a pointer-placed menu.

## Complexity Tracking

None.
