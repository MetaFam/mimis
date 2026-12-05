# Quickstart: Own Content Entry

## Automated checks

```sh
pnpm exec vitest run --project server src/lib/views.test.ts
pnpm exec vitest run --project client src/lib/components/FileBrowser.svelte.test.ts
pnpm run lint && pnpm run check
```

What they prove:

- `?best` round-trips, and `screenOf` maps it to B, or to A with no Contents.
- `⨷` appears first, in both layouts, only with children and Contents. It shows the best Content, the choices, the type and the size, with an empty Children cell.
- Clicking it shows B at the same path. Ctrl+click offers Contents and Versions only. It can’t be dragged, and it moves no Spot dropped on it.
- A child named `⨷` lists beside it without a key clash.
- Drops on an entry call `addFiles` as contracts/ui.md specifies, for `ext.ext`, a matching name, another name, a folder, and the root’s `⨷`.

## Manual

1. Run `pnpm dev`, then open a Spot that holds a file and contains folders. `⨷` comes first in both layouts.
2. Click `⨷`. The best file shows alone, the address ends `?best`, and reload keeps it. Back returns to the listing.
3. Ctrl+click `⨷`. The menu offers Contents and Versions, and no rename or delete.
4. Drop `prints.jpg`, then `jpg.jpg`, then `cover.jpg` on a child `prints`. Open `prints`: the first two are its last two Contents, and `cover/` holds the third.
5. Drop `sketch.png` on `⨷` at `/art`: `/art/sketch` holds it. Drop `art.png` there: `/art` gains a Content, ranked last.
