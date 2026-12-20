import { error, isHttpError } from '@sveltejs/kit'
import { toHTTP } from '#lib/gateway.js'
import { SYSTEM } from '#lib/names.js'
import { kuboBlocks } from '#lib/server/blocks.js'
import { g } from '#lib/server/janusgraph.js'
import { isInstalled, locate, pictureOf, run } from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import { Settings } from '#lib/settings.svelte.js'
import type { RequestHandler } from './$types'

const NONE = 'No picture.'

/**
 * The picture of whoever `path` leads to, in the system’s folder or
 * after a script’s name: their published root’s, if it’s an image.
 */
export const GET: RequestHandler = async ({ params, cookies }) => {
  const path = params.path.split('/').filter(Boolean)
  const system = path[0]?.normalize('NFC') === SYSTEM
  if(!system && !isInstalled(path[0])) error(400, `“/${params.path}” is neither in the system’s folder nor a script’s.`)
  const source = g()
  const asked = system ? locate({ source, path }) : run({ source, script: path[0], at: [path[0]], rest: path.slice(1) })
  const found = await asked.catch((err) => {
    if(isHttpError(err) && err.status < 500) error(404, NONE)
    throw err
  })
  if(!('walk' in found)) error(404, NONE)
  const picture = pictureOf(await publishedAt({ source, blocks: kuboBlocks(), author: found.walk.owner, path: [] }))
  if(!picture) error(404, NONE)
  const pattern = cookies.get(Settings.keys.ipfsURLPattern) || undefined
  // Redirected rather than streamed, so a user’s SVG never runs on this site’s origin.
  return new Response(null, {
    status: 302,
    headers: { location: toHTTP({ cid: picture.cid, pattern }), 'cache-control': 'no-cache' },
  })
}
