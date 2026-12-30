import {test} from 'node:test';import assert from 'node:assert/strict';import {gunzipSync,gzipSync} from 'node:zlib';
import {createAccountHandler,MAX_REPLAY_BYTES,MAX_SYNC_BYTES,replayMeta,seal,unseal} from './account.js';
import worker from './cloudflare.js';
import {fakeGoogle} from './testing/fakeGoogle.mjs';
const origin='https://valoprac.trade',env={GOOGLE_CLIENT_ID:'client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-client-secret'};
const meta=(over={})=>Buffer.from(JSON.stringify({title:'자유 훈련장',literal:false,at:1_800_000_000_000,seconds:60,kills:12,...over})).toString('base64url');
/** A browser that keeps cookies, and the site it talks to. */
function setup(options={}){
 const google=fakeGoogle({clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET}),handle=createAccountHandler({fetcher:google.fetch}),jar=new Map();
 const site={google,jar,now:1_800_000_000_000,env,...options,async go(path,init={}){
  const method=init.method??'GET',headers={'sec-fetch-site':'same-origin',...(method==='GET'?{}:{origin}),...init.headers};
  if(jar.size)headers.cookie=[...jar].map(([k,v])=>k+'='+v).join('; ');
  const reply=await handle(new Request(origin+path,{...init,method,headers}),site.env,site.now);
  for(const line of reply.headers.getSetCookie()){const [pair]=line.split(';'),at=pair.indexOf('=');if(/Max-Age=0(;|$)/.test(line))jar.delete(pair.slice(0,at));else jar.set(pair.slice(0,at),pair.slice(at+1));}
  return reply;
 },async link(email='player@example.test'){
  const start=await site.go('/api/account/link'),address=start.headers.get('location'),state=new URL(address).searchParams.get('state');
  return site.go(`/api/account/callback?state=${state}&code=${encodeURIComponent(google.consent(address,email))}`,{headers:{'sec-fetch-site':'cross-site'}});
 },save(session,bytes=gzipSync('replay '+session),headers={}){return site.go('/api/replays',{method:'POST',body:bytes,headers:{'content-type':'application/gzip','x-replay-session':session,'x-replay-meta':meta(),...headers}});}};
 return site;
}
test('without the two secrets the site only says that no account link is available',async()=>{
 const site=setup({env:{}});assert.deepEqual(await (await site.go('/api/account')).json(),{available:false,linked:false});
 assert.equal((await site.go('/api/account/link')).status,404);assert.equal((await site.go('/api/replays')).status,503);assert.equal(site.google.calls.length,0);
});
test('linking asks Google for the app folder only, with state and PKCE',async()=>{
 const site=setup(),start=await site.go('/api/account/link'),url=new URL(start.headers.get('location'));
 assert.equal(start.status,302);assert.equal(url.origin+url.pathname,'https://accounts.google.com/o/oauth2/v2/auth');
 assert.equal(url.searchParams.get('scope'),'https://www.googleapis.com/auth/drive.appdata');assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/account/callback');
 assert.equal(url.searchParams.get('access_type'),'offline');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.ok(url.searchParams.get('state').length>=43);
 assert.ok(!url.href.includes(env.GOOGLE_CLIENT_SECRET));
 for(const line of start.headers.getSetCookie())assert.match(line,/^__Host-vp-link=.*; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
});
test('a linked account saves, lists, opens and deletes a replay byte for byte',async()=>{
 const site=setup(),back=await site.link();assert.equal(back.headers.get('location'),origin+'/statistics.html?account=linked');
 assert.match(back.headers.getSetCookie().find(c=>c.startsWith('__Host-vp-account=')),/HttpOnly; Secure; SameSite=Strict$/);assert.ok(!site.jar.has('__Host-vp-link'));
 assert.deepEqual(await (await site.go('/api/account')).json(),{available:true,linked:true,email:'player@example.test'});
 const bytes=gzipSync('replay\r\n--x\r\n'.repeat(200)),saved=await site.save('session-0001',bytes);assert.equal(saved.status,201);const {id}=await saved.json();
 const file=site.google.files.get(id);assert.deepEqual(file.parents,['appDataFolder']);assert.equal(file.name,'session-0001.vpr');
 const list=await (await site.go('/api/replays')).json();
 assert.deepEqual(list,{replays:[{id,session:'session-0001',bytes:bytes.length,title:'자유 훈련장',literal:false,at:1_800_000_000_000,seconds:60,kills:12}],next:null});
 const opened=await site.go('/api/replays/'+id);assert.deepEqual(Buffer.from(await opened.arrayBuffer()),bytes);assert.match(opened.headers.get('cache-control'),/private, no-store, no-transform/);
 assert.equal((await site.go('/api/replays/'+id,{method:'DELETE'})).status,204);assert.equal(site.google.files.size,0);
 assert.equal((await site.go('/api/replays/'+id,{method:'DELETE'})).status,204,'already gone counts as deleted');assert.equal((await site.go('/api/replays/'+id)).status,404);
});
test('the same session is saved once, and a long list comes in pages',async()=>{
 const site=setup();await site.link();const first=await (await site.save('session-0001')).json(),again=await site.save('session-0001');
 assert.equal(again.status,200);assert.equal((await again.json()).id,first.id);assert.equal(site.google.files.size,1);
 for(let i=2;i<=53;i++)await site.save('session-'+String(i).padStart(4,'0'));
 site.now+=60000;const page=await (await site.go('/api/replays')).json();assert.equal(page.replays.length,50);
 const rest=await (await site.go('/api/replays?page='+page.next)).json();assert.equal(rest.replays.length,3);assert.equal(rest.next,null);
});
test('two tabs saving the same session at once leave one file, and both get it',async()=>{
 const site=setup();await site.link();const replies=await Promise.all([1,2,3].map(()=>site.save('session-0001'))),ids=await Promise.all(replies.map(async r=>(await r.json()).id));
 assert.equal(site.google.files.size,1);assert.deepEqual(new Set(ids),new Set(site.google.files.keys()));assert.ok(replies.every(r=>r.ok));
});
test('accounts see only their own replays',async()=>{
 const site=setup();await site.link('one@example.test');const {id}=await (await site.save('session-0001')).json();
 site.jar.clear();await site.link('two@example.test');assert.deepEqual((await (await site.go('/api/replays')).json()).replays,[]);assert.equal((await site.go('/api/replays/'+id)).status,404);
});
test('a stolen or replayed way back from Google links nothing',async()=>{
 const site=setup(),start=await site.go('/api/account/link'),address=start.headers.get('location'),state=new URL(address).searchParams.get('state'),code=()=>encodeURIComponent(site.google.consent(address,'x@example.test'));
 const result=async path=>{const r=await site.go(path);return new URL(r.headers.get('location')).searchParams.get('account');},cookie=site.jar.get('__Host-vp-link');
 assert.equal(await result(`/api/account/callback?state=wrong&code=${code()}`),'expired');assert.ok(!site.jar.has('__Host-vp-account'));
 assert.equal(await result(`/api/account/callback?state=${state}&code=${code()}`),'expired','the attempt is spent');
 site.jar.set('__Host-vp-link',cookie);site.now+=601_000;assert.equal(await result(`/api/account/callback?state=${state}&code=${code()}`),'expired');
 site.now-=601_000;site.jar.set('__Host-vp-link',cookie);assert.equal(await result(`/api/account/callback?state=${state}&error=access_denied`),'denied');
 site.google.scope='openid';const unticked=await site.link();assert.match(unticked.headers.get('location'),/account=denied$/);assert.ok(!site.jar.has('__Host-vp-account'));
});
test('other sites can neither start a link nor read or change replays',async()=>{
 const site=setup();await site.link();const {id}=await (await site.save('session-0001')).json(),cross={'sec-fetch-site':'cross-site'};
 assert.equal((await site.go('/api/account/link',{headers:cross})).headers.get('location'),origin+'/statistics.html');
 for(const [path,method] of [['/api/account','GET'],['/api/replays','GET'],['/api/replays/'+id,'GET'],['/api/replays/'+id,'DELETE'],['/api/account','DELETE']])assert.equal((await site.go(path,{method,headers:cross})).status,403);
 assert.equal((await site.go('/api/replays/'+id,{method:'DELETE',headers:{origin:'https://evil.test'}})).status,403);assert.equal(site.google.files.size,1);
});
test('a revoked link is dropped; an expired access token is renewed without asking',async()=>{
 const site=setup();await site.link();await site.save('session-0001');site.google.access.clear();
 assert.equal((await site.go('/api/replays')).status,200);
 site.google.refresh.clear();site.google.access.clear();const reply=await site.go('/api/replays');
 assert.equal(reply.status,401);assert.deepEqual(await reply.json(),{code:'relink'});assert.ok(!site.jar.has('__Host-vp-account'));
});
test('Google faults become a reason the page can show',async()=>{
 const site=setup();await site.link();const fault=(status,reason)=>()=>new Response(JSON.stringify({error:{errors:[{reason}]}}),{status});
 for(const [status,reason,code] of [[403,'storageQuotaExceeded','full'],[403,'userRateLimitExceeded','busy'],[429,'rateLimitExceeded','busy'],[403,'accessNotConfigured','setup'],[500,'backendError','google']]){
  site.google.fail=url=>url.host==='www.googleapis.com'?fault(status,reason)():null;assert.equal((await (await site.save('session-0009')).json()).code,code,reason);}
 site.google.fail=()=>{throw new TypeError('network');};assert.equal((await site.go('/api/replays')).status,502);
});
test('only a replay-sized gzip with a plain description is passed on',async()=>{
 const site=setup();await site.link();const before=site.google.files.size;
 assert.equal((await site.save('session-0001',Buffer.from('not gzip at all, but long'))).status,400);assert.equal((await site.save("x' or '1'='1")).status,400);
 assert.equal((await site.save('session-0001',Buffer.concat([Buffer.from([31,139]),Buffer.alloc(MAX_REPLAY_BYTES)]))).status,413);
 for(const bad of [meta({title:''}),meta({title:'x'.repeat(121)}),meta({kills:-1}),meta({seconds:9999}),meta({at:'now'}),'%%%'])assert.equal((await site.save('session-0001',undefined,{'x-replay-meta':bad})).status,400);
 assert.equal((await site.go('/api/replays/../../about')).status,404);assert.equal(site.google.files.size,before);
 assert.deepEqual(replayMeta(meta({extra:'dropped'})),{title:'자유 훈련장',literal:false,at:1_800_000_000_000,seconds:60,kills:12});
});
test('unlinking forgets the account here and keeps the saved replays',async()=>{
 const site=setup();await site.link();await site.save('session-0001');assert.equal((await site.go('/api/account',{method:'DELETE'})).status,204);
 assert.deepEqual(await (await site.go('/api/account')).json(),{available:true,linked:false});assert.equal(site.google.files.size,1);
});
test('cookies are sealed: another secret, name, time or a changed byte opens nothing',async()=>{
 const secret=env.GOOGLE_CLIENT_SECRET,text=await seal(secret,'a',{refresh:'r',exp:100});assert.ok(!text.includes('refresh'));
 assert.deepEqual(await unseal(secret,'a',text,99),{refresh:'r',exp:100});
 for(const args of [[secret+'x','a',text,99],[secret,'b',text,99],[secret,'a',text,100],[secret,'a',text.slice(0,-2)+(text.endsWith('AA')?'BB':'AA'),99],[secret,'a',null,99],[secret,'a','.',99]])assert.equal(await unseal(...args),null);
});
test('sync files are written by name, read by id and stay apart from the replays',async()=>{
 const site=setup();await site.link();await site.save('session-0001');
 const put=(name,text,headers={'content-type':'application/gzip'})=>site.go('/api/sync/'+name,{method:'PUT',body:gzipSync(text),headers});
 const name='history-0123456789ab-202612c',first=await put(name,'one'),{id,version}=await first.json();assert.equal(first.status,201);
 const second=await put(name,'two');assert.equal(second.status,200);const after=await second.json();assert.equal(after.id,id);assert.notEqual(after.version,version);
 await put('settings','{}');const {files}=await (await site.go('/api/sync')).json();
 assert.deepEqual(files.map(f=>f.name),['settings',name]);assert.equal(files[1].version,after.version);
 assert.equal(gunzipSync(Buffer.from(await (await site.go('/api/sync/'+id)).arrayBuffer())).toString(),'two');
 const over=version=>put(name,'three',{'content-type':'application/gzip','x-sync-over':version});
 for(const old of [version,'none']){const reply=await over(old);assert.equal(reply.status,409);assert.equal((await reply.json()).code,'changed');}
 assert.equal((await over(after.version)).status,200);
 assert.deepEqual((await (await site.go('/api/replays')).json()).replays.map(r=>r.session),['session-0001']);
 assert.equal((await site.go('/api/sync/'+id,{method:'DELETE'})).status,204);assert.equal((await (await site.go('/api/sync')).json()).files.length,1);
});
test('sync takes only its own names, gzip within the limit, this site and a linked account',async()=>{
 const site=setup();assert.equal((await site.go('/api/sync')).status,401);await site.link();const gz={'content-type':'application/gzip'};
 for(const name of ['other','history-x-202612c',"settings'%20or%20name='x",'cleared-','history-0123456789ab-202612d'])
  assert.equal((await site.go('/api/sync/'+name,{method:'PUT',body:gzipSync('x'),headers:gz})).status,400,name);
 assert.equal((await site.go('/api/sync/settings',{method:'PUT',body:Buffer.from('plain text, not gzip'),headers:gz})).status,400);
 assert.equal((await site.go('/api/sync/settings',{method:'PUT',body:Buffer.alloc(MAX_SYNC_BYTES+1),headers:gz})).status,413);
 for(const [path,method] of [['/api/sync','GET'],['/api/sync/settings','PUT']])assert.equal((await site.go(path,{method,headers:{'sec-fetch-site':'cross-site'}})).status,403);
 assert.equal(site.google.files.size,0);
});
test('13.57: the shared counters turn a linked account or an address away, and a broken counter does not',async()=>{
 const asked=[],counter=(answer)=>({limit:async({key})=>{asked.push(key);if(answer instanceof Error)throw answer;return {success:answer};}});
 const site=setup({env:{...env,ACCOUNT_LIMIT:counter(true),ADDRESS_LIMIT:counter(true)}});await site.link();
 const sync=()=>site.go('/api/sync',{headers:{'cf-connecting-ip':'203.0.113.9'}});
 assert.equal((await sync()).status,200);assert.equal(asked.length,2);assert.match(asked[0],/^[0-9a-f]{24}$/);assert.equal(asked[1],'203.0.113.9');
 site.env={...site.env,ACCOUNT_LIMIT:counter(false)};const busy=await sync();assert.equal(busy.status,429);assert.equal((await busy.json()).code,'busy');
 site.env={...site.env,ACCOUNT_LIMIT:counter(true),ADDRESS_LIMIT:counter(false)};assert.equal((await sync()).status,429);
 site.env={...site.env,ACCOUNT_LIMIT:counter(new Error('down')),ADDRESS_LIMIT:counter(new Error('down'))};assert.equal((await sync()).status,200);
});
test('the Cloudflare Worker routes the account API and nothing beside it',async()=>{
 const get=path=>worker.fetch(new Request(origin+path,{headers:{'sec-fetch-site':'same-origin'}}),{ASSETS:{fetch:async()=>new Response('asset',{status:404})}});
 assert.deepEqual(await (await get('/api/account')).json(),{available:false,linked:false});assert.equal((await get('/api/replays')).status,503);
 assert.equal((await get('/api/sync')).status,503);assert.equal(await (await get('/api/accounts')).text().then(t=>t.includes('주소')),true);
});
