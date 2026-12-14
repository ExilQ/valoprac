import {test} from 'node:test';import assert from 'node:assert/strict';
import {clientAddress,RateWindow,CONNECTS_PER_MINUTE} from './limits.js';
// Security: address and connection-rate checks of the relay.

test('the address comes from Railway, never from a forwarded header the client wrote',()=>{
 assert.equal(clientAddress({'x-real-ip':'203.0.113.7','x-forwarded-for':'1.2.3.4'},'10.0.0.2'),'203.0.113.7');
 assert.equal(clientAddress({'x-forwarded-for':'1.2.3.4, 203.0.113.7'},'10.0.0.2'),'10.0.0.2');
 assert.equal(clientAddress({'x-real-ip':'not-an-address'},'10.0.0.2'),'10.0.0.2');
 assert.equal(clientAddress({'x-real-ip':'2001:db8::1'},'10.0.0.2'),'2001:db8::1');
 assert.equal(clientAddress({},undefined),'unknown');
});
test('connections per address are counted per minute and start again the next minute',()=>{
 let now=0;const rate=new RateWindow(CONNECTS_PER_MINUTE,{now:()=>now});
 for(let i=0;i<CONNECTS_PER_MINUTE;i++)assert.equal(rate.allow('a'),true);
 assert.equal(rate.allow('a'),false);assert.equal(rate.allow('b'),true);
 now=60000;assert.equal(rate.allow('a'),true);
});
test('a flood of new addresses cannot grow the table without bound',()=>{
 let now=0;const rate=new RateWindow(5,{maxKeys:3,now:()=>now});
 for(const k of ['a','b','c'])assert.equal(rate.allow(k),true);
 assert.equal(rate.allow('d'),false);assert.equal(rate.counts.size,3);
 now=60000;assert.equal(rate.allow('d'),true);assert.equal(rate.counts.size,1);
});
