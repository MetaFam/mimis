# Data Model: Drag a Spot’s Own Content to Another Spot

No new vertices, edges, or properties. Two existing shapes change.

## Listing (server → client)

| Field | Type | Change |
| --- | --- | --- |
| `layers` | `Array<Id>` | unchanged |
| `contents` | `Array<Content>` | unchanged; each still carries `spot`, the layer holding it |
| `children` | `Array<Listed>` | unchanged |
| `own` | `Id \| null` | **new**: the user’s own Spot among `layers` (a start reached by `CONTAINS` alone), or `null` when the path has none |

**Rule**: the `⨷` entry is a drag source iff the view isn’t published and `contents[0].spot === own` (FR-001, FR-008).

## `AS` ranking (Spot −AS{after}→ Content)

A Spot’s Contents form a linked list: the head’s `AS` edge has no `after`, and every other edge names its predecessor’s Content uuid.

**Move** (`relinkContent`, every Content move):

| Step | Before | After |
| --- | --- | --- |
| Destination | head `H` (no `after`) | moved `M` (no `after`) → `H.after = M.uuid` |
| Destination, empty | none | `M` alone, no `after` |
| Source | `… P → M → N …` | `… P → N …` (unchanged: `release()` relinks followers) |

**Invariant**: after a move, the destination ranks `[M, …previous order]` and the source keeps its order without `M`.

## Own-Contents entry (`⨷`, client only)

| Field | Was | Now |
| --- | --- | --- |
| `drag` | `null` | `{ id: best.id, from: best.spot }` when draggable, else `null` |
| drag kind | none | `content` (never `spot`) |
