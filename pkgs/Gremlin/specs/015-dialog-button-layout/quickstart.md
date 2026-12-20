# Quickstart: Consistent Dialog Buttons & a ✘ to Close

## Automated checks

```sh
npx vitest run --project client src/lib/components/dialogChrome.svelte.test.ts src/lib/components/RenameDialog.svelte.test.ts src/lib/components/ConfigDialog.svelte.test.ts src/lib/components/PublishDialog.svelte.test.ts src/lib/components/ErrorDialog.svelte.test.ts src/lib/components/FileTree.svelte.test.ts
pnpm run lint && pnpm run check && pnpm test
```

Expected: every row of [contracts/dialog-chrome.md](contracts/dialog-chrome.md) passes for all 10 dialogs in [data-model.md](data-model.md). The existing Rename, Settings and Publish tests still pass.

## Manual validation (`pnpm dev`, signed in)

Run each step in the light scheme, then repeat steps 1 and 6 with the OS set to dark.

1. **Add Spot and Add Files** (Story 1, Story 2): open each from the toolbar. Expect a red Cancel and then a green Add at the bottom right, and a ✘ in the top-right corner that doesn’t touch the legend. Type a path, click ✘: the dialog closes and no Spot is added. With the path empty, Add is green but dimmed.
2. **Import Directory** (FR-014): open it. Expect Cancel and Spider at the bottom right. Choose a directory and Spider it. On Files to Import, expect Filter and Erase at the left and Cancel and Import at the right. Click ✘: the dialog closes, and reopening starts again at Directory to Spider.
3. **Nested dialogs** (FR-010, FR-015): on Files to Import, open Filter and click Cancel with the field empty. It closes. Open it again and click ✘. Only the Regex dialog closes. Repeat with Erase.
4. **Rename** (Story 1 #3): open Rename on an entry. Expect focus in the name field with the name selected, and Cancel then a green Rename at the right. Change the name and click ✘: the name is unchanged.
5. **Settings** (Story 1 #4, Story 2 #3): open Settings. Expect Cancel and Save together at the bottom right. Toggle Debug Logging, then click ✘ and reopen: the toggle is back. Repeat, closing with Esc.
6. **Publish**: stage a change and open Publish. Expect Close then Publish at the bottom right, and the ✘ in the corner as before.
7. **Connection-error prompt** (FR-012): set Settings › JanusGraph › Connection URL to a dead address that differs from the Public Server URL, then reload. The error dialog offers the public server. Click Cancel: the dialog closes, and Settings still shows the dead address. Reload, click ✘: same.
8. **Narrow window** (FR-013): at about 300 px wide, open Settings and Publish. The buttons wrap at the right, and the ✘ overlaps nothing.
9. **Keyboard** (FR-009): in Rename, press Tab until the ✘ is focused, then press Enter. The dialog closes without renaming.
