#!/bin/zsh
cd -- "${0:A:h}"
sim_node="$(command -v node)"
if [[ -z "$sim_node" ]]; then
  sim_node="/Users/noland/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [[ ! -x "$sim_node" ]]; then
  print 'Node.js is needed for local development. Use the hosted DeepSpaceSim link, or install Node.js from https://nodejs.org.'
  read -r '?Press Return to close.'
  exit 1
fi
print 'DeepSpaceSim is running. Keep this window open while you play. Press Control-C to stop.'
SIM_OPEN_BROWSER=1 "$sim_node" server.mjs
