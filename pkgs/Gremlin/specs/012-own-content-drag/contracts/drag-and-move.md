# Contract: Drag Sources & Content Moves

## Drag source attributes (UI)

Every element registered with `dropGenerator().source` carries the following on itself. A drag starting on any of its descendants reads them from it (`currentTarget`).

| Attribute | Spot entry | `⨷` entry | Screen B image |
| --- | --- | --- | --- |
| `draggable` | `true` | `true` when its best Content is the user’s own, else absent/`false` | `true` |
| `data-kind` | `spot` | `content` | `content` |
| `data-id` | the child Spot’s id | the best Content’s id | the Content’s id |
| `data-from` | the layer containing the child | the Spot holding the best Content (= `Listing.own`) | the Spot holding the Content |

Layouts: the table carries the attributes on the `<tr>` and the icons layout on the tile’s `<img>`, as Spot entries do today.

## Drop handling (`dropGenerator().target`)

| Dragged | Target | Result |
| --- | --- | --- |
| `content` | a child entry (`moves: true`) | `moveContent({ what, from, to: child })`, then both listings refresh |
| `content` | a breadcrumb | `moveContent({ what, from, to: crumb’s Spot })` |
| `content` | `⨷` (`moves: false`) | nothing |
| any | a target whose Spot is `from` | nothing: no call, no error |
| unidentified | any | `onerror('This can’t be dropped here.')` |
| any | any, server refuses | `onerror(<server’s message>)`, nothing changes |

`dropGenerator({ …, onerror })`: errors in a drop, file drops included, are reported through `onerror` (HTTP errors by `body.message`). Without `onerror` they are rethrown.

## `moveContent` command

Input is unchanged: `{ what: number, from: number, to: number }`.

| Case | Before | After |
| --- | --- | --- |
| `to` holds Contents | `what` ranked last | `what` ranked **first** in `to`’s own ranking, the rest in their order |
| `to` holds none | `what` alone | unchanged |
| `from === to` | `400` | unchanged |
| not owned | refused by `assertOwned` | unchanged |
