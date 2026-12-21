import { browser } from '$app/env'
import * as publicEnv from '$app/env/public'
import type { Client, EIP1193Provider, Hex, TypedDataDefinition } from 'viem'
import phoneIcon from '#assets/phone.svg'
import type { WalletApp } from './registry.js'

export class NoWallet extends Error {
  name = 'NoWallet'
}

/** The wallet now answers for `address`, not the account a signature was asked of. */
export class AccountChanged extends Error {
  name = 'AccountChanged'
  constructor(readonly address: Hex) {
    super(`The wallet switched to ${address}.`)
  }
}

/** Defined here, not in `phone.ts`, so `signin.ts` can check for it without loading the relay. */
export class PhoneUnreachable extends Error {
  name = 'PhoneUnreachable'
}

export type WalletChoice = {
  id: string
  name: string
  icon: string
  provider?: EIP1193Provider
}

export type Connection = {
  id: string
  address: Hex
  chainId: number
  client: Client
  provider: EIP1193Provider
}

export type Picking = {
  choices: Array<WalletChoice> | 'loading'
  /** Set once “Phone wallet” is chosen. */
  pairing?: {
    uri: string | null
    apps?: Array<WalletApp> | 'loading' | 'failed'
  }
  choose: (id: string) => void
  close: () => void
}

const PHONE = { id: 'phone', name: 'Phone wallet', icon: phoneIcon }

const KEY = 'mimis.wallet'

export const remembered = () => localStorage.getItem(KEY)
export const remember = (id: string) => localStorage.setItem(KEY, id)
export const forget = () => localStorage.removeItem(KEY)

export const isPhone = () => (
  browser && (
    (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile
    ?? /Android|iPhone|iPad|iPod/.test(navigator.userAgent)
  )
)

// Raw: providers & viem clients mustn’t be wrapped in proxies.
let connection = $state.raw<Connection | null>(null)
let lost = $state<'locked' | 'ended' | null>(null)
let picking = $state.raw<Picking | null>(null)
let unwatch = () => {}
/** The attempt to connect under way: once its picker is closed, a new one may start. */
let attempt: { result: Promise<Connection | null>, closed: boolean } | null = null
let restoring: Promise<Connection | null> | null = null

const connected = () => {
  if(!connection) throw new Error('No wallet is connected.')
  return connection
}

type Browser = typeof import('./browser.js')

const projectId = () => publicEnv.PUBLIC_WALLETCONNECT_PROJECT_ID

const end = () => {
  unwatch()
  connection = null
  lost = 'ended'
  forget()
}

/** Takes `made` as the connection, following its account from then on. */
const adopt = (made: Connection, { connectionTo, watch }: Browser) => {
  unwatch()
  connection = made
  lost = null
  remember(made.id)
  unwatch = watch(made.provider, {
    // Only a pairing ends from the other side: a browser wallet’s `disconnect` is a dropped network.
    ended: made.id === PHONE.id ? end : undefined,
    async accounts(address) {
      if(connection?.provider !== made.provider) return
      const moved = await connectionTo(made.id, made.provider, address)
      if(connection?.provider === made.provider) connection = moved
    },
    locked() {
      unwatch()
      connection = null
      lost = 'locked'
    },
  })
  return made
}

/** Lets the visitor choose a wallet, then asks it for an account. */
const choose = async (onClose: () => void) => {
  let pick!: (id: string | null) => void
  let closed = false
  const picked = new Promise<string | null>((resolve) => {
    pick = resolve
  })
  let shut!: (nothing: null) => void
  const closing = new Promise<null>((resolve) => {
    shut = resolve
  })
  const close = () => {
    closed = true
    onClose()
    if(picking?.close === close) picking = null
    pick(null)
    shut(null)
  }
  const ask = () => {
    picking = { choices: 'loading', choose: pick, close }
  }
  let slow: ReturnType<typeof setTimeout> | undefined
  // A phone with one wallet goes straight to it, unless finding it is slow.
  if(isPhone()) slow = setTimeout(ask, 200)
  else ask()
  const browser = await import('./browser.js')
  clearTimeout(slow)
  if(closed) return null
  const found: Array<WalletChoice> = browser.choices()
  const project = projectId()
  if(project && (!isPhone() || found.length === 0)) found.push(PHONE)
  if(found.length === 0) throw new NoWallet()
  let choice = found[0]
  if(!isPhone() || found.length > 1) {
    if(!picking) ask()
    picking = { ...picking!, choices: found }
    const id = await picked
    if(id == null) return null
    choice = found.find((option) => option.id === id)!
  }
  if(choice.id !== PHONE.id) {
    picking = null
    const made = await browser.open(choice, { prompt: true })
    return made && adopt(made, browser)
  }

  // Remembered at once, so a reload before approval takes the pairing up.
  remember(PHONE.id)
  const show = (pairing: Partial<NonNullable<Picking['pairing']>>) => {
    if(closed || !picking) return
    picking = { ...picking, pairing: { uri: null, ...picking.pairing, ...pairing } }
  }
  if(!picking) ask()
  show({ apps: isPhone() ? 'loading' : undefined })
  if(isPhone()) {
    const platform = /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'ios' : 'android'
    import('./registry.js')
    .then(({ walletApps }) => walletApps(project!, platform))
    .then((apps) => show({ apps }), () => show({ apps: 'failed' }))
  }
  const phone = await import('./phone.js')
  try {
    const paired = phone.pair(project!, (uri) => show({ uri }))
    paired.catch(() => {})
    const provider = await Promise.race([paired, closing])
    const made = provider && await browser.open({ ...PHONE, provider }, { prompt: false })
    if(made) return adopt(made, browser)
  } catch(err) {
    await phone.end()
    forget()
    throw err
  }
  await phone.end()
  forget()
  return null
}

export const wallet = {
  get connection() {
    return connection
  },
  get lost() {
    return lost
  },
  get picking() {
    return picking
  },
  connect() {
    if(attempt && !attempt.closed) return attempt.result
    const mine = { closed: false } as NonNullable<typeof attempt>
    mine.result = choose(() => {
      mine.closed = true
    }).finally(() => {
      if(attempt !== mine) return
      attempt = null
      picking = null
    })
    attempt = mine
    return mine.result
  },
  restore() {
    if(!browser) return Promise.resolve(null)
    restoring ??= (async () => {
      const id = remembered()
      if(!id) return null
      if(connection) return connection
      const browser = await import('./browser.js')
      if(id === PHONE.id) {
        const project = projectId()
        const provider = project && await (await import('./phone.js')).resume(project)
        const made = provider && await browser.open({ ...PHONE, provider }, { prompt: false })
        if(made) return adopt(made, browser)
        forget()
        return null
      }
      const choice = browser.choices().find((option) => option.id === id)
      const made = choice && await browser.open(choice, { prompt: false })
      return made ? adopt(made, browser) : null
    })().finally(() => {
      restoring = null
    })
    return restoring
  },
  async disconnect() {
    const { id, provider } = connected()
    unwatch()
    if(id === PHONE.id) {
      await (await import('./phone.js')).end()
    } else {
      // Many wallets don’t support revoking; forgetting the wallet is what matters.
      await provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {})
    }
    end()
  },
  async signMessage(message: string): Promise<Hex> {
    const { address, client } = connected()
    const { signMessage } = await import('./browser.js')
    return signMessage(client, { account: address, message })
  },
  async signTypedData(typedData: TypedDataDefinition): Promise<Hex> {
    const { address, client, provider } = connected()
    const { signTypedData } = await import('./browser.js')
    const signature = await signTypedData(client, { account: address, ...typedData })
    // The account may switch while the wallet’s prompt is open, & some wallets then sign as the new one.
    const [now] = await provider.request({ method: 'eth_accounts' })
    if(now?.toLowerCase() !== address.toLowerCase()) throw new AccountChanged(now)
    return signature
  },
}
