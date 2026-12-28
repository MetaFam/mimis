<script lang="ts">
  import spinner from '#assets/spinner.svg'
  import type { appLink } from '#lib/wallet/registry.js'
  import { wallet } from '#lib/wallet/wallet.svelte.js'
  import { placeheld } from '#lib/placeheld.js'

  let dialog = $state<HTMLDialogElement>()
  // `close` fires late, so it ends the pick it was shown for, not whichever is current.
  let shown: (() => void) | undefined

  $effect(() => {
    if(!dialog) return
    if(wallet.picking && !dialog.open) {
      shown = wallet.picking.close
      dialog.showModal()
    } else if(!wallet.picking && dialog.open) {
      dialog.close()
    }
  })

  const pairing = $derived(wallet.picking?.pairing)
  /** The pairing URI as a QR code, for a desktop: a phone opens it by link. */
  let qr = $state<string>()

  $effect(() => {
    const uri = pairing?.uri
    qr = undefined
    if(!uri || pairing.apps) return
    let current = true
    void import('uqr').then(({ renderSVG }) => {
      if(current) qr = renderSVG(uri)
    })
    return () => {
      current = false
    }
  })

  // Loaded with the apps it links, so the registry stays out of every page’s bundle.
  let linkTo = $state<typeof appLink>()

  $effect(() => {
    if(Array.isArray(pairing?.apps) && !linkTo) {
      void import('#lib/wallet/registry.js').then((registry) => {
        linkTo = registry.appLink
      })
    }
  })

  const closed = () => {
    if(dialog?.open) return
    shown?.()
    shown = undefined
  }
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Its hrefs open wallet apps, outside the site. -->
<dialog bind:this={dialog} id="wallets" closedby="any" onclose={closed}>
  {#if pairing}
    <h2>Pair a phone wallet</h2>
    {#if !pairing.uri}
      <p class="looking"><img src={spinner} alt=""/>Reaching the relay…</p>
    {:else}
      {#if !pairing.apps}
        {#if qr}
          <figure aria-label="Pairing QR code">
            <!-- Our own pairing URI, encoded by uqr: no visitor input reaches it. -->
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            {@html qr}
            <figcaption>Scan this with your phone wallet.</figcaption>
          </figure>
        {/if}
      {:else if pairing.apps === 'loading'}
        <p class="looking"><img src={spinner} alt=""/>Looking for wallet apps…</p>
      {:else if pairing.apps !== 'failed' && linkTo}
        <ul>
          {#each pairing.apps as app (app.id)}
            <li><a class="choice" href={linkTo(app, pairing.uri)}><img {@attach placeheld(app.icon)} alt=""/>{app.name}</a></li>
          {/each}
        </ul>
      {/if}
      {#if pairing.apps}
        <a class="choice" href={pairing.uri}>Other wallet</a>
      {/if}
      <button type="button" onclick={() => navigator.clipboard.writeText(pairing.uri!)}>Copy pairing link</button>
    {/if}
  {:else}
    <h2>Choose a wallet</h2>
    {#if wallet.picking?.choices === 'loading'}
      <p class="looking"><img src={spinner} alt=""/>Looking for wallets…</p>
    {:else if wallet.picking}
      <ul>
        {#each wallet.picking.choices as { id, name, icon } (id)}
          <li>
            <button type="button" class="choice" onclick={() => wallet.picking?.choose(id)}>
              <img src={icon} alt=""/>{name}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  <button type="button" class="close" aria-label="Close dialog" command="close" commandfor="wallets">✘</button>
</dialog>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    inline-size: 100%;
    padding: 0.5rem 0.75rem;
    font-size: 1.1rem;
  }

  img {
    block-size: 2rem;
    inline-size: 2rem;
    object-fit: contain;
  }

  .looking {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  figure {
    margin: 0 auto 1rem;
    max-inline-size: 18rem;
    text-align: center;

    & :global(svg) {
      display: block;
      inline-size: 100%;
      block-size: auto;
      background: white;
    }
  }
</style>
