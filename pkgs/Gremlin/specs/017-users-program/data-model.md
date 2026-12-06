# Data Model: Users Directory Program

## Graph (new singletons)

```text
Spot{uuid: SYSTEM_SPOT}  ──CONTAINS{path: 'users', uuid: USERS_LINK}──▶  Program{uuid: USERS_PROGRAM, script: 'users'}
```

| Vertex or edge | Properties | Notes |
| --- | --- | --- |
| `Spot` (system) | `uuid` (fixed), `createdAt` | No `WRITES` in, so it has no owner. Commands are refused by `assertOwned`. Never published. |
| `CONTAINS` | `path: 'users'`, `uuid` (fixed) | The same edge an ordinary folder uses. |
| `Program` | `uuid` (fixed), `script: string` | New label. `script` names a module in `src/lib/programs/`. It has no `CONTAINS` or `AS` edges out. |

These are made idempotently with `mergeV` and `mergeE` on first use in each process (R1).

## Existing, read

- `Users −INCLUDES→ User{address}`: the users listed, with addresses stored in lowercase.
- Published trees, through `publishedReader`: `latest()` maps a Spot's uuid to its newest version, which is what a walk with a uuid starts from (R6).

## Script answer (validated)

```ts
type Answer =
  | { walk: { owner: string /* 0x + 40 hex, lowercased by the resolver */, uuid?: string, path: Array<string> } }
  | { list: Array<{ name: string }> }
```

There is exactly one key; anything else is a 500 naming the Program's path. An `HttpError` the script throws is a refusal.

## Remote results (`published`, extended)

```ts
type PublishedResult =
  | PublishedListing | Conglomeration           // unchanged
  | { missing: 'author' | 'updates' }          // unchanged
  | { missing: 'path', nearest: Array<string> } // nearest is a full path, including the prefix the walk consumed
  | { missing: 'spot' }                        // new: a walk's uuid isn't in the published tree
  | { entries: Array<{ name: string }> }       // new: the system folder or a Program's list
  | { refused: string }                        // new: a script's refusal, or a user with nothing published
```

## Listing child (extended)

`Child.system?: true` marks the `Mïmis` row in the root listing: no menu, no drag, no drop target.

## Client reference

```ts
type Published = { author: string, device?: string }  // ?author=…[&device=…], unchanged
               | { device?: string }                  // a path under /Mïmis/ with no ?author=
```

`publishedOf(params, path)` gives the second form for `path[0] === 'Mïmis'`. `queryOf` writes `author` only when there is one.
