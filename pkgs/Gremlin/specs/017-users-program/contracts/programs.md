# Contract: Programs & `/Mïmis/`

## A script module — `src/lib/programs/<script>.ts`

```ts
export async function process(
  path: Array<string>,                       // the rest of the path after the Program
  context: { source: GraphTraversalSource },
): Promise<
  | { walk: { owner: string, uuid?: string, path: Array<string> } }
  | { list: Array<{ name: string }> }
>
```

- Throwing an `HttpError` is a refusal, which shows as a plain message.
- Throwing anything else, or answering with neither key or with both, is a 500 naming the Program's path.
- The resolver lowercases `owner`, and `owner` must be `0x` followed by 40 hex digits.
- Only modules in `src/lib/programs/` can run, excluding `*.test.ts`.

## `users` — `src/lib/programs/users.ts`

| `path` | Answer |
| --- | --- |
| `[]` | `list`: one `{ name }` for each `Users −INCLUDES→ User`, its address checksummed, sorted by address |
| `[addr, …rest]`, `addr` all lowercase, all-uppercase hex, or a valid checksum, with a `User` | `walk: { owner: lower(addr), path: rest }` |
| `[addr, …]`, mixed case with a bad checksum, or not `0x` followed by 40 hex digits | 400: “`addr` isn't a valid address.” |
| `[addr, …]`, well formed, with no `User` reached by `Users −INCLUDES→` | 404: “No user `checksummed` is known.” |

## `locate({ source, path })` — `src/lib/server/programs.ts`

`path[0]` must be `Mïmis`. Starting at the system Spot, it follows each segment through `CONTAINS`:

| Reached | Result |
| --- | --- |
| A Spot, with the path used up | `{ entries: its CONTAINS names }` |
| A segment with no `CONTAINS` | `{ missing: 'path', nearest }` |
| A `Program` | its script's answer, run on the rest of the path |
| A `Program` whose `script` isn't installed | 500: “No program script “x” is installed.” |

## `published` remote — `src/lib/remotes/published.remote.ts`

Input: `{ author?: Address, device?: UUID, path }`. It needs no session.

| Input | Result |
| --- | --- |
| `author` given | As today |
| No `author`, `path[0] !== 'Mïmis'` | 400 |
| No `author`, `locate` gives `entries` | `{ entries }` |
| No `author`, the script answers `list` | `{ entries: list }` |
| No `author`, the script answers `walk` | `publishedAt({ author: owner, device, path: walk.path, from: walk.uuid })`. In a `missing: 'path'`, `nearest` is prefixed with the path asked for, less `walk.path` from its end. `missing: 'author' \| 'updates'` becomes `{ refused: '<checksummed> hasn’t published anything yet.' }`. |
| No `author`, the script refuses | `{ refused: message }` |

`publishedVersions` takes the same optional `author`. Entries and refusals give a 404 with their message.

A 500 from `locate` (an uninstalled script, a malformed answer, or an unexpected throw) passes through as an error naming the Program's path, and the page shows it as a plain message.

## `listing` remote, at the root

At `path: []`, `children` ends with `{ name: 'Mïmis', ids: [systemId], parents: [], contents: [], container: true, childCount: 1, system: true }`. No other path changes.

## Reserved name — `src/lib/names.ts`

`reservedAt(parent: Array<string>, name: string)`: 409 ““Mïmis” at the root is the system's folder.” when `parent.length === 0` and `name.trim().normalize('NFC') === 'Mïmis'`. It's called in `mergePath` (when it starts at the root: no `containerId`, or a container with an incoming `WRITES`), in `renameSpot`, and in `relinkSpot` (moves.ts) when `to` has an incoming `WRITES`.

## Client

- `publishedOf(params, path)`:
  - `?author` present: as today.
  - No `author`, `path[0] === 'Mïmis'`: `{ device? }`, and a malformed `device` is `'malformed'`.
  - No `author`, any other path: `null` if there's no `device`, otherwise `'malformed'`.
- `queryOf(view, published)`: writes `author` only when present.
- `FileBrowser`:
  - `{ entries }` shows as folder links, each to `[...path, name]`, read-only.
  - `{ refused }` shows as a plain `role="status"` message.
  - `missing: 'spot'` shows “That place isn't in this author's published files.”
  - The conglomeration's file links use `{ ...published, device }`.
  - A child with `system` gets no menu, drag or drop.
- `Breadcrumbs`: with `entries` or `refused`, the last crumb holds nothing. Every crumb's href keeps the full path.
