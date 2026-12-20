#!/bin/sh
# Lets Mïmis call Kubo’s RPC from the browser. This runs at every start, so
# it sets the whole list: origins added by hand are replaced.
set -e
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin \
  '["http://localhost:5173", "https://mimis.gaian.church"]'
