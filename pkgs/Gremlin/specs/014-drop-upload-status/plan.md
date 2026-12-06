# Implementation Plan: Show the Status of Dropped Uploads

**Branch**: `014-drop-upload-status` (not created; work continues on the current branch) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-drop-upload-status/spec.md`

## Summary

Files dropped from the file system are uploaded by `dropGenerator()` one by one. The only reports go to the console, one failure stops the drop, and refusals from the server are ignored (R1).

1. **A shared store**: `src/lib/uploads.svelte.ts` holds the session’s drops and their items, with outcomes, Stop, and whether the window is open (R2, [data-model.md](data-model.md)).
2. **Gather, then upload**: `dropGenerator` reads the whole drop into `waiting` items first, then uploads each in its own `try`, so failures stay per file and Stop is a single check (R3, R5).
3. **Honest failures**: `addFiles()` throws on a `{ error }` result. A shared `failureOf()`, kept in the store, gives readable reasons, including the IPFS-daemon message the Import Directory dialog already uses (R4).
4. **The window**: `UploadsDialog.svelte`, mounted once in the page, shows progress, the current file, per-file ✓/✗ and a summary. It reopens when hidden mid-drop and guards `beforeunload` while active (R6, [contracts/upload-status.md](contracts/upload-status.md)).
5. **Cleanup**: the `log` prop, used only for the debug `Adding:` line, is removed from `dropGenerator`, FileBrowser and FileView. ChoicesTable’s own `{ error }` check goes, and its version drop reports through the store.

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes

**Primary Dependencies**: SvelteKit 3 (remote functions), kubo-rpc-client. There are no new dependencies.

**Storage**: N/A. The status is browser state only. Uploads write to IPFS and JanusGraph as today.

**Testing**: Vitest 4 browser mode (Playwright Chromium), with `FileSystemEntry` stand-ins for drops and mocks at `#lib/ipfs.js` and `kubo-rpc-client` (R8).

**Target Platform**: Evergreen browsers. Drops use `webkitGetAsEntry()`, as today.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**: The window shows within 1 s of a drop (SC-001). The listing refresh costs one query per top-level folder, not one per file (R7).

**Constraints**: Uploads stay one at a time, as today. Several FileBrowsers (dual panes) feed one window. `[...path]` navigation must not interrupt uploads.

**Scale/Scope**: One new store, one new dialog, with changes to `dropGenerator`, `ipfs.ts`, ChoicesTable, ImportDirectoryDialog, FileBrowser, FileView and the page.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | No change to what is written or who signs it. Stopping never removes what was added (add-only graph). |
| II. Succinct Code | ✅ | One small store and one dialog. It removes the `log` prop chain, ChoicesTable’s duplicate `{ error }` check, and ImportDirectoryDialog’s inline `Failed to fetch` mapping, in favor of shared `failureOf()`. `{ error }` results throw rather than pass on. There is no abort plumbing (R5). |
| III. Thorough Tests | ✅ | Tests are written first for the store, `dropGenerator` (nested and empty folders, Unicode paths, unreadable files and folders, server refusals, Stop, moves), `addFiles`, `failureOf`, every dialog state in the contract, reopening, and the `beforeunload` guard. The IPFS encoding is unchanged, and Kubo is mocked only at its network client. |
| IV. Minimal Comments | ✅ | Expected why-comments: why the drop is gathered before uploading (R3), and why a refusal throws in `addFiles()` (R4). |

**Post-design re-check**: ✅ No violations.

## Project Structure

### Documentation (this feature)

```text
specs/014-drop-upload-status/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── upload-status.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── uploads.svelte.ts                 # new: session store (drops, items, stop, open); failureOf()
├── uploads.svelte.test.ts            # new
├── index.ts                          # dropGenerator: gather → upload via store; `log` removed
├── drops.svelte.test.ts              # file-drop status, failures, Stop
├── ipfs.ts                           # addFiles throws on { error }
├── ipfs.svelte.test.ts               # new
└── components/
    ├── UploadsDialog.svelte          # new: the status window
    ├── UploadsDialog.svelte.test.ts  # new
    ├── ChoicesTable.svelte           # version drop through the store; own { error } check removed
    ├── ChoicesTable.svelte.test.ts
    ├── ImportDirectoryDialog.svelte  # uses failureOf()
    ├── FileBrowser.svelte            # `log` prop removed
    └── FileView.svelte               # `log` prop removed
src/routes/[...path]/+page.svelte     # mounts <UploadsDialog/>; stops passing `log` to FileView
```

**Structure Decision**: The store sits beside `relocations.svelte.ts`, the existing cross-pane store. The dialog sits with the page’s other dialogs in `src/lib/components/`.

## Complexity Tracking

None.
