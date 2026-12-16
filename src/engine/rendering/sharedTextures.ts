import {LoaderUtils,type Texture} from 'three';
import type {GLTFLoaderPlugin,GLTFParser} from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * VWE 5.1: one download and one GPU copy for an image that several models use.
 *
 * The build (scripts/share-textures.mjs) moves each FORM STUDY image out of its GLB into a file
 * named after its contents. Ash and Slate use six of the same images, so both models now point at
 * the same files. GLTFLoader caches textures only inside one file, so this plugin keeps one texture
 * per image address and sampler for every model it loads: the image is fetched, decoded and uploaded
 * once, and both rifles draw with the same texture object. Embedded images (the plain files the dev
 * server sends) load exactly as before.
 */
export type SharedTextureCache=Map<string,Promise<Texture|null>>;

export function sharedTextures(cache:SharedTextureCache){
  return (parser:GLTFParser):GLTFLoaderPlugin=>({
    name:'VALOPRAC_shared_textures',
    loadTexture(textureIndex:number){
      const json=parser.json,texture=json.textures?.[textureIndex],image=texture&&json.images?.[texture.source];
      if(!image||typeof image.uri!=='string'||image.uri.startsWith('data:'))return null;
      const sampler=JSON.stringify(json.samplers?.[texture.sampler]??{});
      const key=`${LoaderUtils.resolveURL(image.uri,parser.options.path)}|${sampler}`;
      let shared=cache.get(key);
      if(!shared){
        shared=parser.loadTextureImage(textureIndex,texture.source,parser.textureLoader);cache.set(key,shared);
        // A failed image is not kept, so the next model tries again.
        void shared.then(t=>{if(!t&&cache.get(key)===shared)cache.delete(key);});
      }
      return shared as Promise<Texture>;
    },
  });
}
