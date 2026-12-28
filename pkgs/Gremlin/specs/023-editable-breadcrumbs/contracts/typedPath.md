# Contract: `#lib/typedPath.ts`

Pure functions on the text of a path. No DOM, no Svelte.

```ts
export function textOf(path: Array<string>, folder: boolean): string
export function pathOf(text: string): Array<string>

export interface TypedName {
  /** The path before the name. */
  folder: Array<string>
  /** The part of the name before the cursor. */
  typed: string
  /** Where the whole name starts & ends in the text. */
  start: number
  end: number
}
export function nameAt(text: string, caret: number): TypedName

export function startsWith(name: string, typed: string): boolean

export function completed(
  text: string, at: Pick<TypedName, 'start' | 'end'>, by: { name: string, folder: boolean },
): { text: string, caret: number }
```

## `textOf` and `pathOf`

| Call | Result |
| --- | --- |
| `textOf([], true)` | `/` |
| `textOf(['docs', 'notes'], true)` | `/docs/notes/` |
| `textOf(['docs', 'readme'], false)` | `/docs/readme` |
| `pathOf('/docs/notes/')`, `pathOf('docs//notes')` | `['docs', 'notes']` |
| `pathOf('')`, `pathOf('///')` | `[]` |
| `pathOf(textOf(path, either))` | `path`, for every path of valid names, including `100%`, `a?b#c&d` and `𝕏 é` |

## `nameAt`

`‸` is the cursor.

| Text | `folder` | `typed` | name spans |
| --- | --- | --- | --- |
| `/docs/no‸` | `['docs']` | `no` | `no` |
| `/docs/‸` | `['docs']` | (empty) | (empty) |
| `/do‸cs/notes/` | `[]` | `do` | `docs` |
| `‸/docs` | `[]` | (empty) | (empty), at 0 |
| `do‸` | `[]` | `do` | `do` |

## `startsWith`

True if `name` begins with `typed`, ignoring case and Unicode composition (R11). An empty `typed` matches every name.

## `completed`

Replaces `start`–`end` with the whole name. A folder is followed by exactly one `/`, reusing one that is already there. The cursor goes after what was put in, past that `/`.

| Text, name | By | Result |
| --- | --- | --- |
| `/docs/no‸` | folder `Novels` | `/docs/Novels/‸` |
| `/docs/re‸` | file `readme` | `/docs/readme‸` |
| `/do‸/notes/` | folder `docs` | `/docs/‸notes/` |
| `/d‸ox/notes/` | file `doc` | `/doc‸/notes/` |
