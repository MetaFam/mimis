# UI Contract: Dialog Chrome

Every dialog in [data-model.md](../data-model.md) MUST satisfy every row below while open. `dialogChrome.svelte.test.ts` checks the rows table-driven across all 10 dialogs, with `app.css` loaded.

## Structure

| # | Rule | Check |
| --- | --- | --- |
| S1 | The dialog has exactly one `button.close` as a direct child, after all other content. | `dialog.lastElementChild` matches `button.close` |
| S2 | The ✘’s text is `✘`, and its accessible name is “Close dialog”. | `getByRole('button', { name: 'Close dialog' })` |
| S3 | The ✘ is `type="button"` and never submits a form. | Its `type` attribute; no `submit` event fires on click |
| S4 | The dialog menu holds the action `button.add` before the dismiss `button.cancel` in the markup. | `compareDocumentPosition` |

## Layout (app.css loaded, 600 × 400 viewport and 280 px wide)

| # | Rule | Check |
| --- | --- | --- |
| L1 | The ✘’s box lies in the dialog’s top-right corner. | `close.right` is within 1 em of `dialog.right`, and `close.top` within 1 em of `dialog.top` |
| L2 | The ✘ overlaps no other content. | Its rectangle doesn’t intersect the rectangle of the first `h2`, `legend` or `label`, at both widths |
| L3 | The dismiss button sits to the left of the action, on the same row when there is room. | `cancel.right <= add.left`, and their `top`s are equal at 600 px |
| L4 | The action is flush with the right edge of the menu. | `menu.right - add.right` is at most 1 px |
| L5 | At 280 px, wrapped buttons stay right-aligned. | Every button’s `right` is within 1 px of `menu.right` or of a sibling’s `left` |
| L6 | The menu is at the bottom of its form. | No element of the form after the menu is rendered below it |

## Color (both `color-scheme: light` and `dark`)

| # | Rule | Check |
| --- | --- | --- |
| C1 | The action background is the `.add` green. | Its computed `background-color` equals the reference `button.add` |
| C2 | The dismiss background is the `.cancel` red. | Its computed `background-color` equals the reference `button.cancel` |
| C3 | A disabled action keeps the green and is dimmed. | C1 holds and computed `opacity` < 1 (Add Spot with an empty path, Rename with a problem name, Spider with no directory) |

## Behavior

| # | Rule | Check |
| --- | --- | --- |
| B1 | Clicking ✘ closes the dialog. | `dialog.open === false` |
| B2 | ✘ applies nothing. | The “must not happen” spy from the data model is not called |
| B3 | ✘ by keyboard: Tab to it, then Enter or Space, closes it. | `userEvent.keyboard` |
| B4 | ✘ doesn’t take focus on open. | `document.activeElement` is the element in the data model’s “focus on open” column |
| B5 | Dismiss closes whatever the fields hold, even an empty required field. | Regex to Unselect with an empty field: Cancel → closed |
| B6 | A ✘ on a dialog nested over another closes only its own dialog. | After Regex ✘, `#begin-dir` is still open and its tree is unchanged |
| B7 | Settings: ✘, Cancel and Esc each discard unsaved edits. | Edit `debugging`, close, reopen: it shows the saved value; `save` is not called |
| B8 | Connection-error prompt: Cancel and ✘ keep the setting. | `settings.janusGraphURL` is unchanged, and `error` is cleared |
