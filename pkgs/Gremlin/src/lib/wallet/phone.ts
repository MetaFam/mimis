// Not `@walletconnect/ethereum-provider`, which depends on `@reown/appkit`.
import { UniversalProvider } from '@walletconnect/universal-provider'
import type { EIP1193Provider } from 'viem'
import logo from '#assets/logo.svg'
import { PhoneUnreachable } from './wallet.svelte.js'

const CHAIN = 'eip155:1'

type Relay = Awaited<ReturnType<typeof UniversalProvider.init>>

let relay: Promise<Relay> | null = null

const connected = (projectId: string) => {
  relay ??= UniversalProvider.init({
    projectId,
    metadata: {
      name: 'Mïmis',
      description: 'A public, peer-to-peer file collaboration graph.',
      url: location.origin,
      icons: [new URL(logo, location.origin).href],
    },
  }).catch((cause) => {
    relay = null
    throw new PhoneUnreachable('The WalletConnect relay can’t be reached.', { cause })
  })
  return relay
}

type Listener = (...args: Array<unknown>) => void

/** The pairing as an EIP-1193 provider: its end is a `disconnect`. */
const adapterOf = (provider: Relay) => {
  const listeners = new Map<string, Set<Listener>>()
  const emit = (event: string, ...args: Array<unknown>) => {
    for(const listener of listeners.get(event) ?? []) listener(...args)
  }
  provider.on('accountsChanged', (accounts: Array<string>) => emit('accountsChanged', accounts))
  provider.on('session_delete', () => emit('disconnect'))
  provider.on('disconnect', () => emit('disconnect'))
  return {
    request: (args: Parameters<Relay['request']>[0]) => provider.request(args, CHAIN),
    on(event: string, listener: Listener) {
      if(!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(listener)
    },
    removeListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener)
    },
  } as unknown as EIP1193Provider
}

/** Pairs with a phone wallet, giving the pairing URI to `onUri` as soon as there is one. */
export const pair = async (projectId: string, onUri: (uri: string) => void) => {
  const provider = await connected(projectId)
  provider.on('display_uri', onUri)
  try {
    await provider.connect({
      optionalNamespaces: {
        eip155: {
          chains: [CHAIN],
          methods: ['personal_sign', 'eth_signTypedData_v4', 'eth_accounts', 'eth_chainId'],
          events: ['accountsChanged', 'chainChanged'],
        },
      },
    })
  } catch(cause) {
    // A rejection in the app is the visitor’s; anything else, the relay’s.
    if((cause as { code?: unknown }).code === 5000) throw Object.assign(new Error('Pairing was rejected.'), { code: 4001, cause })
    throw new PhoneUnreachable('The pairing couldn’t be made.', { cause })
  } finally {
    provider.removeListener('display_uri', onUri)
  }
  return adapterOf(provider)
}

/** The pairing a previous visit made, if it still stands. */
export const resume = async (projectId: string) => {
  const provider = await connected(projectId)
  return provider.session ? adapterOf(provider) : null
}

/** Ends the pairing, or the attempt at one. */
export const end = async () => {
  const provider = await relay?.catch(() => null)
  if(!provider) return
  provider.abortPairingAttempt()
  if(provider.session) await provider.disconnect().catch(() => {})
}
