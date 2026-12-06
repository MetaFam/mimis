# Research: Show the Status of Dropped Uploads

## R1. What a drop does today

**Finding**: `dropGenerator()` in [index.ts](../../src/lib/index.ts) is the only path for files dragged in from the file system. It is used by the listing’s background and its entries in [FileBrowser.svelte](../../src/lib/components/FileBrowser.svelte), and by each breadcrumb in [Breadcrumbs.svelte](../../src/lib/components/Breadcrumbs.svelte). Its `process()` goes through the dropped entries depth first, reading each folder with `readEntries()` and `await`ing `addFiles()` from [ipfs.ts](../../src/lib/ipfs.ts) for each file as it is reached. Three faults follow:

- **No status.** Its only report is `log?.(\`Adding: …\`)`, which runs only when `settings.debugging` is on. Otherwise only `console.debug` calls in `kuboUpload()` and the `addFiles` command report anything.
- **One failure stops the drop.** An error from any `addFiles()` call, or from `fileOf()` for a file that can’t be read, rejects `process()`. The files after it are never visited. `onerror` gets the message with no word of what was already added.
- **Server refusals are dropped.** The `addFiles` command ([addFiles.remote.ts](../../src/lib/remotes/addFiles.remote.ts)) returns, for each file, either the new Content or `{ error }`. `dropGenerator` ignores the result, so a refused file looks the same as an added one. [ChoicesTable.svelte](../../src/lib/components/ChoicesTable.svelte)’s `addVersion()` checks for `{ error }` itself, and [NewFiles.svelte](../../src/lib/components/NewFiles.svelte) doesn’t check.

## R2. Where the status lives

**Decision**: Use a module-level `$state` store, [uploads.svelte.ts](../../src/lib/uploads.svelte.ts), shaped like [relocations.svelte.ts](../../src/lib/relocations.svelte.ts). A new `UploadsDialog.svelte`, mounted once in [+page.svelte](../../src/routes/[...path]/+page.svelte) beside the other dialogs, renders it. `dropGenerator` (and `addVersion()`) write to the store and know nothing of the dialog.

**Rationale**: Drops start in several components at once: two FileViews in dual panes, each with its own FileBrowser, Breadcrumbs and ChoicesTable. All of them must feed one window (FR-014). A shared store avoids passing a callback through FileView → FileBrowser → `dropGenerator` for every target. It also outlives client-side navigation between paths, because `[...path]` stays one mounted page, so an upload keeps reporting after the user moves to another folder.

**Alternatives considered**:

- Reusing the `log` prop and the page’s `#logs` dialog. That dialog takes only strings, so it can’t show counts, a current file or per-file outcomes. The `log` prop also has to be passed through four components, and its only use, the debug `Adding:` line, is replaced by this window. The `log` prop is therefore removed from `dropGenerator`, FileBrowser and FileView. The page keeps `#logs` for “Receive Update”.
- Events on `window`. They carry no state for a dialog that reopens (FR-011), so a store would still be needed.

## R3. Reading the whole drop before uploading

**Decision**: Split `process()` into two phases:

1. **Gather**: walk every dropped entry and its folders, adding each file to the drop as `waiting` with its path within the drop. The drop is `reading` until the walk ends.
2. **Upload**: go through the gathered files in order, one at a time.

**Rationale**: Reading folders is local and quick next to uploading, so the total is known early and the count stops growing soon after the drop (FR-003). Stop then needs only one check, before each file (FR-010). It also lets `fileOf()` run per file during upload, so an unreadable file fails alone (FR-007), and not the walk.

**Alternatives considered**: Keeping the walk and the uploads interleaved. The “found” count would creep up all through a large drop, and Stop and failure handling would have to sit inside the recursion.

A folder that can’t be read (`readEntries()` rejects) becomes one failed item named for the folder, and the walk goes on with its siblings.

## R4. Failures that a file’s upload can raise

**Decision**: Each file’s upload runs in its own `try`, and the item records `added` or `failed` with a reason. The reason comes from one shared helper, `failureOf(err)`, in the store module [uploads.svelte.ts](../../src/lib/uploads.svelte.ts). It isn’t in `ipfs.ts` because the drop and Contents-table tests mock `#lib/ipfs.js` down to `addFiles`, which would leave the store’s import undefined:

- an `HttpError` (from the `addFiles` command) gives `err.body.message`;
- `TypeError: Failed to fetch` (Kubo unreachable) gives `Unable to connect to IPFS daemon @ ${settings.ipfsAPI}.`, the wording [ImportDirectoryDialog.svelte](../../src/lib/components/ImportDirectoryDialog.svelte) already uses (FR-006). That dialog switches to the helper;
- anything else gives its `message`.

`addFiles()` in [ipfs.ts](../../src/lib/ipfs.ts) throws when any result from the command is `{ error }` (FR-008). This follows the project’s rule of throwing on an error shape rather than passing it on. `addVersion()`’s own check then goes, and NewFiles gains the check for free.

**Alternatives considered**: Checking `{ error }` in `dropGenerator` only. ChoicesTable’s copy would stay and NewFiles would remain blind.

## R5. Stop

**Decision**: `stop()` sets `stopping` on the store. The upload loop, and the gather walk, check it before each file and each folder batch. Once set, the remaining `waiting` items stay `waiting`, the drop ends as `stopped`, and its summary counts only what was added. A Kubo upload already under way isn’t aborted. `kuboUpload()` has no abort signal, and SC-005 allows that one file to finish.

**Alternatives considered**: Passing an `AbortSignal` into `ipfs.addAll()`. It would also cut short the file in flight, but SC-005 doesn’t need that, and the graph write after it could not be cancelled anyway.

## R6. Reopening, clearing and leaving the page

**Decision**:

- The store holds the drops of one session. A session starts at the first drop after the window was last cleared. It is `active` while any drop is `uploading`.
- Closing the window while active only hides it. When the last active drop ends, the store sets `open`, and the dialog’s `$effect` calls `showModal()` again (FR-011).
- Closing it when nothing is active clears the session (FR-013), so the next drop starts afresh.
- While active, the dialog listens for `beforeunload` and calls `preventDefault()` on it, so the browser asks first (FR-012). Navigation inside the app doesn’t unload the page and doesn’t interrupt uploads, so it needs no guard.

## R7. Keeping the listing current (FR-016)

**Finding**: The `addFiles` command already calls `listing({ path }).refresh()` for the folder it adds to, and SvelteKit sends the refreshed query back with the command’s response. A file dropped straight into the destination therefore shows at once. A file inside a dropped folder refreshes only that folder’s listing, so the folder’s new Spot doesn’t show in the destination until the drop’s final refresh.

**Decision**: After the first file of each top-level dropped folder is added, refresh the destination’s listing once. The final refresh after the drop stays. That costs one query per top-level folder, not one per file.

## R8. How to test

**Decision**: Use Vitest browser mode (Chromium), as `drops.svelte.test.ts` and the component tests already do:

- **Store**: `uploads.svelte.test.ts` covers counts, outcomes, `reading`, `stop()`, session clearing, `open` on the last drop ending, and joining a second drop.
- **Drops**: `drops.svelte.test.ts` uses hand-built `FileSystemEntry` stand-ins (files, nested folders, empty folders, a file whose `file()` rejects, a folder whose `readEntries()` rejects), with `addFiles` mocked at `#lib/ipfs.js` as today. It covers per-file outcomes, continuing after failures, Stop, relative paths with Unicode names, and that moves create no drop. The existing test “reports a file drop that fails” changes: the failure now goes to the item, not to `onerror`.
- **Dialog**: `UploadsDialog.svelte.test.ts` renders the dialog over a seeded store and checks every message in [contracts/upload-status.md](contracts/upload-status.md), plus Stop, reopening, clearing and the `beforeunload` guard (a dispatched cancelable `beforeunload` is `defaultPrevented` only while active).
- **ipfs.ts**: `ipfs.svelte.test.ts` mocks `kubo-rpc-client` and the `addFiles` command, and checks that `addFiles()` throws on a `{ error }` result. Each branch of `failureOf()` is covered in `uploads.svelte.test.ts`.
- **ChoicesTable**: its existing test is extended so a version drop appears in the store.
