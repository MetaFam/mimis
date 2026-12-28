# Research: Image Load Placeholders

## R1: How the placeholder is shown

**Decision**: Use one Svelte attachment, `placeheld(src, options)` in `#lib/placeheld.ts`, which owns the `<img>`'s `src`. The visible `<img>` shows `#assets/image.svg?url` at first. A private `Image` probe loads and decodes the real picture. Once `probe.decode()` resolves, the visible `<img>` gets the real `src`. If it rejects, the `<img>` gets the fallback or `#assets/image.broken.svg?url`.

**Rationale**:

- `decode()` resolves only when the picture is fully loaded and decoded. That way the swap never shows a partly drawn picture (FR-002).
- `decode()` rejects on any load or decode failure, so one promise gives both outcomes.
- The probe's request is the one the browser caches, so setting the visible `src` afterwards costs no second fetch. The picture is already in the document's list of available images.
- An attachment re-runs whenever the values it reads change, and it tears down when the element goes away. This gives source changes and removal (spec edge cases) a single teardown in which to drop a stale result.
- The fallback chains in `FileBrowser` (`fallBack`) and `Breadcrumbs` (`rootInstead`) move into this one place.

**Alternatives considered**:

- *A CSS background placeholder behind the real `<img>`, with its own rendering shifted out with `object-position` until `load`*: this keeps `src` real and native lazy loading. However, a progressive image draws over the background as it arrives, Chromium paints alt text over a broken image, and a `width: auto` image with no intrinsic size collapses to nothing, which hides the background. Working around each of these takes more CSS than the attachment takes code.
- *`content: url(…)` on the `<img>` while loading*: this isn't supported on ordinary elements in every evergreen browser.
- *A `<Picture>` component wrapping `<img>`*: each site sets its own attributes, actions and CSS on the `<img>` (`use:dragAs`, `data-*`, `draggable`, scoped styles). A wrapper would have to forward all of them and would break the scoped `img` selectors.
- *An `onload`/`onerror` pair on the probe instead of `decode()`*: `load` fires before decoding, so the swap could paint a blank frame while the picture decodes.

## R2: Lazy images

**Decision**: When the `<img>` has `loading="lazy"`, the probe doesn't start until a shared `IntersectionObserver` with a `1250px` root margin reports the `<img>` near the viewport. All other images start their probe at once.

**Rationale**: A detached `Image` ignores `loading` and fetches at once, which would defeat the file browser's lazy loading (FR-009). The attachment reads the element's own `loading` attribute, so call sites keep their markup. `1250px` is Chromium's own lazy-load distance on fast connections. One observer serves every image, and each attachment unobserves its own element on teardown.

**Alternatives considered**:

- *Make the visible `<img>` the loader*: that brings back partial drawing (R1).
- *A hidden second `<img loading="lazy">` per image*: this doubles the elements at every site and depends on `visibility: hidden` elements still intersecting.

## R3: No placeholder flash for cached pictures

**Decision**: A module-level `Set` holds every source that has decoded this session. If a source is in the `Set`, the `<img>` gets it directly, with no placeholder and no probe. Otherwise, as soon as the probe starts, `probe.complete && probe.naturalWidth > 0` is checked synchronously, and if true the real picture is shown straight away.

**Rationale**: Within a session (this is an SPA, `ssr = false`), revisiting a folder finds every source in the `Set`. The pictures show at once, even lazy ones whose probe would otherwise wait for an observer callback after a paint (FR-008, SC-003). The synchronous `complete` check covers pictures that are already in the document's image cache, for example ones loaded elsewhere on the page. After a full reload, a picture cached only on disk may show the placeholder for a frame while the disk read finishes. The spec's "no visible flash" targets repeat visits within the app, and this is noted in quickstart.md.

**Alternatives considered**:

- *Delay showing the placeholder by a grace period*: the image area stays empty, or shows alt text, during the grace period. That is the very thing the feature removes.

## R4: Which images are placeheld

**Decision**: These images get the placeholder:

| Site | Image | Fallback |
| --- | --- | --- |
| `FileBrowser.svelte` | tile and row pictures whose source is network-served: an inline Content (`faceOf`'s `inline`), or an entry's `/api/picture/…` | `Folder` for computed entries, as today |
| `ContentView.svelte` | the full view of an image Content | none |
| `ChoicesTable.svelte` | an image candidate's preview | none |
| `SearchResults.svelte` | an image thumbnail | none |
| `Breadcrumbs.svelte` | the user's own and a foreign root's profile picture | `root`, as today |
| `WalletPicker.svelte` | phone wallet app icons from the Explorer registry | none |

Bundled icons (type icons, `People`, `Folder`, spinners, the logo, `root` when there's no picture) and EIP-6963 icons (data URIs announced by the wallet) are not placeheld. The `FileBrowser` tiles mix the two kinds in one `src`, so a tile carries `remote: boolean` and passes it as the attachment's `remote` option. With `remote: false`, the attachment just sets `src` (FR-007).

**Rationale**: Whether a source is network-served is known where it's computed, so passing it along is more reliable than guessing from the URL. Vite inlines small assets as `data:` URIs in a build but serves them as `/src/assets/…` in dev.

## R5: Fallback, broken image and loops

**Decision**: When the probe fails:

- **with a fallback**: the `<img>` gets the fallback's `src` with `data-image="fallback"`, plus a `once` `error` listener. If the fallback fails too, that listener sets `image.broken.svg` with `data-image="broken"`.
- **without one**: the `<img>` gets `image.broken.svg` straight away.

Nothing listens for errors from the placeholder or the broken-image picture.

**Rationale**: Every listener can fire at most once, so a missing placeholder or broken-image asset can't cause a retry loop (spec edge case). Fallbacks are bundled SVGs, so they skip the probe.

## R6: Exposed state

**Decision**: The attachment sets two attributes on the `<img>`:

- `data-image`: `loading`, `loaded`, `fallback` or `broken`.
- `data-src`: the source it was asked to show.

**Rationale**:

- `Breadcrumbs` styles a profile picture round, and today `rootInstead` removes the `picture` class when it falls back. Svelte's `class:picture` directive would put that class back, so the style becomes `img.picture:not([data-image="fallback"])` instead.
- Tests that checked which Content a tile shows read `src`. That is now the placeholder or broken-image picture, because nothing serves the test CIDs. They read `data-src` instead, which says what the image is of, whatever state it's in.

## R7: Testing seams

**Decision**:

- **The attachment itself**: browser-mode tests in `src/lib/placeheld.svelte.test.ts` call `placeheld(src, options)(img)` directly on a real `<img>`. An attachment is a plain function, so no host component is needed, and a source change is a teardown followed by a new call.
- **Pictures**: these are real encodings, PNG blobs drawn on an `OffscreenCanvas` and served as `blob:` URLs. Failures are blobs of non-image bytes.
- **Timing**: this is controlled with `vi.spyOn(HTMLImageElement.prototype, 'decode')`, which holds the real `decode()` behind a gate the test opens. Decoding itself stays real.
- **Laziness**: tested by placing the `<img>` beyond the root margin in a tall scroller, checking that `decode` isn't called, then scrolling.

The existing component tests change from asserting `src` to asserting `data-src`. Their fallback tests assert `data-image`.

**Rationale**: The constitution (III) asks for real encodings rather than fixtures, and the gate gives deterministic ordering without replacing the browser's image pipeline.
