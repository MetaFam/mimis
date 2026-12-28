import gremlin from 'gremlin'
import * as v from 'valibot'
import { command } from '$app/server'
import { error } from '@sveltejs/kit'
import { rethrow } from '#lib/server/errors.js'
import {
  g, writeLayer,
} from '#lib/server/janusgraph.js'
import { crossing } from '#lib/server/listing.js'
import { upsertSpot } from './upsertSpot.remote'
import { listing } from './listing.remote'

const { statics: __ } = gremlin.process

const SearchSchema = v.object({
  path: v.array(v.string()),
  maxMountDepth: v.optional(v.number(), 10),
  create: v.optional(v.boolean(), false),
})

export const spotId = command(
  SearchSchema,
  async ({
    path = [],
    maxMountDepth: maxDepth = 10,
    create = false,
  }) => {
    try {
      path = path.filter(Boolean)

      let traversal = await writeLayer()

      for (const element of path) {
        traversal = (
          traversal
          .until(
            __.not(__.outE('MOUNT'))
            .or().loops().is(maxDepth)
          )
          .repeat(
            __.outE('MOUNT')
            .order()
            .by('order')
            .inV()
          )
          .outE('CONTAINS').has('path', element).inV()
        )
      }

      let { value: id = null } = await traversal.id().next()
      // Without an id, what’s added would go to the root instead.
      if(id == null && path.length > 1 && await crossing({ source: g(), from: await writeLayer(), path, maxDepth })) {
        throw error(409, `/${path.join('/')}/ is in someone’s published tree, so it can’t be changed here.`)
      }
      if(id == null && create) {
        id = await upsertSpot({ subdirectory: path })
      }
      void listing({ path }).refresh()
      return id
    } catch(err) {
      rethrow('Spot ID', err)
    }
  }
)
