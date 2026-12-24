#!/bin/bash
# tools/bots.sh "map bot difficulty [seed]" ... : plays whole defense games side by side in a snapshot and prints the results (about 90 s; at most 3 at once)
R=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd); D=$(mktemp -d); "$R"/tools/snap.sh "$D" 2>/dev/null; cd "$D"; i=0; for j in "$@"; do set -- $j; i=$((i+1)); (SKY_MAP=$1 timeout 112 node test/defense_bot.mjs $2 $3 ${4:-7} 16 .4 > out$i.txt 2>&1) & done; wait; for f in out*.txt; do (grep RESULT $f || (tail -1 $f; echo "   (cut off or failed: $(grep -m1 Error $f))")) | cut -c1-430; done; rm -r "$D"
