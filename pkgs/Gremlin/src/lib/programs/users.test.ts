import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { v7 as uuidV7 } from 'uuid'
import { getAddress } from 'viem'
import { process } from '#lib/programs/users.js'
import { mergeDevice, usersRoot } from '#lib/server/janusgraph.js'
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

/** The uuids of `address`’s Devices. */
const devicesOf = async (address: string) => (
  await source.V().has('User', 'address', address).out('USES').values('uuid').toList() as Array<string>
)
const entry = (address: string, device?: string) => (
  device ? `?author=${address}&device=${device}` : `?author=${address}`
)

describe('the users list (017 US1)', () => {
  it('names each User’s every Device as the site’s query for it, in order of address, then device', async () => {
    const seeded = [newAddress(), newAddress(), newAddress()]
    for(const address of seeded) await seedUser(source, { address })
    const extra = uuidV7()
    await mergeDevice({ source, address: seeded[0], device: extra, now: new Date().toISOString() })
    const expected = (
      await Promise.all(seeded.toSorted().map(async (address) => (
        (await devicesOf(address)).toSorted().map((device) => entry(address, device))
      )))
    ).flat()
    expect(expected).toHaveLength(4)
    expect(expected).toContain(entry(seeded[0], extra))
    const listed = await names()
    expect(listed.filter((name) => seeded.some((address) => name.includes(address)))).toEqual(expected)
    expect(listed).toEqual(listed.toSorted())
  })

  it('names a User known only from a Device, with no tree here (US1-4)', async () => {
    const address = newAddress()
    const device = uuidV7()
    await mergeDevice({ source, address, device, now: new Date().toISOString() })
    expect(await names()).toContain(entry(address, device))
  })

  it('names a User with no Device by their address alone', async () => {
    const address = newAddress()
    await source.mergeV(usersRoot()).as('users').addV('User').property('address', address).addE('INCLUDES').from_('users').toList()
    expect(await names()).toContain(entry(address))
  })

  it('names each Device once, & a User with Devices only through them', async () => {
    const address = newAddress()
    await seedUser(source, { address })
    const device = uuidV7()
    await mergeDevice({ source, address, device, now: new Date().toISOString() })
    await mergeDevice({ source, address, device, now: new Date().toISOString() })
    const listed = await names()
    expect(listed.filter((name) => name === entry(address, device))).toHaveLength(1)
    expect(listed).not.toContain(entry(address))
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

  describe('through a listed name', () => {
    let device: string
    beforeEach(async () => {
      ;[device] = await devicesOf(b)
    })

    it.each([
      ['lowercase', (b: string) => b],
      ['checksummed', (b: string) => getAddress(b)],
    ])('walks a %s address & its device into that device’s tree', async (_, form) => {
      expect(await walk([entry(form(b), device.toUpperCase()), 'docs'])).toEqual({ walk: { owner: b, device, path: ['docs'] } })
      expect(await walk([`?device=${device}&author=${form(b)}`])).toEqual({ walk: { owner: b, device, path: [] } })
    })

    it('walks an address alone into every device’s tree', async () => {
      expect(await walk([entry(b), 'docs'])).toEqual({ walk: { owner: b, path: ['docs'] } })
    })

    it('refuses a device that isn’t the user’s', async () => {
      const other = uuidV7()
      await expect(walk([entry(b, other)])).rejects.toMatchObject({
        status: 404, body: { message: `No device ${other} of ${getAddress(b)} is known.` },
      })
    })

    it.each([
      ['a device that isn’t a uuid', (b: string) => `?author=${b}&device=1234`, '“1234” isn’t a valid device.'],
      ['no author', () => '?device=0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', '“?device=0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b” names no author.'],
      ['an author that isn’t an address', () => '?author=0x1234', '“0x1234” isn’t a valid address.'],
    ])('refuses %s', async (_, form, message) => {
      await expect(walk([form(b)])).rejects.toMatchObject({ status: 400, body: { message } })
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
    expect((await names()).some((name) => name.includes(stray))).toBe(false)
    await expect(walk([stray])).rejects.toMatchObject({
      status: 404, body: { message: `No user ${getAddress(stray)} is known.` },
    })
  })
})
