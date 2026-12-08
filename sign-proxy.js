'use strict';
const https=require('node:https');
const UPSTREAM='sign-web-production-6236b704.up.railway.app';
function target(raw){const input=String(raw||''),prefix=input.match(/^\/(?:eSign|e-sign)(?=\/|\?|$)/i);if(!prefix)return null;const path=input.slice(prefix[0].length)||'/';const plain=path.split('?')[0];if(!plain.startsWith('/')||plain.startsWith('//')||plain.includes('\\')||plain.includes('%')||plain.split('/').some(p=>p==='.'||p==='..'))return null;return /^(?:\/|\/sign|\/(?:app\.js|startup\.js|styles\.css|favicon\.svg|logo-(?:light|dark)\.svg)|\/api(?:\/[a-zA-Z0-9_-]+)*|\/pdfjs-legacy\/(?:pdf|pdf\.worker)\.mjs|\/pdfjs-(?:fonts|cmaps)\/[a-zA-Z0-9_.-]+)$/.test(plain)?path:null;}
function proxy(req,res){
 const path=target(req.originalUrl);if(!path)return res.sendStatus(404);
 if(!['GET','HEAD','POST','PATCH','DELETE'].includes(req.method))return res.sendStatus(405);
 if(!path.startsWith('/api/')&&!['GET','HEAD'].includes(req.method))return res.sendStatus(405);
 // Never forward main-site cookies or unrelated headers to the independent service.
 const headers={host:UPSTREAM,'accept-encoding':'identity'};
 for(const k of ['authorization','content-type','content-length','accept','user-agent','range','if-none-match','if-modified-since'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
 const upstream=https.request({hostname:UPSTREAM,port:443,method:req.method,path,headers,timeout:45000},r=>{
  res.statusCode=r.statusCode||502;
  for(const k of ['content-type','content-length','content-encoding','content-disposition','content-security-policy','referrer-policy','x-content-type-options','x-frame-options','etag','last-modified','accept-ranges','content-range'])if(r.headers[k]!==undefined)res.setHeader(k,r.headers[k]);
  if(r.headers.location&&/^https:\/\/www\.expertsgp\.com\/eSign\/\?mail=(connected|invalid|cancelled|mismatch|permission|failed)$/.test(r.headers.location))res.setHeader('Location',r.headers.location);
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');r.pipe(res);
 });
 upstream.on('timeout',()=>upstream.destroy(Error('upstream timeout')));
 upstream.on('error',()=>{if(!res.headersSent)res.status(502).send('Experts GP Sign is temporarily unavailable.');else res.end();});
 req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
}
module.exports=proxy;module.exports.target=target;
