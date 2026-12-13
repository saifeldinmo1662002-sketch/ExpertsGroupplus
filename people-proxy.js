'use strict';
const https=require('node:https');
const UPSTREAM='people-web-production-08e86a4c.up.railway.app';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const kind='(?:departments|shifts|attendance|leave|expenses|performance|warnings|onboarding|announcements|payroll)';
const allowed=new RegExp('^(?:/|/(?:app/?|business-email\\.js|style\\.css|app\\.js|health)|/assets/egp-sidebar-(?:logo|mark)-(?:light|dark)\\.svg|/api/(?:public/config|auth/(?:register|login|forgot|complete|logout|change-password)|me|stats|attendance-summary|audit|integrations/crm(?:/(?:connect|disconnect))?|employees(?:/bulk|/'+uuid+'(?:/invite)?)?|records/'+kind+'(?:/'+uuid+')?))$');
const expanded=new RegExp(`^/api/(?:public/desktop(?:/(?:windows-x64|macos-arm64|macos-x64))?|workspace/(?:time-zone|roles(?:/${uuid})?|role-assignments/${uuid})|audit-history|employees/${uuid}/employment|management/(?:access|employees(?:/${uuid})?|attendance|leave(?:/${uuid})?|payroll|warnings|calendar|shifts(?:/${uuid})?)|schedule/(?:settings|default|holidays|adjustments|calendar|leave-preview|(?:holidays?|adjustments?)/${uuid}/end)|attendance-controls/(?:settings|lock|bulk|leave-preview)|approvals(?:/settings(?:/[a-z_-]+)?|/[a-z_-]+/[a-zA-Z0-9_~-]{1,100})?|leave-changes(?:/${uuid}/cancel)?|notifications(?:/read|/preferences)?|leave-policies|payroll-tools/(?:settings|components(?:/${uuid})?|preview|apply|payslip|payslips)|employee-profiles/(?:settings|fields|${uuid}(?:/history|/notes(?:/${uuid})?|/probation|/documents(?:/upload|/${uuid}(?:/file)?)?|/esign(?:/${uuid}/attach)?)?)|time-clock(?:/settings|/punch|/corrections(?:/${uuid})?)?|hr-reports(?:/export|/views(?:/${uuid})?)?|hr-import/(?:templates|history|preview|apply)|workflows(?:/test|/${uuid}|/(?:runs|tasks)/${uuid})?|crm-commissions|esign/settings)'use strict';
const https=require('node:https');
const UPSTREAM='people-web-production-08e86a4c.up.railway.app';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const kind='(?:departments|shifts|attendance|leave|expenses|performance|warnings|onboarding|announcements|payroll)';
const allowed=new RegExp('^(?:/|/(?:app/?|business-email\\.js|style\\.css|app\\.js|health)|/assets/egp-sidebar-(?:logo|mark)-(?:light|dark)\\.svg|/api/(?:public/config|auth/(?:register|login|forgot|complete|logout|change-password)|me|stats|attendance-summary|audit|integrations/crm(?:/(?:connect|disconnect))?|employees(?:/bulk|/'+uuid+'(?:/invite)?)?|records/'+kind+'(?:/'+uuid+')?))$');
);
function target(raw){
 const input=String(raw||''),m=input.match(/^\/people(?=\/|\?|$)/i);
 if(!m)return null;
 const rest=input.slice(m[0].length),p=rest.startsWith('/')?rest:'/'+rest,plain=p.split('?')[0];
 if(plain.includes('%')||plain.includes('\\')||plain.startsWith('//')||plain.split('/').some(s=>s==='.'||s==='..')||(!allowed.test(plain)&&!expanded.test(plain)))return null;
 return p;
}
// Preserve host-only, HttpOnly cookies and isolate them to the canonical People path.
function requestCookies(header){const values=String(header||'').split(';').map(v=>v.trim());return ['people_session_v2','people_session'].flatMap(name=>values.filter(v=>v.startsWith(name+'=')&&/^[a-f0-9]{64}$/.test(v.slice(name.length+1)))).join('; ')}
function responseCookies(headers){return (Array.isArray(headers)?headers:headers?[headers]:[]).flatMap(value=>{const m=String(value).match(/^(people_session(?:_v2)?)=([a-f0-9]{64}|)(?:;|$)/i);if(!m)return [];const clear=!m[2]||/;\s*Max-Age=0(?:;|$)/i.test(value);return [m[1].toLowerCase()+'='+(clear?'':m[2])+'; Path=/people; HttpOnly; Secure; SameSite=Lax; Max-Age='+(clear?0:28800)]})}
function sessionAuthorization(value){return typeof value==='string'&&/^Bearer [a-f0-9]{64}$/.test(value)?value:undefined}
function deletionPath(p){return new RegExp('^/api/(?:employees|records/(?:shifts|departments|leave|payroll|warnings)|workspace/roles|hr-reports/views)/'+uuid+'$').test(p)}
function proxy(req,res){
 const p=target(req.originalUrl);if(!p)return res.sendStatus(404);
 const api=p.startsWith('/api/'),safe=['GET','HEAD'].includes(req.method);
 const recordDelete=req.method==='DELETE'&&deletionPath(p);if(!safe&&(!api||(!['POST','PATCH'].includes(req.method)&&!recordDelete)))return res.sendStatus(405);
 const origin=req.headers.origin,fetchSite=req.headers['sec-fetch-site'];
 if(!safe&&((origin&&origin!=='https://www.expertsgp.com')||(fetchSite&&fetchSite!=='same-origin')))return res.sendStatus(403);
 const headers={host:UPSTREAM,'accept-encoding':'identity',...require('./tool-proxy-identity').headers(req,'PEOPLE_PROXY_KEY')};
 for(const k of ['content-type','content-length','accept','user-agent','if-none-match','if-modified-since','origin','sec-fetch-site'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
 // Only the People session is forwarded. Website, CRM, Desk and Sign cookies are never forwarded.
 const cookie=requestCookies(req.headers.cookie);
 if(api&&cookie)headers.cookie=cookie;
 if(api){const bearer=sessionAuthorization(req.headers.authorization);if(bearer)headers.authorization=bearer;if(req.headers['x-people-session-mode']==='browser')headers['x-people-session-mode']='browser';if(req.headers['x-people-employee-app']==='1')headers['x-people-employee-app']='1';}
 const upstream=https.request({hostname:UPSTREAM,port:443,method:req.method,path:p,headers,timeout:45000},r=>{
  res.statusCode=r.statusCode||502;
  for(const k of ['content-type','content-length','content-encoding','content-disposition','content-security-policy','referrer-policy','x-content-type-options','x-frame-options','cross-origin-resource-policy','cross-origin-opener-policy','etag','last-modified','ratelimit-policy','ratelimit-limit','ratelimit-remaining','ratelimit-reset','retry-after'])if(r.headers[k]!==undefined)res.setHeader(k,r.headers[k]);
  if(/^\/api\/auth\/(?:login|complete|logout|change-password)(?:\?|$)/.test(p)){
   const cookies=responseCookies(r.headers['set-cookie']);
   if(cookies.length)res.setHeader('Set-Cookie',cookies);
  }
  if(/^\/api\/public\/desktop\/(?:windows-x64|macos-arm64|macos-x64)(?:\?|$)/.test(p)&&r.headers.location){try{const target=new URL(r.headers.location);if(target.protocol==='https:'&&target.hostname.endsWith('.storageapi.dev'))res.setHeader('Location',target.href);else res.statusCode=502}catch{res.statusCode=502}}
  res.setHeader('Cache-Control','no-store');
  if(api||p==='/health')res.setHeader('X-Robots-Tag','noindex, nofollow');
  r.pipe(res);
 });
 upstream.on('timeout',()=>upstream.destroy(Error('People upstream timeout')));
 upstream.on('error',()=>{if(!res.headersSent)res.status(502).send('Experts GP People is temporarily unavailable.');else res.end()});
 req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
}
module.exports=proxy;module.exports.target=target;module.exports.requestCookies=requestCookies;module.exports.responseCookies=responseCookies;module.exports.sessionAuthorization=sessionAuthorization;

module.exports.deletionPath=deletionPath;
