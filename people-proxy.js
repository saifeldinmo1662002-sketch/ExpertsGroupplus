'use strict';
const https=require('node:https');
const UPSTREAM='people-web-production-08e86a4c.up.railway.app';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const kind='(?:departments|shifts|attendance|leave|expenses|performance|warnings|onboarding|announcements|payroll)';
const allowed=new RegExp('^(?:/|/(?:app/?|business-email\\.js|style\\.css|app\\.js|health)|/assets/egp-sidebar-(?:logo|mark)-(?:light|dark)\\.svg|/api/(?:public/config|auth/(?:register|login|forgot|complete|logout|change-password)|me|stats|audit|integrations/crm(?:/(?:connect|disconnect))?|employees(?:/'+uuid+'(?:/invite)?)?|records/'+kind+'(?:/'+uuid+')?))$');
function target(raw){
 const input=String(raw||''),m=input.match(/^\/people(?=\/|\?|$)/i);
 if(!m)return null;
 const rest=input.slice(m[0].length),p=rest.startsWith('/')?rest:'/'+rest,plain=p.split('?')[0];
 if(plain.includes('%')||plain.includes('\\')||plain.startsWith('//')||plain.split('/').some(s=>s==='.'||s==='..')||!allowed.test(plain))return null;
 return p;
}
function proxy(req,res){
 const p=target(req.originalUrl);if(!p)return res.sendStatus(404);
 const api=p.startsWith('/api/'),safe=['GET','HEAD'].includes(req.method);
 if(!safe&&(!api||!['POST','PATCH'].includes(req.method)))return res.sendStatus(405);
 const origin=req.headers.origin,fetchSite=req.headers['sec-fetch-site'];
 if(!safe&&((origin&&origin!=='https://www.expertsgp.com')||(fetchSite&&fetchSite!=='same-origin')))return res.sendStatus(403);
 const headers={host:UPSTREAM,'accept-encoding':'identity',...require('./tool-proxy-identity').headers(req,'PEOPLE_PROXY_KEY')};
 for(const k of ['content-type','content-length','accept','user-agent','if-none-match','if-modified-since','origin','sec-fetch-site'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
 // Only the People session is forwarded. Website, CRM, Desk and Sign cookies are never forwarded.
 const cookie=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>/^people_session=[a-f0-9]{64}$/.test(v));
 if(api&&cookie)headers.cookie=cookie;
 if(cookie&&/^\/People(?:\/|$)/.test(req.originalUrl))res.setHeader('Set-Cookie',cookie+'; Path=/people; HttpOnly; Secure; SameSite=Lax');
 const upstream=https.request({hostname:UPSTREAM,port:443,method:req.method,path:p,headers,timeout:45000},r=>{
  res.statusCode=r.statusCode||502;
  for(const k of ['content-type','content-length','content-encoding','content-security-policy','referrer-policy','x-content-type-options','x-frame-options','cross-origin-resource-policy','cross-origin-opener-policy','etag','last-modified','ratelimit-policy','ratelimit-limit','ratelimit-remaining','ratelimit-reset','retry-after'])if(r.headers[k]!==undefined)res.setHeader(k,r.headers[k]);
  if(/^\/api\/auth\/(?:login|complete|logout|change-password)(?:\?|$)/.test(p)){
   const cookies=(r.headers['set-cookie']||[]).filter(v=>/^people_session=(?:[a-f0-9]{64})?;/i.test(v)).map(v=>v.replace(/Path=\/(?=;|$)/i,'Path=/people'));
   if(cookies.length)res.setHeader('Set-Cookie',cookies);
  }
  res.setHeader('Cache-Control','no-store');
  if(api||p==='/health')res.setHeader('X-Robots-Tag','noindex, nofollow');
  r.pipe(res);
 });
 upstream.on('timeout',()=>upstream.destroy(Error('People upstream timeout')));
 upstream.on('error',()=>{if(!res.headersSent)res.status(502).send('Experts GP People is temporarily unavailable.');else res.end()});
 req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
}
module.exports=proxy;module.exports.target=target;
