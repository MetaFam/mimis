# Contract: File view UI

## `src/lib/views.ts`

```ts
export type View = …                       // see data-model.md
export type Screen = …                     // see data-model.md
export const SPOTS: View                   // { screen: 'spots' }
export function viewOf(params: URLSearchParams): View
export function queryOf(view: View): string // '' or '?…', round-trips with viewOf
export function screenOf(
  listing: Pick<Listing, 'contents' | 'children'>,
  view: View,
): Screen
export function visible(type?: string | null): boolean   // unchanged
```

`CONTENTS` and `showsContents()` are removed. Their callers move to `View` and `screenOf()`.

Query keys:

| Key | Value |
| --- | --- |
| `contents` | none |
| `content` | uuid |
| `version` | cid, only together with `content` |
| `versions` | uuid |

When several keys are present, they are read in this order of precedence: `versions`, then `content`, then `contents`. A `version` without `content` is ignored.

## `src/lib/index.ts`: `navigateOnClick`

```ts
navigateOnClick({ target, set, menu? }: {
  target: Array<string>
  set: (path: Array<string>) => void
  menu?: (evt: MouseEvent) => void
})
```

| Click | Result |
| --- | --- |
| Primary button, no modifiers | `preventDefault()`, then `set(target)` (unchanged) |
| Primary button with Ctrl only, `menu` given | `preventDefault()`, `stopPropagation()`, then `menu(evt)` |
| Any other modifier, or any other button | Returns, so the browser's default runs (FR-019) |

## Component props

| Component | Change |
| --- | --- |
| `+page.svelte` | `showContents` → `view = $state(viewOf(page.url.searchParams))`. `afterNavigate` and the URL effect use `viewOf` and `queryOf` |
| `FileView` | `showContents` → `view = $bindable(SPOTS)` |
| `FileBrowser` | `showContents` → `view = $bindable(SPOTS)`. It renders `screenOf(listing, view)` |
| `Breadcrumbs` | `showContents` → `view = $bindable(SPOTS)`. The facet toggles `SPOTS` ↔ `{ screen: 'contents' }` |
| `ChoicesTable` | It gains `href(content)` (a row's D address), `open(content)` (called on a plain click of a row), and `menu(evt, content)`. It shows a "Versions" column from `versions`. Drag-to-rank is unchanged |
| `VersionsTable` *(new)* | Props are `path`, `content: Content`, `href(version)` (a row's D address), `open(version)` (called on a plain click), and `onerror`. It awaits `versions({ path, content: content.uuid })`, then renders the rows as links |
| `ContentView` *(new)* | Props are `content`, `version?`, `name`, `href` (where a click goes), `open` (called on a plain click, so the parent sets `view`), and `menu`. It renders the figure as research R7 describes. It replaces the inline `<figure id="media">` in `FileBrowser` |

## Screens in `FileBrowser`

| Screen | Renders | Click | Ctrl+click / long-press menu |
| --- | --- | --- | --- |
| A | Existing icons or table of tiles | Tile → `SPOTS` at the child | Existing entries, plus "Contents" and "Versions" when the child holds Contents |
| B | `ContentView` of `contents[0]` | → `{ screen: 'contents' }` | "Versions" (that Content), "Contents", "Edit in VS Code" |
| C | Notice if `gone` (an unlisted uuid from `screenOf()`, or an unknown cid found when D checks `versions()`), then `ChoicesTable` | Row → `{ screen: 'content', content: uuid }` | "Versions" (that row's Content) |
| D | `ContentView`, with an "older version" badge when `version` isn't the current cid | → `contents`, or → `versions` when `version` is set | As on B |
| E | `VersionsTable` | Row → `{ screen: 'content', content, version: cid }` | — |

Each clickable item is an `<a href>` to its screen's address, so a middle-click or a modified click opens it in a new tab.

Drops (FR-018) keep `dropGenerator`'s `placement`:

- `'alternative'` when the screen is B, C, D, or E.
- `'nest'` when the screen is A.

## Test hooks

| Element | Selector |
| --- | --- |
| Screen root | `[data-screen="A" \| "B" \| "C" \| "D" \| "E"]` on the screen's root element |
| Older-version badge | `.older` |
| Gone notice | `[role="status"]` |
| Menu entries | Buttons named "Contents" and "Versions" in `menu.context` |
