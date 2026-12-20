#!/bin/sh
# Mïmis peers gossip over Kubo’s pubsub (gossipsub), which is off by default.
set -e
ipfs config --json Pubsub.Enabled true
