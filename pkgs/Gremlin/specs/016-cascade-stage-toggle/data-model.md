# Data Model: Cascade Stage Toggle

No stored data changes. The `staged` property on a Spot vertex is written exactly as it is today.

## PendingSpot (existing, from `pending()`)

| Field | Use here |
| --- | --- |
| `id` | Sent to `stage` |
| `path` | Decides which Spots are descendants |
| `staged` | The clicked Spot's current state; the target is `!staged` |

## Descendant (derived)

A pending Spot `d` is below a clicked Spot `s` when `d.path.length > s.path.length` and `s.path` is a prefix of `d.path`, compared segment by segment as exact strings with no Unicode normalization. The root `[]` has every other pending Spot below it.

- Segment comparison, not string prefix: `docs` is not below `doc`, and a segment that contains `/` can't cause a false match.
- Both sections are searched: `staged ∪ unstaged`.
- Context rows aren't pending Spots, so they are never selected.

## Cascade (transition)

```text
click(s, modifier) →
  target = !s.staged
  ids    = modifier ? [s, ...below(staged ∪ unstaged, s.path)] : [s]
  stage({ ids, staged: target })      # all or nothing (one transaction)
  → lists = pending()                 # boxes follow the server's state
```

Descendants already in `target` are sent anyway. Setting `staged` is idempotent, so they stay as they are (FR-004).
