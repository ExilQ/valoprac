import sys
from PIL import Image
def lum(f):
  im=Image.open(f).convert('RGB');px=im.load();w,h=im.size;s=n=0
  for y in range(0,h,2):
    for x in range(0,w,2):
      r,g,b=px[x,y]
      if r>200 and g<60 and b>200: continue
      s+=.2126*r+.7152*g+.0722*b;n+=1
  return s/max(n,1)
