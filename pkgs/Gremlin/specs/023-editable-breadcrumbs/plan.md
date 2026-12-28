# Implementation Plan: Editable Breadcrumbs

**Branch**: `023-editable-breadcrumbs` (not created; work continues on `master`) | **Date**: 2026-12-28 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/023-editable-breadcrumbs/spec.md`

## Summary

Clicking an empty part of the breadcrumbs bar swaps the crumbs for a new component, `PathInput`, which holds the path as text and suggests names as it is typed.

1. **The swap**: `Breadcrumbs` opens the input when its `<ol>` itself is clicked, and shows the crumbs again on Enter, Escape, focus leaving, or the pane moving (R8).
2. **The text**: a pure module, `#lib/typedPath.ts`, turns paths into text and back, finds the name the cursor is in, and completes it (contracts/typedPath.md).
3. **Suggestions**: they come from the `listing` and `published` queries the page already uses, filtered in the browser. A folder is read only when the folder part of the text changes (R5, R6).
4. **The keyboard**: an ARIA combobox. Focus stays in the input (R10, contracts/PathInput.md).
5. **Keeping the list on screen**: when it wouldn't fit beside the cursor, the input is given end padding, and its own scrolling slides the text. A `…` shows in a fixed gutter at its start while anything is hidden (R1–R4).
6. **A fix on the way**: crumbs decode names that are already decoded, so a folder named `100%` throws. They stop doing so (R9).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5.57 (runes, async mode), SvelteKit 3.4 remote functions

**Primary Dependencies**: None added. Platform APIs: `selectionchange` on inputs, `scrollLeft`, `isComposing`.

**Storage**: None (data-model.md)

**Testing**: Vitest 4

- **`server` project (Node)**: `typedPath.test.ts`, one case per row of its contract.
- **`client` project (Chromium)**: `PathInput.svelte.test.ts` with real key presses through `userEvent`, since Tab, focus and the cursor aren't moved by synthetic events, and real layout for placement. The remote queries are mocked, as in the other component tests.
- `FileView.svelte.test.ts` covers the swap.
- Firefox and WebKit are checked by hand (quickstart.md). The input behavior relied on was already probed in both (research.md).

**Target Platform**: Evergreen desktop and phone browsers. The app is client-rendered.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: Typing within a name makes no request. Suggestions for a folder of 1,000 entries appear within 0.5 s of its `/` being typed (SC-003).

**Constraints**: Crumbs keep every click, drag and drop they have (FR-003). The list is wholly on screen at any width from 320px (SC-004).

**Scale/Scope**:

- New: `src/lib/typedPath.ts`, `src/lib/components/PathInput.svelte`, and a test file for each.
- Changed: `src/lib/components/Breadcrumbs.svelte`, and `FileView.svelte.test.ts`.
- No server, graph or route changes.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Reads only what the page can already read, and writes nothing. |
| II. Succinct Code | ✅ | It reuses the existing queries, `shortened()` and the browser's own input scrolling, with no dependency or endpoint added. |
| III. Thorough Tests | ✅ | Tests come first, one per contract row. They cover empty paths, Unicode names, late and failed reads, and measured positions. |
| IV. Minimal Comments | ✅ | Expected why-comments: the padding that makes the input scroll, the explicit `scrollLeft` (Chromium and Firefox), `blur` on losing the window, and the caught read. |

**Post-design re-check**: ✅ No violations.

- `PathInput` is used once, but it isn't a wrapper: it has its own state that lasts only while editing, and keeping it apart lets `Breadcrumbs` drop all of it by not rendering it.
- The caught read turns a failure into no suggestions. Principle II allows that for legitimate variance, and a half-typed path to nothing is the normal case here. Going to the path still shows any error as it does today.

## Project Structure

### Documentation (this feature)

```text
specs/023-editable-breadcrumbs/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── PathInput.md
│   └── typedPath.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── typedPath.ts                     # new: path ⇄ text, the name at the cursor, completing it
├── typedPath.test.ts                # new
└── components/
    ├── PathInput.svelte             # new: the input, its suggestions & their placement
    ├── PathInput.svelte.test.ts     # new
    ├── Breadcrumbs.svelte           # opens & closes it; names no longer decoded twice
    └── FileView.svelte.test.ts      # the swap, & crumbs unchanged
```

**Structure Decision**: This is the existing single SvelteKit app. The text handling is apart from the component so it can be tested in Node without a browser, like `views.ts` and `links.ts`.

## Complexity Tracking

No violations to justify.
