# Contract: `listing` query and screen A’s table

## `listing({ path })` (remote query, `src/lib/remotes/listing.remote.ts`)

The input is unchanged. Each entry of the answer’s `children` gains one field:

```ts
interface Child {
  name: string
  ids: Array<Id>
  parents: Array<Id>
  contents: Array<Content>
  container: boolean
  moved?: string
  /** How many entries `listing({ path: [...path, name] })` would list. */
  childCount: number
}
```

Guarantee (SC-001): for every child `c` of `listing({ path })`, `c.childCount === (await listing({ path: [...path, c.name] })).children.length`, read in the same state of the graph.

Errors: none new. A graph failure fails the whole query, as it does today.

## Screen A, table layout (`FileBrowser.svelte`)

| Column | Header | Cell | Class |
| ------ | ------ | ---- | ----- |
| 1 | (hidden) Icon | unchanged | `icon` |
| 2 | Name | unchanged | |
| 3 | Type | unchanged | `type` |
| 4 | Choices | unchanged | `count` |
| 5 | **Children** | `childCount`, always a number, `0` included | `count` |
| 6 | Size | unchanged | `count` |

The column has `scope="col"` like its neighbours. It appears only on screen A’s table (`[data-screen="A"] table.entries`). The icons layout and screens B–E are unchanged (FR-006).
