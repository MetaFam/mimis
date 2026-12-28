import { resolve } from '$app/paths'
import { hrefOf, type Reference } from '#lib/links.js'
import { SPOTS, queryOf, type View } from '#lib/views.js'

/** Where `view` of `path` is shown, in `published`’s tree if there is one. */
export const addressOf = (
  path: Array<string>, view: View = SPOTS, published?: Reference | null,
) => (
  `${resolve(hrefOf(path))}${queryOf(view, published ?? undefined)}`
)
