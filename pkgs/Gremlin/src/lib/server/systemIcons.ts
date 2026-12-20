import { CID } from 'multiformats/cid'
import * as raw from 'multiformats/codecs/raw'
import { sha256 } from 'multiformats/hashes/sha2'
import { HOME, USERS } from '#lib/names.js'
import { getIPFS } from '#lib/server/ipfs.js'

/** The pictures the site comes with, by their names in `/Mïmis/icons/`. */
const files = {
  [HOME]: () => import('#assets/well.svg?raw'),
  [USERS]: () => import('#assets/users.svg?raw'),
}

export const ICON_TYPE = 'image/svg+xml'

let read: Promise<Array<{ name: string, bytes: Uint8Array, cid: CID }>> | undefined
export const shippedIcons = () => (
  read ??= Promise.all(Object.entries(files).map(async ([name, load]) => {
    const bytes = new TextEncoder().encode((await load()).default)
    return { name, bytes, cid: CID.createV1(raw.code, await sha256.digest(bytes)) }
  }))
)

const putRaw = (bytes: Uint8Array) => (
  getIPFS().block.put(bytes, { format: 'raw', mhtype: 'sha2-256', pin: true, timeout: 5_000 })
)

let stored: Promise<unknown> | undefined
/**
 * Puts the site’s pictures in IPFS, once a process. Without them the
 * entries show as folders, so a failure is logged rather than thrown.
 */
export const storeIcons = (put: (bytes: Uint8Array) => Promise<unknown> = putRaw) => (
  stored ??= (
    shippedIcons()
    .then((icons) => Promise.all(icons.map(({ bytes }) => put(bytes))))
    .catch((err) => {
      stored = undefined
      console.error({ 'Storing icons': err })
    })
  )
)
