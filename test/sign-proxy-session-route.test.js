'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const proxy=require('../sign-proxy');

test('legacy signed-in app URL redirects to canonical eSign route without losing query',()=>{
 const called=[];
 proxy({method:'GET',originalUrl:'/e-sign/app?view=Documents&document=test'},{redirect:(status,url)=>called.push({status,url})});
 assert.deepEqual(called,[{status:308,url:'/eSign/app?view=Documents&document=test'}]);
});
test('landing and recipient signing routes remain supported',()=>{
 assert.equal(proxy.target('/e-sign'),'/');
 assert.equal(proxy.target('/e-sign/sign'),'/sign');
 assert.equal(proxy.target('/eSign/app'),'/app');
});
