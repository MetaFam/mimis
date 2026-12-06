# Data Model: Consistent Dialog Buttons & a ✘ to Close

This feature stores nothing and changes no graph, IPFS or settings schema. The only “model” is the set of in-scope dialogs and the parts each one must have. The [contract](contracts/dialog-chrome.md) is checked against this inventory.

## Dialog (in scope)

| Field | Meaning |
| --- | --- |
| component | The Svelte file that renders it |
| action | The green button: the label and what it does |
| dismiss | The red button: the label and what it does |
| ✘ handler | What the ✘ runs, which is always identical to the dismiss button (FR-008) |
| side effect to watch | What must **not** happen after ✘ or dismiss (SC-003) |
| focus on open | Where focus lands when it opens, unchanged by this feature (FR-011) |

| Dialog | component | action | dismiss | ✘ handler | must not happen | focus on open |
| --- | --- | --- | --- | --- | --- | --- |
| Add Spot | `NewSpot.svelte` | Add | Cancel | `command="close" commandfor="add-spot"` | `addSpot` is not called | path field |
| Add Files | `NewFiles.svelte` | Add | Cancel | `command="close" commandfor="add-files"` | `filesAdded` is not called | file picker |
| Directory to Spider | `ImportDirectoryDialog.svelte` | Spider | Cancel | `close()` | `spiderDirHandles` is not called; `dir` is cleared | gitignore checkbox |
| Files to Import | `FileTree.svelte` in `ImportDirectoryDialog.svelte` | Import | Cancel | `close()` (the dialog’s single ✘) | `treeToCIDs` and `cidTreeToJanus` are not called; `tree` is cleared | first tree control |
| Regex to Unselect | `FileTree.svelte` | Unselect | Cancel | `regexDialog.close()` | no node is unselected; Files to Import stays open | regex field |
| Clear Unselected | `FileTree.svelte` | Clear | Cancel | `eraseDialog.close()` | no node is removed; Files to Import stays open | Clear (see the note) |
| Rename | `RenameDialog.svelte` | Rename | Cancel | `dialog.close()` | `renameSpot` is not called | name field, selected |
| Settings | `ConfigDialog.svelte` | Save | Cancel | `command="close" commandfor="config"`, with the revert in `onclose` | `settings.save` is not called; unsaved edits are reverted | first checkbox |
| Publish | `PublishDialog.svelte` | Publish | Close | `command="close" commandfor="publish"` | no publish and no wallet prompt | ✘, while it loads |
| Connection-error prompt | `ErrorDialog.svelte` | Ok | Cancel | `dismiss()` | `settings.janusGraphURL` is unchanged | URL field |

**Note on Clear Unselected**: Its menu is the only focusable content, so the first button in the markup takes focus. Today the markup reads Clear → Cancel and Clear takes focus, and that stays the same. No in-scope markup order changes except Rename’s and the prompt’s, where focus goes to a field before the menu anyway.

## States

A dialog’s life is unchanged: *closed* → *open* → *closed*. The only new edge is ✘ from *open* to *closed*, and it runs the same transition as dismiss. Settings gains one invariant: on any close it holds `values == settings`. After Save that is already true; on every other close it is restored.
