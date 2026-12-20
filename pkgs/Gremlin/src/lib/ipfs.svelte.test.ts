import { afterEach, describe, expect, it, vi } from 'vitest'

const { filesToSpot } = vi.hoisted(() => ({
  filesToSpot: vi.fn<(added: unknown) => Promise<Array<unknown>>>(async () => []),
}))

vi.mock('kubo-rpc-client', () => ({
  create: () => ({
    async *addAll(files: Array<File>) {
      yield* files.map(() => ({ cid: { toString: () => 'bafyX' } }))
    },
  }),
}))
vi.mock('#lib/remotes/addFiles.remote.js', () => ({ addFiles: filesToSpot }))

const { addFiles } = await import('#lib/ipfs.js')

afterEach(() => {
  filesToSpot.mockReset()
})

const REFUSED = '“text/plain” can’t be a version of “image/svg+xml”.'
const added = () => (
  addFiles({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })], path: ['a'] })
)

describe('addFiles', () => {
  it('gives what the Spot recorded, uploading each file first', async () => {
    filesToSpot.mockResolvedValue([{ id: 1 }])
    await expect(added()).resolves.toEqual([{ id: 1 }])
    expect(filesToSpot).toHaveBeenCalledWith({
      path: ['a'],
      files: [{ cid: 'bafyX', title: 'x', type: 'text/plain', name: 'x.txt', size: 1 }],
      alternative: false,
      onto: false,
    })
  })

  it('throws what the Spot refused (FR-008)', async () => {
    filesToSpot.mockResolvedValue([{ error: REFUSED }])
    await expect(added()).rejects.toThrow(REFUSED)
  })

  it('throws the first refusal among what was recorded', async () => {
    filesToSpot.mockResolvedValue([{ id: 1 }, { error: REFUSED }, { error: 'Later.' }])
    await expect(added()).rejects.toThrow(REFUSED)
  })
})
