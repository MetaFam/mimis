# Contract: Upload Status

## The window (`UploadsDialog.svelte`)

A modal `<dialog id="uploads">` mounted once in the page. It shows whenever the store’s `open` is set. Paths are written `/a/b`, and the root is `/`. `N file(s)` means `1 file` or `N files`.

| State | Heading | Progress line | Current line | Buttons |
| --- | --- | --- | --- | --- |
| Uploading, reading folders | `Uploading to /a/b` | `Added A of F found so far…` plus `<progress value=D max=F>`, where D counts files added or failed | `Now: trip/day 1/beach.jpg` (when one is uploading) | Stop, Close |
| Uploading, all read | `Uploading to /a/b` | `Added A of F` plus `<progress value=D max=F>` | as above | Stop, Close |
| Stopping (Stop pressed, file in flight) | as above | as above | as above | Stop (disabled, reads `Stopping…`), Close |
| Finished, no failures | `Upload complete` | `N file(s) added to /a/b.` | none | Close |
| Finished with failures | `Upload complete` | `A file(s) added, X failed.` | none | Close |
| Stopped | `Upload stopped` | `Stopped after adding A file(s).` | none | Close |
| Nothing found | `Upload complete` | `No files were found.` | none | Close |

With more than one destination in the session, the heading reads `Uploading to N folders`, and the destinations are listed under it.

Below these lines is a list, newest first, of each finished item:

| Outcome | Shown as |
| --- | --- |
| added | `✓ trip/day 1/beach.jpg` |
| failed | `✗ trip/day 1/beach.jpg: <reason>` (the reason in its own element, so it wraps) |

`waiting` items aren’t listed. They are counted in `F`.

Behavior:

- **Close**, while active: hides the window. It reopens on its own when the last drop ends.
- **Close**, when nothing is active: hides the window and clears the session.
- **Esc** acts as Close.
- **Stop**: calls `stop()`.
- **While active**: a cancelable `beforeunload` is `preventDefault()`ed. It isn’t when nothing is active.

## The store (`#lib/uploads.svelte.js`)

```ts
export default uploads   // { drops, stopping, open } — read by the dialog
export function begin(destination: Array<string>): Drop
export function stop(): void
export function dismiss(): void
export function active(): boolean
export function failureOf(err: unknown): string
```

A `Drop` exposes `found(path: string): UploadItem`, `reading`, and `settle()`, which ends it as `finished` or `stopped`. An `UploadItem` exposes `run(work: () => Promise<unknown>)`. `run()` sets `uploading`, awaits `work`, and ends as `added`, or as `failed` with `failureOf(err)`. It never rethrows.

## `dropGenerator` (`#lib`)

- The `log` option is removed.
- A drop that carries files or folders calls `begin(destination)` before reading anything, gathers, then uploads each item in turn with `item.run(() => addFiles(…))`. Placement is unchanged (`placeFile()` for top-level files, nested files `{ onto: false, alternative: false }` at their own folder).
- Before each item, and before each folder batch, it checks `uploads.stopping`.
- Upload failures go to items, never to `onerror`. `onerror` still gets move failures and “This can’t be dropped here.”
- After the first item of each top-level folder is added, `listing({ path: destination }).refresh()` is called once, and again when the drop settles.
- A drop with no files (a move) never calls `begin()`.

## `addFiles()` (`#lib/ipfs.js`)

- `addFiles()` throws `Error(reason)` when any result from the `addFiles` command is `{ error: reason }`.

## `failureOf()` (`#lib/uploads.svelte.js`)

`failureOf(err: unknown): string`:
- an `HttpError` gives `err.body.message`;
- a `TypeError` whose message is `Failed to fetch` gives `Unable to connect to IPFS daemon @ <settings.ipfsAPI>.`;
- an `Error` gives its `message`;
- anything else gives `String(err)`.
