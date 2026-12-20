import { CID } from 'multiformats'
import { settings } from '#lib/settings.svelte.js'

export function toHTTP({ url, cid, pattern = settings.ipfsURLPattern }: {
  url?: string | null; cid?: string | CID | null; pattern?: string;
}) {
  if((!url && !cid) || (url && cid)) {
    throw new Error('Must provide either `url` xor `cid`.')
  }
  let path: Array<string> = []
  if(url != null) {
    [,cid, ...path] = Array.from(
      /^(?:ipfs:\/\/)?([^/]+)(\/.*)?$/.exec(url) ?? []
    )
  } else if(cid != null) {
    if(cid instanceof CID) {
      cid = cid.toString()
    }
    [cid, ...path] = cid.split('/')
  }
  if(cid == null) {
    throw new Error('Could not determine `cid`.')
  }
  return (
    pattern
    .replace('{cid}', cid)
    .replace('{path}', `/${path.join('/')}`)
  )
}
