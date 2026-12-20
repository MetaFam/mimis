<script lang="ts">
  import settings from '#lib/settings.svelte.js'

  let { error = $bindable() } = $props()
  let janusGraphURL = $state(settings.publicJanusGraphURL)
  let dialog = $state<HTMLDialogElement>()

  $effect(() => { if(error) dialog?.showModal() })

  function dismiss() {
    error = null
    dialog?.close()
  }
</script>

<dialog bind:this={dialog}>
  <p>{error}</p>
  {#if (
    error?.startsWith('Connection Error:')
    && settings.janusGraphURL !== settings.publicJanusGraphURL
  )}
    <p>Currently attempting to connect to <code>{settings.janusGraphURL}</code>.</p>
    <form
      id="janus-graph-url"
      onsubmit={() => {
        settings.janusGraphURL = janusGraphURL
      }}
    >
      <p>
        <span>Use</span>
        <input value={janusGraphURL}/>
        <span>?</span>
      </p>
      <menu>
        <button class="add">Ok</button>
        <button type="button" class="cancel" onclick={dismiss}>Cancel</button>
      </menu>
    </form>
    <button type="button" class="close" aria-label="Close dialog" onclick={dismiss}>✘</button>
  {:else}
    <form onsubmit={(evt) => {
      evt.preventDefault()
      error = null
      dialog?.close()
    }}>
      <menu><button>Ok</button></menu>
    </form>
  {/if}
</dialog>

<style>
  dialog {
    align-self: center;
  }
</style>