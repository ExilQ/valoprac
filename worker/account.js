// 13.26: replays saved to the player's own Google account. 13.32: training results and preferences too (/api/sync).
//
// The browser only ever talks to this origin (the CSP and cross-origin isolation stay as strict as before). This
// module runs Google's authorization code flow and passes replay files through to the hidden app folder of the
// player's Google Drive (scope drive.appdata: it can see nothing else in that Drive). Nothing is stored here: the
// refresh token lives in an encrypted HttpOnly cookie, so there is no account database and nothing to leak from one.
//
// Needs two Worker secrets, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (docs/REPLAY_ACCOUNT.md). Without them
// GET /api/account answers available:false and the site keeps its file download.
import {admissionReply} from './admission.js';

const ORIGIN='https://valoprac.trade',SCOPE='https://www.googleapis.com/auth/drive.appdata';
const GOOGLE={authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',
 files:'https://www.googleapis.com/drive/v3/files',upload:'https://www.googleapis.com/upload/drive/v3/files',about:'https://www.googleapis.com/drive/v3/about'};
const CALLBACK='/api/account/callback',HOME='/statistics.html';
const LINK_COOKIE='__Host-vp-link',ACCOUNT_COOKIE='__Host-vp-account',LINK_SECONDS=600,ACCOUNT_SECONDS=180*86400;
/** Same limit as MAX_REPLAY_COMPRESSED_BYTES in src/engine/replay/types.ts. */
export const MAX_REPLAY_BYTES=2_000_000;
/** One period's results, or the preferences with every saved drill, after gzip. */
export const MAX_SYNC_BYTES=4_000_000;
/** Replays and sync files share the app folder; the type keeps each out of the other's list. */
const REPLAY_TYPE='application/gzip',SYNC_TYPE='application/x-valoprac-sync';
const SYNC_NAME=/^(?:settings|history-[0-9a-f]{12}-\d{6}[abc]|cleared-\d{1,15})$/;
const MAX_META=1500,PAGE=50,TIMEOUT=15000;
const SESSION_ID=/^[A-Za-z0-9_-]{8,64}$/,FILE_ID=/^[A-Za-z0-9_-]{10,128}$/,PAGE_TOKEN=/^[A-Za-z0-9_\-~!=.+/]{1,2048}$/;

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const encode=bytes=>{let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const decode=text=>{if(!/^[A-Za-z0-9_-]+$/.test(text))throw Error('encoding');
 return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-text.length%4)%4)),c=>c.charCodeAt(0));};
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));

/** AES-GCM under a key derived from the client secret; the cookie's name is authenticated, so one cannot stand in for the other. */
async function cookieKey(secret){
 const material=await crypto.subtle.importKey('raw',encoder.encode(secret),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:encoder.encode('valoprac account cookie v1')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(secret,name,value){
 const iv=crypto.getRandomValues(new Uint8Array(12)),key=await cookieKey(secret);
 return encode(iv)+'.'+encode(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(name)},key,encoder.encode(JSON.stringify(value)))));
}
export async function unseal(secret,name,text,now){
 try{
  if(typeof text!=='string'||text.length>4096)return null;const parts=text.split('.');if(parts.length!==2)return null;
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[0]),additionalData:encoder.encode(name)},await cookieKey(secret),decode(parts[1]));
  const value=JSON.parse(decoder.decode(plain));return value&&typeof value==='object'&&Number.isSafeInteger(value.exp)&&value.exp>now?value:null;
 }catch{return null;}
}
function readCookie(request,name){
 for(const part of (request.headers.get('cookie')??'').split(';')){const at=part.indexOf('=');if(at>0&&part.slice(0,at).trim()===name)return part.slice(at+1).trim();}
 return null;
}
const setCookie=(name,value,seconds,site)=>`${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=${site}`;
const dropAccount=setCookie(ACCOUNT_COOKIE,'',0,'Strict'),dropLink=setCookie(LINK_COOKIE,'',0,'Lax');

/** What the list shows about a replay. Anything else in the header is refused, so the saved text stays small and plain. */
export function replayMeta(raw){
 try{
  if(typeof raw!=='string'||!raw||raw.length>MAX_META)return null;const v=JSON.parse(decoder.decode(decode(raw)));
  if(!v||typeof v!=='object'||typeof v.title!=='string'||!v.title.trim()||v.title.length>120||typeof v.literal!=='boolean')return null;
  if(!Number.isSafeInteger(v.at)||v.at<0||typeof v.seconds!=='number'||!(v.seconds>=0&&v.seconds<=1800)||!Number.isSafeInteger(v.kills)||v.kills<0||v.kills>1e6)return null;
  return {title:v.title,literal:v.literal,at:v.at,seconds:Math.round(v.seconds*10)/10,kills:v.kills};
 }catch{return null;}
}
function listed(file){
 let meta=null;try{meta=replayMeta(encode(encoder.encode(file.description??'')));}catch{/* listed without details */}
 if(typeof file.id!=='string'||!meta)return null;
 return {id:file.id,session:typeof file.appProperties?.session==='string'?file.appProperties.session:null,bytes:Number(file.size)||0,...meta};
}
async function readBody(request,limit){
 if(Number(request.headers.get('content-length'))>limit)return null;
 const reader=request.body?.getReader();if(!reader)return null;const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return bytes;
}

class Failure extends Error {constructor(status,code){super(code);this.status=status;this.code=code;}}
/** Google's reason for refusing, as one of a few codes the page has words for. */
async function driveFailure(response){
 let reason='';try{const body=await response.json();reason=String(body?.error?.errors?.[0]?.reason??body?.error?.status??'');}catch{/* no readable reason */}
 if(response.status===404)return new Failure(404,'missing');
 if(/quotaExceeded|storageQuota/i.test(reason)&&!/rate/i.test(reason))return new Failure(507,'full');
 if(response.status===429||/rateLimit/i.test(reason))return new Failure(429,'busy');
 if(/accessNotConfigured|SERVICE_DISABLED/.test(reason))return new Failure(503,'setup');
 if(/insufficientPermissions|insufficientScopes|PERMISSION_DENIED/i.test(reason))return new Failure(401,'relink');
 return new Failure(502,'google');
}

/**
 * 13.57: the per-isolate count above only sees the requests that reach this copy of the Worker. Cloudflare's Rate
 * Limiting bindings count across them: ACCOUNT_LIMIT per linked account (the refresh token, hashed so the key holds
 * no secret) and ADDRESS_LIMIT per address. Without the bindings (tests, local runs) nothing more is counted; a
 * binding that fails lets the request through rather than lock everyone out.
 */
async function shared(env,refresh,request){
 const ask=async(binding,key)=>{if(typeof binding?.limit!=='function')return true;try{return (await binding.limit({key})).success!==false;}catch{return true;}};
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('account-limit:'+refresh)));
 const account=Array.from(digest.subarray(0,12),b=>b.toString(16).padStart(2,'0')).join('');
 const address=request.headers.get('cf-connecting-ip')??'';
 return await ask(env.ACCOUNT_LIMIT,account)&&(!address||await ask(env.ADDRESS_LIMIT,address));
}
export function createAccountHandler({origin=ORIGIN,google=GOOGLE,fetcher=(...args)=>fetch(...args)}={}){
 /** Access tokens by refresh token, for this isolate only: saves a round trip per request, never written anywhere. */
 const tokens=new Map(),uses=new Map();
 const call=async(url,init)=>{try{return await fetcher(url,{...init,signal:AbortSignal.timeout(TIMEOUT)});}catch{throw new Failure(502,'google');}};
 function permit(key,limit,now){
  const minute=Math.floor(now/60000);let use=uses.get(key);
  if(!use||use.minute!==minute){if(uses.size>=2048)for(const [k,v] of uses)if(v.minute!==minute)uses.delete(k);use={minute,total:0};uses.set(key,use);}
  return ++use.total<=limit;
 }
 async function exchange(env,fields){
  return call(google.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,...fields})});
 }
 async function accessToken(env,refresh,now,fresh=false){
  const held=tokens.get(refresh);if(!fresh&&held&&held.until>now)return held.token;
  const response=await exchange(env,{grant_type:'refresh_token',refresh_token:refresh});let body=null;try{body=await response.json();}catch{/* handled below */}
  if(!response.ok||typeof body?.access_token!=='string'){tokens.delete(refresh);throw body?.error==='invalid_grant'?new Failure(401,'relink'):new Failure(body?.error==='invalid_client'?503:502,body?.error==='invalid_client'?'setup':'google');}
  if(tokens.size>=512)tokens.clear();
  tokens.set(refresh,{token:body.access_token,until:now+Math.max(0,(Number(body.expires_in)||0)-120)*1000});return body.access_token;
 }
 /** A Drive request as the player; a token Google no longer takes is renewed once. */
 async function drive(env,refresh,now,url,init={}){
  for(const fresh of [false,true]){
   const token=await accessToken(env,refresh,now,fresh),response=await call(url,{...init,headers:{...init.headers,Authorization:'Bearer '+token}});
   if(response.status===401&&!fresh)continue;if(response.status===401)throw new Failure(401,'relink');
   if(!response.ok)throw await driveFailure(response);return response;
  }
 }
 const redirect=(location,...cookies)=>{const headers=new Headers({Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'});
  for(const cookie of cookies)headers.append('Set-Cookie',cookie);return new Response(null,{status:302,headers});};
 async function link(env,now){
  const state=random(),verifier=random(),challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(verifier))));
  const url=new URL(google.authorize);
  // offline + consent: Google returns a refresh token only with both, also when the player links again.
  url.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:origin+CALLBACK,response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent select_account',
   state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
  // Lax: the way back from Google is a cross-site navigation, which a Strict cookie would miss.
  return redirect(url.href,setCookie(LINK_COOKIE,await seal(env.GOOGLE_CLIENT_SECRET,LINK_COOKIE,{state,verifier,exp:Math.floor(now/1000)+LINK_SECONDS}),LINK_SECONDS,'Lax'));
 }
 async function callback(request,env,now){
  const query=new URL(request.url).searchParams,back=result=>[origin+HOME+'?account='+result,dropLink],seconds=Math.floor(now/1000);
  const pending=await unseal(env.GOOGLE_CLIENT_SECRET,LINK_COOKIE,readCookie(request,LINK_COOKIE),seconds);
  if(!pending||query.get('state')!==pending.state)return redirect(...back('expired'));
  if(query.get('error')||!query.get('code'))return redirect(...back('denied'));
  try{
   const response=await exchange(env,{grant_type:'authorization_code',code:query.get('code'),redirect_uri:origin+CALLBACK,code_verifier:pending.verifier}),body=await response.json();
   if(!response.ok||typeof body.refresh_token!=='string'||typeof body.access_token!=='string')return redirect(...back('failed'));
   // Google lets the player untick a permission on its consent screen.
   if(!String(body.scope??'').split(' ').includes(SCOPE))return redirect(...back('denied'));
   let email='';try{const about=await call(google.about+'?fields=user(emailAddress)',{headers:{Authorization:'Bearer '+body.access_token}});if(about.ok)email=String((await about.json())?.user?.emailAddress??'').slice(0,254);}catch{/* shown without an address */}
   const cookie=await seal(env.GOOGLE_CLIENT_SECRET,ACCOUNT_COOKIE,{refresh:body.refresh_token,email,exp:seconds+ACCOUNT_SECONDS});
   return redirect(...back('linked'),setCookie(ACCOUNT_COOKIE,cookie,ACCOUNT_SECONDS,'Strict'));
  }catch{return redirect(...back('failed'));}
 }
 const withCookie=(response,cookie)=>{response.headers.append('Set-Cookie',cookie);return response;};
 /** The file that stands for a session: the oldest, so every request picks the same one. */
 async function find(env,refresh,now,session){
  const query=new URLSearchParams({spaces:'appDataFolder',pageSize:'100',fields:'files(id,createdTime)',q:`appProperties has { key='session' and value='${session}' } and trashed=false`});
  const files=(await (await drive(env,refresh,now,google.files+'?'+query)).json()).files??[];
  const order=file=>String(file.createdTime??'')+' '+file.id;
  return files.reduce((first,file)=>!first||order(file)<order(first)?file:first,null)?.id??null;
 }
 /** Metadata and content in one request, into the app folder. */
 async function create(env,refresh,now,info,bytes,fields){
  const boundary='vp-'+random(),json=JSON.stringify({...info,parents:['appDataFolder']});
  const body=new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${json}\r\n--${boundary}\r\nContent-Type: ${info.mimeType}\r\n\r\n`,bytes,`\r\n--${boundary}--`]);
  const headers={'Content-Type':'multipart/related; boundary='+boundary};
  return (await drive(env,refresh,now,google.upload+'?uploadType=multipart&fields='+fields,{method:'POST',headers,body})).json();
 }
 async function remove(env,refresh,now,id){
  try{await drive(env,refresh,now,google.files+'/'+id,{method:'DELETE'});}catch(error){if(!(error instanceof Failure)||error.code!=='missing')throw error;}
  return admissionReply(204);
 }
 // application/octet-stream without Content-Encoding: the page unpacks and checks the file itself.
 const passThrough=file=>new Response(file.body,{status:200,headers:{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store, no-transform',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Cross-Origin-Resource-Policy':'same-origin'}});
 /** The sync files, newest first; `name` finds one. */
 async function syncFiles(env,refresh,now,name){
  const files=[],q=`mimeType='${SYNC_TYPE}' and trashed=false`+(name?` and name='${name}'`:'');let page;
  do{
   const query=new URLSearchParams({spaces:'appDataFolder',pageSize:name?'1':'1000',orderBy:'modifiedTime desc',q,fields:'nextPageToken,files(id,name,md5Checksum)',...(page?{pageToken:page}:{})});
   const body=await (await drive(env,refresh,now,google.files+'?'+query)).json();
   for(const file of body.files??[])if(typeof file.id==='string'&&SYNC_NAME.test(file.name))files.push({id:file.id,name:file.name,version:String(file.md5Checksum??'')});
   page=name?undefined:body.nextPageToken;
  }while(page&&files.length<5000);
  return files;
 }
 async function sync(request,env,url,refresh,now){
  const part=url.pathname.slice('/api/sync'.length).replace(/^\//,'');
  if(!part)return request.method==='GET'?admissionReply(200,{files:await syncFiles(env,refresh,now)}):admissionReply(405,{code:'request'});
  if(request.method==='PUT'){
   if(!SYNC_NAME.test(part)||request.headers.get('content-type')!=='application/gzip')return admissionReply(400,{code:'request'});
   const bytes=await readBody(request,MAX_SYNC_BYTES);if(!bytes)return admissionReply(413,{code:'size'});
   if(bytes.length<18||bytes[0]!==31||bytes[1]!==139)return admissionReply(400,{code:'request'});
   const [held]=await syncFiles(env,refresh,now,part),fields='id,name,md5Checksum',over=request.headers.get('x-sync-over');
   // Drive has no conditional write. Comparing here leaves only the moment between this answer and the write below.
   if(over!==null&&over!==(held?.version||'none'))return admissionReply(409,{code:'changed'});
   const saved=held?await (await drive(env,refresh,now,google.upload+'/'+held.id+'?uploadType=media&fields='+fields,{method:'PATCH',headers:{'Content-Type':SYNC_TYPE},body:bytes})).json()
    :await create(env,refresh,now,{name:part,mimeType:SYNC_TYPE},bytes,fields);
   return admissionReply(held?200:201,{id:saved.id,name:part,version:String(saved.md5Checksum??'')});
  }
  if(!FILE_ID.test(part))return admissionReply(404,{code:'missing'});
  if(request.method==='GET')return passThrough(await drive(env,refresh,now,google.files+'/'+part+'?alt=media'));
  if(request.method==='DELETE')return remove(env,refresh,now,part);
  return admissionReply(405,{code:'request'});
 }
 async function replays(request,env,url,refresh,now){
  const id=url.pathname.slice('/api/replays'.length).replace(/^\//,'');
  if(!id&&request.method==='GET'){
   const page=url.searchParams.get('page');if(page!==null&&!PAGE_TOKEN.test(page))return admissionReply(400,{code:'request'});
   const query=new URLSearchParams({spaces:'appDataFolder',pageSize:String(PAGE),orderBy:'modifiedTime desc',q:`mimeType='${REPLAY_TYPE}' and trashed=false`,
    fields:'nextPageToken,files(id,size,description,appProperties)',...(page?{pageToken:page}:{})});
   const body=await (await drive(env,refresh,now,google.files+'?'+query)).json();
   return admissionReply(200,{replays:(body.files??[]).map(listed).filter(Boolean),next:typeof body.nextPageToken==='string'?body.nextPageToken:null});
  }
  if(!id&&request.method==='POST'){
   const session=request.headers.get('x-replay-session')??'',meta=replayMeta(request.headers.get('x-replay-meta'));
   if(!SESSION_ID.test(session)||!meta||request.headers.get('content-type')!=='application/gzip')return admissionReply(400,{code:'request'});
   const bytes=await readBody(request,MAX_REPLAY_BYTES);if(!bytes)return admissionReply(413,{code:'size'});
   if(bytes.length<18||bytes[0]!==31||bytes[1]!==139)return admissionReply(400,{code:'request'});
   // The same session twice (two tabs, a second press) stays one file.
   const existing=await find(env,refresh,now,session);if(existing)return admissionReply(200,{id:existing,session,bytes:bytes.length,...meta});
   const info={name:session+'.vpr',mimeType:REPLAY_TYPE,description:JSON.stringify(meta),appProperties:{session}};
   const saved=await create(env,refresh,now,info,bytes,'id');
   // Drive has no "create only if new". Two tabs may both have found nothing above: whoever did not come first takes
   // its own copy back, so one file stays. A request never deletes another's file.
   let kept=saved.id;try{kept=await find(env,refresh,now,session)??saved.id;
    if(kept!==saved.id)await drive(env,refresh,now,google.files+'/'+saved.id,{method:'DELETE'});}catch{/* saved all the same */}
   return admissionReply(kept===saved.id?201:200,{id:kept,session,bytes:bytes.length,...meta});
  }
  if(!FILE_ID.test(id))return admissionReply(id?404:405,{code:'missing'});
  if(request.method==='GET'){
   const file=await drive(env,refresh,now,google.files+'/'+id+'?alt=media');
   return passThrough(file);
  }
  if(request.method==='DELETE')return remove(env,refresh,now,id);
  return admissionReply(405,{code:'request'});
 }
 return async function handleAccount(request,env={},now=Date.now()){
  const url=new URL(request.url),path=url.pathname,seconds=Math.floor(now/1000);
  const ready=url.origin===origin&&typeof env.GOOGLE_CLIENT_ID==='string'&&!!env.GOOGLE_CLIENT_ID&&typeof env.GOOGLE_CLIENT_SECRET==='string'&&env.GOOGLE_CLIENT_SECRET.length>=16;
  if(path===CALLBACK)return ready&&request.method==='GET'?callback(request,env,now):admissionReply(404);
  if(path==='/api/account/link'){
   // Only a click on this site starts the flow, never another page's link.
   if(!ready||request.method!=='GET')return admissionReply(404);
   return request.headers.get('sec-fetch-site')==='same-origin'?link(env,now):redirect(origin+HOME);
  }
  // Everything below is a fetch from this site. Browsers send Origin on every method but GET.
  if(request.headers.get('sec-fetch-site')!=='same-origin'||request.method!=='GET'&&request.headers.get('origin')!==origin)return admissionReply(403,{code:'request'});
  const account=ready?await unseal(env.GOOGLE_CLIENT_SECRET,ACCOUNT_COOKIE,readCookie(request,ACCOUNT_COOKIE),seconds):null;
  if(path==='/api/account'){
   if(request.method==='GET'){
    if(!account)return admissionReply(200,{available:ready,linked:false});
    // Used within the half year: the link lasts another half year.
    return withCookie(admissionReply(200,{available:true,linked:true,email:account.email||null}),
     setCookie(ACCOUNT_COOKIE,await seal(env.GOOGLE_CLIENT_SECRET,ACCOUNT_COOKIE,{...account,exp:seconds+ACCOUNT_SECONDS}),ACCOUNT_SECONDS,'Strict'));
   }
   // Forgets the account in this browser. The saved replays and other browsers' links stay.
   if(request.method==='DELETE'){if(account)tokens.delete(account.refresh);return withCookie(admissionReply(204),dropAccount);}
   return admissionReply(405,{code:'request'});
  }
  const area=/^\/api\/(replays|sync)(?:\/|$)/.exec(path)?.[1];
  if(!area)return admissionReply(404,{code:'missing'});
  if(!ready)return admissionReply(503,{code:'setup'});
  if(!account)return admissionReply(401,{code:'relink'});
  if(!permit(account.refresh,120,now)||!await shared(env,account.refresh,request))return admissionReply(429,{code:'busy'});
  try{return await (area==='sync'?sync:replays)(request,env,url,account.refresh,now);}
  catch(error){
   const failure=error instanceof Failure?error:new Failure(502,'google'),reply=admissionReply(failure.status,{code:failure.code});
   return failure.code==='relink'?withCookie(reply,dropAccount):reply;
  }
 };
}
export const handleAccount=createAccountHandler();
