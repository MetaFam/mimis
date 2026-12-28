<script module lang="ts">
  /** Shared by every instance, so presses in Welcome & the menu make one attempt. */
  let opening: Promise<void> | null = null
  /** Failures on loading, which every instance sees, to tell the visitor of once. */
  const told = new WeakSet<object>()
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import { noteFor } from '#lib/signin.js'
  import { ensNameOf, partsOfName } from '#lib/ens.js'
  import { session } from '#lib/wallet/session.svelte.js'
  import { wallet } from '#lib/wallet/wallet.svelte.js'

  let {
    walletConnected = $bindable(false),
    me = $bindable<string | null>(null),
    button = true,
    onerror = () => {},
    onclose = () => {},
  }: {
    walletConnected?: boolean
    me?: string | null
    /** Whether to render its own wallet controls. */
    button?: boolean
    onerror?: (message: string) => void
    onclose?: () => void
  } = $props()

  const account = $derived(session.me ?? wallet.connection?.address ?? null)
  const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`

  /** The last ENS name looked up, & the address it’s for. */
  let ens = $state<{ address: string, name: string | null } | null>(null)
  $effect(() => {
    const address = account
    if(!address) return
    let current = true
    void ensNameOf(address).then((name) => {
      if(current) ens = { address, name }
    })
    return () => {
      current = false
    }
  })
  /** The account’s ENS name, once it’s known to have one. */
  const name = $derived(ens?.address === account ? ens.name : null)

  // One way only: `me` is what the server vouched for, never what a parent sets.
  $effect(() => {
    me = session.me
  })
  $effect(() => {
    walletConnected = !!wallet.connection
  })

  const tell = (failed: string) => (
    (err: unknown) => {
      console.error({ [failed]: err })
      if(typeof err === 'object' && err) {
        if(told.has(err)) return
        told.add(err)
      }
      onerror(noteFor(err, failed))
    }
  )

  onMount(() => {
    session.resume().catch(tell('Checking your session failed.'))
    wallet.restore().catch(tell('Reconnecting your wallet failed.'))
  })

  /** Signs in, asking for a wallet first if none is connected. */
  export function open() {
    console.debug({ wallet })
    opening ??= (async () => {
      try {
        if(!wallet.connection && !await wallet.connect()) {
          onclose()
          return
        }
        await session.resume()
        if(!session.me) await session.signIn()
      } catch(err) {
        console.error({ 'Sign-In Error': err })
        onerror(noteFor(err))
      }
    })().finally(() => {
      opening = null
    })
    return opening
  }

  async function disconnect() {
    try {
      if(wallet.connection) await wallet.disconnect()
      await session.signOut()
    } catch(err) {
      console.error({ 'Disconnect Error': err })
      onerror(noteFor(err, 'Disconnecting failed'))
    }
  }
</script>

{#if button}
  <div class="wallet">
    {#if account}
      <!-- A name has at least the room the address it stands for would. -->
      <span
        class="account"
        title={name ? `${name} (${account})` : account}
        data-room={name ? short(account) : undefined}
      >
        {#if name}
          <!-- Only the label is cut short, so the name keeps its `.eth`. -->
          {@const { label, rest } = partsOfName(name)}
          <span class="name"><span class="label">{label}</span>{rest}</span>
        {:else}
          {short(account)}
        {/if}
      </span>
    {/if}
    {#if !wallet.connection}
      <button onclick={open}>Connect Wallet</button>
    {:else if !session.me}
      <button onclick={open}>Sign In</button>
    {/if}
    {#if account}
      <button onclick={disconnect}>Disconnect</button>
    {/if}
  </div>
{/if}

<style>
  .wallet {
    display: flex;
    flex-grow: 1;
    align-items: center;
    justify-content: center;
    gap: 0.5em;
  }

  .account {
    display: grid;
    flex-grow: 1;
    justify-items: end;
    white-space: nowrap;

    &[data-room]::before {
      content: attr(data-room);
      visibility: hidden;
      height: 0;
    }

    &::before, & > * {
      grid-area: 1 / 1;
    }
  }

  .name {
    display: flex;
    justify-content: end;
    width: 100%;
    /* The name takes the room it’s given, & asks for none. */
    contain: inline-size;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
