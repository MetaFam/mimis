import { afterEach, describe, expect, it, vi } from 'vitest'
import { shippedIcons, storeIcons } from '#lib/server/systemIcons.js'

describe('storeIcons (019 R1)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs a failure & tries again, then stores each picture once', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await storeIcons(() => Promise.reject(new Error('no Kubo')))
    expect(log).toHaveBeenCalledOnce()
    const put = vi.fn(async (bytes: Uint8Array) => bytes)
    await storeIcons(put)
    await storeIcons(put)
    expect(put.mock.calls.map(([bytes]) => bytes)).toEqual((await shippedIcons()).map(({ bytes }) => bytes))
  })
})
