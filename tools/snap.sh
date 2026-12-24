#!/bin/bash
# tools/snap.sh DEST [dirs taken from HEAD instead of the working tree]: stable copy for testing while others edit
R=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd); D=$1; shift; mkdir -p "$D"; cp -r "$R"/{src,tools,test,assets,package.json} "$D"/; ln -sfn "$R"/node_modules "$D"/node_modules; for d in "$@"; do rm -r "$D/$d"; (cd "$R" && git archive HEAD "$d") | tar x -C "$D"; done
