#!/usr/bin/env python3
"""13.12 baked surface maps for VALOPRAC (original, procedural, no source images).

Writes public/models/surfaces/<family>[-<pattern>]-<size>-{base,normal,rough}.webp and
manifest.json. Each map keeps the tile layout of src/engine/rendering/ProceduralSurfaces.ts
(same bricks per tile, same stone courses, same panel and expansion joints, same pattern
grooves) so metersPerTile and the procedural fallback stay interchangeable; the baked maps
add the detail a 256 px map cannot hold: pores, aggregate, cracks, trowel marks, grain,
scratches, chips and stains. Base maps are near-white (the material tint colours them);
roughness is stored in every channel (the renderer reads green); normals use the same
tangent convention as the procedural maps (rows run along +v, no flip on upload).

Usage: python3 tools/map-textures/bake_surfaces.py [out_dir]
"""
import json,math,os,sys,hashlib
import numpy as np
from PIL import Image

OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(__file__),'../../public/models/surfaces')
GRAINS={'painted-concrete':('paint',101),'raw-concrete':('mineral',211),'plaster':('plaster',307),'stone':('stone',401),'brick':('brick',503),
 'painted-metal':('paint',601),'brushed-metal':('brush',701),'steel':('metal',809),'aluminum':('brush',907),'wood':('wood',1009),'rubber':('rubber',1103),
 'glass':('glass',1201),'plastic':('plastic',1301),'fabric':('weave',1409),'composite':('composite',1511)}
PATTERNED=['painted-concrete','raw-concrete','plaster','stone','brick','painted-metal']
PLAIN_SIZES=[2048,1024];PATTERN_SIZES=[1024]
# VWE 8.4: these families also store their height field (0 = deepest joint, 1 = face) in the
# normal map's alpha, losslessly, for Ultra's parallax occlusion mapping. The manifest marks
# those sets with "height": true. Their RGB is the same normal (re-encoded with the alpha, mean change
# under 2 of 255); every other file stays byte-identical to the 13.12 bake.
HEIGHT_FAMILIES=['brick','stone','raw-concrete','plaster','painted-concrete']

def smooth(v):v=np.clip(v,0,1);return v*v*(3-2*v)
def grid(N):
    a=(np.arange(N)+.5)/N;return np.meshgrid(a,a)  # u (x), v (y)
def spectral(N,seed,lo,hi,beta=1.0):
    """Periodic band-limited noise with a 1/f^beta falloff between lo and hi cycles per tile, unit std."""
    rng=np.random.default_rng(seed);f=np.fft.fftfreq(N)*N;fx,fy=np.meshgrid(f,f);k=np.hypot(fx,fy)
    filt=np.where((k>=lo)&(k<=hi),1/np.maximum(k,1)**beta,0.0)
    out=np.fft.ifft2(np.fft.fft2(rng.standard_normal((N,N)))*filt).real
    return out/(out.std()+1e-9)
def stretched(N,seed,lo,hi,sx,sy,beta=1.0):
    """Anisotropic periodic noise: frequencies along x scaled by sx, along y by sy."""
    rng=np.random.default_rng(seed);f=np.fft.fftfreq(N)*N;fx,fy=np.meshgrid(f,f);k=np.hypot(fx/sx,fy/sy)
    filt=np.where((k>=lo)&(k<=hi),1/np.maximum(k,1)**beta,0.0)
    out=np.fft.ifft2(np.fft.fft2(rng.standard_normal((N,N)))*filt).real
    return out/(out.std()+1e-9)
def blur(a,r):
    """Periodic gaussian blur (FFT), r in pixels."""
    N=a.shape[0];f=np.fft.fftfreq(N);fx,fy=np.meshgrid(f,f)
    return np.fft.ifft2(np.fft.fft2(a)*np.exp(-2*(math.pi*r)**2*(fx*fx+fy*fy))).real
def cracks(N,seed,count,length,width=1.2):
    """Wandering hairline cracks drawn with wrap-around, returned as a 0..1 mask."""
    rng=np.random.default_rng(seed);m=np.zeros((N,N))
    for _ in range(count):
        x,y=rng.uniform(0,N,2);a=rng.uniform(0,2*math.pi);steps=int(length*N)
        for i in range(steps):
            a+=rng.normal(0,.18);x=(x+math.cos(a))%N;y=(y+math.sin(a))%N
            m[int(y),int(x)]=1
            if rng.random()<.004:  # branch
                bx,by,ba=x,y,a+rng.choice([-1,1])*rng.uniform(.6,1.2)
                for _ in range(int(steps*.25)):
                    ba+=rng.normal(0,.2);bx=(bx+math.cos(ba))%N;by=(by+math.sin(ba))%N;m[int(by),int(bx)]=.7
    return np.clip(blur(m,width)*width*3,0,1)
def spots(N,seed,count,rmin,rmax):
    """Soft round spots (pores, chips, stains) with wrap-around, 0..1."""
    rng=np.random.default_rng(seed);m=np.zeros((N,N));u,v=np.arange(N),np.arange(N)
    for _ in range(count):
        cx,cy=rng.uniform(0,N,2);r=rng.uniform(rmin,rmax)*N;R=int(r*2)+2
        xs=(np.arange(int(cx)-R,int(cx)+R+1))%N;ys=(np.arange(int(cy)-R,int(cy)+R+1))%N
        dx=np.arange(int(cx)-R,int(cx)+R+1)-cx;dy=np.arange(int(cy)-R,int(cy)+R+1)-cy
        d=np.hypot(*np.meshgrid(dx,dy))/r;m[np.ix_(ys,xs)]=np.maximum(m[np.ix_(ys,xs)],np.clip(1-d,0,1))
    return smooth(m*1.6)
def joint_pattern(u,v,pattern):
    x=np.minimum(u,1-u);y=np.minimum(v,1-v)
    joint=np.minimum(x,np.minimum(v,1-v)*1.7) if pattern=='industrial' else np.minimum(x,y)
    width={'squares':.011,'industrial-grid':.016,'industrial':.02}[pattern]
    groove=1-smooth(joint/width);lip=1-smooth(np.abs(joint-width*1.6)/(width*.6))
    inset=0 if pattern=='squares' else 1-smooth(np.abs(joint-width*2.6)/(width*.75))
    return -groove*.32+lip*.05+inset*.05,-groove*.17+lip*.02+inset*.015,groove*.05

def surface(family,N):
    grain,seed=GRAINS[family];u,v=grid(N)
    broad=spectral(N,seed,1,4,1.2);middle=spectral(N,seed+3,4,24,1.0);fine=spectral(N,seed+7,24,180,.8);micro=spectral(N,seed+11,160,N//2,.5)
    tint=np.zeros((N,N,3))
    if grain=='mineral':
        aggregate=smooth((fine-.6)/1.4);pores=spots(N,seed+20,int(900*(N/1024)**2),.0008,.0026)
        expansion=1-smooth(np.minimum.reduce([u,1-u,v,1-v])/.012)
        crack=cracks(N,seed+21,5,.35,1.0);board=np.sin(2*math.pi*v*6+broad*.4)*.5
        ties=spots(N,seed+22,0,0,0)
        for i in range(2):
            for j in range(2):
                d=np.hypot(((u-(i+.5)/2+.5)%1-.5),((v-(j+.5)/2+.5)%1-.5));ties=np.maximum(ties,1-smooth(d/.014))
        h=middle*.05+fine*.03+micro*.012-aggregate*.025-pores*.12-expansion*.15-crack*.09+board*.012-ties*.2
        s=broad*.03+middle*.025-aggregate*.025-pores*.07-expansion*.06-crack*.07+board*.01-ties*.1+smooth(spectral(N,seed+23,2,8)-.6)*-.04
        r=broad*.035+middle*.04+fine*.03+expansion*.03+pores*.04
        tint[...,0]=broad*.006;tint[...,2]=-broad*.006
    elif grain=='plaster':
        trowel=stretched(N,seed+30,3,40,1,3.5)*.6+stretched(N,seed+31,3,40,3.5,1)*.4
        brush=1-smooth((np.minimum(u,1-u)+.012)/.034);crack=cracks(N,seed+32,3,.25,.8)
        h=trowel*.045+middle*.03+fine*.012+micro*.006-brush*.048-crack*.05
        s=broad*.018+trowel*.012-brush*.028-crack*.05+smooth(spectral(N,seed+33,1,6)-.8)*-.035
        r=broad*.02+trowel*.03-crack*.0
    elif grain=='stone':
        rows=2;row=np.floor(v*rows).astype(int);rng=np.random.default_rng(seed+40)
        # Each course splits into blocks of uneven length; the layout tiles because cuts are per row.
        bu=np.zeros_like(u);bid=np.zeros_like(u)
        for rr in range(rows):
            cuts=np.sort(rng.uniform(0,1,2+rr));cuts=np.concatenate([[cuts[-1]-1],cuts])
            m=row==rr;uu=u[m];idx=np.searchsorted(cuts,uu,side='right')-1;idx=np.clip(idx,0,len(cuts)-1)
            nxt=np.where(idx+1<len(cuts),cuts[np.minimum(idx+1,len(cuts)-1)],cuts[0]+1);start=cuts[idx]
            nxt=np.where(uu<start,nxt-1,nxt);start=np.where(uu<start,start-1,start)
            bu[m]=np.minimum(uu-start,nxt-uu)*1.0;bid[m]=idx+rr*10
        bv=np.minimum((v*rows)%1,1-(v*rows)%1)*.5
        joint=1-smooth(np.minimum(bu,bv)/.012);bevel=1-smooth(np.minimum(bu,bv)/.03)
        tone=(np.vectorize(lambda k:((k*2654435761+seed)%1000)/1000-.5)(bid))*.06
        strata=np.sin(2*math.pi*(v*2+.14*broad))
        chips=spots(N,seed+41,int(140*(N/1024)**2),.002,.008)*bevel
        h=middle*.09+fine*.04+micro*.015-joint*.2-bevel*.04-chips*.08
        s=broad*.025+strata*.015+tone-joint*.09-chips*.03+fine*.012
        r=middle*.035+joint*.04+fine*.02
        tint[...,0]=tone*.3+broad*.008;tint[...,2]=-tone*.3
    elif grain=='brick':
        row=np.floor(v*6);x=(u*3+(row%2)*.5)%1;y=(v*6)%1;jd=np.minimum.reduce([x*3,(1-x)*3,y,1-y])
        edge=smooth(jd/.08);unit=np.floor(u*3+(row%2)*.5)%3+row*3
        tone=(np.vectorize(lambda k:((int(k)*2246822519+seed)%997)/997-.5)(unit))
        pits=spots(N,seed+50,int(500*(N/1024)**2),.0008,.002)*edge
        h=(edge-1)*.8+middle*.1+fine*.07+micro*.02-pits*.1;s=(1-edge)*.12+tone*.06+middle*.015+fine*.01-pits*.04
        r=(1-edge)*.025+fine*.03;tint[...,0]=tone*.02;tint[...,2]=-tone*.015
    elif grain=='brush':
        lines=stretched(N,seed+60,8,N//3,1,.04,.6)
        scratches=np.clip(cracks(N,seed+61,14,.08,.5)*1.5,0,1)
        h=lines*.02+fine*.008-scratches*.02;s=lines*.014+middle*.008-scratches*.01;r=lines*.06+broad*.025+scratches*.06
    elif grain=='metal':
        scale=smooth(spectral(N,seed+70,3,16)*.6+.2);scratches=cracks(N,seed+71,18,.06,.5)
        rust=smooth((spectral(N,seed+72,6,40)-1.6)/.8)
        h=fine*.03+micro*.012-scratches*.02+rust*.03;s=middle*.006+scale*.02-rust*.06-scratches*.01;r=fine*.02+scale*.04+rust*.12+scratches*.05
        tint[...,0]=rust*.03;tint[...,2]=-rust*.04
    elif grain=='paint':
        coated=family=='painted-metal'
        roller=stretched(N,seed+80,4,60,1,2.5)*.5
        chips=spots(N,seed+81,int((260 if coated else 120)*(N/1024)**2),.0015,.006)
        chips=chips*(spectral(N,seed+82,2,10)>.3)
        streaks=stretched(N,seed+83,2,30,.15,1.5);stain=smooth((streaks-1.3)/.9)
        panel=1-smooth(np.minimum(u,1-u)/.028) if coated else 0
        rivets=0
        if coated:
            for j in range(6):
                d=np.hypot(np.minimum(u,1-u)-.03,((v-(j+.5)/6+.5)%1-.5));rivets=np.maximum(rivets,1-smooth(d/.006))
        h=middle*.05+fine*.025+roller*.02+micro*.006-chips*.06-panel*.14+rivets*.12
        s=broad*.012+middle*.008+roller*.006-chips*(.06 if coated else .04)-panel*.05-stain*.035+rivets*.02
        r=middle*.03+fine*.02-roller*.02+chips*.08+panel*.023+stain*.04
        if coated:tint[...,0]=chips*.03-stain*.0;tint[...,2]=-chips*.03
    elif grain=='wood':
        plank=np.floor(u*4);pu=(u*4)%1;seam=1-smooth(np.minimum(pu,1-pu)/.02)
        warp=spectral(N,seed+90,1,6)*.5
        rings=2*math.pi*(u*36+.26*np.sin(2*math.pi*v)+.08*np.sin(2*math.pi*(v*2+u))+warp*.3+plank*.37)
        band=np.sin(rings+broad*.85);fibers=stretched(N,seed+91,10,N//3,4,.08,.7)
        knots=spots(N,seed+92,int(6*(N/1024)**2)+3,.008,.018)
        h=band*.05+fibers*.02-seam*.2-knots*.04+micro*.005
        s=band*.035+fibers*.02+broad*.03-seam*.12-knots*.08+(np.vectorize(lambda k:((int(k)*40503+seed)%101)/101-.5)(plank))*.06
        r=band*.04+middle*.03+seam*.04;tint[...,0]=s*.15;tint[...,2]=-s*.15
    elif grain=='rubber':
        bumps=spots(N,seed+100,int(4000*(N/1024)**2),.0012,.0022)
        h=fine*.06+bumps*.12+middle*.03;s=fine*.009-bumps*.01;r=fine*.022+bumps*.02
    elif grain=='glass':
        smudge=smooth(spectral(N,seed+110,2,20)-.4)
        h=fine*.003;s=np.zeros((N,N));r=smudge*.12+middle*.005
    elif grain=='plastic':
        h=fine*.06+micro*.03;s=middle*.006+fine*.004;r=fine*.03+micro*.015
    elif grain=='weave':
        a=np.sin(2*math.pi*u*48);b=np.sin(2*math.pi*v*48);over=np.sign(np.sin(2*math.pi*u*24)*np.sin(2*math.pi*v*24))
        thread=np.where(over>0,np.abs(a),np.abs(b));fuzz=micro*.3+fine*.3
        h=thread*.2+fuzz*.05;s=thread*.03+fuzz*.02+broad*.02-smooth(spectral(N,seed+120,2,12)-1.2)*.04;r=thread*.03
    elif grain=='composite':
        weave=np.sin(2*math.pi*(u+v)*32)*np.sin(2*math.pi*(u-v)*32)
        h=weave*.06+fine*.02+micro*.008;s=weave*.012+middle*.01;r=weave*.035+broad*.02
    return h,s,r,tint

def write(family,pattern,N,out,manifest):
    h,s,r,tint=surface(family,N)
    if pattern:
        u,v=grid(N);jh,js,jr=joint_pattern(u,v,pattern);h=h+jh;s=s+js;r=r+jr
    base=np.clip(.955+s[...,None]+tint,0,1)
    rough=np.clip(.95+r,0,1)
    strength=N/128*1.8
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*strength;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*strength
    inv=1/np.sqrt(dx*dx+dy*dy+1)
    normal=np.stack([-dx*inv*.5+.5,-dy*inv*.5+.5,inv*.5+.5],-1)
    name=f"{family}{'-'+pattern if pattern else ''}-{N}"
    files={};height=family in HEIGHT_FAMILIES
    for kind,img,q in [('base',base,88),('normal',normal,90),('rough',np.repeat(rough[...,None],3,-1),82)]:
        path=os.path.join(out,f'{name}-{kind}.webp')
        rgb=Image.fromarray((img*255+.5).astype(np.uint8),'RGB')
        if kind=='normal' and height:
            lo,hi=np.percentile(h,.5),np.percentile(h,99.5);a=np.clip((h-lo)/max(hi-lo,1e-6),0,1)
            rgb.putalpha(Image.fromarray((a*255+.5).astype(np.uint8),'L'))
            rgb.save(path,'WEBP',quality=q,method=6,alpha_quality=100,exact=True)
        else:rgb.save(path,'WEBP',quality=q,method=6)
        files[kind]=os.path.basename(path)
    manifest['sets'].append({'family':family,'pattern':pattern,'size':N,**files,**({'height':True} if height else {})})
    print(name,sum(os.path.getsize(os.path.join(out,f)) for f in files.values())//1024,'KiB',flush=True)

if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True)
    manifest={'version':1,'sets':[]}
    for family in GRAINS:
        for N in PLAIN_SIZES:write(family,None,N,OUT,manifest)
    for family in PATTERNED:
        for pattern in ['squares','industrial-grid','industrial']:
            for N in PATTERN_SIZES:write(family,pattern,N,OUT,manifest)
    total=sum(os.path.getsize(os.path.join(OUT,f)) for f in os.listdir(OUT) if f.endswith('.webp'))
    manifest['bytes']=total
    json.dump(manifest,open(os.path.join(OUT,'manifest.json'),'w'),indent=1)
    print('total',total/1048576,'MiB')
