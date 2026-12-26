# sh test/c_cloud.sh <name> "<query>" 1,4,10 [columns] [size]   pictures of ${PAGE:-test/c_cloud.js} joined into shots/<name>.png
cd "$(dirname "$0")/.."; timeout 118 node tools/shot.mjs ${PAGE:-test/c_cloud.js} shots/$1 --q "map=classic&test&$2" --at $3 --size ${5:-600x560} 2>&1 | grep -v "^\[log\]\|^shot\|WebGL: INVALID\|GL_INVALID" | head -12; F=""; for t in $(echo $3 | tr , ' '); do F="$F shots/$1-$t.png"; done
python3 -c "
import sys; from PIL import Image
o,c,*f=sys.argv[1:]; c=int(c); im=[Image.open(x).convert('RGB') for x in f]; w,h=im[0].size; r=(len(im)+c-1)//c; S=Image.new('RGB',(w*c,h*r))
for i,x in enumerate(im): S.paste(x,(i%c*w,i//c*h))
S.save(o)" shots/$1.png ${4:-3} $F; rm $F
