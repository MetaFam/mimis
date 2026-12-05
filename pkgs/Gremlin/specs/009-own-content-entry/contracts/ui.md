# Contract: Screen A entries and drops

## Addresses

| Query | Shows |
| ----- | ----- |
| `?best` | B: the Spot’s best Content alone, even when it has children. If the Spot holds no Contents, A. |

`queryOf(viewOf(?best))` round-trips. Every existing address keeps its meaning.

## The `⨷` entry

- It appears on screen A, in both layouts, when the listed Spot has at least one child and at least one Content. It comes first.
- Its link has the text `⨷`, plus `title` and `aria-label` “Its own Contents”.
- **Icons layout:** `li.own`, with the best Content’s preview or icon, and `b.choices` when there is more than one Content.
- **Table layout:** `tr.own`, with these cells: icon, `⨷`, the best type, the Contents count, an empty Children cell, and the best size.
- **Plain click:** goes to `?best` at the same path.
- **Ctrl+click or long press:** opens the item menu with “Contents” and “Versions”, and no rename, resolve-move, or delete.
- It is not draggable. A dragged Spot dropped on it moves nothing.

## Drops on any entry

Here P is the entry’s Spot, and N is its own name: the child’s name, or for `⨷` the listed Spot’s last path segment, `null` at the root. For each top-level item dropped:

| Dropped | Call |
| ------- | ---- |
| a file `ext.ext` | `addFiles({ path: P, files: [file], onto: true, alternative: true })` |
| a file `name.ext` with `name === N` | the same |
| any other file | `addFiles({ path: P, files: [file] })`, so it lands in `P/name` |
| a folder `F` | nested as `P/F/…`, its files placed by `addFiles` at their folders |

Names are split by `splitName()`. After the drop, `listing({ path: P })` is refreshed, as today.
