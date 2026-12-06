# Quickstart: Show the Status of Dropped Uploads

## Automated checks

```sh
npx vitest run --project client src/lib/uploads.svelte.test.ts src/lib/drops.svelte.test.ts src/lib/ipfs.svelte.test.ts src/lib/components/UploadsDialog.svelte.test.ts src/lib/components/ChoicesTable.svelte.test.ts
pnpm run lint && pnpm run check && pnpm test
```

Expected: every row of [contracts/upload-status.md](contracts/upload-status.md) is covered and passes, and the existing drop and move tests still pass. The one exception is the old “reports a file drop that fails” test, which now expects the failure on the item and not through `onerror`.

## Manual validation (`pnpm dev`, signed in, Kubo running)

1. **One file** (Story 1): drag a file from the desktop onto the listing’s background. Expect the window at once, then `Upload complete`, then `1 file added to /…`, with the file listed with ✓. The file appears in the listing.
2. **A folder** (Story 1, R3, R7): drop a folder of about 50 files in nested folders. Expect `found so far…` while it reads, then `Added A of 50` rising, `Now: …` naming files by their path within the drop, and the folder appearing in the listing after its first file.
3. **Onto an entry and a breadcrumb** (FR-001): drop a file on a tile, then on a breadcrumb. Expect the heading to name that entry’s or crumb’s folder.
4. **Unreachable storage** (Story 2, FR-006): stop Kubo and drop 3 files. Expect 3 ✗ lines reading `Unable to connect to IPFS daemon @ …`, and `0 files added, 3 failed.`
5. **Unreadable file** (Story 2): `chmod 000` one file in a folder and drop the folder. Expect that file ✗ with a reason and the rest ✓.
6. **Stop** (Story 3): drop a folder of 200 files and press Stop after a few. Expect `Stopping…`, then `Upload stopped` and `Stopped after adding N files.`, with no more files appearing in the listing.
7. **Close mid-drop** (FR-011): close the window during a large drop. Expect the window to come back with the summary when the drop ends.
8. **Leave mid-drop** (FR-012): during a drop, try to reload. Expect the browser’s “Leave site?” prompt.
9. **Two drops** (FR-014): drop on the left pane, then on the right pane in dual panes during the first drop. Expect one window, `Uploading to 2 folders`, with both counted.
10. **Move** (FR-015): drag a tile onto another tile. Expect no window.
11. **New version** (spec edge case): drop one file on a Content in the Contents table. Expect the window, with the file ✓.
