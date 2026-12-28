# Quickstart: Image Load Placeholders

## Automated

```sh
pnpm vitest --run --project client src/lib/placeheld.svelte.test.ts   # the attachment itself (contracts/placeheld.md)
pnpm vitest --run --project client src/lib/components                  # call sites: data-src, data-image, fallbacks
pnpm run lint && pnpm run check && pnpm test
```

The attachment's tests use real PNG `blob:` URLs and a gated `decode()` (research R7). They cover:

- placeholder first, then the real picture; with `decode` gated, the placeholder stays until the gate opens (US1, FR-002)
- failure with no fallback, failure then fallback, the fallback also failing, and the placeholder itself missing (US2, R5)
- a source decoded earlier, which shows at once with no `loading` state (FR-008)
- a source change mid-load, where the older source is decoded after the newer one, and only the newer one applies (FR-005)
- teardown before an outcome, which leaves the element untouched (edge case)
- `loading="lazy"` beyond the root margin, where `decode` isn't called until scrolled near (FR-009)
- `remote: false`, which sets `src` directly with no `data-image` (FR-007)

## By hand

1. Run `pnpm dev` and open a folder holding several image files in the tile view.
2. In DevTools ▸ Network, set throttling to **Slow 4G** and disable the cache, then reload.
   - Every picture tile shows the placeholder at once.
   - Each tile changes to its picture on its own, never partly drawn.
   - Folder and type icons never show the placeholder.
3. Re-enable the cache and navigate into a subfolder and back.
   - The pictures show at once, with no placeholder. After a full reload, a disk-cached picture may show the placeholder for one frame (R3).
4. While a tile shows its placeholder:
   - Drag it onto a breadcrumb and click it. Both act as they do once it has loaded.
   - With a screen reader, the tile reads its name.
5. Under ⚙ settings, point the IPFS URL pattern at an unreachable host, such as `http://127.0.0.9/ipfs/{cid}{path}`.
   - Picture tiles, choice previews, search thumbnails and a file's full view turn to the broken-image picture.
   - In a users list, an entry with no picture shows the folder icon, not the broken-image picture.
   - A foreign root with no profile picture shows the root icon, drawn square.
6. Switch to the table view and repeat steps 2 and 5. Nothing around a row's icon moves when it changes.
