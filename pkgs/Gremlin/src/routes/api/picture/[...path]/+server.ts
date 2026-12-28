import { error, isHttpError } from '@sveltejs/kit'
import { toHTTP } from '#lib/gateway.js'
import { kuboBlocks } from '#lib/server/blocks.js'
import { g } from '#lib/server/janusgraph.js'
import { isInstalled, pictureOf, run } from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import { Settings } from '#lib/settings.svelte.js'
import { pathOf } from '#lib/typedPath.js'
import type { RequestHandler } from './$types'

const NONE = 'No picture.'

/**
 * The picture of whoever `path`, after a script’s name, leads to:
 * their published root’s, if it’s an image.
 */
export const GET: RequestHandler = async ({ params, cookies }) => {
  const path = pathOf(params.path)
  if(!isInstalled(path[0])) error(400, `“/${params.path}” isn’t a script’s.`)
  const source = g()
  const found = await run({ source, script: path[0], at: [path[0]], rest: path.slice(1) }).catch((err) => {
    if(isHttpError(err) && err.status < 500) error(404, NONE)
    throw err
  })
  if(!('walk' in found)) error(404, NONE)
  const { owner: author, device } = found.walk
  const picture = pictureOf(await publishedAt({ source, blocks: kuboBlocks(), author, device, path: [] }))
  if(!picture) error(404, NONE)
  const pattern = cookies.get(Settings.keys.ipfsURLPattern) || undefined
  // Redirected rather than streamed, so a user’s SVG never runs on this site’s origin.
  return new Response(null, {
    status: 302,
    headers: { location: toHTTP({ cid: picture.cid, pattern }), 'cache-control': 'no-cache' },
  })
}
