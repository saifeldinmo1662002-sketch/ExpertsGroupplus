'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {securityHeaders,blockPrivatePaths,privateApi,fixedWindowLimit,safeError,csvCell}=require('./security-baseline.cjs');
function response(){const headers={};return {headers,statusCode:200,body:null,
  getHeader(k){return headers[k.toLowerCase()]}, setHeader(k,v){headers[k.toLowerCase()]=v},
  status(n){this.statusCode=n;return this}, send(v){this.body=v;return this},json(v){this.body=v;return this}}}
test('headers, existing stronger policies, and private caching',()=>{
 let r=response();r.setHeader('X-Frame-Options','DENY');securityHeaders({secure:true},r,()=>{});
 assert.equal(r.getHeader('X-Frame-Options'),'DENY');
 assert.equal(r.getHeader('X-Content-Type-Options'),'nosniff');
 privateApi({},r,()=>{});assert.equal(r.getHeader('Cache-Control'),'no-store');
});
test('private path denial, encoded path, and public certificate challenge',()=>{
 for(const path of ['/.git/config','/CRM/.env.local','/%2eenv','/assets/.ssh/id_rsa','/.npmrc']){
  let r=response();blockPrivatePaths({path},r,()=>assert.fail('private path reached router'));assert.equal(r.statusCode,404);}
 for(const path of ['/.well-known/acme-challenge/x','/eSign/app','/people/api/health','/assets/logo.svg']){
  let ok=false;blockPrivatePaths({path},response(),()=>ok=true);assert.ok(ok);}
 let r=response();blockPrivatePaths({path:'/%xx'},r,()=>assert.fail());assert.equal(r.statusCode,400);
});
test('fixed-window throttling, separate clients, capacity, expiry and retry-after',()=>{
 let time=0;const limiter=fixedWindowLimit({max:2,windowMs:1000,key:req=>req.ip,now:()=>time,maxKeys:2});
 const hit=ip=>{let r=response();limiter({ip},r,()=>{});return r};
 assert.equal(hit('a').statusCode,200);assert.equal(hit('a').statusCode,200);
 let blocked=hit('a');assert.equal(blocked.statusCode,429);assert.equal(blocked.getHeader('Retry-After'),'1');
 assert.equal(hit('b').statusCode,200);assert.equal(hit('c').statusCode,429);
 time=1001;assert.equal(hit('c').statusCode,200);
});
test('error fallback hides details and preserves parser status',()=>{
 let r=response();safeError({status:413,message:'private payload'},{},r,()=>assert.fail());
 assert.equal(r.statusCode,413);assert.equal(r.body.error,'Request too large.');assert.ok(r.body.requestId);
});
test('spreadsheet formula escaping preserves quoted and numeric cells',()=>{
 assert.equal(csvCell('=SUM(A1:A3)'),'"\'=SUM(A1:A3)"');
 assert.equal(csvCell('  +1'),'"\'  +1"');
 assert.equal(csvCell('a"b'),'"a""b"');
 assert.equal(csvCell(-5),'"-5"');assert.equal(csvCell(null),'""');
});
