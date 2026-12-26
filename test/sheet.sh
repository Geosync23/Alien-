#!/bin/bash
# puts shots/$2..png under each other into shots/_m.png
cd "$(dirname "$0")/../shots" && python3 - "$@" <<'P'
import sys
from PIL import Image
a=[Image.open(f'{i}.png') for i in sys.argv[1:]]
o=Image.new('RGB',(a[0].width,sum(x.height for x in a))); y=0
for x in a: o.paste(x,(0,y)); y+=x.height
o.save('_m.png')
P
