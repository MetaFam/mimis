# Contract: `placeheld` attachment

**Module**: `#lib/placeheld.ts` (imported as `#lib/placeheld.js`)

```ts
import type { Attachment } from 'svelte/attachments'

export function placeheld(
  src: string,
  options?: { fallback?: string, remote?: boolean },
): Attachment<HTMLImageElement>
```

## Use

```svelte
<img {@attach placeheld(src, { fallback })} {alt} loading="lazy"/>
```

- The `<img>` MUST NOT also have a `src` attribute: the attachment owns it.
- The attachment reads `loading` from the element once, when it runs: `lazy` defers the probe (R2).
- Svelte re-creates the attachment whenever `src` or `options` change. The old instance's teardown drops any result it hasn't applied yet.

## Behaviour

| Given | Then |
| --- | --- |
| `remote: false` | `img.src = src`, `data-src = src`, `data-image` removed (a tile may have been remote before), no probe |
| `src` decoded earlier this session | `img.src = src`, `data-image="loaded"`, synchronously |
| otherwise | `img.src = image.svg`, `data-image="loading"`, synchronously; then probe now (eager) or once within 1250px of the viewport (lazy) |
| probe complete at once | `img.src = src`, `data-image="loaded"`, synchronously |
| probe `decode()` resolves | `img.src = src`, `data-image="loaded"`, the source is remembered |
| probe `decode()` rejects, `fallback` | `img.src = fallback`, `data-image="fallback"`; if that errors, `img.src = image.broken.svg`, `data-image="broken"` |
| probe `decode()` rejects, no `fallback` | `img.src = image.broken.svg`, `data-image="broken"` |
| torn down before an outcome | the element is unobserved, and the outcome is ignored |

`data-src` is always the `src` that was asked for, whatever state the image is in.

## Call sites

| Component | Expression |
| --- | --- |
| `FileBrowser.svelte` (rows and tiles) | `placeheld(src, { remote, ...(fallback ? { fallback } : {}) })` |
| `ContentView.svelte` | `placeheld(src)` |
| `ChoicesTable.svelte` | `placeheld(toHTTP({ cid }))` |
| `SearchResults.svelte` | `placeheld(toHTTP({ cid: thumb.cid }))` |
| `Breadcrumbs.svelte` (own and foreign root) | `placeheld(picture ?? root, { remote: picture != null, fallback: root })` |
| `WalletPicker.svelte` (phone apps) | `placeheld(app.icon)` |

These go away:

- `FileBrowser`'s `fallBack`, and `Breadcrumbs`' `rootInstead`.
- Their `onerror` attributes.

`Breadcrumbs`' round-picture rule becomes `img.picture:not([data-image="fallback"])`.
