# Data Model: System Entry Icons

## Graph

There are no new labels, keys or edges. Spec 017's system folder gains `icons`.

```text
User ─WRITES→ Spot (root) ─AS→ Content{type: image/…} ─IS→ Blob{cid}        (the user's picture, once published)
Spot{uuid: SYSTEM_SPOT} ─CONTAINS{path: USERS}→ Program{script: 'users'}       (never linked from a root)
Spot{uuid: SYSTEM_SPOT} ─CONTAINS{path: ICONS}→ Spot{uuid: ICONS_SPOT} ─CONTAINS{path: 'home' | 'users'}→ Spot ─AS→ Content{type: 'image/svg+xml'} ─IS→ Blob{cid}
```

A user's picture is read from their published Updates, never from the graph's working tree.

## Names (`names.ts`)

| Constant | Value | Use |
| --- | --- | --- |
| `SYSTEM` | `'Mïmis'` | unchanged |
| `USERS` | `'users'` | the users Program's name in the system Spot, used by `systemSpot` and for its picture |
| `ICONS` | `'icons'` | the system's folder of pictures |
| `HOME` | `'home'` | the picture in it for `Mïmis` itself |

## Which picture an entry shows

| Entry | Picture | Fallback |
| --- | --- | --- |
| `Mïmis` at `/` | `/Mïmis/icons/home` | folder |
| `<name>` in `/Mïmis/` | `/Mïmis/icons/<name>`, or else its own best Content | folder |
| a Program's entry, `{ entries }` | `/api/picture/<path>`: the walked owner's published root Content | folder |
| anything else | unchanged: `faceOf(contents)` | none |

## Tile (client, extended)

- `fallback: string | null`: `Folder` for system rows and entry tiles, and `null` otherwise.
- `entryTile({ name, contents, icon })`: `fixed: true`, no menu or drag, and `childCount: null`. `choices` and `size` are its `contents`'.
- System rows show `childCount: null`.

## Server (`programs.ts`, new)

```ts
pictureOf(result: PublishedResult | { contents: Array<Content> }): { cid: string, type: string } | null
```

## Test seeding (`testing.ts`, extended)

`publishTree` takes an optional `contents: Array<{ cid: string, type: string }>`, best first, which become the published root's own Contents.
