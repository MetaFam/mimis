# Research: Editable Breadcrumbs

The browser claims below were checked on 2026-12-28 with a throwaway Playwright script against Chromium 158, Firefox 159 and WebKit 27.2.

## R1. Moving the text: a native input that scrolls itself

**Decision**: Use a plain `<input>`. When the list wouldn't fit to the right of the cursor, give the input a `padding-inline-end` as wide as what's missing, and set `scrollLeft` so the cursor is inside what's left.

**Rationale**: An input already scrolls its text to keep the cursor in view. Narrowing the room it has for text makes it do the shifting FR-012 asks for, including when the user moves with Home, End or the arrows (US3.4). In all three engines:

- typing at the end with 250px reserved kept the cursor at the reserved edge, within a pixel
- Home scrolled back to 0, and End forward again
- removing the padding brought `scrollLeft` back to 0, since there was nothing left to scroll (US3.2)
- `scroll` fires on the input each time

Only WebKit scrolls when padding is added with no keystroke. Chromium and Firefox don't, so `scrollLeft` is set explicitly. WebKit's `clientWidth` and `scrollWidth` include the padding and the others' don't, so the room for text is computed from the bar's width and the known paddings, never read from those.

**Alternatives considered**: An input sized to its text and moved with a transform needs its own cursor-following, selection-drag scrolling and clipping. A `contenteditable` adds paste and IME handling on top.

## R2. The ellipsis

**Decision**: The input always has a narrow start padding, the gutter. While `scrollLeft > 0`, an `aria-hidden` `…` is shown in it.

**Rationale**: All three engines clip scrolled text at the start padding, so the gutter stays clean and the ellipsis covers no letters. It is outside the input's value, so it can't be submitted, edited or copied (FR-013). A fixed gutter means showing the ellipsis moves nothing. `text-overflow: ellipsis` marks only the end of the text, and not while the input is focused.

## R3. Where the cursor is

**Decision**: A hidden span with the input's font and `white-space: pre` holds the text before the cursor. The cursor's x is the gutter, plus the span's width, minus `scrollLeft`. `selectionStart` is read on the input's `selectionchange` and `input` events.

**Rationale**: No platform API gives a caret's coordinates inside an input. The span matched the native cursor to within a pixel in all three engines. `selectionchange` fired on the input itself in all three for typing, clicks and the arrow keys, so there's no need to listen to `keyup`, `click` and `select`.

**Limits**: In text mixing left-to-right and right-to-left scripts, the list can be off by part of a name. Completion isn't affected.

## R4. When to shift, and by how much

**Decision**: With `W` the list's measured width, `at` the span's width, and `left` and `right` the bar's edges:

- the list fits, and nothing is reserved, if `left + gutter + at + W ≤ viewport`
- otherwise `W − (viewport − right)` is reserved at the end of the input

The list's width is `max-content`, at most `min(24em, 60%)` of the bar.

**Rationale**: The test uses the unscrolled position, so scrolling can't change its answer and the layout can't oscillate. Counting the space to the right of the bar lets the left of two panes' lists run over the other pane, as "the edge of the screen" allows, instead of shifting early. The limit is a share of the bar, not of the screen, since a pane can be half the window: with 24em alone, a 400px pane would have no room left for text. It keeps 40% of the bar, less the gutter, for the name being typed. The spec's edge case for wide lists and FR-012 were reworded to say this.

**Cost**: While the text is shifted, any text after the cursor is hidden. It is only seen when completing in the middle of a long path.

## R5. Where suggestions come from

**Decision**: The queries the crumbs and file browser already use, with no new endpoint:

| Tree shown | Read |
| --- | --- |
| an author's | `published({ ...reference, path })` |
| the user's own | `listing({ path })`, and, if it answers `walks`, `published({ ...reference, path })` |

`children`, or `entries` where a script lists them, are filtered in the browser. Any other answer (`missing`, `refused`) has no suggestions.

**Rationale**: They return the whole folder in the file browser's own order (FR-006), with users lists and mounts already handled (FR-015). Reads are cached by Kit, and the current folder's is already on the page. Because the folder is only read again when the folder part of the text changes, typing within a name costs no request, and no debounce is needed (SC-003). `searchSpots` matches anywhere in a subtree and pages its results, so it answers a different question.

A failed read is caught and gives no suggestions (FR-014). This is a user typing a path that isn't there, not an unexpected shape.

## R6. Late answers

**Decision**: What was read is kept with the folder it is for, and is used only while that is the folder being typed.

**Rationale**: It covers both a late answer and a folder just left. The read is made in an effect, not in a `$derived(await …)`: with Svelte's async mode, that would hold back the keystrokes batched with it until the answer came.

## R7. What counts as a folder

**Decision**: An entry gets a `/` if it is a `container` or has no Contents.

**Rationale**: This is `screenOf()`'s rule for screen A, which decides whether a crumb has a `/`. `container` alone is false for an empty folder.

## R8. Opening, closing, and the pane moving

**Decision**:

- **Open**: a click whose target is the `<ol>` itself. Crumbs are its `<li>`s, and it spans the bar, so everything else is empty bar.
- **Close**: Enter, Escape, or a `blur` after which the input is no longer `document.activeElement`. When the window loses focus the input stays the active element, so it stays open.
- **The pane moves**: whether the bar is being edited is a `$derived` of `path` that opening and closing assign to. A new `path` resets it to closed with no effect.

**Rationale**: `blur` left `body` active in every engine on a click elsewhere. Chromium also fires `blur` when the focused input is removed, so closing has to be harmless twice.

The initial text needs to know whether the last crumb has a `/`. The click handler reads it from the crumb, which has the class `contents` when it doesn't.

**Tried and undone**: moving the last crumb's `await hereAt(path)` up beside the `<ol>`, for the handler to share. On climbing from a file to a folder with no Contents, the crumb being removed then read the folder's listing, asked for the first of its Contents, and threw, which took the page down. Only the whole page shows it, since it needs the navigation that follows the click (`page.svelte.test.ts`).

## R9. Names with a `%`

**Decision**: `Breadcrumbs` stops calling `decodeURI` on names.

**Rationale**: The page already decodes each segment of the address, so a crumb decodes a second time. A folder named `100%` makes `decodeURI` throw a `URIError`, and `a%41` shows as `aA`. The spec has such names typed and shown as they are, and going to one from the input would take the pane straight into this error.

## R10. The keyboard pattern

**Decision**: The ARIA combobox pattern with a listbox popup. Focus stays in the input, and `aria-activedescendant` names the highlighted option (FR-016). Keys pressed during IME composition (`isComposing`) are left alone.

**Rationale**: It is the standard pattern for this control. During composition, Enter and the arrows choose among the IME's own candidates, and names here can be in any script.

**Alternatives considered**: `<datalist>` can't be placed at the cursor, completes the whole value rather than one name, and doesn't report its width or highlight.

## R11. Matching

**Decision**: Compare `normalize('NFC').toLowerCase()` of both sides with `startsWith`.

**Rationale**: `é` can be one code point or two, depending on where a name came from. They look the same, so typing either should find it. The name completed is the entry's own, untouched.

## R12. What implementing it showed (2026-12-28)

- **Three browsers**: a script drove the real app at 420px wide in Chromium 158, Firefox 159 and WebKit 27.2: open, complete twice, backspace into a long path, Home, Escape twice, go to a path, Back, and go to `100%`. All three gave the same text, cursor and suggestions. The list always ended within the window, and the scroll position differed by at most 3px.
- **1,000 entries** (T019, in the browser, with the read mocked): listed 49 ms after the `/`, and narrowed in 28 ms. The graph's own time to read such a folder is not in that.
- **Rounding**: engines scroll an input by whole pixels, so one more pixel is reserved than the list is wide.
- **After the input is gone**: Chromium still delivers a `selectionchange` or `scroll` queued before. The handlers don't count on the component's own references being there.
