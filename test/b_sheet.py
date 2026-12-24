import sys
from PIL import Image
n=sys.argv[2:];im=[Image.open(f'/home/user/invasion/shots/{k}') for k in n];r=(len(n)+1)//2
o=Image.new('RGB',(1920,540*r));[o.paste(m,((i%2)*960,(i//2)*540)) for i,m in enumerate(im)];o.save(sys.argv[1])
