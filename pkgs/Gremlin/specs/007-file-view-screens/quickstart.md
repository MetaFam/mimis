# Quickstart: File View Screens

## Prerequisites

- JanusGraph and Kubo running as for development (see the 006 plan).
- `pnpm install` done.

## Automated

```sh
pnpm run lint
pnpm run check
pnpm test
```

| Requirement / story | Test file | What it proves |
| --- | --- | --- |
| FR-001, FR-003, FR-016, R2 | `src/lib/views.test.ts` | `screenOf()` gives A for a Spot with children, A for an empty Spot, A for one with both children and Contents, and B for a leaf. It gives C with `gone` for an unlisted uuid. Unknown cids are checked in `FileBrowser`, under US5 |
| FR-015, R3 | `src/lib/views.test.ts` | `viewOf(queryOf(v))` round-trips every `View`, including Unicode uuids and cids. Precedence holds when several keys are present. An empty query gives `SPOTS` |
| FR-013, FR-016, R4 | `src/lib/server/versions.test.ts` | Every case in contracts/versions.md for `versionsOf()` and `versionsAt()`, including the 404 and a Unicode path, run against JanusGraph in a rolled-back transaction |
| FR-007, R5 | `src/lib/server/listing.test.ts` | `versions` counts are right for plain Contents, proxies, and overwritten unpublished Blobs |
| FR-019, R6 | `src/lib/index.test.ts` | `navigateOnClick` with Ctrl calls `menu`. Meta, Shift, Alt, and the middle button do neither `set` nor `menu` |
| US1 | `src/lib/components/FileBrowser.svelte.test.ts` | Root → A. Clicking a container → A. Clicking a leaf → B (in both layouts). Clicking an empty Spot → A. The layout switch persists |
| US2 | `FileBrowser.svelte.test.ts` | B click → C. Row 3 click → D showing row 3. D click → C. A video's caption is the link, and the video's own clicks don't navigate |
| US3 | `FileBrowser.svelte.test.ts` | Ctrl+click on an A tile in either layout, on a C row, and on B or D content opens the menu with "Contents" and "Versions". Those entries are absent for a Spot with no Contents |
| US4 | `src/lib/components/VersionsTable.svelte.test.ts` | Rows come newest first with current and published marks. A row click → D with `.older`. D click → E. The current row → D with no badge |
| US5, SC-004 | `src/routes/[...path]/page.svelte.test.ts` | Each screen's address loads that screen. Back and forward step through the screens. A stale uuid, or a stale version cid, → C with `[role="status"]` |
| FR-018 | `FileBrowser.svelte.test.ts` | Dropping a file on B, C, D, or E adds an alternative. Dropping on A nests it |
| SC-003 | All of the above | Each transition A→A, A→B, B→C, C→D, D→C, A→C, A→E, C→E, E→D, and D→E has an assertion on `[data-screen]` |

## Manual

1. `pnpm dev`, then open the app at the root. It shows screen A in the last chosen layout.
2. Import a folder containing `image/hat.svg`. Add two alternatives to `hat` from its page.
3. Open `image`, which shows A. Click `hat`, which shows B with the best hat. Click it, which shows C with three rows and a Versions column. Click row 3, which shows D. Click it, which brings back C.
4. Drop an edited `hat.svg` on the `hat` tile in `/image/`. Publish, then drop again.
5. Ctrl+click the `hat` tile and choose "Versions". E lists two or more rows, newest first, with one unpublished. Click the oldest, which shows D with an "older version" badge. Click it, which brings back E.
6. On D, copy the address, reload, and open it in a new window. The same screen and version appear. Back and forward step through 3–5 in order.
7. On a Linux or Windows browser, Ctrl+click opens the menu and does not open a new tab. Middle-click on a tile does open a new tab.
