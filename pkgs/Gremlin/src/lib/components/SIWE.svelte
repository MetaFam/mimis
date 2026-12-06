<script lang="ts">
  import { createSiweMessage } from 'viem/siwe'
  import { getConnection, signMessage } from '@wagmi/core'
  import { onMount } from 'svelte'
  import type { AppKit } from '@reown/appkit'
  import { browser } from '$app/env'
  import { logout } from '#lib/remotes/logout.remote.js'
  import { whoami } from '#lib/remotes/whoami.remote.js'
  import settings from '#lib/settings.svelte.js'
  import { noteFor } from '#lib/signin.js'

  let {
    walletConnected = $bindable(false),
    me = $bindable<string | null>(null),
    button = true,
    onerror = () => {},
    onclose = () => {},
  }: {
    walletConnected?: boolean
    me?: string | null
    /** Whether to render its own wallet button. */
    button?: boolean
    onerror?: (message: string) => void
    onclose?: () => void
  } = $props()
  let wagmiConfig: ReturnType<
    typeof import('#lib/appkit.js').getWagmiAdapter
  >['wagmiConfig'] | null = null
  let appKit: AppKit | null = null
  let ready: Promise<void> | null = null
  // No signature is asked for until the visitor asks to sign in, even
  // with a wallet that’s already connected.
  let requested = false
  let signingIn = false

  onMount(() => {
    ready = connect().catch((err) => {
      console.error({ 'AppKit Connection Error': err })
    })
  })

  async function connect() {
    const { getAppKit, getWagmiAdapter } = await import('#lib/appkit.js')
    appKit = getAppKit()
    ;({ wagmiConfig } = getWagmiAdapter())

    walletConnected = !!appKit.getIsConnectedState()
    appKit.subscribeEvents(async ({ data }) => {
      walletConnected = !!appKit?.getIsConnectedState()
      if(!walletConnected) {
        if(me) { // was previously authenticated
          await logout()
        }
        me = null
        if(requested && data.event === 'MODAL_CLOSE') {
          requested = false
          onclose()
        }
        return
      }
      if(!me) await restore()
      if(requested && !me && !signingIn) await signIn()
    })
  }

  /** Takes up an existing session for the connected address. */
  async function restore() {
    if(!wagmiConfig) throw new Error('WAGMI Config Not Available')
    const { address: localAddr = null, isConnected } = (
      getConnection(wagmiConfig)
    )
    if(isConnected) {
      const remoteAddr = await whoami()
      if(remoteAddr?.toLowerCase() === localAddr?.toLowerCase()) {
        me = localAddr ?? null
      } else {
        me = null
      }
      console.debug({ me, remoteAddr, localAddr })
    }
  }

  /** Signs in, opening the wallet first if it isn’t connected. */
  export async function open() {
    requested = true
    await ready
    if(appKit?.getIsConnectedState()) {
      if(!me) await restore()
      if(!me && !signingIn) await signIn()
    } else {
      await appKit?.open()
    }
  }

  async function signIn() {
    signingIn = true
    try {
      const address = await siweSignIn()
      if(address) {
        me = address
        requested = false
      }
    } catch(err) {
      console.error({ 'SIWE Sign-In Error': err })
      requested = false
      onerror(noteFor(err))
    } finally {
      signingIn = false
    }
  }

  async function siweSignIn() {
    if(!wagmiConfig) throw new Error('WAGMI config not available.')
    const account = getConnection(wagmiConfig)
    if(settings.debugging) {
      console.debug({ 'SIWE Attempt': {
        address: account.address,
        status: account.status,
      } })
    }
    if(!account.address) return

    const nonceRes = await fetch('/api/auth/nonce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: account.address }),
    })
    const { nonce } = await nonceRes.json() as { nonce: string }

    const message = createSiweMessage({
      domain: window.location.host,
      address: account.address,
      statement: 'Sign in to Mïmis.',
      uri: window.location.origin,
      version: '1',
      chainId: account.chainId ?? 1,
      nonce,
    })

    const signature = await signMessage(wagmiConfig, { message })

    const verifyRes = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, signature }),
    })
    if(!verifyRes.ok) {
      const msg = (
        verifyRes.statusText
        || 'Unknown error during SIWE verification.'
      )
      throw new Error(`Sign-in failed: “${msg}”`)
    }
    return account.address
  }
</script>

{#if button}
  {#if browser && walletConnected}
    <appkit-button network="eip155"></appkit-button>
    {#if !me}
      <button onclick={open}>Sign In</button>
    {/if}
  {:else}
    <button onclick={open}>Connect Wallet</button>
  {/if}
{/if}
