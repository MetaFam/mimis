# Research: Consistent Dialog Buttons & a ✘ to Close

## R1 — Why the dialogs look different today

The shared layout rule already exists. `src/routes/app.css` gives every `form menu` the rule `flex-direction: row-reverse; justify-content: flex-start`. In a reversed row, *flex-start* is the right edge, so a menu written action-first in the markup shows Cancel and then the action at the bottom right. Add Spot, Add Files, Spider, Import, Regex to Unselect, Clear Unselected and Publish already look that way.

The odd ones out are dialogs whose local styles fight that rule:

| Dialog | Local rule | Result on screen |
| --- | --- | --- |
| Rename | `justify-content: flex-end`, markup Cancel → Rename | In a reversed row, *flex-end* is the **left** edge, so it shows “Rename Cancel” at the left |
| Connection-error prompt | `justify-content: flex-end`, markup Cancel → Ok | “Ok Cancel” at the left |
| Settings | `margin-inline-start: auto` on the first button (Save) | The auto margin falls between the two buttons, so Cancel is at the far left and Save at the far right |
| Publish | `justify-content: flex-start` | Same as the global rule, so it is redundant |

`.adder menu` repeats `form menu` word for word, and every `.adder` is a `<form>`.

- **Decision**: Keep the global `form menu` rule as the single source, add `flex-wrap: wrap` for narrow widths (spec edge case), and delete the local rules in Rename, ErrorDialog, ConfigDialog and PublishDialog, plus the duplicate `.adder menu` block. Write every in-scope menu action-first in the markup, which only Rename and ErrorDialog need to swap.
- **Rationale**: The fix deletes CSS instead of adding it (Principle II). The order already shown in most dialogs, a red dismiss then a green action at the far right, becomes the rule.
- **Alternatives considered**: Rewriting the global rule as a plain `row` + `flex-end` would require reordering the markup of eight dialogs to keep the same screen order, which is churn with nothing gained. A per-dialog `menu` class would need a class on every menu, when the existing element selector already reaches them all.

**Spec consequence**: The spec’s first draft took order from the markup and assumed action-first on screen. It now records the order on screen, with dismiss first and the action at the far right (Assumptions › Order).

**Also fixed**: `UploadsDialog.svelte` (spec 014) had the same local `flex-end` rule, so its Stop and Close showed reversed at the left. Its rule is deleted too, so it shows Close then Stop flush right, or Close alone once the drop is done. It has no Cancel, so it gets no colors and no ✘.

## R2 — Colors

`button.add` (green) and `button.cancel` (red) already exist in `app.css` as `light-dark()` pairs, and `button:disabled` already overrides the background with a translucent grey.

- **Decision**: Add the missing `add` and `cancel` classes to Rename, Clear Unselected and the connection-error prompt. Lower the grey rule to `:where(button:disabled)`, which has zero specificity, so that `button.add` and `button.cancel` keep their backgrounds when disabled. Then dim those two with `button:is(.add, .cancel):disabled { opacity: 0.5 }`, so the green stays recognizable while looking plainly disabled. Plain disabled buttons still turn grey.
- **Rationale**: FR-006 asks that a disabled action keep its green identity. Today a disabled Add, Spider, Rename or Publish turns grey and loses it.
- **Alternatives considered**: New color tokens were rejected because the spec assumes the existing shades.

## R3 — The ✘ control

Publish’s ✘ is `<button command="close" commandfor="publish">✘</button>` in a flex `<header>`. Its accessible name is “✘”, which says nothing to a screen reader.

- **Decision**: Use one global style, `dialog > button.close`, in `app.css`. It is positioned absolutely in the dialog’s upper-right corner, with no button chrome. `dialog:has(> button.close)` gets enough extra block-start padding that the ✘ has its own band, so it can’t overlap a heading or legend at any width (FR-013). Each dialog writes `<button type="button" class="close" aria-label="Close dialog">✘</button>` **as the dialog’s last child**, wired to the same handler as its dismiss button (R4). Publish drops its `<header>` wrapper and local header styles.
- **Rationale**: The ✘ comes last in the markup so focus on open is unchanged (FR-011). A modal dialog’s focusing steps focus the first focusable descendant, so a leading ✘ would take focus from Rename’s field and from each dialog’s first input. Being last in tab order is fine, because Esc is the keyboard shortcut and the ✘ is still reachable (FR-009). A modal `<dialog>` is `position: fixed` in the UA stylesheet, so it is the containing block for the absolute ✘.
- **Alternatives considered**:
  - A `<CloseX>` component would be a one-line wrapper over a button (Principle II).
  - A flex header row, as Publish has now, would need a wrapper in every dialog, around legends that sit inside fieldsets inside forms.
  - Floating the ✘ would narrow a following `<fieldset>`, which forms its own block formatting context, and cut its border.
  - The accessible name “Close dialog” and not “Close”, so it doesn’t collide with Publish’s Close button in `getByRole` queries or for screen-reader users.

## R4 — What ✘ runs in each dialog

FR-008 requires ✘ ≡ dismiss. Wherever the dismiss button already just closes the dialog, ✘ uses the same mechanism. Where a Cancel is a submit button that the handler filters out by `submitter.value === 'cancel'`, the Cancel becomes `type="button"` and calls the same function as ✘. That removes the filter.

| Dialog | Dismiss today | Dismiss and ✘ after |
| --- | --- | --- |
| Add Spot, Add Files, Publish | `command="close" commandfor=…` | unchanged, and ✘ gets the same `command` |
| Settings | `onclick` reverts `values`, then closes | `onclose={() => (values.values = settings)}` on the dialog, with Cancel and ✘ as `command="close"`. Esc, an outside click, Cancel and ✘ then all revert. After Save the revert is a no-op, because `submit` has already copied `values` into `settings`. |
| Rename | `onclick={() => dialog?.close()}` | the same for ✘ |
| Spider (Import Directory) | submit; `beginSpider` branches on `'cancel'` | `type="button" onclick={close}`. The `else` branch goes from `beginSpider`. |
| Files to Import (FileTree) | `type="button" onclick={oncancel}` | unchanged. The single ✘ on `#begin-dir` calls `close()` in every state of the dialog. |
| Regex to Unselect, Clear Unselected | submit; handlers branch on `'cancel'` | `type="button"` that closes the dialog. The `'cancel'` checks go, and this fixes FR-015: the `required` regex field blocked a submitting Cancel. |
| Connection-error prompt | a submit, so it **applies** the URL (bug, FR-012) | `type="button"` calling `dismiss()`: `error = null; dialog?.close()`. The ✘ sits inside the prompt’s `{#if}` branch, so it shows only when Cancel does. |

`ImportDirectoryDialog.doImport` keeps its own `'cancel'` check, which is dead because FileTree’s Cancel is `type="button"`. Deleting it is in scope, since the same pattern is being removed next to it.

## R5 — `command`/`commandfor` support

Invoker commands are already used here, by NewSpot, NewFiles, Publish and the page’s Logs dialog, so this adds no new platform dependency. They ship in Chromium 135+, Firefox 144+ and Safari 26+. The Vitest browser project runs Chromium.

## R6 — Testing layout and color

Component tests render without `+layout.svelte`, so `app.css` isn’t loaded.

- **Decision**: Add one shared test file, `src/lib/components/dialogChrome.svelte.test.ts`, that imports `../../routes/app.css` (Vite injects CSS in browser mode). It renders each in-scope dialog, with the same mocks the existing tests use, and checks the [contract](contracts/dialog-chrome.md) table-driven:
  - The ✘ is named “Close dialog” and sits within the top-right corner, without intersecting the first heading or legend.
  - The dismiss button’s right edge is left of the action’s left edge, and the action’s right edge is at the menu’s right edge (±1 px).
  - The computed backgrounds equal the `.add` and `.cancel` colors, in both `color-scheme: light` and `dark`.
  - Clicking ✘ closes the dialog, and its side-effect spy isn’t called.
  - `document.activeElement` on open is not the ✘.

  Dialog-specific behaviour is tested next to the existing tests: Settings revert on ✘ and Esc, the prompt’s Cancel not changing `settings.janusGraphURL`, Regex Cancel with an empty field, the nested ✘ closing only the inner dialog, and Rename ✘ not renaming.
- **Rationale**: One table covers all 10 dialogs, so SC-001 to SC-003 and SC-005 are asserted in one place. Thoroughness takes precedence over brevity in tests (Principle III).
- **Alternatives considered**: Playwright screenshot diffs were rejected as brittle across fonts, and they can’t tell red from green semantically.
