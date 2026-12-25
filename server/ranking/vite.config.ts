import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

const source=(path:string)=>fileURLToPath(new URL('../../'+path,import.meta.url));
/** RANKING_ENTRY=player builds the scripted player that the tests submit runs with. */
const entry=process.env.RANKING_ENTRY==='player'?'player':'verifier';
/** One file for Node with the simulation and everything it imports, so the service needs no packages at run time. */
export default defineConfig({
 root:fileURLToPath(new URL('.',import.meta.url)),publicDir:false,logLevel:'warn',
 resolve:{alias:{'@vwe/physics':source('packages/vwe-physics/src/index.ts'),'@valoprac/ai-genui':source('packages/valoprac-ai/src/genui/index.ts'),
  '@valoprac/ai':source('packages/valoprac-ai/src/index.ts'),'@valoprac/i18n':source('src/i18n')}},
 ssr:{noExternal:true},
 build:{ssr:entry==='player'?'test-player.ts':'verifier.ts',outDir:'dist',emptyOutDir:entry==='verifier',minify:false,target:'node22',rollupOptions:{output:{entryFileNames:entry+'.js',inlineDynamicImports:true}}},
});
