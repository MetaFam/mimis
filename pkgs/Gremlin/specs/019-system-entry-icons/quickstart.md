# Quickstart: System Entry Icons

## Prerequisites

- JanusGraph and Kubo running, as for the existing server tests.
- `pnpm install` done.

## Automated

```sh
npx vitest run --project server src/lib/index.test.ts src/lib/server/systemIcons.test.ts src/lib/server/programs.test.ts src/lib/server/programs.perf.test.ts src/lib/remotes/published.test.ts 'src/routes/api/picture/[...path]/server.test.ts'
npx vitest run --project client src/lib/components/FileBrowser.svelte.test.ts src/lib/components/ConfigDialog.svelte.test.ts
pnpm run lint && pnpm run check
```

What to expect: each row of the tables in [contracts/pictures.md](contracts/pictures.md) and [data-model.md](data-model.md) has a passing test, and spec 017's tests pass unchanged.

## Manual (dev server)

1. Sign in. On `/`, `Mïmis` shows the well, in both the ▦ and ☰ layouts.
2. Open `/Mïmis/`. `users` shows the people picture, has no menu, and opens by its name.
3. Go back to `/`, show its Contents, and drop an image there. A dropped file goes last, so if the root already had Contents, move the image first. Publish.
4. Open `/Mïmis/users/`. Your entry shows the image, and a user who hasn't published shows the folder icon.
5. Drop a different image on `/`'s Contents and rank it first, without publishing. `/Mïmis/users/` still shows the old one. Publish, reload, and the new one shows.
6. Open `/Mïmis/icons/`. It lists `home` and `users` as the well and the people, and each opens as an image, with no menu.
7. Stop Kubo and reload `/`. `Mïmis` shows the folder icon, and the listing still shows.
8. Sign out and open `/Mïmis/users/`. Names and pictures show as when signed in.
9. With many users, scroll `/Mïmis/users/`. In the network panel, `/api/picture/…` is only requested for rows coming into view.
