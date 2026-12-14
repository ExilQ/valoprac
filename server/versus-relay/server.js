// VALOPRAC real-time 1:1 relay server (Railway). See relay.js.
import http from 'node:http';
import {attachRelay} from './relay.js';

const port=Number(process.env.PORT)||8080;
const server=http.createServer((request,response)=>{
 const path=(request.url??'/').split('?')[0];
 if(path==='/health'){response.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});response.end('ok');return;}
 if(path==='/api/versus'||path==='/versus'){response.writeHead(426,{'Content-Type':'text/plain; charset=utf-8',Upgrade:'websocket'});response.end('웹소켓 연결이 필요합니다.');return;}
 response.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});response.end('VALOPRAC 1:1 relay');
});
// slow or half-open HTTP requests are dropped quickly instead of
// holding a connection for Node's defaults (60 s headers, 300 s request).
server.headersTimeout=10000;server.requestTimeout=10000;server.keepAliveTimeout=5000;
server.maxHeadersCount=64;
const relay=attachRelay(server);
server.listen(port,'::',()=>console.log(`versus relay listening on ${port}`));
const stop=()=>{relay.close();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000).unref();};
process.on('SIGTERM',stop);process.on('SIGINT',stop);
