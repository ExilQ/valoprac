import {createHash} from 'node:crypto';
// A stand-in for the parts of Google that worker/account.js uses: the token endpoint and Drive v3's app folder.
// Answers follow Google's published discovery document and error shapes; it is not a check against Google itself.
const SCOPE='https://www.googleapis.com/auth/drive.appdata';
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const fault=(status,reason)=>json(status,{error:{code:status,errors:[{reason}],message:reason}});
const md5=bytes=>createHash('md5').update(bytes).digest('hex');
const base64url=bytes=>Buffer.from(bytes).toString('base64url');
export function fakeGoogle({clientId,clientSecret}){
 const google={calls:[],files:new Map(),codes:new Map(),refresh:new Map(),access:new Map(),fail:null,scope:SCOPE,count:0};
 /** What the consent screen does when the player agrees: a code bound to the request. */
 google.consent=(address,email)=>{const q=new URL(address).searchParams,code='code/'+(++google.count);
  google.codes.set(code,{challenge:q.get('code_challenge'),redirect:q.get('redirect_uri'),email});return code;};
 const issue=email=>{const token='access-'+(++google.count);google.access.set(token,email);return token;};
 async function token(init){
  const q=new URLSearchParams(init.body.toString());
  if(q.get('client_id')!==clientId||q.get('client_secret')!==clientSecret)return json(401,{error:'invalid_client'});
  if(q.get('grant_type')==='refresh_token'){const email=google.refresh.get(q.get('refresh_token'));
   return email?json(200,{access_token:issue(email),expires_in:3599,scope:google.scope}):json(400,{error:'invalid_grant'});}
  const grant=google.codes.get(q.get('code'));google.codes.delete(q.get('code'));
  const digest=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(q.get('code_verifier')??''))));
  if(!grant||grant.redirect!==q.get('redirect_uri')||grant.challenge!==digest)return json(400,{error:'invalid_grant'});
  const refresh='1//refresh-'+(++google.count);google.refresh.set(refresh,grant.email);
  return json(200,{access_token:issue(grant.email),refresh_token:refresh,expires_in:3599,scope:google.scope});
 }
 async function upload(init,owner){
  const type=init.headers['Content-Type'],boundary=type.match(/^multipart\/related; boundary=(.+)$/)[1];
  const body=Buffer.from(await new Response(init.body).arrayBuffer()),mark=Buffer.from('--'+boundary),head=Buffer.from('\r\n\r\n');
  const parts=[];for(let at=body.indexOf(mark);;){const next=body.indexOf(mark,at+mark.length);if(next<0)break;
   const part=body.subarray(at+mark.length+2,next-2);parts.push(part.subarray(part.indexOf(head)+4));at=next;}
  const info=JSON.parse(parts[0].toString('utf8')),id='file_'+String(++google.count).padStart(12,'0');
  google.files.set(id,{id,owner,...info,size:String(parts[1].length),bytes:Uint8Array.from(parts[1]),order:google.count,
   createdTime:new Date(1_800_000_000_000+google.count).toISOString()});
  return json(200,{id,name:info.name,md5Checksum:md5(parts[1])});
 }
 google.fetch=async(address,init={})=>{
  const url=new URL(address),method=init.method??'GET';google.calls.push(method+' '+url.pathname);
  if(google.fail){const answer=google.fail(url,method);if(answer)return answer;}
  if(url.host==='oauth2.googleapis.com')return token(init);
  const owner=google.access.get((init.headers?.Authorization??'').replace('Bearer ',''));if(!owner)return fault(401,'authError');
  if(url.pathname==='/drive/v3/about')return json(200,{user:{emailAddress:owner}});
  if(url.pathname==='/upload/drive/v3/files')return upload(init,owner);
  if(url.pathname.startsWith('/upload/drive/v3/files/')&&method==='PATCH'){
   const held=google.files.get(url.pathname.split('/').at(-1));if(!held||held.owner!==owner)return fault(404,'notFound');
   held.bytes=new Uint8Array(await new Response(init.body).arrayBuffer());held.size=String(held.bytes.length);held.order=++google.count;
   return json(200,{id:held.id,name:held.name,md5Checksum:md5(held.bytes)});
  }
  if(url.pathname==='/drive/v3/files'){
   if(url.searchParams.get('spaces')!=='appDataFolder')return json(200,{files:[]});
   const q=url.searchParams.get('q')??'',ask=pattern=>q.match(pattern)?.[1];
   const session=ask(/value='([^']+)'/),type=ask(/mimeType='([^']+)'/),name=ask(/name='([^']+)'/),size=Number(url.searchParams.get('pageSize')),from=Number(url.searchParams.get('pageToken')??0);
   const all=[...google.files.values()].filter(f=>f.owner===owner&&(!session||f.appProperties?.session===session)&&(!type||f.mimeType===type)&&(!name||f.name===name)).sort((a,b)=>b.order-a.order);
   return json(200,{files:all.slice(from,from+size).map(f=>({id:f.id,name:f.name,size:f.size,md5Checksum:md5(f.bytes),description:f.description,appProperties:f.appProperties,createdTime:f.createdTime})),...(from+size<all.length?{nextPageToken:String(from+size)}:{})});
  }
  const file=google.files.get(url.pathname.split('/').at(-1));if(!file||file.owner!==owner)return fault(404,'notFound');
  if(method==='DELETE'){google.files.delete(file.id);return new Response(null,{status:204});}
  return new Response(file.bytes,{headers:{'Content-Type':'application/gzip'}});
 };
 return google;
}
