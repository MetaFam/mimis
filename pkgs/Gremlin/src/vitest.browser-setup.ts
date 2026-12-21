import { vi } from 'vitest'

// SvelteKit’s page runtime defines this global, which `$app/env/public`
// reads; Vitest’s browser mode loads components without that runtime.
Object.assign(globalThis, { __sveltekit_dev: { env: {} } })

// Tests don’t depend on a developer’s `.env.local`, whose project id would
// offer a phone wallet everywhere. Phone tests mock their own.
vi.mock('$app/env/public', async (importOriginal) => ({
  ...await importOriginal<object>(),
  PUBLIC_WALLETCONNECT_PROJECT_ID: undefined,
}))

// Nor on mainnet: no account has an ENS name unless a test gives it one.
vi.mock('#lib/ens.js', async (importOriginal) => ({
  ...await importOriginal<object>(),
  ensNameOf: vi.fn(async () => null),
}))
