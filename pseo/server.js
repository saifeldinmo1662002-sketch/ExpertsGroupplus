'use strict';
const E=require('./engine');
const I=require('./intelligence');
const LIMIT=3_000_000;
const SQL=`CREATE TABLE IF NOT EXISTS pseo_workspace_v1 (id SMALLINT PRIMARY KEY CHECK(id=1),state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
function store(pool){
 let ready;
 function init(){return ready||(ready=(async()=>{await pool.query(SQL);await pool.query('INSERT INTO pseo_workspace_v1(id,state) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING',[JSON.stringify(E.initial())])})().catch(e=>{ready=null;throw e}))}
 async function read(){await init();return (await pool.query('SELECT state FROM pseo_workspace_v1 WHERE id=1')).rows[0].state}
 async function change(fn){await init();const client=await pool.connect();try{await client.query('BEGIN');const s=(await client.query('SELECT state FROM pseo_workspace_v1 WHERE id=1 FOR UPDATE')).rows[0].state;const result=await fn(s);s.updatedAt=E.when();const json=JSON.stringify(s);if(Buffer.byteLength(json)>LIMIT)E.fail('Storage limit reached; archive old drafts or revisions.');await client.query('UPDATE pseo_workspace_v1 SET state=$1::jsonb,updated_at=NOW() WHERE id=1',[json]);await client.query('COMMIT');return result}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}}
 return {read,change};
}
const decode=x=>String(x||'').replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|lt|gt|apos);/gi,(_,e)=>{const named={amp:'&',nbsp:' ',quot:'"',lt:'<',gt:'>',apos:"'"};if(e[0]!=='#')return named[e.toLowerCase()]||'';const n=e[1]?.toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1));return Number.isInteger(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):' '});
const text=x=>decode(String(x||'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
function extract(html,path,status,ms){
 const h=html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 const attr=(str,name)=>{const m=str.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));return decode(m?.[1]??m?.[2]??m?.[3]??'')};
 const tag=(name,str=h)=>text((str.match(new RegExp('<'+name+'\\b[^>]*>([\\s\\S]*?)</'+name+'>','i'))||[])[1]);
 const metas=[...h.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]),meta=name=>attr(metas.find(x=>attr(x,'name').toLowerCase()===name)||'','content');
 const linkTags=[...h.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]),canonical=linkTags.find(x=>attr(x,'rel').toLowerCase()==='canonical')||'';
 const hreflang=linkTags.filter(x=>attr(x,'rel').toLowerCase()==='alternate'&&attr(x,'hreflang')).map(x=>({lang:attr(x,'hreflang'),href:attr(x,'href')})).slice(0,10);
 let bodyHTML=h.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i,'');
 const route=path.match(/^\/(en|ar)\/(about|training|consultation|operations|bpo|contact)?\/?$/);
 if(route){const wanted='view-'+(route[2]||'home');const sections=[...bodyHTML.matchAll(/<section\b[^>]*>/gi)];const start=sections.find(x=>attr(x[0],'id')===wanted);if(start){let depth=0,end=bodyHTML.length;for(const x of bodyHTML.slice(start.index).matchAll(/<\/?section\b[^>]*>/gi)){if(x[0][1]==='/')depth--;else depth++;if(depth===0){end=start.index+x.index+x[0].length;break}}bodyHTML=bodyHTML.slice(start.index,end)}}
 const links=[...bodyHTML.matchAll(/<a\b[^>]*>/gi)].map(m=>{const href=attr(m[0],'href');if(!href||href.startsWith('#'))return '';try{const u=new URL(href,E.SITE+path);if(u.origin!==E.SITE)return '';u.hash='';u.search='';return E.sitePath(u.href)}catch{return ''}}).filter(Boolean);
 const body=text(bodyHTML);
 const title=tag('title'),description=meta('description'),h1=tag('h1',bodyHTML),robots=meta('robots'),issues=[];
 const headings=[...bodyHTML.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi)].slice(0,20).map(x=>({level:x[1],text:text(x[2]).slice(0,180)}));
 if(status!==200)issues.push('HTTP '+status);if(!title)issues.push('Missing title');if(!description)issues.push('Missing description');if(!h1)issues.push('Missing H1');if(!attr(canonical,'href'))issues.push('Missing canonical');if(robots.includes('noindex'))issues.push('Noindex directive');if(ms>3000)issues.push('Slow response (not Core Web Vitals)');
 return {path,status,ms,title,description,h1,headings,hreflang,canonical:attr(canonical,'href'),robots,excerpt:body.slice(0,1800),links:[...new Set(links)].slice(0,40),issues,checkedAt:E.when()}
}
async function crawl(path,fetcher=fetch){
 if(!E.sitePath(path))E.fail('Only approved website URLs can be scanned.');
 const t=Date.now();try{const r=await fetcher(E.SITE+path,{redirect:'manual',signal:AbortSignal.timeout(9000),headers:{Accept:'text/html','User-Agent':'EGP-SEO-Manager/1.0'}});if(!r.ok)return extract('',path,r.status,Date.now()-t);
 if(!r.headers.get('content-type')?.includes('text/html'))return {...extract('',path,r.status,Date.now()-t),issues:['Response is not HTML']};
 const reader=r.body.getReader(),chunks=[];let n=0;try{while(true){const a=await reader.read();if(a.done)break;n+=a.value.byteLength;if(n>600000){await reader.cancel();break}chunks.push(Buffer.from(a.value))}}finally{reader.releaseLock()}
 return extract(Buffer.concat(chunks).toString('utf8'),path,r.status,Date.now()-t);
 }catch{return {path,status:0,ms:Date.now()-t,issues:['Website request failed or timed out'],checkedAt:E.when(),links:[]}}
}
function register(app,{pool,requireAdmin,siteUrl=E.SITE,readSearch=null}){
 const db=store(pool),prefix='/api/admin/seo/pseo';
 const safe=fn=>async(req,res)=>{try{await fn(req,res)}catch(error){if(error.status===400)return res.status(400).json({error:error.message});console.error('pSEO request failed',error.message);res.status(503).json({error:'SEO workspace unavailable. Please retry.'})}};
 let scanning=false,lastScan=0,searching=false,lastSearch=0;
 const analyticsAllowed=u=>u?.role==='owner'||(u?.pages||[]).includes('analytics');
 async function scanPaths(paths){if(scanning||Date.now()-lastScan<5000)E.fail('A scan is already running or was just completed.');scanning=true;lastScan=Date.now();try{const items=await Promise.all([...new Set(paths)].map(p=>crawl(p)));await db.change(s=>I.mergeScan(s,items));return items}finally{scanning=false}}

 app.get(prefix,requireAdmin,safe(async(req,res)=>{const s=await db.read();const allowed=analyticsAllowed(req.session?.admin),opportunities=allowed?I.opportunities(s.search,s):[],gaps=I.gaps(s).map(x=>allowed?x:{...x,observed:null});if(!allowed)delete s.search;res.json({state:s,quality:Object.fromEntries(s.pages.map(p=>[p.id,E.check(p,s)])),suggestions:E.discover(s),known:E.KNOWN,audits:I.audits(s),graph:I.graph(s),opportunities,gaps,analyticsAllowed:allowed})}));
 app.post(prefix+'/search-sync',requireAdmin,safe(async(req,res)=>{if(!analyticsAllowed(req.session.admin))return res.status(403).json({error:'Analytics access is required.'});if(typeof readSearch!=='function')E.fail('Search Console bridge is not configured.');if(searching||Date.now()-lastSearch<10000)E.fail('Wait before refreshing Search Console again.');searching=true;lastSearch=Date.now();try{const result=await readSearch();const snapshot=I.searchSnapshot(result.rows,result.startDate,result.endDate);await db.change(s=>{s.search=snapshot});res.json({count:snapshot.rows.length,updatedAt:snapshot.updatedAt})}finally{searching=false}}));
 app.get(prefix+'/traffic',requireAdmin,safe(async(req,res)=>{const u=req.session.admin;if(u.role!=='owner'&&!(u.pages||[]).includes('analytics'))return res.status(403).json({error:'Analytics access is required.'});const q=await pool.query(`WITH resource_views AS (SELECT page_path,session_id,created_at FROM analytics_events WHERE event_name='page_view' AND created_at>=NOW()-INTERVAL '28 days' AND (page_path LIKE '/en/resources/%' OR page_path LIKE '/ar/resources/%')), first_view AS (SELECT DISTINCT ON(session_id) page_path,session_id,created_at FROM resource_views ORDER BY session_id,created_at), conversions AS (SELECT DISTINCT f.session_id FROM first_view f JOIN analytics_events e ON e.session_id=f.session_id AND e.event_name='contact_submit' AND e.created_at>=f.created_at WHERE e.created_at>=NOW()-INTERVAL '28 days'), totals AS (SELECT page_path,COUNT(*)::int AS views,COUNT(DISTINCT session_id)::int AS sessions FROM resource_views GROUP BY page_path), leads AS (SELECT f.page_path,COUNT(*)::int AS converted_sessions FROM first_view f JOIN conversions c ON c.session_id=f.session_id GROUP BY f.page_path) SELECT t.page_path,t.views,t.sessions,COALESCE(l.converted_sessions,0)::int AS converted_sessions FROM totals t LEFT JOIN leads l USING(page_path) ORDER BY views DESC LIMIT 150`);res.json({rows:q.rows,days:28})}));
 app.post(prefix+'/action',requireAdmin,safe(async(req,res)=>{const {action,value}=req.body||{};if(!value||typeof value!=='object'||Array.isArray(value))E.fail('Invalid action data.');const a=req.session.admin;if(action==='importQueries'&&!analyticsAllowed(a))return res.status(403).json({error:'Analytics access is required.'});const result=await db.change(s=>action==='importQueries'?I.importQueries(s,value.keys):E.mutate(s,action,value,a.id));res.json({ok:true,result})}));
 app.post(prefix+'/scan',requireAdmin,safe(async(req,res)=>{const s=await db.read(),known=[...E.KNOWN,...E.published(s).map(E.pathFor)];const paths=(Array.isArray(req.body?.paths)?req.body.paths:[]).map(E.sitePath).filter(p=>known.includes(p));if(!paths.length||paths.length>4)E.fail('Select up to four eligible website pages per scan.');res.json({items:await scanPaths(paths)})}));
 app.get(['/:lang(en|ar)/resources','/:lang(en|ar)/resources/:slug'],safe(async(req,res)=>{const s=await db.read(),lang=req.params.lang;if(!req.params.slug)return res.type('html').send(E.renderHub(s,lang,siteUrl));const requested='/'+lang+'/resources/'+encodeURIComponent(req.params.slug);const redirect=s.redirects.find(r=>r.from===requested);if(redirect)return res.redirect(301,redirect.to);const p=E.published(s).find(p=>p.lang===lang&&p.slug===req.params.slug);if(!p)return res.status(404).type('text').send('Resource not found');res.set('Cache-Control','public, max-age=60').type('html').send(E.renderPage(s,p,siteUrl))}));
 let timer;
 return {async sitemap(){try{return E.sitemap(await db.read(),siteUrl)}catch(e){console.error('pSEO sitemap unavailable',e.message);return ''}},start(){if(timer)return;timer=setInterval(async()=>{try{const s=await db.read();if(s.config.scheduler&&s.config.mode!=='manual'&&s.pages.some(p=>p.status==='approved'&&p.scheduledAt&&p.scheduledAt<=E.when()))await db.change(E.tick);if(s.config.auditScheduler&&!scanning&&Date.now()-lastScan>=5000&&(!s.lastScheduledAudit||Date.now()-Date.parse(s.lastScheduledAudit)>=86400000)){const known=[...E.KNOWN,...E.published(s).map(E.pathFor)];const checks=new Map(s.inventory.map(i=>[i.path,i.checkedAt||'']));const paths=known.sort((a,b)=>String(checks.get(a)||'').localeCompare(String(checks.get(b)||''))).slice(0,4);if(paths.length){await scanPaths(paths);await db.change(s=>{s.lastScheduledAudit=E.when()})}}}catch(e){console.error('pSEO scheduler',e.message)}},300000);timer.unref()},stop(){clearInterval(timer);timer=null}};
}
module.exports={register,store,extract,crawl};
