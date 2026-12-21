import { vi } from 'vitest'

let connection = $state<{ address: string } | null>(null)

/** Test-only: stands in for `wallet`, with a connection tests set & a component sees change. */
export const standIn = {
  get connection() {
    return connection
  },
  set connection(value) {
    connection = value
  },
  connect: vi.fn(),
  signTypedData: vi.fn(),
}

