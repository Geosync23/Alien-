# bash test/t_tor.sh <name> "<query>" 5,60 [columns] [size]   pictures of test/t_tornado.js joined into shots/<name>.png
PAGE=test/t_tornado.js bash "$(dirname "$0")/c_cloud.sh" "$1" "$2" "$3" "${4:-2}" "${5:-640x420}"
