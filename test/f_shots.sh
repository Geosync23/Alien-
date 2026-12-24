# bash test/f_shots.sh name "query" times [size]  : one browser at a time
cd "$(dirname "$0")/.."; timeout 560 node tools/shot.mjs test/f_heavy.js shots/f_$1 --size ${4:-960x540} --timeout 400 --at $3 --q "$2" 2>&1 | grep -v "ms$"
