# Contract: Remote Functions

All three are `query` remote functions (GET), which suits them since none writes.

## `published({ author, device?, path })`

`src/lib/remotes/published.remote.ts`. **No session required.**

**Input** (valibot):

| Field | Rule | On failure |
| ----- | ---- | ---------- |
| `author` | `/^0x[0-9a-fA-F]{40}$/`, lowercased | 400 |
| `device` | optional; a lowercase UUID when present | 400 |
| `path` | array of strings, ≤ 256 segments | 400 |

**Result**: `PublishedResult` (see [data-model.md](../data-model.md#published-listing)).

| Case | Result |
| ---- | ------ |
| No `User` with `author` | `{ missing: 'author' }` |
| No `device`, or the `User` has no `Device` `device` | a `Conglomeration` across the author’s devices, with `unknown: device` when one was given (see [data-model.md](../data-model.md#conglomeration) for its own misses) |
| The Device has no recorded `Update` | `{ missing: 'updates' }` |
| `path` leaves the published tree at segment *n* | `{ missing: 'path', nearest: path.slice(0, n) }` |
| Otherwise | `PublishedListing` of the Spot at `path` in the device’s latest Update |

**Throws**:

- 504 when a block can’t be fetched within `settings.ipfsTimeout`.
- 500 when an Update in the chain is malformed or by someone else (`rebuild()`’s existing errors).

**Never**: reads the working graph below the `Update` vertices, or merges mounted layers in.

## `publishedVersions({ author, device, path, content })`

**No session required.** It takes the same input as `published`, plus `content` (a uuid), & returns `Array<Version>`, newest first. `device` is required: versions belong to one device’s tree, & a conglomeration’s file rows open their own device’s view.

| Case | Result |
| ---- | ------ |
| Anything `published` reports missing | `[]` |
| `content` isn’t held at `path` | `[]` |

## `myDevice()`

`src/lib/remotes/myDevice.remote.ts`. **Session required (401 otherwise).**

**Result**: `{ device: string, published: boolean }`:

- `device` is the signed-in user’s first `Device` by `createdAt`, the one `prepare()` signs with.
- `published` says whether that device has a recorded `Update`.

## Unchanged

`listing`, `versions`, `ranking`, `whoami` & every command keep their behavior, & still answer 401 without a session (FR-009).
