# Quickstart: Validating Welcome, Sign-In, & Published Links

## Prerequisites

- JanusGraph & Kubo running (see the README), & `pnpm install` done.
- A browser wallet with two accounts, A & B.
- `pnpm dev`, serving on its usual port.

## Automated

```bash
pnpm test -- src/lib/links.test.ts src/lib/views.test.ts
pnpm test -- src/lib/server/published.test.ts src/lib/server/rebuild.test.ts
pnpm test -- src/lib/components/Welcome.svelte.test.ts 'src/routes/[...path]/page.svelte.test.ts'
pnpm test -- src/lib/server/published.perf.test.ts
pnpm run check && pnpm run lint
```

## Manual

**1. First visit (US1, SC-001, SC-004)**

1. In a private window, open `/`.
2. Expect, within 2 s, the explanation & “Sign in with a wallet”, & no “Unauthorized” text.
3. Sign in as A.
4. Expect the root listing without a reload.

**2. Deep path (US3)**

1. Sign out.
2. Open `/media/book/by/`.
3. Expect the welcome view, with the address bar unchanged.
4. Sign in.
5. Expect that path’s listing.

**3. Failed sign-in (US4)**

1. From the welcome view, reject the signature.
2. Expect “Sign-in was cancelled.”
3. Press the button again & approve.
4. Expect the listing.

**4. Expired session (US5)**

1. While signed in, delete the session cookie in devtools.
2. Click a folder.
3. Expect the welcome view for that folder.

**5. Published link (US2, SC-006, SC-007)**

1. As A, add `docs/notes/todo.txt`, stage & publish.
2. Choose “Copy Mïmis Link” & “Copy Link” at `docs/notes/todo.txt`.
3. Expect `mïmis://<A>@<device>/docs/notes/todo.txt` & `…/docs/notes/todo.txt?author=<A>&device=<device>`.
4. Open the site URL in a private window.
5. Expect, within 3 s & with no action, the file open within `docs/notes`, its breadcrumbs, & a sign-in banner over neither. Restart `pnpm dev` first, so the reader cache is cold & the blocks come through Kubo.
6. Click the `docs` crumb.
7. Expect the listing of `docs`, with `author` & `device` still in the URL & no editing actions.

**6. Published, not working state (FR-011)**

1. As A, edit `todo.txt` without publishing.
2. Reload the private window.
3. Expect the published text.
4. Publish.
5. Reload.
6. Expect the new text.

**7. Mounts (FR-018)**

1. As A, mount a folder of B’s into `docs`, & publish.
2. Open `docs` by its published link.
3. Expect the mount listed by name with B’s address, & not openable.

**8. Misses (FR-016)**

1. Change the author in the link to an address that has never published.
2. Expect “Nothing has been published by this address.”
3. Change the path to `docs/nope`.
4. Expect ““docs/nope” isn’t in this author’s published files.”, with a link to `docs`.
5. Drop the `device` parameter.
6. Expect “This link is incomplete or malformed.”

**8a. Conglomeration (US6, FR-020–FR-022, SC-008)**

1. As A, publish `docs/a.txt` here. From a second Mïmis installation signed in as A, which has its own device, publish `docs/b.txt`, then record that Update here with “Record Update”.
2. Open `/docs/?author=<A>` in a private window.
3. Expect, within 3 s, both files, each labelled with its device & time, & `docs`’ folders listed once.
4. Open `/docs/?author=<A>&device=<any other UUID>`.
5. Expect the same listing, with the note that A has no such device.
6. Click `a.txt`.
7. Expect its device’s published view, with `author` & `device` in the URL.

**9. Links (FR-019)**

1. Paste `mimis://<A>@<device>/docs/` into the search field & submit.
2. Expect the published `docs`.
3. In Settings, choose “Open Mïmis links here”.
4. Open `web+mimis://<A>@<device>/docs/` from the address bar.
5. Expect the same.

**10. API unchanged (FR-009)**

1. Run `curl -i <dev origin>/api/fs/` with no credentials.
2. Expect 401.
