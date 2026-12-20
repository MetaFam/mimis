# Mïmis

Mïmis is an ambitious project to replace the client/server-based mechanism for distributing content that is HTTP with a P2P oriented solution that maintains a massive shared graph.

## Architecture

Initially, Mïmis is focused on making available public resource, and relies on a couple existing projects to manage its state.

### Data Storage

#### IPFS

The Interplanetary File System is a content-addresses distributed hash table for peer-to-peer file sharing. It is used to store both the data in Mïmis & the update information for synchronizing participants' graphs.

##### Kubo

[Kubo](https://docs.ipfs.tech/how-to/command-line-quick-start/) is [Protocol Labs](https://www.protocol.ai)’ Go-based primary implementation of IPFS. It is designed to run locally, and allow users to participate in the network.

###### Setup

To run an IPFS daemon, [download Kubo](https://dist.ipfs.tech), then run:

```bash
ipfs init # if running for the first time
ipfs daemon
```

In order for Mïmis to access Kubo via the browser, the API endpoint needs to send a CORS `Access-Control-Allow-Origin` HTTP header. The configuration allows this & to add it using [the `jq` command](https://jqlang.org), do:

```bash
  KEY=API.HTTPHeaders.Access-Control-Allow-Origin
  CURRENT=$(ipfs config $KEY)
  VAL=$(jq -c '. + ["http://localhost:5173", "https://mimis.dhappy.org"]' <<< ${CURRENT:-[]})
  echo "Setting to '$VAL'"
  ipfs config --json $KEY "$VAL"
```

Then restart the IPFS daemon.

The Kubo in `docker-compose.yaml` does this itself, for the origins in [`config/kubo/002-cors.sh`](config/kubo/002-cors.sh). After changing them, run `docker compose restart kubo`.

Additionally, Kubo allows defining [authorzation parameters](https://github.com/ipfs/kubo/blob/master/docs/config.md#apiauthorizations) *(both credentials and tokens)* and limiting which endpoints those authorizations can access.

###### Publishing from the publisher’s own Kubo

By default, the site’s server stores, pins, & announces each published Update on the Kubo at `PUBLIC_IPFS_API`. A server with no Kubo it can reach, such as one on Vercel, can leave that to each publisher’s own node instead. Set this in the server’s environment:

```bash
PUBLISH_KUBO=publisher # or `server`, the default
```

The server then still works out what to publish & checks the signature, but keeps the blocks in memory & hands them to the publisher’s browser. The browser:

1. stores every block on the publisher’s Kubo before asking their wallet to sign,
2. stores the signed Update there before the server commits it, so no Update is recorded that nothing holds, &
3. pins & announces the Update from there once it’s committed.

If the node can’t be reached, the publish stops before anything is signed or committed, & says why.

For this to work:

- Each publisher runs Kubo at the API address in Mïmis’ settings: `http://localhost:5001/api/v0`, unless `PUBLIC_IPFS_API` sets another.
- Their Kubo allows the site’s origin, e.g. `https://mimis.gaian.church`, as in [Setup](#setup).
- Some browsers ask before letting a public site reach `localhost`.

The server keeps no copy of what’s published, so its other reads from IPFS, like published views, profile pictures, & the editor’s `/api/fs`, still need a Kubo it reaches.

##### Storacha

[Storacha](https://storacha.network) is a CDN for provisioning IPFS resources. To use it, enable it in Mïmis' settings & provide an email address that will be used for authentication.

#### Veilid

[Veilid](https://veilid.com) is a protocol for anonymous communication with a plan in its roadmap for a [DHT](https://veilid.gitlab.io/developer-book/concepts/dht.html). Once that exists, the plan is to also use it for anonymous storage of file information.

### Structural Storage

#### TinkerPop

Data is stored in a [TinkerPop](https://tinkerpop.apache.org)-compatible database which is queried using Gremlin.

IPFS deals specifically with directed **acyclic** graphs. Preventing cycles in the complex mass of interconnected paths that is Mïmis is essentially impossible, and so the acyclic data structures from IPFS are used to create more complex potentially cyclic ones in the database.

##### Debugging

To run Janus Graph for local development, do:

```bash
docker compose up
```

To run with [Caddy](https://caddyserver.com) terminating SSL, as is needed for a secure web socket, run:

```bash
docker compose -f docker-compose.yaml -f docker-compose.production.yaml up
```

##### Schema

Once JanusGraph is up, give it the schema in [`config/janusgraph/schema.groovy`](config/janusgraph/schema.groovy): the property types, & the indexes that find a `User` by address & a folder’s entry by name without a scan.

```bash
scripts/janus-schema.sh                       # http://localhost:8182
scripts/janus-schema.sh "$PUBLIC_JANUSGRAPH_URL"
JANUS_USER=mimis JANUS_PASSWORD=… scripts/janus-schema.sh https://janus.example.org
```

It needs `curl` & `jq`, & is safe to run again: it makes only what’s missing, & reindexes what existed before an index did, which runs in the server & is waited on. Run it on a fresh graph before the app writes anything, as the types the app writes first are otherwise guessed.

Once, JanusGraph is running, you can connect a Gremlin console using:

```bash
docker exec -e GREMLIN_REMOTE_HOSTS=janusgraph -it authed-janusgraph bin/gremlin.sh
```

Within the Gremlin console, you connect to the running JanusGraph instance using:

```gremlin
g = traversal().withRemote('conf/remote-graph.properties')
```

As with most containers, if you just want to poke around the file system:

```bash
docker exec -it authed-janusgraph /bin/bash
```

## Mïmis links

A Mïmis link names a path in what an author has published from one of their devices: `mïmis://<address>@<device>/path/`, where `<address>` is the author’s Ethereum address & `<device>` the UUID of the device that published it. `mimis://` & `web+mimis://` are the same link, for places that won’t take the `ï`.

On the site, the same link is `https://<site>/path/?author=<address>&device=<device>`. It shows the path as of that device’s latest published Update, read-only, & needs no sign-in: everything published is public & signed.

A link with no device, `mïmis://<address>/path/` or `?author=<address>` alone, or one naming a device the author doesn’t have, lists everything the author has published at that path, from every device. Folders appear once; each file is listed with the device it came from, & opens that device’s view of it.

To have the browser open Mïmis links on this site, choose “Open Mïmis links here” in Settings. A link pasted into the search field opens too.

## Use Cases

The data is Mïmis is custom structured to support a variety of different applications.

### Collaborative File System

One of the most fundamental is as a collaborative file system called Argüs allowing users to:

* maintain individual hierarchical collections of information
* create links to incorporate parts of others' collections into their own
* suggest updates to others' resources
* represent resources which served as [sources](https://www.w3.org/TR/2013/NOTE-prov-primer-20130430/) for a work

#### Graph Structure

The most basic idiom in Argus is a directory tree. Nodes in the tree represent conceptual points in the space of all ideas. *(In the system, these nodes are “nöopoints” where the sum of all concepts is Vernadsky's “nöosphere”, though they are refered to, for simplicity sake, as “Spots”.)* The edges between nodes contains the path elements which are associated with folders in a traditional file system.

![basic graph structure](docs/basic%20graph.svg)

Unlike a regular file system where the bulk of the identifying description is in the name of the file, in Argus a Spot may have files of different types associated with it, but the file has no name so to speak. All the identifying information is in the path, & this allows multiple paths to resolve to the same resource without duplicating information. Eventually, ideally, all reasonable paths would resolve correctly.

Path trees, when published, are signed with an Ethereum keypair, and, within the larger system which is Mïmis, they are stored off a `Root` node by `ACCOUNT` edges with a `signer` values. Whenever a new path element or nöopoint is added, it contains the following identifiers:

* the creation timestamp
* the update timestamp
* multihashes of the path name relative to the local root
* the address of the author

Path trees, then, are anchored according to those characteristics. Each specifies a root that already exists in the tree.

##### Tree Aggregation

In addition to the nöopoints, the path trees also contain mount nodes which connect a path to an existing subtree elsewhere, be it in their own tree or someone else's. The mounts are "union mounts" where several subtrees can be mounted at the same place, and their contents add to each other.

##### Consensus View

One crucial view of the data is formed by analyzing the graphs as a whole filtered using an Sybil guard like [Human Passport](https://passport.human.tech). In this larger graph which resource is appropriate for a given path is determined by examining how many verified accounts link to it.

##### Versioning

As files are added in locations where there is already an entry, an edge is added from that entry to the previous one, so that the current entry is the one without such a link, but all previous versions can still be accessed.
