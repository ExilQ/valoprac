// VALOPRAC ranking service (Railway): checks the daily challenge's scores. See README.md.
import http from 'node:http';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createApp} from './app.js';
import {Store} from './store.js';

const port=Number(process.env.PORT)||8090,folder=process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.DATA_DIR||'./data';
// 13.56: without a volume every deploy starts an empty board, and without RANKING_SECRET a new secret is made with the
// data (lost with it). Both are said at start-up and on /health, so a setup that loses data shows.
const kept=!!(process.env.RAILWAY_VOLUME_MOUNT_PATH||process.env.DATA_DIR),signed=(process.env.RANKING_SECRET??'').length>=32;
if(!kept)console.warn('ranking: no volume (RAILWAY_VOLUME_MOUNT_PATH or DATA_DIR): the board is lost at every deploy');
if(!signed)console.warn('ranking: RANKING_SECRET is missing or shorter than 32 characters: tickets depend on a secret kept with the data');
mkdirSync(folder,{recursive:true});
const store=new Store(join(folder,'ranking.db'));
const app=createApp({store,secret:process.env.RANKING_SECRET||undefined,adminToken:process.env.ADMIN_TOKEN??'',allowLocal:process.env.ALLOW_LOCAL_ORIGINS==='1',
 version:process.env.RAILWAY_GIT_COMMIT_SHA||null,
 health:()=>`ok${kept?'':' no-volume'}${signed?'':' no-secret'}`});
const server=http.createServer((request,response)=>{app.handle(request,response).catch(error=>{console.error(error);response.destroy();});});
server.headersTimeout=10000;server.requestTimeout=30000;server.keepAliveTimeout=5000;server.maxHeadersCount=64;server.maxConnections=500;
server.listen(port,process.env.HOST||'::',()=>console.log(`ranking service listening on ${port}`));
// Midnight and the deletions are due whether or not anyone asks.
const tick=setInterval(()=>app.today(),60_000);
const stop=()=>{clearInterval(tick);app.checker.close();server.close(()=>{store.close();process.exit(0);});setTimeout(()=>process.exit(0),3000).unref();};
process.on('SIGTERM',stop);process.on('SIGINT',stop);
