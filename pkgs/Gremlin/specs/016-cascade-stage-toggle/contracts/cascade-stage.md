# Contract: Cascade Stage Toggle

## `below(spots, path)` — `src/lib/pendingTree.ts`

```ts
export function below(spots: Array<PendingSpot>, path: Array<string>): Array<PendingSpot>
```

- Returns the Spots whose `path` is strictly longer than `path` and starts with it, segment for segment.
- Keeps the order of `spots`; the result does not include the Spot at `path` itself.
- `below(spots, [])` returns every Spot except the root.

## `FoldingList` — `onstage`

```ts
onstage: (spot: PendingSpot, cascade: boolean) => void
```

| Input on a pending row's checkbox | Call | Native toggle |
| --- | --- | --- |
| click | `onstage(spot, false)` | canceled |
| Ctrl-click or ⌘-click, on the box or its label | `onstage(spot, true)` | canceled |
| Space | `onstage(spot, false)` (via the click it synthesizes) | canceled |
| Ctrl+Space or ⌘+Space | `onstage(spot, true)` (`keydown`, `preventDefault`) | none |

- Each pending row's `<label>` has `title="Ctrl- or ⌘-click to set everything below too"`.
- Context rows are unchanged: no checkbox, no handler.

## `PublishDialog`

```ts
onstage={(spot, cascade) => restage({
  ids: [spot, ...(cascade ? below([...staged, ...unstaged], spot.path) : [])].map(({ id }) => id),
  staged: !spot.staged,
})}
```

## `stage` command — `src/lib/remotes/stage.remote.ts`

The input schema is unchanged: `{ ids: [Id, …≥1], staged: boolean } | { all: true }`.

| Case | Result |
| --- | --- |
| Every id is pending and owned | All set to `staged`, in one transaction; `{ staged: count }` |
| An id is not the user's | 403; nothing changes |
| `staged: true` and an id has nothing pending | 400; nothing changes |
| `staged: false` and an id is not pending but is owned | Unstaged, as today |
| A write fails after an earlier batch | Rolled back; nothing changes; the error is shown in the dialog |

Ownership is checked with `assertOwned` only for ids not in the user's pending set. Pending ids are in the user's tree by construction.
