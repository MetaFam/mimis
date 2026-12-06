# Contract: Pages & Components

## `src/routes/+layout.svelte`

The children are wrapped in a `<svelte:boundary>`, with an `onerror` & a `failed(error, reset)` snippet:

| Caught | Renders |
| ------ | ------- |
| `HttpError` with status 401 | `<Welcome onsignedin={…}/>`, which calls `reset()` & refreshes the queries |
| Anything else | the error’s message, as `+error.svelte` does today |

## `Welcome.svelte` (new)

| Element | Contract |
| ------- | -------- |
| Heading | “Mïmis” with the site logo |
| Explanation | ≤ 150 words: Mïmis is a public, peer-to-peer file collaboration graph; everything shared is public & signed; taking part needs an Ethereum wallet |
| Sign-in button | One, labelled “Sign in with a wallet”; starts `SIWE`; disabled while waiting for the wallet |
| Note | `role="status"`: empty, “Waiting for your wallet…”, “Sign-in was cancelled.”, or “Sign-in failed. Please try again.” |
| `compact` prop | renders as a banner (one line of the explanation + the button) for the published view (FR-015) |
| `onsignedin(address)` | called once the session exists |
| `me` (bindable) | passed through from its `SIWE`, so the page’s `whoAmI` follows a sign-in from the banner |
| Sign-in start | no signature is requested until the button is pressed, even with a wallet already connected |

## `SIWE.svelte`

- It gains `onerror(message)`, & no longer throws from wallet event handlers (R2).
- Only one instance is mounted at a time: the page leaves its actions-menu instance out while `Welcome` is shown.

## `src/routes/[...path]/+page.svelte`

| URL | Behavior |
| --- | -------- |
| `?link=<encoded link>` | `parseLink`; valid → `goto(siteURL(link), { replaceState: true })`; invalid → error dialog “That isn’t a Mïmis link.” |
| `?author=…&device=…` valid | `FileView` with `published`; actions that change a tree are absent; a compact `Welcome` banner shows when there’s no session |
| `?author=…` alone, valid | `FileView` with `published` & no `device`: a conglomeration view (US6); actions that change a tree are absent; a compact `Welcome` banner shows when there’s no session |
| `device` without `author`, or an invalid value | “This link is incomplete or malformed.” |
| neither | today’s behavior; a 401 becomes the welcome view through the layout boundary |

- Navigation keeps `author` & `device` in every URL it writes (FR-013).
- The search field: on submit, a value `parseLink` accepts navigates to its site URL instead of searching.
- The actions menu has “Copy Mïmis Link” & “Copy Link”, enabled only when `myDevice().published` & the current path is in the signed-in author’s published tree (FR-017).
- While the compact `Welcome` banner shows, the actions menu leaves out its `SIWE`, so one is mounted (R2).

## `FileView` / `FileBrowser` / `Breadcrumbs` / `ChoicesTable` / `VersionsTable`

These take `published?: { author, device }`. When it is set:

- `listing` → `published`, & `versions` → `publishedVersions`;
- there is no drag & drop, no context menus, no ranking controls, no rename or delete;
- `mounts` & `unresolved` are listed under the children, each naming its creator, & none opens (FR-018);
- a missing result renders its message from the table below (FR-016), & for `path` a link to `nearest`.

### Conglomeration

When `published` returns a `Conglomeration`, `FileBrowser` renders:

- with `unknown`, the note “This address has no device <unknown>; showing everything it has published here.”;
- the folders once each by name, opening the conglomeration of that folder (`?author=` only);
- a table of the files: name, type, device (its first 8 characters, full id in the title), & that device’s latest Update time. A row opens `?author=…&device=<its device>&content=<uuid>`, that device’s published view of the file;
- mounts & unresolved proxies as in a published view, each with its device;
- no editing affordances, as in a published view.

### Missing

| `missing` | Message |
| --------- | ------- |
| `author` | “Nothing has been published by this address.” |
| `updates` | “Nothing has been published from this device.” |
| `path` | ““<path>” isn’t in this author’s published files.”, with a link to the nearest folder |

## `ConfigDialog.svelte`

- An “Open Mïmis links here” button calls `navigator.registerProtocolHandler('web+mimis', `${location.origin}/?link=%s`)`.
- The button isn’t rendered where that function doesn’t exist.
