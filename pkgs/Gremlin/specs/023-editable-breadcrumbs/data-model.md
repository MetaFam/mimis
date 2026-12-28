# Data Model: Editable Breadcrumbs

Nothing is stored. All of this is one pane's state in the browser.

## The bar

`Breadcrumbs` shows the crumbs or the input.

```mermaid
stateDiagram-v2
  [*] --> Crumbs
  Crumbs --> Input: click on empty bar
  Input --> Crumbs: Enter (the pane goes to the path, if it changed)
  Input --> Crumbs: Escape with no suggestions showing
  Input --> Crumbs: focus moves elsewhere on the page
  Input --> Crumbs: the pane's path changes
```

## The typed path

Held by `PathInput`, and dropped with it.

| Field | Type | Meaning |
| --- | --- | --- |
| `text` | `string` | what the input holds; starts as the crumbs' path |
| `caret` | `number` | `selectionStart` |
| `open` | `boolean` | suggestions are wanted: set from the start if the text ends in `/`, & by typing, completing or Down, cleared by Escape |
| `found` | `{ folder: string, entries: Array<Suggestion> }` | the last folder read, and which one it was (R6) |
| `active` | `number \| null` | the highlighted suggestion; back to `null` whenever the folder or the typed part changes, or the folder is read again, since it may then hold less |

Derived from those:

| Value | From | Meaning |
| --- | --- | --- |
| `name` | `text`, `caret` | the name the cursor is in (`nameAt`, contracts/typedPath.md) |
| `matches` | `name`, `found`, `open` | the entries starting with what's typed; empty unless `open` and `found` is for `name.folder` |
| `showing` | `matches` | there is at least one match |

## Suggestion

| Field | Type | From |
| --- | --- | --- |
| `name` | `string` | the entry's whole name. It is shown through `shortened()` |
| `folder` | `boolean` | `container`, or no Contents (R7) |

## Placement

Measured, not stored. It is recomputed when the text, the cursor, the list's width or the bar's width changes, and when the input scrolls (R1–R4).

| Value | Meaning |
| --- | --- |
| `reserve` | end padding that keeps the cursor far enough from the edge; 0 when the list fits or isn't showing |
| `x` | where the list starts, from the bar's start |
| `elided` | `scrollLeft > 0`: show the `…` |
