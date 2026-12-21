import { privateKeyToAccount } from 'viem/accounts'
import { numberToHex, type Hex } from 'viem'

export const KEY_A: Hex = '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba'
export const KEY_B: Hex = '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a'

type Listener = (...args: Array<unknown>) => void
type Request = { method: string, params?: Array<unknown> }

/** What MetaMask says with each refusal. */
const said: Record<number, string> = {
  4001: 'User rejected the request.',
  [-32002]: 'Request already pending.',
}

const live = new Set<{ remove: () => void }>()

/** Stops every fake from announcing itself, between tests. */
export const removeAll = () => {
  for(const fake of live) fake.remove()
}

/**
 * A browser wallet for tests: an EIP-1193 provider over a real key, so its
 * signatures verify, announcing itself by EIP-6963.
 */
export function fakeWallet({
  key = KEY_A,
  rdns = 'test.fake',
  name = 'Fake Wallet',
  icon = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
  chainId = 1,
}: {
  key?: Hex
  rdns?: string
  name?: string
  icon?: string
  chainId?: number
} = {}) {
  let account = privateKeyToAccount(key)
  const listeners = new Map<string, Set<Listener>>()
  const emit = (event: string, ...args: Array<unknown>) => {
    for(const listener of listeners.get(event) ?? []) listener(...args)
  }
  let rejection: { code: number, message?: string } | null = null
  let held: Promise<void> | null = null
  let release = () => {}

  const answer = async ({ method, params = [] }: Request) => {
    switch(method) {
      case 'eth_accounts': {
        return fake.connected ? [account.address] : []
      }
      case 'eth_requestAccounts': {
        fake.connected = true
        return [account.address]
      }
      case 'eth_chainId': {
        return numberToHex(chainId)
      }
      case 'personal_sign': {
        return account.signMessage({ message: { raw: params[0] as Hex } })
      }
      case 'eth_signTypedData_v4': {
        return account.signTypedData(JSON.parse(params[1] as string))
      }
      case 'wallet_revokePermissions': {
        fake.connected = false
        emit('accountsChanged', [])
        return null
      }
      default: {
        throw Object.assign(new Error(`Unsupported method: ${method}`), { code: 4200 })
      }
    }
  }

  const provider = {
    async request(request: Request) {
      fake.requests.push(request.method)
      if(held) await held
      if(rejection != null) {
        const { code, message = said[code] ?? 'rejected' } = rejection
        rejection = null
        throw Object.assign(new Error(message), { code })
      }
      return answer(request)
    },
    on(event: string, listener: Listener) {
      if(!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(listener)
    },
    removeListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener)
    },
  }

  const info = { uuid: crypto.randomUUID(), name, icon, rdns }
  const announce = () => {
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: Object.freeze({ info, provider }),
    }))
  }

  const fake = {
    provider,
    requests: [] as Array<string>,
    connected: false,
    get address() {
      return account.address
    },
    rejectNext(code: number, message?: string) {
      rejection = { code, message }
    },
    hold() {
      held = new Promise((resolve) => {
        release = () => {
          held = null
          resolve()
        }
      })
    },
    release() {
      release()
    },
    switchTo(next: Hex) {
      account = privateKeyToAccount(next)
      emit('accountsChanged', [account.address])
    },
    lock() {
      fake.connected = false
      emit('accountsChanged', [])
    },
    /** Emits an EIP-1193 event, as a wallet or pairing would. */
    emit,
    announce() {
      window.addEventListener('eip6963:requestProvider', announce)
      live.add(fake)
      announce()
    },
    remove() {
      window.removeEventListener('eip6963:requestProvider', announce)
      live.delete(fake)
    },
  }
  return fake
}

export type FakeWallet = ReturnType<typeof fakeWallet>

const userAgent = navigator.userAgent

/** Poses as a browser with this user agent; `isPhone()` reads it when called. With no arguments, poses as itself again. */
export const pose = ({ agent = userAgent, mobile }: { agent?: string, mobile?: boolean } = {}) => {
  Object.defineProperty(navigator, 'userAgent', { value: agent, configurable: true })
  Object.defineProperty(navigator, 'userAgentData', { value: mobile == null ? undefined : { mobile }, configurable: true })
}
