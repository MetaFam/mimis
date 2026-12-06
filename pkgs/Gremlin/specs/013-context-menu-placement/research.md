# Research: Keep the Context Menu on Screen

## R1. Why the menu runs off the screen

**Finding**: `openMenu()` in [FileBrowser.svelte](../../src/lib/components/FileBrowser.svelte) writes the pointer’s `clientX`/`clientY` straight into the popover’s `left`/`top`. The CSS (`menu.context`: `position: fixed; inset: auto`) has no fallback, so the menu always extends right and down from the point, whatever room there is.

## R2. Using `position-try` with a point, not an element

**Finding**: `position-try-fallbacks` (and the `position-try` shorthand) choose among alternative placements of an anchor-positioned box. The built-in tactics `flip-inline` and `flip-block` mirror the box’s anchor-relative insets and alignment across the anchor. On a box positioned by plain `left`/`top`, `flip-inline` would turn `left: 900px` into `right: 900px`, measured from the window’s right edge, which is unrelated to the click.

**Decision**: Give the menu an anchor at the click point. FileBrowser renders a zero-size, `position: fixed`, `aria-hidden` element with an `anchor-name`. `openMenu()` moves that element to `clientX`/`clientY`, not the menu. The menu takes `position-anchor` from it and is placed by:

- `top: anchor(top); left: anchor(left)`, so it sits below and to the right of the point, as today (FR-001, SC-004);
- `position-try-fallbacks: flip-inline, flip-block, flip-block flip-inline`, which give left of the point (FR-002), above it (FR-003), and above-left (FR-004).

The browser picks the first placement that fits, each time the menu is laid out (FR-006), before it’s painted (SC-003). No script measures or moves the menu.

**Alternatives considered**:

- Anchoring to the clicked element. The spec keeps the menu at the point (Assumptions), and a wide tile or row would put the menu far from where the user clicked.
- Measuring in script after `showPopover()` and moving the menu. That’s more code, and the menu can show for a frame before it moves (SC-003).
- `position-area: bottom span-right` with the same flips. It is equivalent, but the inset form reads more plainly against today’s `left`/`top`, and `flip-*` mirrors it exactly.

## R3. When it fits on neither side (FR-005)

**Finding**: If no placement fits, the browser keeps the base placement (below-right), which overflows.

**Finding (from the implementation’s tests)**: Horizontally the menu never overflows. Its width shrinks to fit the room beside the point, so its entries wrap, and the base placement fits as long as the longest word does. Vertically it does overflow, since wrapping only makes it taller.

**Decision**: Add one last fallback, `@position-try --pinned-block { top: 0; bottom: auto }`, which pins the menu to the window’s top and keeps its anchored `left`. It comes after the four anchored placements in `position-try-fallbacks`, so it applies only when none of those fit. No horizontal pin is needed. The default `position-try-order: normal` keeps that order. `most-width` would re-sort the base placement too and break FR-001. A pinned menu sits against the left or top edge, not necessarily on the side of the point with more room. Either way it is wholly inside the window, which is what FR-005 needs. A window smaller than the menu on both axes is outside SC-001.

**Alternatives considered**: `max-width: 100vw` shrinks the menu but doesn’t move it. Script clamping is rejected as in R2.

## R4. Two file browsers at once

**Finding**: The page renders two FileViews side by side in dual-pane mode ([+page.svelte](../../src/routes/[...path]/+page.svelte)). Anchor names are global to the document, so a fixed `--menu-at` in both would anchor one pane’s menu to the other pane’s point.

**Decision**: Name each instance’s anchor from `$props.id()` (Svelte 5’s per-instance id), e.g. `--menu-at-${id}`. Set it inline as `style:anchor-name` on the anchor and `style:position-anchor` on the menu.

**Alternatives considered**: `anchor-scope` on `nav.details` would also scope it, but has narrower browser support than anchor positioning itself.

## R5. Browser support (FR-008)

**Finding**: MDN lists `position-try-fallbacks` as Baseline 2026: Chrome and Edge 128+, Firefox 147+, Safari 26+. The page already relies on anchor positioning (`#actions` anchored to `--hamburger`). Playwright’s Chromium, used by the client tests, supports it.

**Decision**: There’s no script placement. Where `CSS.supports('position-anchor', '--a')` is false, `openMenu()` writes the point to the menu’s own inline `left`/`top`, as it does today; otherwise it moves only the anchor. That one branch keeps FR-008’s promise without `@supports` blocks or `!important`, since inline `left`/`top` would otherwise beat the anchored insets.

## R6. Testing placement

**Decision**: Client tests (Vitest browser mode, Playwright Chromium) set the window size with `page.viewport(width, height)` from `vitest/browser`. They open the menu with a `contextmenu` event at chosen `clientX`/`clientY` and compare `menu.getBoundingClientRect()` with the point and the window. These are real layout results, not mocks (Constitution III).
