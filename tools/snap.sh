#!/bin/bash
# tools/snap.sh DEST [dirs taken from HEAD instead of the working tree]: stable copy for testing while others edit
D=$1; shift; mkdir -p "$D"; cp -r /home/user/invasion/{src,tools,test,package.json} "$D"/; ln -sfn /home/user/invasion/node_modules "$D"/node_modules; for d in "$@"; do rm -r "$D/$d"; (cd /home/user/invasion && git archive HEAD "$d") | tar x -C "$D"; done
