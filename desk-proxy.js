'use strict';
const https=require('node:https');
const UPSTREAM='desk-web-production-3c9ef1dd.up.railway.app';
function target(raw){
 const input=String(raw||''),m=input.match(/^\/desk(?=\/|\?|$)/);
 if(!m)return null;
 const rest=input.slice(m[0].length),path=rest.startsWith('/')?rest:'/'+rest,plain=path.split('?')[0];
 if(plain.includes('%')||plain.includes('\\')||plain.startsWith('//')||plain.split('/').some(p=>p==='.'||p==='..'))return null;
 if(!/^(?:\/|\/(?:app\/?|business-email\.js|landing\.js|landing\.css|style\.css|app\.js|ticket-views\.js|health)|\/assets\/(?:logo-light\.svg|logo-dark\.svg|egp-favicon\.png)|\/api\/(?:auth\/(?:register|login|logout|verify|resend-verification|forgot-password|reset-password|change-password)|public\/config|me|stats|reports\/overview|customers|employees(?:\/[0-9a-fA-F-]{36})?|stages|integrations\/crm(?:\/(?:connect|disconnect))?|tickets(?:\/[0-9a-fA-F-]{36}(?:\/(?:notes(?:\/[0-9a-fA-F-]{36}\/pin)?|tasks(?:\/[0-9a-fA-F-]{36})?|crm-client|stage))?)?))$/.test(plain))return null;
 return path;
}
function proxy(req,res){
 const path=target(req.originalUrl);if(!path)return res.sendStatus(404);
 const api=path.startsWith('/api/'),safe=['GET','HEAD'].includes(req.method);
 const route=path.split('?')[0];
 if ((route==='/api/reports/overview'&&!safe)||
     (/^\/api\/tickets\/[0-9a-fA-F-]{36}\/notes\/[0-9a-fA-F-]{36}\/pin$/.test(route)&&req.method!=='PATCH')||
     (/^\/api\/tickets\/[0-9a-fA-F-]{36}\/tasks$/.test(route)&&req.method!=='POST')||
     (/^\/api\/tickets\/[0-9a-fA-F-]{36}\/tasks\/[0-9a-fA-F-]{36}$/.test(route)&&req.method!=='PATCH')||
     (/^\/api\/tickets\/[0-9a-fA-F-]{36}\/stage$/.test(route)&&req.method!=='PATCH')||
     (/^\/api\/employees\/[0-9a-fA-F-]{36}$/.test(route)&&req.method!=='PATCH'))return res.sendStatus(405);
 const stageUpdate=req.method==='PUT'&&path.split('?')[0]==='/api/stages';
 if(!safe&&!stageUpdate&&(!api||!['POST','PATCH'].includes(req.method)))return res.sendStatus(405);
 if(!safe){const origin=req.headers.origin;if(origin&&origin!=='https://www.expertsgp.com'&&origin!=='https://expertsgp.com')return res.sendStatus(403);if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return res.sendStatus(403);}
 const headers={host:UPSTREAM,'accept-encoding':'identity',...require('./tool-proxy-identity').headers(req,'DESK_PROXY_KEY')};
 for(const k of ['content-type','content-length','accept','user-agent','if-none-match','if-modified-since'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
 // Do not expose website, CRM or E-Sign sessions to the independent Desk service.
 const cookie=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>/^desk_session=[a-f0-9]{64}$/.test(v));
 if(api&&cookie)headers.cookie=cookie;
 if(req.egpProductSeo&&req.method==='GET'){delete headers['if-none-match'];delete headers['if-modified-since'];}
 const upstream=https.request({hostname:UPSTREAM,port:443,method:req.method,path,headers,timeout:45000},r=>{
  res.statusCode=r.statusCode||502;
  for(const k of ['content-type','content-length','content-encoding','content-security-policy','referrer-policy','x-content-type-options','x-frame-options','cross-origin-resource-policy','etag','last-modified'])if(r.headers[k]!==undefined)res.setHeader(k,r.headers[k]);
  if(/^\/api\/auth\/(?:login|register|logout|verify|reset-password|change-password)(?:\?|$)/.test(path)){
   const cookies=(r.headers['set-cookie']||[]).filter(v=>/^desk_session=(?:[a-f0-9]{64})?;/i.test(v)).map(v=>v.replace(/Path=\/desk(?=;|$)|Path=\/(?=;|$)/i,'Path=/desk'));
   if(cookies.length)res.setHeader('Set-Cookie',cookies);
  }
  res.setHeader('Cache-Control','no-store');if(path!=='/'&&!path.startsWith('/?'))res.setHeader('X-Robots-Tag','noindex, nofollow');if(!require('./crm-seo').sendProductSeo('desk',req,res,r,path))r.pipe(res);
 });
 upstream.on('timeout',()=>upstream.destroy(Error('upstream timeout')));
 upstream.on('error',()=>{if(!res.headersSent)res.status(502).send('Experts GP Desk is temporarily unavailable.');else res.end();});
 req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
}
module.exports=proxy;module.exports.target=target;
