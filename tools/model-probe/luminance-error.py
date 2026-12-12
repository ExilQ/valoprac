import sys,itertools
from PIL import Image
def L(px):r,g,b=px;return .2126*r+.7152*g+.0722*b
def err(a,b):
  A=Image.open(a).convert('RGB').load();Bm=Image.open(b).convert('RGB');w,h=Bm.size;Bp=Bm.load();s=n=0;sb=0
  for y in range(0,h,2):
    for x in range(0,w,2):
      p=A[x,y];q=Bp[x,y]
      ma=p[0]>200 and p[1]<60 and p[2]>200;mb=q[0]>200 and q[1]<60 and q[2]>200
      if ma or mb: continue
      d=L(q)-L(p);s+=abs(d);sb+=d;n+=1
  return s/n,sb/n
