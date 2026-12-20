import gremlin from 'gremlin'
import type { Message as PubsubMessage } from 'kubo-rpc-client'
import { topic } from '#lib/gossip.js'
import { transact } from '#lib/server/devices.js'
import { blocksOn, kuboClient } from '#lib/server/kubo.js'
import { collector } from './collect.ts'

const env = (name: string) => {
  const value = process.env[name]
  if(!value) throw new Error(`\`${name}\` isn’t set.`)
  return value
}
const log = (fields: Record<string, unknown>) => console.info(JSON.stringify({ at: new Date().toISOString(), ...fields }))

const { DriverRemoteConnection, auth: { PlainTextSaslAuthenticator } } = gremlin.driver
const username = process.env.PUBLIC_JANUSGRAPH_USERNAME
const connection = new DriverRemoteConnection(
  env('PUBLIC_JANUSGRAPH_URL'),
  username ? { authenticator: new PlainTextSaslAuthenticator(username, process.env.PUBLIC_JANUSGRAPH_PASSWORD ?? '') } : {},
)
const g = gremlin.process.traversal().withRemote(connection)
const ipfs = kuboClient({
  url: env('KUBO_API'), username: process.env.KUBO_USERNAME, password: process.env.KUBO_PASSWORD,
})

// Either throws when it can’t be reached, or, for Kubo, when pubsub is
// off, & Compose restarts the service until both are up.
await ipfs.pubsub.ls()
await g.V().limit(1).toList()

const collect = collector({
  transact: (work) => transact(g, work),
  blocks: blocksOn(ipfs, { timeout: 30_000 }),
  now: () => new Date().toISOString(),
})

// Kubo signs by default, so `from` names the peer that wrote the message.
const handle = async (message: PubsubMessage) => {
  const from = message.type === 'signed' ? message.from.toString() : null
  // Collecting can wait out the 30 s block timeout, so arrival is logged first.
  log({ received: topic, from, bytes: message.data.byteLength })
  log({ from, ...await collect(message.data) })
}

await ipfs.pubsub.subscribe(topic, (message) => void handle(message), {
  onError: (err) => {
    log({ error: 'The subscription failed.', reason: (err as Error).message })
    process.exit(1)
  },
})
log({ listening: topic, peer: (await ipfs.id()).id.toString() })

const stop = async () => {
  await ipfs.pubsub.unsubscribe(topic).catch(() => {})
  await connection.close()
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
