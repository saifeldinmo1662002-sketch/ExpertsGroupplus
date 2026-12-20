'use strict';
const crypto=require('node:crypto');
const E=require('./engine');
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0;
const term=v=>E.words(v).join(' ');
function searchSnapshot(rows,startDate,endDate){
 const map=new Map();
 for(const r of (Array.isArray(rows)?rows:[]).slice(0,1000)){
  const page=E.sitePath(r.page||r.keys?.[0]||'');
  const query=E.clean(r.query||r.keys?.[1],160);
  if(!page||!query||/^site:/i.test(query)||!term(query))continue;
  const lang=/[\u0600-\u06FF]/u.test(query)?'ar':'en',impressions=num(r.impressions),clicks=Math.min(impressions,num(r.clicks)),position=num(r.position);
  if(!impressions)continue;
  const k=page+'|'+term(query),old=map.get(k);
  if(old){old.impressions+=impressions;old.clicks+=clicks;old.weight+=position*impressions}
  else map.set(k,{page,query,lang,impressions,clicks,weight:position*impressions});
 }
 const entries=[...map.values()].map(({weight,...r})=>({...r,ctr:r.clicks/r.impressions,position:weight/r.impressions})).sort((a,b)=>b.impressions-a.impressions||a.position-b.position).slice(0,200);
 return {startDate,endDate,updatedAt:E.when(),rows:entries}
}
function intent(query){
 const q=term(query);
 if(/\b(price|pricing|cost|buy|quote|trial|demo|pricing)\b|سعر|تكلفة|شراء|عرض سعر/u.test(q))return 'transactional';
 if(/\b(how|what|guide|why|tips|definition|tutorial)\b|كيفية|ما هو|دليل|كيف/u.test(q))return 'informational';
 if(/\b(login|sign in|official|website)\b|تسجيل الدخول/u.test(q))return 'navigational';
 return 'commercial';
}
function cluster(path){const x=path.split('/').filter(Boolean).at(-1);return ['en','ar'].includes(x)?'company':x==='CRM'?'crm':x||'company'}
function opportunities(snapshot,s){
 const rows=snapshot?.rows||[],groups=new Map();
 for(const r of rows){
  const k=r.lang+'|'+term(r.query);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)
 }
 return [...groups.values()].map(g=>{
  const impressions=g.reduce((n,r)=>n+r.impressions,0),clicks=g.reduce((n,r)=>n+r.clicks,0),position=g.reduce((n,r)=>n+r.position*r.impressions,0)/impressions;
  const best=g.slice().sort((a,b)=>b.impressions-a.impressions)[0],existing=s.keywords.find(k=>k.lang===best.lang&&term(k.phrase)===term(best.query));
  const ctr=clicks/impressions,reason=g.length>1?'Multiple pages appearing — check search intent overlap':position>=5&&position<=20&&impressions>=2?'Near first-page opportunity':impressions>=5&&ctr<.03?'Review search snippet and intent':'Observed query — review relevance';
  return {query:best.query,lang:best.lang,page:best.page,impressions,clicks,ctr,position,pages:g.map(r=>r.page),reason,existing:!!existing,intent:intent(best.query),cluster:cluster(best.page)}
 }).sort((a,b)=>(b.impressions-a.impressions)||(a.position-b.position)).slice(0,100)
}
function importQueries(s,keys){
 const wanted=new Set((Array.isArray(keys)?keys:[]).slice(0,50));
 const rows=opportunities(s.search,s).filter(r=>wanted.has(r.lang+'|'+term(r.query)));
 let count=0;
 for(const r of rows){
  if(s.keywords.some(k=>k.lang===r.lang&&term(k.phrase)===term(r.query)))continue;
  if(s.keywords.length>=250)break;
  const k=E.mutate(s,'keyword',{phrase:r.query,lang:r.lang,cluster:r.cluster,intent:r.intent,source:'Google Search Console '+s.search.startDate+' to '+s.search.endDate,notes:'Observed: '+r.impressions+' impressions, '+r.clicks+' clicks, average position '+r.position.toFixed(1)+'. This is website search performance, not monthly keyword search volume.'});
  count++
 }
 return {count}
}
function fingerprint(i){return crypto.createHash('sha256').update(JSON.stringify([i.status,i.title,i.description,i.h1,i.canonical,i.robots,i.excerpt,i.links,i.headings,i.hreflang])).digest('hex')}
function mergeScan(s,items){
 const last=new Map(s.inventory.map(x=>[x.path,x]));
 for(const item of items){
  const old=last.get(item.path);
  const hash=fingerprint(item);
  const changed=!!old&&!!old.fingerprint&&fingerprint(old)!==hash;
  last.set(item.path,{...item,fingerprint:hash,changedAt:changed?E.when():old?.changedAt||'',previous:changed?{title:old.title,description:old.description,status:old.status,checkedAt:old.checkedAt}:old?.previous||null});
 }
 s.inventory=[...last.values()].slice(-170);
}
function audits(s){
 const inv=s.inventory||[],m=new Map(inv.map(x=>[x.path,x])),issues=[];
 const add=(path,severity,issue)=>issues.push({path,severity,issue});
 for(const i of inv){
  for(const x of i.issues||[])add(i.path,i.status!==200?'high':'medium',x);
  if(i.status!==200)continue;
  if(i.changedAt)add(i.path,'info','Extracted source changed since a previous scan ('+i.changedAt.slice(0,10)+').');
  if(i.title&&i.title.length>75)add(i.path,'medium','Long page title — review the search snippet.');
  if(i.description&&i.description.length>180)add(i.path,'medium','Long meta description.');
  if(i.canonical&&E.sitePath(i.canonical)!==i.path)add(i.path,'medium','Canonical differs from the scanned route. Verify intentionally.');
  if(i.path.startsWith('/en/')||i.path.startsWith('/ar/')){
   const other=i.path.startsWith('/ar/')?i.path.replace('/ar/','/en/'):i.path.replace('/en/','/ar/');
   if(E.KNOWN.includes(other)&&i.hreflang&&!i.hreflang.some(x=>E.sitePath(x.href)===other))add(i.path,'medium','Known translated route has no alternate link in this scan.');
  }
  for(const link of i.links||[]){const dest=m.get(link);if(dest&&dest.status>=400)add(i.path,'high','Scanned internal link returned HTTP '+dest.status+': '+link)}
  for(const other of inv){if(other.path>=i.path||other.status!==200)continue;if(i.title&&term(i.title)===term(other.title))add(i.path,'medium','Same title as '+other.path);if(i.description&&term(i.description)===term(other.description))add(i.path,'medium','Same description as '+other.path)}
 }
 for(const p of s.pages||[]){const related=(p.links||[]).map(x=>m.get(x)).filter(Boolean);if(related.some(x=>x.changedAt&&x.changedAt>p.updatedAt))add(E.pathFor(p),'medium','Linked source changed after this draft was edited: review content for accuracy.')}
 return issues.slice(0,500)
}
function graph(s){const inv=s.inventory||[],seen=new Set(inv.map(i=>i.path));return inv.map(i=>({path:i.path,outbound:(i.links||[]).length,inbound:inv.filter(j=>j.path!==i.path&&(j.links||[]).includes(i.path)).length,unscanned:(i.links||[]).filter(x=>!seen.has(x)).length,links:i.links||[]}))}
function gaps(s){const own=new Set((s.search?.rows||[]).map(r=>r.lang+'|'+term(r.query)));return s.keywords.filter(k=>k.competitor).map(k=>({phrase:k.phrase,competitor:k.competitor,source:k.source||'User-provided',observed:own.has(k.lang+'|'+term(k.phrase)),targeted:s.pages.some(p=>p.lang===k.lang&&term(p.keyword)===term(k.phrase))}))}
function suggestedLinks(s,p){
 const terms=new Set(E.words([p.title,p.keyword,p.cluster].filter(Boolean).join(' ')).filter(w=>w.length>=4));
 return (s.inventory||[]).filter(i=>i.status===200&&!p.links.includes(i.path)&&i.path!==E.pathFor(p)).map(i=>({path:i.path,score:[...new Set(E.words(i.title+' '+i.description))].filter(w=>terms.has(w)).length})).filter(i=>i.score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.path)
}
function editorialTitle(i){return E.clean(String(i.title||i.h1||'').replace(/\s*[|–—-]\s*Experts(?:\s+Group\s+Plus|\s+GP\s+\w+)?\s*$/i,''),140)}
module.exports={searchSnapshot,opportunities,importQueries,intent,mergeScan,audits,graph,gaps,suggestedLinks,editorialTitle};
