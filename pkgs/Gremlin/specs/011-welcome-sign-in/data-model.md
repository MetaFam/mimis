# Data Model: Welcome, Sign-In, & Published Links

No graph schema changes. No new published (IPFS) formats. Everything below is a shape in code.

## Mïmis link

`src/lib/links.ts`

| Field | Type | Rule |
| ----- | ---- | ---- |
| `author` | `string` | `0x` + 40 hex digits, stored lowercase |
| `device` | `string` (optional) | absent for a conglomeration link (FR-020); otherwise a UUID, stored lowercase; an Update’s `device` must be one too (`updates.ts`), so every recorded device can be linked to |
| `path` | `Array<string>` | percent-decoded segments, no empty ones |

- **Written forms** (all equal):
  - `mïmis://<author>@<device>/<path>/`, or `mïmis://<author>/<path>/` for a conglomeration
  - `mimis://…`
  - `web+mimis://…`
- **Site URL**: `/<path>/?author=<author>&device=<device>`, or `/<path>/?author=<author>` without a device, plus the view’s parameters (R3).
- `parseLink(text) → Link | null`: `null` for anything that isn’t one of the written forms.
- `formatLink(link) → string`: always the `mïmis://` form.
- `siteURL(link, view?) → string`.
- `publishedOf(params) → { author, device? } | 'malformed' | null`:
  - `null` when neither parameter is present (the visitor’s own tree);
  - `{ author }` when only `author` is present (a conglomeration);
  - `'malformed'` when `device` is present without `author`, or either fails its pattern.

## Published reference

`{ author: string, device?: string }`

Carried by the page from its URL into `FileView` & its children as the `published` prop. While it is set, every query is a published one & nothing is editable (R6).

## Published listing

`published` query result, `src/lib/server/published.ts`.

```ts
type PublishedResult =
  | { missing: 'author' | 'updates' }
  | { missing: 'path', nearest: Array<string> }
  | PublishedListing
  | Conglomeration

interface PublishedListing extends Listing<Listed> {
  head: string                 // the Update CID shown
  mounts: Array<{              // FR-018: listed, never merged in
    name?: string              // a link MOUNT’s path; absent for a layer
    target: string             // the mounted Spot’s uuid
    creator?: string           // absent when it’s the author’s own tree
  }>
  unresolved: Array<{          // proxies whose target couldn’t be found
    uuid: string, type: string, target: string, creator?: string
  }>
}
```

How the existing `Listing` fields are filled from a folded published Spot:

| `Listing` field | From |
| --------------- | ---- |
| `layers` | `[spot uuid]`: a published view never merges layers |
| `contents[].id` | Content uuid |
| `contents[].spot` | holding Spot uuid |
| `contents[].cid` / `size` | the current Blob (R7), or a resolved proxy’s first `shows` Blob |
| `contents[].versions` | length of the current Blob’s `previous` chain + 1 |
| `contents[].mounts` | absent: proxies resolve into `cid`, or go to `unresolved` |
| `children[].ids` / `parents` | `[child uuid]` / `[spot uuid]` |
| `children[].container` | the child folds to any `contains` or `mounts` entry |
| `children[].childCount` | the child’s `contains` + named `mounts` entries |
| `children[].moved` | absent |

## Conglomeration

`published` query result when the reference has no `device`, or names a device that isn’t the author’s (FR-020–FR-022; research R13).

```ts
interface Conglomeration {
  conglomeration: true
  unknown?: string                 // the device id asked for, when it isn’t the author’s
  devices: Array<{                 // every device with a recorded Update, newest first
    device: string
    head: string                   // its latest Update’s CID
    at: string                     // that Update’s `createdAt`: the author’s stated time, not covered by the signature
  }>
  children: Array<Listed & { devices: Array<string> }>   // by name, once; `devices` that have it
  contents: Array<Content & { device: string }>          // every device’s files at the path, devices newest first, each in rank order
  mounts: Array<PublishedListing['mounts'][number] & { device: string }>
  unresolved: Array<PublishedListing['unresolved'][number] & { device: string }>
}
```

| Case | Result |
| ---- | ------ |
| The author has no device with a recorded Update | `{ missing: 'updates' }` |
| No device’s tree has the path | `{ missing: 'path', nearest }`, `nearest` the longest prefix any device’s tree has |
| Otherwise | `Conglomeration`, built from each device’s `readerFor(head).at(path)` |

## Published version

`publishedVersions` query result. It has the existing `Version` shape from `versions.ts`, newest first: one per Blob in the current Blob’s `previous` chain.

## Reader

`src/lib/server/rebuild.ts`

`publishedReader({ head, blocks, heads })`:

- `updates`: the validated chain, oldest first. It checks author & device as `rebuild()` does today.
- `latest(uuid)`: the newest version CID of a Spot. Each Update’s own `spots` index is listed once & memoized by that Update’s CID.
- `spotAt(uuid, version)`: a memoized fold of `contains`, `mounts` & `contents`.
- `at(path)`: the Spots from the root down `path`, or `{ missing: n }` when the path leaves the tree at segment `n`.
- `resolve(content)`: the proxy resolution `rebuild()` does today.

`rebuild()` becomes the reader’s full walk, unchanged in result.

`readerFor(head)` is a module-level LRU of 32 readers keyed by head CID, enough for a conglomeration across 10 devices with room to spare. They are immutable, so it never invalidates (R5).

## Session & welcome state

These live in the client only.

| State | Shown |
| ----- | ----- |
| Signed in, own path | file browser |
| No session, own path | `Welcome` (boundary caught a 401) |
| Signing in | `Welcome`, button disabled, “Waiting for your wallet…” |
| Sign-in cancelled / failed | `Welcome` with the note (R2), button enabled |
| Any session, published link | file browser, read-only; a banner with the short explanation & sign-in when there’s no session (FR-015) |
| Session ends while on a published link | unchanged (US5-3) |
