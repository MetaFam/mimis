# Contract: Publish dialog

What tests and users can rely on in `#publish` (`PublishDialog.svelte`, `FoldingList.svelte`).

## Structure

```text
dialog#publish
├── h2 "Publish"
├── menu.actions            ← top bar
├── ul#fold                 ← one nested list of every pending Spot (no Staged/Unstaged sections)
├── form                    ← comment input; Enter publishes
├── menu.actions            ← bottom bar, identical to the top
├── output[aria-live=polite]
└── button.close "✘"        ← closes without undo
```

## Button bars (`menu.actions`, × 2)

Four `type="button"` buttons, identical in both bars, placed by named grid areas. Where the bar is at least 20em wide they read Cancel · Select All · Unselect All · Publish on one row, spread edge to edge (space-between). Narrower, they take two rows, flush right: the top bar puts Cancel · Publish above Select All · Unselect All, the bottom bar below. The bar’s own width decides (a container query), not the screen’s.

| Text | Does | Disabled when |
| --- | --- | --- |
| Cancel | Waits for queued saves, sends one `stage` with every Spot whose state differs from the start, then closes; stays open with the message on failure | an undo or publish is in progress |
| Select All | `stage({ stage: <every unstaged id>, unstage: [] })` | none unstaged, any row saving, or busy |
| Unselect All | `stage({ stage: [], unstage: <every staged id> })` | none staged, any row saving, or busy |
| Publish | As today's Publish, with the comment | none staged, any row saving, or busy |

The first bar comes before `ul#fold` in document order and the second after it, inside the form. ✘ and Escape close without undo.

Once `commitPublish` answers, `dialog#publish` closes and `dialog#published` opens with “Published Update N”, the comment (if any) in a `blockquote`, the Update’s CID as its one link, and a ✘. The comment field is cleared; reopening the list loads `pending()` afresh.

Removed: `#check-all` / `#mass-select` ("Stage Everything" / "Unstage Everything") and the "Close" button.

## Rows (`FoldingList`)

- One `li` per path, nested by path; context rows unchanged.
- A pending Spot's `input[type=checkbox]`: `checked` ⇔ staged; `title` keeps 016's Ctrl/⌘ hint.
- While saving: `aria-busy="true"`, `aria-disabled="true"`, and `aria-describedby` naming a visually hidden “Saving…” element on that checkbox, which keeps focus and shows the spinner in place of its box; activation of that row is ignored.
- A row's DOM node and position are the same before, during, and after a save.
- Fold buttons as in 006; fold state per path; a row with more than 50 pending Spots below it starts folded.

## Requests

- One `stage` call in flight at a time, in the order the changes were asked for.
- Plain click: one id. Ctrl/⌘-click (or Ctrl/⌘+Space): the row and its pending descendants, all shown saving at once, including ones already saving; the request sends those still not in the target state when it runs.
- A failed request doesn't stop the requests queued after it.
- No `pending()` call after a toggle; `pending()` is read on open and after a publish.
