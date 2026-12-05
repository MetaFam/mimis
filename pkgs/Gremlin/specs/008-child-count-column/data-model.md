# Data Model: Child Count Column

No graph schema changes. Counts are derived on read from existing `CONTAINS` and `MOUNT` edges.

## Child (in `src/lib/server/listing.ts`)

A name listed at a path. `listingAt()` adds one field:

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `childCount` | `number` | How many entries opening this name would list: distinct names of the visible links across `ids` and their mounted layers (research R1). `0` when it contains nothing. |

`assembleListing()` and its other callers (`fsEntries.ts`) return a `Child` without the field. The `Listing` that `listingAt()` returns, and the `listing` remote query re-exports, has the field on every child.

Rules:

- A non-negative integer, always present on a `listingAt()` listing.
- It counts direct children only: links from the child’s Spots and their mounted layers, never further down.
- A link uuid that several layers hold counts once, under the name its highest-precedence layer gives it. Same-named links from different layers count once.
- A `MOUNT` link with a `path` counts as one entry. A layer `MOUNT` (no `path`) contributes its links, not itself.
- A moved link (`moved`) counts like any other.

## Count starts (internal)

For each child, the `Located` Spots that opening it would resolve to:

| Field | From |
| ----- | ---- |
| `id` | Each of the child’s `ids` |
| `key` | `[...holdingLayer.key, SEGMENT]`, as `resolveSpots()` keys a step |
| `own` | `holdingLayer.own && label === 'CONTAINS'` |

## Layer links row (internal)

One row of the count traversal per layer reached from a start:

| Field | Type |
| ----- | ---- |
| `start` | The start’s id, folded into `key` and then dropped, as `layerRows()` does |
| `id` | The layer’s id |
| `key` | Its precedence key, after its start’s |
| `links` | `Array<{ uuid: Array<string>, name: string }>` for its `CONTAINS` & `MOUNT` edges with a `path` |
