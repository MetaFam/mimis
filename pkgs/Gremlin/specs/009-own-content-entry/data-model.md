# Data Model: Own Content Entry

There are no graph or server changes. Everything is derived on the client from the listing it already has.

## View (`src/lib/views.ts`)

The union gains one member:

| View | Query | Screen (`screenOf`) |
| ---- | ----- | ------------------- |
| `{ screen: 'best' }` | `?best` | B with `contents[0]`; A when the Spot holds no Contents |

Precedence in `viewOf()`: `versions` > `content` (+`version`) > `contents` > `best` > `spots`.

## Tile (`FileBrowser.svelte`)

The entries of screen A, in either layout. The code calls each one a *tile*, and the spec calls it an *entry*. A child’s tile is unchanged except that `placement` becomes `named`. The own-Contents tile is new:

| Field | Child tile | `⨷` tile |
| ----- | ---------- | -------- |
| `own` | `false` | `true` |
| `name` | the child’s name | `⨷` |
| `key` (for `{#each}`) | `name` | `''` |
| `target` (its Spot’s path) | `[...path, name]` | `path` |
| `named` (drop matching) | `name` | `path.at(-1) ?? null` |
| `href` | the child’s address | `addressOf({ screen: 'best' })` |
| click | `enter([...path, name])` | `view = { screen: 'best' }` |
| `id`, `from` (drag source) | yes | none: not draggable |
| `choices` | `contents.length` | `contents.length` of the listed Spot |
| `childCount` | from the listing | empty |
| menu | `menuFor(editable)` | `menuFor({ target: path, contents: true, content: best })` |
| drops | `moves: true` | `moves: false` |

The `⨷` tile appears only when `here.children.length > 0 && here.contents.length > 0`, and comes first.

## Drop placement (`src/lib/index.ts`)

```ts
type Placement = 'nest' | 'alternative' | 'entry'
```

`version` is removed. `entry` places top-level files by name against `named`, as research R3 describes. Folders always nest.
