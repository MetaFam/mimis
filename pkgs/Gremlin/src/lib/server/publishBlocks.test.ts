import { afterEach, describe, expect, it, vi } from 'vitest'

const withEnv = async (PUBLISH_KUBO?: string) => {
  vi.resetModules()
  vi.doMock('$app/env/private', () => ({ PUBLISH_KUBO, KUBO_USERNAME: undefined, KUBO_PASSWORD: undefined }))
  return (await import('#lib/server/blocks.js')).publishBlocks()
}

afterEach(() => {
  vi.doUnmock('$app/env/private')
  vi.resetModules()
})

describe('publishBlocks', () => {
  it('holds a publish’s blocks for the publisher’s own Kubo when set to', async () => {
    const { blocks, held } = await withEnv('publisher')
    expect(held).not.toBeNull()
    expect(blocks).toBe(held)
  })

  it.each([
    ['unset', undefined],
    ['set to the server', 'server'],
  ])('stores them on the server’s Kubo when %s', async (_, value) => {
    const { blocks, held } = await withEnv(value)
    expect(held).toBeNull()
    expect('held' in blocks).toBe(false)
  })
})
