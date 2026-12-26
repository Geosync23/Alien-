# bash test/t_met.sh <name> "<query>" 5,60 [columns] [size]   pictures of test/t_meteor.js joined into shots/<name>.png
PAGE=test/t_meteor.js bash "$(dirname "$0")/c_cloud.sh" "$1" "$2" "$3" "${4:-2}" "${5:-640x400}"
