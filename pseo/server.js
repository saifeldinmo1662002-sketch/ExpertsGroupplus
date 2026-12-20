'use strict';
const E=require('./engine');
const LIMIT=3_000_000;
const SQL=`CREATE TABLE IF NOT EXISTS pseo_workspace_v1 (id SMALLINT PRIMARY KEY CHECK(id=1),state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
function store(pool){
 let ready;
 function init(){return ready||(ready=(async()=>{await pool.query(SQL);await pool.query('INSERT INTO pseo_workspace_v1(id,state) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING',[JSON.stringify(E.initial())])})().catch(e=>{ready=null;throw e}))}
 async function read(){await init();return (await pool.query('SELECT state FROM pseo_workspace_v1 WHERE id=1')).rows[0].state}
 async function change(fn){await init();const client=await pool.connect();try{await client.query('BEGIN');const s=(await client.query('SELECT state FROM pseo_workspace_v1 WHERE id=1 FOR UPDATE')).rows[0].state;const result=await fn(s);s.updatedAt=E.when();const json=JSON.stringify(s);if(Buffer.byteLength(json)>LIMIT)E.fail('Storage limit reached; archive old drafts or revisions.');await client.query('UPDATE pseo_workspace_v1 SET state=$1::jsonb,updated_at=NOW() WHERE id=1',[json]);await client.query('COMMIT');return result}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}}
 return {read,change};
}
const text=x=>String(x||'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|nbsp|quot|lt|gt);/g,' ').replace(/\s+/g,' ').trim();
function extract(html,path,status,ms){
 const h=html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 const tag=(name)=>text((h.match(new RegExp('<'+name+'\\b[^>]*>([\\s\\S]*?)</'+name+'>','i'))||[])[1]);
 const attr=(str,name)=>((str.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*["\']([^"\']*)["\']','i'))||[])[1]||'');
 const metas=[...h.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]),meta=name=>attr(metas.find(x=>attr(x,'name').toLowerCase()===name)||'','content');
 const canonical=[...h.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]).find(x=>attr(x,'rel').toLowerCase()==='canonical')||'';
 const links=[...h.matchAll(/<a\b[^>]*>/gi)].map(m=>E.sitePath(attr(m[0],'href'))).filter(Boolean);
 const body=text(h.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i,''));
 const title=tag('title'),description=meta('description'),h1=tag('h1'),robots=meta('robots'),issues=[];
 if(status!==200)issues.push('HTTP '+status);if(!title)issues.push('Missing title');if(!description)issues.push('Missing description');if(!h1)issues.push('Missing H1');if(!attr(canonical,'href'))issues.push('Missing canonical');if(robots.includes('noindex'))issues.push('Noindex directive');if(ms>3000)issues.push('Slow response (not Core Web Vitals)');
 return {path,status,ms,title,description,h1,canonical:attr(canonical,'href'),robots,excerpt:body.slice(0,1800),links:[...new Set(links)].slice(0,40),issues,checkedAt:E.when()}
}
async function crawl(path,fetcher=fetch){
 if(!E.sitePath(path))E.fail('Only approved website URLs can be scanned.');
 const t=Date.now();try{const r=await fetcher(E.SITE+path,{redirect:'manual',signal:AbortSignal.timeout(9000),headers:{Accept:'text/html','User-Agent':'EGP-SEO-Manager/1.0'}});if(!r.ok)return extract('',path,r.status,Date.now()-t);
 if(!r.headers.get('content-type')?.includes('text/html'))return {...extract('',path,r.status,Date.now()-t),issues:['Response is not HTML']};
 const reader=r.body.getReader(),chunks=[];let n=0;try{while(true){const a=await reader.read();if(a.done)break;n+=a.value.byteLength;if(n>600000){await reader.cancel();break}chunks.push(Buffer.from(a.value))}}finally{reader.releaseLock()}
 return extract(Buffer.concat(chunks).toString('utf8'),path,r.status,Date.now()-t);
 }catch{return {path,status:0,ms:Date.now()-t,issues:['Website request failed or timed out'],checkedAt:E.when(),links:[]}}
}
function register(app,{pool,requireAdmin,siteUrl=E.SITE}){
 const db=store(pool),prefix='/api/admin/seo/pseo';
 const safe=fn=>async(req,res)=>{try{await fn(req,res)}catch(error){if(error.status===400)return res.status(400).json({error:error.message});console.error('pSEO request failed',error.message);res.status(503).json({error:'SEO workspace unavailable. Please retry.'})}};
 let scanning=false,lastScan=0;
 app.get(prefix,requireAdmin,safe(async(req,res)=>{const s=await db.read();res.json({state:s,quality:Object.fromEntries(s.pages.map(p=>[p.id,E.check(p,s)])),suggestions:E.discover(s),known:E.KNOWN})}));
 app.get(prefix+'/traffic',requireAdmin,safe(async(req,res)=>{const u=req.session.admin;if(u.role!=='owner'&&!(u.pages||[]).includes('analytics'))return res.status(403).json({error:'Analytics access is required.'});const q=await pool.query(`WITH resource_views AS (SELECT page_path,session_id,created_at FROM analytics_events WHERE event_name='page_view' AND created_at>=NOW()-INTERVAL '28 days' AND (page_path LIKE '/en/resources/%' OR page_path LIKE '/ar/resources/%')), first_view AS (SELECT DISTINCT ON(session_id) page_path,session_id,created_at FROM resource_views ORDER BY session_id,created_at), conversions AS (SELECT DISTINCT f.session_id FROM first_view f JOIN analytics_events e ON e.session_id=f.session_id AND e.event_name='contact_submit' AND e.created_at>=f.created_at WHERE e.created_at>=NOW()-INTERVAL '28 days'), totals AS (SELECT page_path,COUNT(*)::int AS views,COUNT(DISTINCT session_id)::int AS sessions FROM resource_views GROUP BY page_path), leads AS (SELECT f.page_path,COUNT(*)::int AS converted_sessions FROM first_view f JOIN conversions c ON c.session_id=f.session_id GROUP BY f.page_path) SELECT t.page_path,t.views,t.sessions,COALESCE(l.converted_sessions,0)::int AS converted_sessions FROM totals t LEFT JOIN leads l USING(page_path) ORDER BY views DESC LIMIT 150`);res.json({rows:q.rows,days:28})}));
 app.post(prefix+'/action',requireAdmin,safe(async(req,res)=>{const {action,value}=req.body||{};if(!value||typeof value!=='object'||Array.isArray(value))E.fail('Invalid action data.');const a=req.session.admin;const result=await db.change(s=>E.mutate(s,action,value,a.id));res.json({ok:true,result})}));
 app.post(prefix+'/scan',requireAdmin,safe(async(req,res)=>{if(scanning||Date.now()-lastScan<5000)E.fail('A scan is already running or was just completed.');const s=await db.read(),known=[...E.KNOWN,...E.published(s).map(E.pathFor)];const paths=(Array.isArray(req.body?.paths)?req.body.paths:[]).map(E.sitePath).filter(p=>known.includes(p));if(!paths.length||paths.length>4)E.fail('Select up to four eligible website pages per scan.');scanning=true;lastScan=Date.now();try{const items=await Promise.all([...new Set(paths)].map(p=>crawl(p)));await db.change(s=>{s.inventory=s.inventory.filter(x=>!items.some(i=>i.path===x.path)).concat(items).slice(-170)});res.json({items})}finally{scanning=false}}));
 app.get(['/:lang(en|ar)/resources','/:lang(en|ar)/resources/:slug'],safe(async(req,res)=>{const s=await db.read(),lang=req.params.lang;if(!req.params.slug)return res.type('html').send(E.renderHub(s,lang,siteUrl));const requested='/'+lang+'/resources/'+encodeURIComponent(req.params.slug);const redirect=s.redirects.find(r=>r.from===requested);if(redirect)return res.redirect(301,redirect.to);const p=E.published(s).find(p=>p.lang===lang&&p.slug===req.params.slug);if(!p)return res.status(404).type('text').send('Resource not found');res.set('Cache-Control','public, max-age=60').type('html').send(E.renderPage(s,p,siteUrl))}));
 let timer;
 return {async sitemap(){try{return E.sitemap(await db.read(),siteUrl)}catch(e){console.error('pSEO sitemap unavailable',e.message);return ''}},start(){if(timer)return;timer=setInterval(async()=>{try{const s=await db.read();if(s.config.scheduler&&s.config.mode!=='manual'&&s.pages.some(p=>p.status==='approved'&&p.scheduledAt&&p.scheduledAt<=E.when()))await db.change(E.tick)}catch(e){console.error('pSEO scheduler',e.message)}},300000);timer.unref()},stop(){clearInterval(timer);timer=null}};
}
module.exports={register,store,extract,crawl};
