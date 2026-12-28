# Quickstart: Editable Breadcrumbs

## Automated

```sh
pnpm vitest --run --project server src/lib/typedPath.test.ts                       # contracts/typedPath.md
pnpm vitest --run --project client src/lib/components/PathInput.svelte.test.ts     # contracts/PathInput.md
pnpm vitest --run --project client src/lib/components/FileView.svelte.test.ts      # opening, closing & crumbs unchanged
pnpm run lint && pnpm run check && pnpm test
```

## By hand

Run `pnpm dev`, sign in, and open a folder a few levels down that has both folders and files beside it.

1. **Open and leave**: click the empty part of the bar. It becomes an input holding the whole path, with the cursor at its end. In a folder the path ends in `/`, and the folder's entries are listed with none highlighted; showing a file or a Spot's Contents, there's no list.
   - Escape hides the list, if there is one, and then brings the crumbs back. So does clicking in the files, at once.
   - Open it, switch to another window and back: it's still open.
   - Click a crumb, its ⇨, and a Content badge: each does what it did before.
2. **Go somewhere**: change the path and press Enter. The pane and the address follow. Try a path that doesn't exist, and an empty one, which goes to the root.
3. **Complete**: delete back to a `/` and type a letter. The list opens under the cursor.
   - Down and Up move the highlight and wrap. The text doesn't change.
   - Tab completes. A folder adds `/` and lists what's in it; a file doesn't.
   - Enter on a highlighted suggestion goes there.
   - Click a suggestion, then go on typing without clicking the input.
4. **Long paths**: narrow the window to about 400px and keep completing folders.
   - The list always stays on screen, under the cursor, and `…` appears at the start of the text.
   - Press Escape once: the hidden text comes back as far as it fits.
   - Select all and copy: the clipboard has the whole path and no `…`.
   - Press Home: the start comes back into view.
5. **Other trees**: open `/?author=0x…`, and a users list in your own tree. Suggestions come from that tree, users are listed by their short addresses, and Enter stays in it.
6. **Two panes**: turn on Dual Panes and edit each bar. The left one's list may cover the right pane, and each moves only its own pane.
7. **Odd names**: make a folder named `100%`, then go to it from the input. The crumbs show `100%/`.
8. Repeat step 4 in Firefox and Safari. The automated tests run only in Chromium.
