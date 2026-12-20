// Mïmis’ JanusGraph schema, applied by `scripts/janus-schema.sh`.
//
// Without it JanusGraph guesses each type the first time a value turns
// up (`schema.default=default`), & every global lookup, such as
// `V().has('User', 'address', …)`, scans the whole graph. This declares
// the types up front & adds the indexes the server’s traversals can use.
//
// The script is run through the Gremlin Server, where `graph` is bound,
// in one of three modes, chosen by the `mode` binding:
//
// * `define`: makes whatever’s missing. A type that exists is left
//   alone, as JanusGraph can’t change one, & a mismatch is reported.
// * `register`: asks again for each `INSTALLED` index to be registered.
//   JanusGraph asks once, when an index is made, & gives up for good if
//   a transaction that was open then doesn’t close within a while.
// * `enable`: moves each index along toward `ENABLED`. An index over keys
//   that already held data starts `INSTALLED`, & once `REGISTERED` needs a
//   reindex, which runs in the server, in the background. It never waits,
//   as the server cuts off long scripts. Call it until all are enabled.
//
// It answers with lines of text: `ok …`, `made …`, `warn …`, `index <name>
// <STATUS>`.

import org.janusgraph.core.Cardinality
import org.janusgraph.core.Multiplicity
import org.janusgraph.core.schema.ConsistencyModifier
import org.janusgraph.core.schema.SchemaAction
import org.janusgraph.core.schema.SchemaStatus
import org.apache.tinkerpop.gremlin.structure.Direction
import org.apache.tinkerpop.gremlin.structure.Edge
import org.apache.tinkerpop.gremlin.structure.Vertex

// ─── The schema ────────────────────────────────────────────────────────

def vertexLabels = [
  'Users',    // the root that INCLUDES each User
  'User',     // an Ethereum address
  'Device',   // one of a User’s publishers
  'Updates',  // a Device’s log of published Updates
  'Update',   // a published or received Update
  'Spot',     // a place in a tree
  'Content',  // what a Spot holds
  'Blob',     // a version of a Content, by CID
  'Peer',     // this deployment’s presence on the gossip channel
]

// All `MULTI`: the code merges where it has to, & a tighter multiplicity
// makes JanusGraph lock & check on every write.
def edgeLabels = [
  'INCLUDES',       // Users → User
  'USES',           // User → Device
  'COMMITS',        // Device → Updates
  'SPANS',          // Updates → Update
  'WRITES',         // User → root Spot
  'CONTAINS',       // Spot → Spot, by `path`
  'MOUNT',          // Spot → Spot, a union mount or a link by `path`
  'AS',             // Spot → Content
  'IS',             // Content → Blob
  'PREVIOUS',       // Blob → the Blob it replaces
  'REMOVED',        // a published entry since taken out
  'REPRESENTATION', // Spot → Blob, an image of it, by `type`
]

// `order` & `sequence` are `Integer` as the automatic schema already made
// them so in existing graphs. `size` is `Long` so a file past 2 GiB fits.
def propertyKeys = [
  uuid: String,
  createdAt: String,  // ISO 8601
  address: String,    // a User’s, lowercase
  author: String,     // on INCLUDES
  cid: String,
  size: Long,
  type: String,       // a MIME type
  path: String,       // a name, on CONTAINS & MOUNT
  order: Integer,
  after: String,      // the uuid of the AS before this one
  published: String,  // the fingerprint of the Update that published it
  staged: Boolean,
  kind: String,       // REMOVED: the label of the removed edge
  entry: String,      // REMOVED: its key (JanusGraph reserves `key`)
  base: String,       // a rename’s former name
  parent: String,     // a rename’s former holder’s uuid
  head: String,       // an Update’s MST root CID
  sequence: Integer,  // an Update’s place in its Device’s log
  digest: String,     // a received Update’s hash
  root: String,       // `Users` on the one Users root, so it can be found
  source: String,     // how an Update arrived: publish, record, or gossip
  announcedAt: String,  // when this deployment announced its Update
  announcedTo: Integer, // topic peers at that moment
  local: Boolean,     // a Device that has published through this deployment
  blockedAt: String,  // a User the operator blocks
  passportPassing: Boolean,   // a User’s last Human Passport result
  passportScore: String,
  passportCheckedAt: String,
  passportExpiresAt: String,
  peerId: String,     // a Peer’s Kubo identity
  seenAt: String,     // a Peer’s last heartbeat
  peers: Integer,     // topic peers at that heartbeat
  indexRoot: String,  // the CID of a Peer’s catch-up index
]

// Global indexes, which find a vertex from nothing: the `Users` root,
// which `mergeDevice` merges on every sign-in & publish, & a User by
// `address`, which signing in, publishing, & every published view start
// from. JanusGraph can’t index a label alone, hence the root’s `root`.
// `unique` locks, so two first sign-ins can’t make two roots.
def compositeIndexes = [
  [name: 'usersRoot', element: Vertex, keys: ['root'], label: 'Users', unique: true],
  [name: 'userByAddress', element: Vertex, keys: ['address'], label: 'User'],
  [name: 'updateByCid', element: Vertex, keys: ['cid'], label: 'Update'],
  [name: 'updateBySource', element: Vertex, keys: ['source'], label: 'Update'],
  [name: 'deviceByLocal', element: Vertex, keys: ['local'], label: 'Device'],
  [name: 'peerById', element: Vertex, keys: ['peerId'], label: 'Peer', unique: true],
]

// Vertex-centric indexes, which sort a vertex’s edges so that filtering
// them by a property reads only the matches. They matter for a directory
// with many entries, where every path segment is `outE('CONTAINS',
// 'MOUNT').has('path', name)`.
def edgeIndexes = [
  [name: 'containsByPath', label: 'CONTAINS', direction: Direction.OUT, keys: ['path']],
  [name: 'mountByPath', label: 'MOUNT', direction: Direction.OUT, keys: ['path']],
  [name: 'asByAfter', label: 'AS', direction: Direction.OUT, keys: ['after']],
  [name: 'removedByKindEntry', label: 'REMOVED', direction: Direction.BOTH, keys: ['kind', 'entry']],
  [name: 'representationByType', label: 'REPRESENTATION', direction: Direction.OUT, keys: ['type']],
]

// ─── Applying it ───────────────────────────────────────────────────────

def report = []
def mode = binding.hasVariable('mode') ? mode : 'define'

// An open transaction in this thread would hold the index back.
graph.tx().rollback()

// A root made before it had a `root` gets one, or the app, which matches
// on it, would make a second. This scans, but only until it’s keyed.
def keyUsersRoot = {
  def g = graph.traversal()
  if(g.V().has('Users', 'root', 'Users').hasNext()) {
    report << "ok Users root"
  } else {
    def roots = g.V().hasLabel('Users').order().by(
      __.coalesce(__.values('createdAt'), __.constant(''))
    ).toList()
    if(roots) {
      g.V(roots[0]).property('root', 'Users').iterate()
      report << "made Users root key on ${roots[0].id()}"
      if(roots.size() > 1) {
        report << "warn ${roots.size()} Users vertices; keyed the oldest, ${roots[0].id()}"
      }
    } else {
      report << "ok no Users root yet"
    }
  }
  graph.tx().commit()
}

def define = {
  def mgmt = graph.openManagement()
  try {
    vertexLabels.each { name ->
      if(mgmt.containsVertexLabel(name)) {
        report << "ok vertex label ${name}"
      } else {
        mgmt.makeVertexLabel(name).make()
        report << "made vertex label ${name}"
      }
    }
    edgeLabels.each { name ->
      if(mgmt.containsEdgeLabel(name)) {
        def multiplicity = mgmt.getEdgeLabel(name).multiplicity()
        report << (
          multiplicity == Multiplicity.MULTI
          ? "ok edge label ${name}"
          : "warn edge label ${name} is ${multiplicity}, not MULTI"
        )
      } else {
        mgmt.makeEdgeLabel(name).multiplicity(Multiplicity.MULTI).make()
        report << "made edge label ${name}"
      }
    }
    propertyKeys.each { name, type ->
      if(mgmt.containsPropertyKey(name)) {
        def key = mgmt.getPropertyKey(name)
        def problems = []
        if(key.dataType() != type) {
          problems << "a ${key.dataType().simpleName}, not a ${type.simpleName}"
        }
        if(key.cardinality() != Cardinality.SINGLE) {
          problems << "${key.cardinality()}, not SINGLE"
        }
        report << (
          problems
          ? "warn property ${name} is ${problems.join(' & ')}"
          : "ok property ${name}"
        )
      } else {
        mgmt.makePropertyKey(name).dataType(type).cardinality(Cardinality.SINGLE).make()
        report << "made property ${name}"
      }
    }
    compositeIndexes.each { spec ->
      if(mgmt.containsGraphIndex(spec.name)) {
        report << "ok index ${spec.name}"
      } else {
        def builder = mgmt.buildIndex(spec.name, spec.element)
        spec.keys.each { builder.addKey(mgmt.getPropertyKey(it)) }
        if(spec.label) builder.indexOnly(mgmt.getVertexLabel(spec.label))
        if(spec.unique) builder.unique()
        def index = builder.buildCompositeIndex()
        if(spec.unique) mgmt.setConsistency(index, ConsistencyModifier.LOCK)
        report << "made index ${spec.name}"
      }
    }
    edgeIndexes.each { spec ->
      def label = mgmt.getEdgeLabel(spec.label)
      if(mgmt.containsRelationIndex(label, spec.name)) {
        report << "ok index ${spec.name}"
      } else {
        def keys = spec.keys.collect { mgmt.getPropertyKey(it) } as org.janusgraph.core.PropertyKey[]
        mgmt.buildEdgeIndex(label, spec.name, spec.direction, keys)
        report << "made index ${spec.name}"
      }
    }
    mgmt.commit()
  } catch(err) {
    mgmt.rollback()
    throw err
  }
  keyUsersRoot()
}

// Instances that died without closing stay registered, & an index waits
// for every registered instance to acknowledge it. BerkeleyDB only ever
// has one live instance, this one, so any other is stale.
def dropStaleInstances = {
  def mgmt = graph.openManagement()
  def backend = graph.configuration.getConfiguration().get(
    org.janusgraph.graphdb.configuration.GraphDatabaseConfiguration.STORAGE_BACKEND
  )
  if(backend == 'berkeleyje') {
    mgmt.getOpenInstances().findAll { !it.endsWith('(current)') }.each {
      mgmt.forceCloseInstance(it)
      report << "closed stale instance ${it}"
    }
  }
  mgmt.commit()
}

def statusOf = { mgmt, spec ->
  if(spec.containsKey('element')) {
    def index = mgmt.getGraphIndex(spec.name)
    def statuses = index.fieldKeys.collect { index.getIndexStatus(it) }.unique()
    return statuses.size() == 1 ? statuses[0] : statuses.min()
  }
  mgmt.getRelationIndex(mgmt.getEdgeLabel(spec.label), spec.name).indexStatus
}

def indexOf = { mgmt, spec ->
  spec.containsKey('element')
  ? mgmt.getGraphIndex(spec.name)
  : mgmt.getRelationIndex(mgmt.getEdgeLabel(spec.label), spec.name)
}

def register = {
  dropStaleInstances()
  def mgmt = graph.openManagement()
  try {
    (compositeIndexes + edgeIndexes).each { spec ->
      if(statusOf(mgmt, spec) == SchemaStatus.INSTALLED) {
        mgmt.updateIndex(indexOf(mgmt, spec), SchemaAction.REGISTER_INDEX)
        report << "registering index ${spec.name}"
      }
    }
    mgmt.commit()
  } catch(err) {
    mgmt.rollback()
    throw err
  }
}

def enable = {
  (compositeIndexes + edgeIndexes).each { spec ->
    def mgmt = graph.openManagement()
    try {
      def status = statusOf(mgmt, spec)
      if(status == SchemaStatus.REGISTERED) {
        // The reindex runs on in the server, & enables the index once done.
        def index = indexOf(mgmt, spec)
        def job = mgmt.getIndexJobStatus(index)
        if(job == null || job.isDone()) {
          mgmt.updateIndex(index, SchemaAction.REINDEX)
        }
        status = 'REINDEXING'
      }
      mgmt.commit()
      report << "index ${spec.name} ${status}"
    } catch(err) {
      mgmt.rollback()
      throw err
    }
  }
}

switch(mode) {
  case 'define': define(); break
  case 'register': register(); break
  case 'enable': enable(); break
  default: throw new IllegalArgumentException("Unknown mode: ${mode}")
}

report.collect { it.toString() }
