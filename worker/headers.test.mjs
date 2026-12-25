import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {SECURITY_HEADERS} from './headers.js';
test('public/_headers mirrors the shared worker security headers',()=>{
 const lines=readFileSync(new URL('../public/_headers',import.meta.url),'utf8').split(/\r?\n/),start=lines.indexOf('/*'),found={};
 for(let i=start+1;i<lines.length&&lines[i].startsWith('  ');i++){const at=lines[i].indexOf(':');found[lines[i].slice(2,at)]=lines[i].slice(at+1).trim();}
 assert.deepEqual(found,SECURITY_HEADERS);
});
test('the policy isolates the origin and forbids framing and plugins',()=>{
 for(const [name,value] of [['Cross-Origin-Opener-Policy','same-origin'],['Cross-Origin-Embedder-Policy','require-corp'],['Cross-Origin-Resource-Policy','same-origin'],['X-Frame-Options','DENY']])assert.equal(SECURITY_HEADERS[name],value);
 for(const directive of ["frame-ancestors 'none'","object-src 'none'","frame-src 'none'","script-src 'self'","base-uri 'self'"])assert.ok(SECURITY_HEADERS['Content-Security-Policy'].includes(directive),directive);
 assert.ok(!/unsafe-eval|script-src[^;]*unsafe-inline|\*/.test(SECURITY_HEADERS['Content-Security-Policy']));
});
test('no redirect rule rewrites a path to its own .html or index.html file (loops under auto-trailing-slash)',()=>{
 for(const raw of readFileSync(new URL('../public/_redirects',import.meta.url),'utf8').split(/\r?\n/)){
  const line=raw.trim();if(!line||line.startsWith('#'))continue;const [from,to,status]=line.split(/\s+/);
  assert.ok(!(status==='200'&&!from.endsWith('/')&&to===from+'.html'),`${line} loops on Cloudflare`);
  assert.ok(!(status==='200'&&to===from.replace(/\/?$/,'/index.html')),`${line} loops on Cloudflare`);
 }
});
