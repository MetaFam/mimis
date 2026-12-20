# Data Model: In-Place Stage Toggle

Nothing changes in the graph: staging is still the `staged` property on a Spot vertex (003). Everything below is the Publish dialog's client state.

## PendingSpot (unchanged)

As `pendingSpots()` returns it: `id`, `uuid`, `path`, `isNew`, `staged`, `added`, `removed`. The dialog's copy is the one place `staged` changes on the client.

## Dialog state

| Field | Type | Meaning |
| --- | --- | --- |
| `spots` | `Array<PendingSpot>` (`$state`) | Every pending Spot, staged or not, in path order. Set on open and after a publish; otherwise only `staged` changes, by saved changes. |
| `start` | `Map<Id, boolean>` | Each Spot's `staged` when `spots` was last set: what Cancel restores. |
| `saving` | `SvelteMap<Id, number>` | Spots with queued or in-flight changes, by how many; a row shows the spinner while its count is above zero. |
| `queue` | `Promise<void>` | The tail of the serial chain of `stage()` calls (research R3). |
| `folds` | `Record<string, boolean>` (`$state`) | Rows folded or unfolded by the user, keyed by `JSON.stringify(path)`. |
| `busy` | `boolean` (`$state`) | A publish or an undo is in progress. |
| `status` | `Status` (`$state`) | As today: idle, a message, waiting for the wallet, or published. |

### Derived

- `rows = nest(spots)`: one tree (R2).
- `stagedCount`, `unstagedCount`: counts over `spots`.
- `changed`: Spots whose `staged` differs from `start`.

## Row state transitions

```text
          click / Ctrl-click / Select All / Unselect All / Cancel
 settled ─────────────────────────────────────────────────────▶ saving
 (staged | unstaged)                                              │
     ▲                     save succeeds: staged = asked          │
     ├────────────────────────────────────────────────────────────┤
     │                     save fails: staged unchanged, message  │
     └────────────────────────────────────────────────────────────┘
```

- A row in `saving` ignores clicks on itself (FR-007), but a cascade from an ancestor still covers it: the cascade's request, run after the row's earlier one, decides whether it still needs changing (spec edge case).
- A change covering several rows (cascade, Select All, Unselect All, Cancel) moves them all to `saving` together and back together: one request, one outcome (FR-014, FR-016, FR-020).

## Validation rules

- A request never sends a Spot already in the state asked for (FR-013); this is decided when the queued request runs, after earlier requests have settled, not when it was asked for.
- Select All sends every unstaged, non-saving Spot; Unselect All every staged, non-saving one (FR-016). Both are disabled while `saving` is non-empty (FR-018), so in practice "non-saving" is all of them.
- Cancel sends `changed`, split by direction; with nothing changed it sends nothing and just closes (US3-8).
- After a successful publish, `spots` and `start` are reset from a fresh `pending()`, so Cancel can't reach back past the publish (US3-10).
