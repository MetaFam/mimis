<script lang="ts">
  import uploads, { active, dismiss, stop } from '#lib/uploads.svelte.js'

  let dialog = $state<HTMLDialogElement>()

  const where = (path: Array<string>) => (
    `/${path.join('/')}`
  )
  const files = (count: number) => (
    `${count} file${count === 1 ? '' : 's'}`
  )

  const busy = $derived(active())
  const items = $derived(uploads.drops.flatMap(({ items }) => items))
  const finished = $derived(
    items.filter(({ outcome }) => outcome === 'added' || outcome === 'failed').reverse()
  )
  const added = $derived(items.filter(({ outcome }) => outcome === 'added').length)
  const failed = $derived(items.filter(({ outcome }) => outcome === 'failed').length)
  const current = $derived(items.find(({ outcome }) => outcome === 'uploading'))
  const reading = $derived(uploads.drops.some(({ reading }) => reading))
  const destinations = $derived(
    [...new Set(uploads.drops.map(({ destination }) => where(destination)))]
  )
  const to = $derived(
    destinations.length === 1 ? destinations[0] : `${destinations.length} folders`
  )
  const stopped = $derived(uploads.drops.some(({ state }) => state === 'stopped'))
  const heading = $derived(
    busy ? (
      `Uploading to ${to}`
    ) : stopped ? (
      'Upload stopped'
    ) : (
      'Upload complete'
    )
  )
  const summary = $derived(
    stopped ? (
      `Stopped after adding ${files(added)}.`
    ) : items.length === 0 ? (
      'No files were found.'
    ) : failed > 0 ? (
      `${files(added)} added, ${failed} failed.`
    ) : (
      `${files(added)} added to ${to}.`
    )
  )

  $effect(() => {
    if(!uploads.open) dialog?.close()
    else if(!dialog?.open) dialog?.showModal()
  })

  $effect(() => {
    if(!busy) return
    const guard = (evt: BeforeUnloadEvent) => (
      evt.preventDefault()
    )
    window.addEventListener('beforeunload', guard)
    return () => (
      window.removeEventListener('beforeunload', guard)
    )
  })
</script>

<!-- Esc is caught on `cancel`, which fires at once. `close` fires a task
     later, after a drop may have reopened it, so it only catches a close
     the browser makes without a `cancel`. -->
<dialog
  id="uploads"
  bind:this={dialog}
  oncancel={dismiss}
  onclose={() => { if(uploads.open) dismiss() }}
>
  <form method="dialog">
    <h2>{heading}</h2>
    {#if destinations.length > 1}
      <ul class="destinations">
        {#each destinations as destination (destination)}
          <li>{destination}</li>
        {/each}
      </ul>
    {/if}
    {#if busy}
      <p class="status">Added {added} of {items.length}{reading ? ' found so far…' : ''}</p>
      <progress value={added + failed} max={items.length}></progress>
      {#if current}
        <p class="current">Now: {current.path}</p>
      {/if}
    {:else}
      <p class="status">{summary}</p>
    {/if}
    <ol reversed>
      {#each finished as item (item)}
        <li class={item.outcome}>
          {#if item.outcome === 'added'}
            ✓ {item.path}
          {:else}
            ✗ {item.path}: <span class="reason">{item.reason}</span>
          {/if}
        </li>
      {/each}
    </ol>
    <menu>
      {#if busy}
        <button type="button" onclick={stop} disabled={uploads.stopping}>
          {uploads.stopping ? 'Stopping…' : 'Stop'}
        </button>
      {/if}
      <button type="button" onclick={dismiss}>Close</button>
    </menu>
  </form>
</dialog>

<style>
  dialog {
    max-width: min(60ch, 90vw);
  }

  form {
    max-height: 90dvh;
    display: flex;
    flex-direction: column;
    gap: 0.5em;
  }

  h2 {
    margin: 0;
    font-size: 1.25em;
  }

  progress {
    width: 100%;
  }

  .current, li {
    overflow-wrap: anywhere;
  }

  ol {
    overflow-y: auto;
    margin: 0;
  }

  .failed {
    color: var(--failure, crimson);
  }
</style>
