// Security: hashed bundles bypass the Worker (free, unlimited static
// asset requests) and keep the same headers through public/_headers.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {SECURITY_HEADERS} from './headers.js';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const config=JSON.parse(read('../wrangler.jsonc').replace(/^\s*\/\/.*$/gm,''));
function headerRules(text){
 const rules=new Map();let current=null;
 for(const line of text.split(/\r?\n/)){
  if(!line.trim()||line.trimStart().startsWith('#'))continue;
  if(!/^\s/.test(line)){current=line.trim();rules.set(current,{});continue;}
  const at=line.indexOf(':');rules.get(current)[line.slice(0,at).trim().toLowerCase()]=line.slice(at+1).trim();
 }
 return rules;
}

test('the Worker runs first for documents and APIs but not for hashed bundles',()=>{
 const first=config.assets.run_worker_first;
 assert.ok(Array.isArray(first),'run_worker_first must list routes, not run the Worker for every request');
 assert.ok(first.includes('/*'),'documents and APIs still go through the Worker (CSP hashes, 404 pages, /api/usage)');
 assert.ok(first.includes('!/assets/*'),'hashed bundles are served as free static asset requests');
 assert.ok(first.includes('!/models/*'),'13.67: model files are free static asset requests too');
 assert.ok(first.every(p=>['/*','!/assets/*','!/models/*'].includes(p)),'nothing else may skip the Worker without a matching _headers rule');
});
test('bundles served without the Worker keep every security header and immutable caching',()=>{
 const rules=headerRules(read('../public/_headers')),all=rules.get('/*'),assets=rules.get('/assets/*');
 assert.ok(all&&assets);
 for(const [name,value] of Object.entries(SECURITY_HEADERS))assert.equal(all[name.toLowerCase()],value,name);
 assert.equal(assets['cache-control'],'public, max-age=31536000, immutable');
 // 13.67: models skip the Worker. Only the images named after their bytes are kept for a year; one Cache-Control per path,
 // because Cloudflare joins the values of every rule that matches.
 const models=rules.get('/models/*'),textures=rules.get('/models/form-study/textures/*');
 assert.ok(models&&textures);assert.equal(models['cache-control'],undefined);
 assert.equal(textures['cache-control'],'public, max-age=31536000, immutable');assert.equal(models['x-robots-tag'],'noindex');
});

// A dashboard-only binding disappears when Wrangler replaces the Worker configuration.
test('production analytics retains its D1 binding across deployments',()=>{
 const db=config.d1_databases?.find(entry=>entry.binding==='DB');
 assert.ok(db,'usage handler requires env.DB');
 assert.equal(db.database_name,'valoprac-usage');
 assert.match(db.database_id,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
 assert.equal(db.migrations_dir,'drizzle');
});
