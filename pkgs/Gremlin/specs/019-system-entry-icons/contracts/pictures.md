# Contract: `GET /api/picture/[...path]`

The picture of whoever a Program entry at `path` leads to. It needs no session, as `published` needs none (017 R3).

## Request

- A `path` that starts with an installed script's name in place of `Mïmis` is handed to that script. For example, `/api/picture/users/0xAbC…` is the picture a users list shows, wherever the list is.

- `path`: URL-encoded segments, the first being `Mïmis` in NFC or NFD. For example, `/api/picture/M%C3%AFmis/users/0xAbC…`.
- There is no query. The picture is always read from the view with no device chosen.
- Cookie `mimis-setting-ipfs-url-pattern`, optional: the browser's gateway setting, URL-encoded. Without it, the server's own pattern is used.

## Resolution

1. `locate({ source, path })`.
2. On `{ walk: { owner } }`, `publishedAt({ author: owner, path: [] })`. The walk's `uuid` and remaining path are ignored.
3. `pictureOf(result)`.

## Responses

| Case | Status | Headers |
| --- | --- | --- |
| The owner's published root has an `image/*` best Content | `302` | `Location: toHTTP({ cid, pattern })`, with the cookie's `pattern`, `Cache-Control: no-cache` |
| A walk to a uuid, or with a remaining path, in a tree whose owner has a picture | `302` | the same, with the owner's picture |
| The root's best Content isn't an image, or the root has no Contents | `404` | |
| The owner hasn't published | `404` | |
| `locate` gives `{ entries }`, such as for `Mïmis/users` | `404` | |
| `locate` gives `{ missing }`, such as for `Mïmis/nope` | `404` | |
| A script refuses with a `4xx`, such as for an invalid address or an unknown user | `404` | |
| The first segment is neither `Mïmis` nor an installed script | `400` | |
| A block can't be fetched | `504`, as `publishedAt` throws it | |
| A Program's script fails, or none is installed | `500`, as `locate` throws it | |

No response has a body the page relies on. The page's `<img>` falls back to the folder icon on anything but a `302` to a loadable image.

## Client use

```svelte
<img src={resolve(`/api/picture/${at.map(encodeURIComponent).join('/')}`)} loading="lazy" …/>
```

The `error` handler swaps `src` for `Folder` once.
