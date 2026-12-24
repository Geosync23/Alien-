# b_t.sh name times query
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; node tools/shot.mjs test/b_styles.js shots/$1 --timeout 280 --at $2 --q "$3" 2>&1 | grep -v "ctor\|^shot" | cut -c1-${4:-600}
