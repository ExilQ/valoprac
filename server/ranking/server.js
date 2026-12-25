// VALOPRAC ranking service (Railway): checks the daily challenge's scores. See README.md.
import http from 'node:http';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createApp} from './app.js';
import {Store} from './store.js';

const port=Number(process.env.PORT)||8090,folder=process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.DATA_DIR||'./data';
mkdirSync(folder,{recursive:true});
const store=new Store(join(folder,'ranking.db'));
const app=createApp({store,secret:process.env.RANKING_SECRET||undefined,adminToken:process.env.ADMIN_TOKEN??'',allowLocal:process.env.ALLOW_LOCAL_ORIGINS==='1'});
const server=http.createServer((request,response)=>{app.handle(request,response).catch(error=>{console.error(error);response.destroy();});});
server.headersTimeout=10000;server.requestTimeout=30000;server.keepAliveTimeout=5000;server.maxHeadersCount=64;server.maxConnections=500;
server.listen(port,process.env.HOST||'::',()=>console.log(`ranking service listening on ${port}`));
// Midnight and the deletions are due whether or not anyone asks.
const tick=setInterval(()=>app.today(),60_000);
const stop=()=>{clearInterval(tick);app.checker.close();server.close(()=>{store.close();process.exit(0);});setTimeout(()=>process.exit(0),3000).unref();};
process.on('SIGTERM',stop);process.on('SIGINT',stop);
