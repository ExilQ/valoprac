// Plays one submitted replay at a time, away from the thread that answers requests.
import {parentPort} from 'node:worker_threads';
import {verifyFile} from './dist/verifier.js';

parentPort.on('message',async({file,day,seed})=>{
 let verdict;try{verdict=await verifyFile(new Uint8Array(file),day,seed);}catch{verdict={ok:false,reason:'file'};}
 parentPort.postMessage(verdict);
});
parentPort.postMessage('ready');
