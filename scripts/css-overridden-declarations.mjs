// Finds style declarations that can never apply because a later rule with the
// same selector, in the same @media/@supports context, sets the same property
// on every page that loads the earlier one. `--write` removes them.
//
// A declaration is reported only when removing it cannot change any page:
// - same selector text and the same chain of conditional at-rules, so the
//   later rule matches the same elements with the same specificity;
// - the later one is not weaker (!important beats normal, never the reverse);
// - both sit outside @layer, @keyframes and similar blocks;
// - neither value uses a feature an older browser may drop (then the earlier
//   one is a deliberate fallback), and the property is not vendor-prefixed;
// - across files, every entry page that loads the earlier file also loads the
//   later file after it.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const postcss=require(require.resolve('postcss',{paths:[join(process.cwd(),'node_modules/.pnpm/node_modules'),process.cwd()]}));

const ROOT='src';
const ENTRIES=['src/main.tsx','src/dev/ui-audit.tsx','src/dev/hud.tsx','src/dev/replay.tsx','src/dev/scenario.tsx'];
const RISKY=/\b(?:[sld]v[hwib]|dv(?:min|max)|cq[iwhb]|cqmin|cqmax)\b|color-mix\(|okl(?:ch|ab)\(|\blab\(|\blch\(|light-dark\(|anchor|-webkit-|-moz-|-ms-|\bnesting\b/i;
const CONDITIONAL=new Set(['media','supports','container']);

function cssFiles(dir){const out=[];for(const d of readdirSync(dir,{withFileTypes:true})){const p=join(dir,d.name);if(d.isDirectory())out.push(...cssFiles(p));else if(p.endsWith('.css'))out.push(p);}return out;}
export function entryOrder(entry){
 const text=readFileSync(entry,'utf8'),base=entry.split('/').slice(0,-1).join('/');
 return [...text.matchAll(/\bimport\s+'([^']+\.css)'/g)].map(m=>join(base,m[1]));
}
const orders=ENTRIES.map(entryOrder);
/** True when every entry that loads `earlier` also loads `later` after it. */
function laterAlwaysFollows(earlier,later){
 return orders.every(list=>{const a=list.indexOf(earlier);if(a<0)return true;const b=list.indexOf(later);return b>a;});
}
const ordered=orders[0];

function context(node){
 const chain=[];
 for(let p=node.parent;p&&p.type!=='root';p=p.parent){
  if(p.type!=='atrule')return null;
  if(!CONDITIONAL.has(p.name))return null;
  chain.unshift(`@${p.name} ${p.params.replace(/\s+/g,' ').trim()}`);
 }
 return chain.join(' > ');
}
const norm=s=>s.replace(/\s+/g,' ').replace(/\s*([>+~,])\s*/g,'$1').trim();

export function findOverridden(files=cssFiles(ROOT)){
 const roots=new Map(files.map(f=>[f,postcss.parse(readFileSync(f,'utf8'),{from:f})]));
 const entries=[];
 for(const [file,root] of roots){
  root.walkRules(rule=>{
   const ctx=context(rule);if(ctx===null)return;
   const key=ctx+' | '+norm(rule.selector);
   rule.each(decl=>{if(decl.type!=='decl')return;entries.push({file,rule,decl,key,prop:decl.prop.toLowerCase(),important:!!decl.important});});
  });
 }
 const dead=[];
 const byKey=new Map();
 for(const e of entries){const k=e.key+' | '+e.prop;(byKey.get(k)??byKey.set(k,[]).get(k)).push(e);}
 for(const list of byKey.values()){
  if(list.length<2)continue;
  for(const e of list){
   if(e.prop.startsWith('-')&&!e.prop.startsWith('--')||RISKY.test(e.decl.value))continue;
   const winner=list.find(o=>o!==e&&o.rule!==e.rule&&!RISKY.test(o.decl.value)&&(o.important||!e.important)&&comesAfter(o,e));
   if(winner)dead.push({...e,winner});
  }
 }
 return {roots,dead};
}
function comesAfter(o,e){
 if(o.file===e.file)return o.decl.source.start.offset>e.decl.source.start.offset;
 const a=ordered.indexOf(e.file),b=ordered.indexOf(o.file);
 return a>=0&&b>a&&laterAlwaysFollows(e.file,o.file);
}

if(import.meta.url===`file://${process.argv[1]}`){
 const {roots,dead}=findOverridden();
 const bytes=dead.reduce((n,d)=>n+d.decl.toString().length+1,0);
 for(const d of dead.slice(0,process.argv.includes('--all')?undefined:40))console.log(`${relative('.',d.file)}:${d.decl.source.start.line}  ${d.key.split(' | ').pop()} { ${d.decl.toString()} }  -> ${relative('.',d.winner.file)}:${d.winner.decl.source.start.line}`);
 console.log(JSON.stringify({overridden:dead.length,files:new Set(dead.map(d=>d.file)).size,bytes}));
 if(process.argv.includes('--write')){
  for(const d of dead){const rule=d.decl.parent;d.decl.remove();if(rule&&rule.nodes&&rule.nodes.length===0){let p=rule.parent;rule.remove();while(p&&p.type==='atrule'&&p.nodes&&p.nodes.length===0){const up=p.parent;p.remove();p=up;}}}
  for(const [file,root] of roots){const before=readFileSync(file,'utf8'),after=root.toString();if(after!==before)writeFileSync(file,after);}
 }
}
