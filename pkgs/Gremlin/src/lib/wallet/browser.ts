import { createStore } from 'mipd'
import { createClient, custom, getAddress, hexToNumber, type EIP1193Provider, type Hex } from 'viem'
// Only the actions signing needs: a wallet client brings every wallet action.
export { signMessage, signTypedData } from 'viem/actions'
import walletIcon from '#assets/wallet.svg'
import type { Connection, WalletChoice } from './wallet.svelte.js'

/** The browser wallets on the page, found afresh by EIP-6963 each time. */
export const choices = (): Array<WalletChoice> => {
  const store = createStore()
  const announced = store.getProviders()
  store.destroy()
  const unique = new Map(announced.map(({ info, provider }) => (
    [info.rdns, { id: info.rdns, name: info.name, icon: info.icon, provider: provider as EIP1193Provider }]
  )))
  const { ethereum } = window as { ethereum?: EIP1193Provider }
  if(unique.size === 0 && ethereum) {
    return [{ id: 'injected', name: 'Browser wallet', icon: walletIcon, provider: ethereum }]
  }
  return [...unique.values()]
}

/** A connection to `provider` as `address`, signing through viem. */
export const connectionTo = async (id: string, provider: EIP1193Provider, address: Hex): Promise<Connection> => {
  const chainId = hexToNumber(await provider.request({ method: 'eth_chainId' }))
  const client = createClient({ account: address, transport: custom(provider) })
  return { id, address, chainId, client, provider }
}

/**
 * Asks `choice` for its account: with `prompt`, as the visitor asked to
 * connect; without, by `eth_accounts`, which never prompts.
 */
export const open = async ({ id, provider }: WalletChoice, { prompt }: { prompt: boolean }) => {
  if(!provider) throw new Error(`${id} has no provider.`)
  const accounts = await provider.request({ method: prompt ? 'eth_requestAccounts' : 'eth_accounts' })
  if(accounts.length === 0) return null
  return connectionTo(id, provider, getAddress(accounts[0]))
}

/**
 * Follows `provider`’s account: none left means it locked. With `ended`,
 * a `disconnect` means the session is over. Returns how to stop.
 */
export const watch = (
  provider: EIP1193Provider,
  { accounts, locked, ended }: { accounts: (address: Hex) => void, locked: () => void, ended?: () => void },
) => {
  const changed = (list: Array<Hex>) => {
    if(list.length === 0) locked()
    else accounts(getAddress(list[0]))
  }
  provider.on('accountsChanged', changed)
  if(ended) provider.on('disconnect', ended)
  return () => {
    provider.removeListener('accountsChanged', changed)
    if(ended) provider.removeListener('disconnect', ended)
  }
}
