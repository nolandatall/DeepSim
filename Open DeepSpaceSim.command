#!/bin/zsh
cd -- "${0:A:h}"
sim_node="$(command -v node)"
if [[ -z "$sim_node" ]]; then
  sim_node="/Users/noland/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [[ ! -x "$sim_node" ]]; then
  print 'Node.js is needed to run DeepSim locally. Install Node.js from https://nodejs.org, then open this launcher again.'
  read -r '?Press Return to close.'
  exit 1
fi
print 'DeepSim is running. Keep this window open while you play. Press Control-C to stop.'
SIM_OPEN_BROWSER=1 "$sim_node" server.mjs "$@"
