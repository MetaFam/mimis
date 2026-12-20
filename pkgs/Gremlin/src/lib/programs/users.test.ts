import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { v7 as uuidV7 } from 'uuid'
import { getAddress } from 'viem'
import { process } from '#lib/programs/users.js'
import { mergeDevice } from '#lib/server/janusgraph.js'
import { seedUser, testAccount, transaction } from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>

const newAddress = () => testAccount().address.toLowerCase()
const names = async () => {
  const answer = await process([], { source }) as { list: Array<{ name: string }> }
  return answer.list.map(({ name }) => name)
}

beforeEach(() => {
  ;({ source, rollback } = transaction())
})

afterEach(async () => {
  await rollback()
})

describe('the users list (017 US1)', () => {
  it('names every User, checksummed, in order of their lowercase addresses', async () => {
    const seeded = [newAddress(), newAddress(), newAddress()]
    for(const address of seeded) await seedUser(source, { address })
    const listed = await names()
    expect(listed.filter((name) => seeded.includes(name.toLowerCase())))
    .toEqual(seeded.toSorted().map((address) => getAddress(address)))
    expect(listed.map((name) => name.toLowerCase())).toEqual(listed.map((name) => name.toLowerCase()).toSorted())
    expect(listed.every((name) => name === getAddress(name))).toBe(true)
  })

  it('names a User known only from a Device, with no tree here (US1-4)', async () => {
    const address = newAddress()
    await mergeDevice({ source, address, device: uuidV7(), now: new Date().toISOString() })
    expect(await names()).toContain(getAddress(address))
  })

  it('names each User once', async () => {
    const address = newAddress()
    await seedUser(source, { address })
    await mergeDevice({ source, address, device: uuidV7(), now: new Date().toISOString() })
    const listed = await names()
    expect(listed.filter((name) => name === getAddress(address))).toHaveLength(1)
    expect(new Set(listed).size).toBe(listed.length)
  })
})

describe('walking to a user (017 US2)', () => {
  let b: string
  const walk = (path: Array<string>) => process(path, { source })
  /** `address` checksummed, with the case of its first letter flipped. */
  const misspelt = (address: string) => {
    const sum = getAddress(address)
    const at = sum.slice(2).search(/[a-fA-F]/) + 2
    const flipped = sum[at] === sum[at].toLowerCase() ? sum[at].toUpperCase() : sum[at].toLowerCase()
    return sum.slice(0, at) + flipped + sum.slice(at + 1)
  }

  beforeEach(async () => {
    b = newAddress()
    await seedUser(source, { address: b })
  })

  it.each([
    ['lowercase', (b: string) => b],
    ['checksummed', (b: string) => getAddress(b)],
    ['uppercase', (b: string) => b.slice(0, 2) + b.slice(2).toUpperCase()],
  ])('walks a %s address into their tree', async (_, form) => {
    expect(await walk([form(b), 'docs'])).toEqual({ walk: { owner: b, path: ['docs'] } })
    expect(await walk([form(b)])).toEqual({ walk: { owner: b, path: [] } })
  })

  it.each([
    ['a mixed case that isn’t the checksum', misspelt],
    ['a short address', () => '0x1234'],
    ['no `0x`', (b: string) => b.slice(2)],
    ['a digit too many', (b: string) => `${b}0`],
  ])('refuses %s', async (_, form) => {
    const segment = form(b)
    await expect(walk([segment, 'docs'])).rejects.toMatchObject({
      status: 400, body: { message: `“${segment}” isn’t a valid address.` },
    })
  })

  it('refuses an address no one has', async () => {
    const nobody = newAddress()
    await expect(walk([nobody])).rejects.toMatchObject({
      status: 404, body: { message: `No user ${getAddress(nobody)} is known.` },
    })
  })

  it('refuses a `User` the list wouldn’t name', async () => {
    const stray = newAddress()
    await source.addV('User').property('address', stray).toList()
    expect(await names()).not.toContain(getAddress(stray))
    await expect(walk([stray])).rejects.toMatchObject({
      status: 404, body: { message: `No user ${getAddress(stray)} is known.` },
    })
  })
})
