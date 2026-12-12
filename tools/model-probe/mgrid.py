import sys
from PIL import Image
out=sys.argv[1];fs=sys.argv[2:];ims=[Image.open(f) for f in fs];w,h=ims[0].size
W=Image.new('RGB',(w*2,h*((len(ims)+1)//2)));[W.paste(im,(i%2*w,i//2*h)) for i,im in enumerate(ims)];W.save(out)
