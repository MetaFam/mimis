# Contract: `PathInput.svelte` and its place in `Breadcrumbs.svelte`

## Props

```ts
{
  /** What the input starts with. */
  text: string
  /** The tree the crumbs show: `null` for the user's own. */
  published: Reference | null
  /** Go to a typed path. */
  go: (path: Array<string>) => void
  /** Show the crumbs again. May be called more than once. */
  close: () => void
}
```

It focuses itself when mounted, with the cursor at the end of `text`. If `text` ends in `/`, it asks for that folder's suggestions at once.

## In `Breadcrumbs`

- A click on the `<ol>` itself, not on anything in it, replaces the `<ol>` with a `PathInput` whose `text` is `textOf(path, !inContents)`.
- `go` sets `path`, and `view` to `SPOTS`, as clicking a crumb does.
- A change of `path` from anywhere brings back the `<ol>`.

## Keys

"Showing" means there is a list on screen. Keys with a modifier not listed, and all keys during IME composition, are left to the browser.

| Key | Showing | Not showing |
| --- | --- | --- |
| Down | highlight the next, from none to the first, from the last to the first | ask for suggestions for the text as it is |
| Up | highlight the previous, from none to the last, from the first to the last | nothing |
| Tab | complete the highlighted, or the first | browser default: focus moves on, so it closes |
| Shift+Tab | browser default | browser default |
| Enter | with one highlighted, complete it, then as not showing | if the text changed, `go(pathOf(text))`; then `close()` |
| Escape | hide the list | `close()` |

Down and Up never move the text cursor. Completing leaves the input focused and asks for the next suggestions.

## Pointer and focus

| Event | Effect |
| --- | --- |
| click on a suggestion | complete it; the input keeps focus |
| press on the list or its scrollbar | the input keeps focus |
| `blur`, another element or none is active | `close()` |
| `blur`, the input is still the active element (the window lost focus) | nothing |

## Markup

| Element | Attributes |
| --- | --- |
| `<input>` | `role="combobox"`, `aria-label="Path"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant` while one is highlighted; `autocomplete`, `autocapitalize` and `spellcheck` off |
| `<ul>`, only while showing | `role="listbox"`, `aria-label="Completions"` |
| `<li>` | `role="option"`, an `id`, `aria-selected`, `title` of the whole name, text of `shortened(name)` |
| `…`, only while the start is hidden | `aria-hidden="true"`, class `elided` |

Ids come from `$props.id()`, since two panes can both be open.

## Placement

- The list's top is the bar's bottom, and its start is the cursor's x, within 2px.
- The list's end is never past the viewport's (R4).
- The list is at most half the screen's height, and scrolls. The highlighted suggestion is scrolled into view.
- It is drawn over the file browser and its view buttons.
