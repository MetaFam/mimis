# Data Model: Show the Status of Dropped Uploads

All of this is client state in the browser tab. Nothing is stored in the graph or on IPFS beyond what uploads already write.

## Uploads (the store)

A singleton module-level `$state` in `src/lib/uploads.svelte.ts`.

| Field | Type | Meaning |
| --- | --- | --- |
| `drops` | `Array<Drop>` | The drops of the current session, in the order they started. |
| `stopping` | `boolean` | Set by Stop. No new file or folder batch starts while it is set. |
| `open` | `boolean` | Whether the window should be showing. |

Derived:

- `active`: some drop is `uploading`.
- `items`: every drop’s items, flattened.
- `added`, `failed`, `found`: counts over `items`.
- `current`: the item whose outcome is `uploading`, if any.

Operations:

- `begin(destination)` → `Drop`: appends a new drop as `uploading` and `reading`, and sets `open`. If nothing was active, it first starts a new session: it empties `drops` and clears `stopping`.
- `stop()`: sets `stopping`.
- `dismiss()`: when not `active`, empties `drops` and clears `stopping` and `open`. When `active`, only clears `open`.
- `failureOf(err)`: the reason recorded for a failed item (contract).

## Drop

| Field | Type | Meaning |
| --- | --- | --- |
| `destination` | `Array<string>` | The path of the folder the drop goes into. |
| `items` | `Array<UploadItem>` | Its files, in the order they were found. |
| `reading` | `boolean` | Folders are still being read, so `items` may still grow. |
| `state` | `'uploading' \| 'finished' \| 'stopped'` | Overall progress. |

State transitions:

```text
uploading ──settled──▶ finished
uploading ──settled while stopping──▶ stopped
```

When a drop leaves `uploading` and no other drop is `uploading`, the store sets `open` (FR-011).

Validation:

- `items` only grow, never shrink (spec edge case “The total never goes down”).
- `reading` only goes from `true` to `false`.

## UploadItem

| Field | Type | Meaning |
| --- | --- | --- |
| `path` | `string` | The path within the drop, `/`-joined, such as `trip/day 1/beach.jpg`. For a top-level file it is only its name. |
| `outcome` | `'waiting' \| 'uploading' \| 'added' \| 'failed'` | |
| `reason` | `string?` | Present exactly when `outcome` is `failed`. |

State transitions:

```text
waiting ──picked up──▶ uploading ──addFiles resolves──▶ added
                                 └─read or addFiles throws──▶ failed(reason)
waiting ──(drop stopped)──▶ stays waiting
```

A folder that can’t be read becomes a single item, with the folder’s path, that goes straight from `waiting` to `failed`.

At most one item per drop is `uploading` at a time.
