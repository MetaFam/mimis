<script lang="ts">
  import FoldingList from './FoldingList.svelte'
  import type { Row } from '#lib/pendingTree.js'
  import type { PendingSpot } from '#lib/remotes/pending.remote.js'

  let {
    rows, folded, ontoggle, onstage, saving, id = 'fold',
  }: {
    rows: Array<Row>
    folded: (row: Row) => boolean
    ontoggle: (row: Row) => void
    /** `cascade` to set every pending Spot below it the same. */
    onstage: (spot: PendingSpot, cascade: boolean) => void
    /** Whether a change to `spot` is waiting to be saved. */
    saving: (spot: PendingSpot) => boolean
    /** Unique to this list, for its nested lists’ ids. */
    id?: string
  } = $props()

  const label = ({ path, name }: Row) => (path.length === 0 ? '/' : `${name}/`)
  const summary = ({ isNew, added, removed }: PendingSpot) => (
    isNew ? 'new' : `+${added} −${removed}`
  )
</script>

<ul {id}>
  {#each rows as row, idx (row.name)}
    {@const { spot, children } = row}
    {@const nested = `${id}-${idx}`}
    {@const shut = children.length > 0 && folded(row)}
    <li>
      <div class="row">
        {#if children.length > 0}
          <button
            type="button"
            class="fold"
            aria-label={label(row)}
            aria-expanded={!shut}
            aria-controls={shut ? null : nested}
            onclick={() => ontoggle(row)}
          >{folded(row) ? '▶' : '▼'}</button>
        {/if}
        {#if spot}
          {@const busy = saving(spot)}
          <label title="Ctrl- or ⌘-click to set everything below too">
            <!--
              The click’s own toggle is undone, so the box shows the
              server’s answer. By hand, not `preventDefault()`: the
              browser reverts a cancelled click after its handlers’
              microtasks, so a quick answer would be overwritten, &
              Svelte wouldn’t set `checked` again. While saving it’s
              `aria-disabled`, not `disabled`, which would drop focus.
            -->
            <input
              type="checkbox"
              checked={spot.staged}
              aria-busy={busy || undefined}
              aria-disabled={busy || undefined}
              aria-describedby={busy ? `saving-${spot.id}` : undefined}
              onclick={(evt) => {
                evt.currentTarget.checked = spot.staged
                if(!busy) onstage(spot, evt.ctrlKey || evt.metaKey)
              }}
              onkeydown={(evt) => {
                if(evt.key !== ' ' || !(evt.ctrlKey || evt.metaKey)) return
                evt.preventDefault()
                if(!busy) onstage(spot, true)
              }}
            />
            {label(row)}
          </label>
        {:else}
          <span class="context">{label(row)}</span>
        {/if}
        {#if shut}
          <span class="count">({row.pending})</span>
        {/if}
        {#if spot}
          <span class="summary">{summary(spot)}</span>
          {#if saving(spot)}
            <span id="saving-{spot.id}" class="hidden">Saving…</span>
          {/if}
        {/if}
      </div>
      {#if children.length > 0 && !shut}
        <FoldingList
          rows={children}
          {folded}
          {ontoggle}
          {onstage}
          {saving}
          id={nested}
        />
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding-inline-start: 0;
  }

  li > :global(ul) {
    padding-inline-start: 2ch;
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: 1ch;
    padding-inline-start: 2ch;
  }

  .summary {
    margin-inline-start: auto;
  }

  button.fold {
    inline-size: 2ch;
    margin-inline-start: -3ch;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .context, .count {
    opacity: 0.7;
  }

  input[aria-busy="true"] {
    appearance: none;
    inline-size: 1em;
    block-size: 1em;
    margin: 0;
    background: url(../../assets/spinner.svg) center / contain no-repeat;
    cursor: progress;
  }

  .hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
