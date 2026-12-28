# Implementation Plan: Image Load Placeholders

**Branch**: `022-image-load-placeholders` (not created; work continues on `master`) | **Date**: 2026-12-28 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/022-image-load-placeholders/spec.md`

## Summary

Each `<img>` whose picture comes over the network shows `#assets/image.svg?url` until its picture has fully arrived. It then swaps to the real picture, or to `#assets/image.broken.svg?url` if the load failed. One Svelte attachment, `placeheld(src, { fallback, remote })` in `#lib/placeheld.ts`, takes over the `<img>`'s `src` (contracts/placeheld.md):

1. **Placeholder, then picture**: the `<img>` shows the placeholder while a private `Image` probe loads and `decode()`s the real source. It swaps on resolve, so it never shows a partly drawn picture (R1).
2. **Failure**: if the probe rejects, the `<img>` shows the call site's fallback, if any, and then the broken-image picture. Each step fires at most once (R5). This replaces `FileBrowser`'s `fallBack` and `Breadcrumbs`' `rootInstead`.
3. **Lazy**: an `<img loading="lazy">` holds its probe until a shared `IntersectionObserver` (1250px margin) reports it near the viewport (R2).
4. **No flash**: sources already decoded this session, or complete in the image cache at once, show directly (R3).
5. **Staleness**: Svelte re-creates the attachment when `src` changes. Teardown makes any outcome not yet applied a no-op (FR-005).
6. **State**: the `<img>` carries `data-image` (`loading`, `loaded`, `fallback` or `broken`) and `data-src` (R6). `Breadcrumbs` styles a round picture with `:not([data-image="fallback"])`, and tests read `data-src` where they read `src` before.
7. **Scope**: six call sites (R4). Bundled icons and data-URI wallet icons are left alone, and the file browser marks its network sources with `remote`.

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5.57 attachments (`{@attach}`, `svelte/attachments`)

**Primary Dependencies**: None added. Platform APIs: `HTMLImageElement.decode()`, `IntersectionObserver`.

**Storage**: None. There is an in-memory `Set` of decoded sources per page life (data-model.md).

**Testing**: Vitest 4 browser mode (Chromium, project `client`).

- **Attachment**: tested directly on real `<img>` elements with real PNG `blob:` URLs, with `decode()` gated by a spy for ordering (R7).
- **Component tests**: these move from `src` to `data-src` and `data-image`.

**Target Platform**: Evergreen desktop and phone browsers. The app is client-rendered (`ssr = false`), so there is no hydration step to reconcile.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**:

- The placeholder swaps within 0.1 s of a load's end (SC-002).
- No second fetch per picture: the probe's response is reused.
- One observer serves all lazy images.

**Constraints**: Lazy loading in the file browser keeps its current reach (FR-009). Click, drag, context menu and alt text are unchanged (FR-006), since the same `<img>` element stays in place and only its `src` changes.

**Scale/Scope**:

- Source changes: 1 module new (`src/lib/placeheld.ts`), 6 components changed (`FileBrowser`, `ContentView`, `ChoicesTable`, `SearchResults`, `Breadcrumbs`, `WalletPicker`). The two SVG assets already exist.
- Test changes: 1 test file new (`src/lib/placeheld.svelte.test.ts`). Image-source assertions are updated in the `FileBrowser`, `FileView`, `SearchResults` and `WalletPicker.phone` tests, plus new placeholder cases per call site.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | This is presentation only. Nothing is stored, signed or sent, and there is no server or graph change. |
| II. Succinct Code | ✅ | One attachment replaces two per-component fallback handlers (`fallBack`, `rootInstead`). It uses platform `decode()` and `IntersectionObserver` with no dependency. No wrapper component, since a wrapper would have to forward every attribute and action (R1). |
| III. Thorough Tests | ✅ | Tests come first, one per row of contracts/placeheld.md, using real PNG encodings and real decoding. Only `decode()`'s timing is gated. Every edge case in the spec has a case: stale source, teardown, lazy, missing placeholder asset, fallback failing. Each call site gets a component test showing it is placeheld, or for bundled icons that it isn't. |
| IV. Minimal Comments | ✅ | Expected why-comments: why the probe and not the visible `<img>` (partial drawing), why the 1250px margin (Chromium's lazy distance), and why fallbacks skip the probe (bundled). |

**Post-design re-check**: ✅ There are no violations. The `remote` option exists only because `FileBrowser` computes bundled and network sources in one field, and passing what is already known beats guessing from URLs, which differ between dev and build (R4). `data-src` and `data-image` are not test-only: `data-image` drives `Breadcrumbs`' style, and `data-src` is the one place that says what an image is of, now that `src` can be a stand-in.

## Project Structure

### Documentation (this feature)

```text
specs/022-image-load-placeholders/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── placeheld.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── assets/
│   ├── image.svg                 # existing: the placeholder
│   └── image.broken.svg          # existing: the broken-image picture
└── lib/
    ├── placeheld.ts              # new: the attachment
    ├── placeheld.svelte.test.ts  # new: browser tests of the attachment
    └── components/
        ├── FileBrowser.svelte    # tiles & rows: `remote` on the face; drop fallBack
        ├── ContentView.svelte    # full image view
        ├── ChoicesTable.svelte   # candidate previews
        ├── SearchResults.svelte  # thumbnails
        ├── Breadcrumbs.svelte    # profile pictures; drop rootInstead; CSS by data-image
        ├── WalletPicker.svelte   # phone wallet app icons
        └── *.svelte.test.ts      # src ⇒ data-src; placeholder cases
```

**Structure Decision**: This is the existing single SvelteKit app. The attachment sits beside the other shared client modules in `src/lib`, and its tests run in the `client` (browser) project, as the `*.svelte.test.ts` suffix requires.

## Complexity Tracking

No violations to justify.
