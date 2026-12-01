# Data Model: File View Screens

The graph schema is unchanged. This feature adds client-side state, one field on the listing's `Content`, and one read-only row type.

## View (client state, `src/lib/views.ts`)

What a pane was asked to show at its path. It is serialized to the address's query (research R3).

```ts
type View =
  | { screen: 'spots' }
  | { screen: 'contents' }
  | { screen: 'content', content: string, version?: string }
  | { screen: 'versions', content: string }
```

| Field | Meaning | Rules |
| --- | --- | --- |
| `screen` | Which kind of screen was asked for | `spots` is the default when the query is empty or unrecognised |
| `content` | A Content's `uuid` | It must be among the listing's `contents`, or `screenOf()` falls back to C (FR-016) |
| `version` | A Blob's `cid` in that Content's chain | When absent, D shows the current version. `screenOf()` can't check it, since the listing holds only the current cid, so `FileBrowser` checks it against `versions()` and falls back to C with a notice when it's unknown (FR-016) |

**Transitions** (spec diagram):

| From | User action | To |
| --- | --- | --- |
| any | open a Spot (tile, search result, breadcrumb) | `spots` at that path |
| `spots`, resolved as B | click the Content | `contents` |
| `contents` | click a row | `content` with that uuid |
| `content` without `version` | click the Content | `contents` |
| `content` with `version` | click the Content | `versions` with the same uuid |
| `versions` | click a row | `content` with that uuid and the row's cid |
| any item menu | "Contents" | `contents` at the item's Spot |
| any item menu | "Versions" | `versions` for the item's Content, or for a Spot's top-ranked Content |
| breadcrumb facet | toggle | `spots` ↔ `contents` |

## Screen (derived, `screenOf(listing, view)`)

```ts
type Screen =
  | { screen: 'A' }
  | { screen: 'B', content: Content }
  | { screen: 'C', gone?: string }
  | { screen: 'D', content: Content, version?: string }
  | { screen: 'E', content: Content }
```

`gone` names what the address asked for and couldn't be found. `screenOf()` sets it for an unlisted Content uuid. `FileBrowser` sets it for an unknown version cid (see View above). Resolution rules are in research R2.

## Content (listing, `src/lib/server/listing.ts`): one field added

| Field | Type | Source |
| --- | --- | --- |
| `versions` | `number` | The count of `IS` edges on the Content, or on its proxy target. This is at least 1 for any listed Content, since a Content with no Blob isn't listed |

Every other field is unchanged. `ranking` rows extend `Content`, so they carry the field too.

## Version (read-only row, `src/lib/server/versions.ts`)

One saved state of a Content's data, newest first.

| Field | Type | Source |
| --- | --- | --- |
| `cid` | `string` | `Blob.cid` |
| `size` | `number` | `Blob.size` |
| `createdAt` | `string` (ISO 8601) | `Blob.createdAt`, which is rewritten when an unpublished Blob is overwritten |
| `published` | `boolean` | Whether the `IS` edge to the Blob has `published` |
| `current` | `boolean` | True for the Blob that no other Blob names as `PREVIOUS` |
| `authors` | `Array<string>` | `ownersOf()` of the Content: every owner of a tree holding it, usually one. The same for every row. FR-013's "author(s)" shows them all |

**Validation**:

- **Exactly one current Blob**: zero or several throws.
- **One unbroken line**: each Blob is named as `PREVIOUS` by at most one other, and every `IS` Blob is reached from the current one. A branch or an unreached Blob throws.
- **Order**: rows are ordered current first, then each Blob's `PREVIOUS` in turn.
