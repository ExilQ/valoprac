#!/usr/bin/env python3
"""VWE 5.2: lossless WebP copies of the sculpted body's baked maps.

The body bake (src/tests/character-body-1311.test.ts with BODY_BAKE=1) writes PNG maps with its own
encoder. This tool writes a lossless WebP beside each one (about 28% smaller), decodes it again and
checks every pixel against the PNG, then records both files' SHA-256 in field-agent-body-webp.json.
The game loads the WebP and falls back to the PNG; src/tests/vwe5-body-webp.test.ts fails when a PNG
no longer matches its recorded hash, so run this again after every rebake.

Usage: python3 tools/body-textures/webp_body_maps.py [models_dir]
"""
import glob,hashlib,io,json,os,sys
from PIL import Image

DIR=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(__file__),'../../public/models')
MANIFEST='field-agent-body-webp.json'

def sha(data):return hashlib.sha256(data).hexdigest()

def main():
    entries={}
    # 13.53: the training bot has its own body and maps beside the field agent's.
    for png_path in sorted(glob.glob(os.path.join(DIR,'field-agent-body-*.png'))+glob.glob(os.path.join(DIR,'training-bot-body-*.png'))):
        png=open(png_path,'rb').read();image=Image.open(io.BytesIO(png));image.load()
        out=io.BytesIO();image.save(out,'WEBP',lossless=True,quality=100,method=6,exact=True);webp=out.getvalue()
        back=Image.open(io.BytesIO(webp));back.load()
        if back.mode!=image.mode or back.size!=image.size or back.tobytes()!=image.tobytes():
            raise SystemExit(f'{png_path}: the WebP copy does not decode to the same pixels')
        name=os.path.basename(png_path)
        open(os.path.join(DIR,name[:-4]+'.webp'),'wb').write(webp)
        entries[name]={'png':sha(png),'webp':sha(webp),'size':list(image.size)}
        print(f'{name}: {len(png)} -> {len(webp)} bytes')
    with open(os.path.join(DIR,MANIFEST),'w') as f:json.dump({'lossless':True,'maps':entries},f,indent=1);f.write('\n')

if __name__=='__main__':main()
