require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const pool = require('./db');
const websiteCrmInquiries = require('./website-crm-inquiries');
const adminAccess = require('./admin-access');
const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const SITE_URL = (process.env.SITE_URL || 'https://www.expertsgp.com').replace(/\/$/, '');
const PROFILE_ASSETS = {"home_en":{"page_key":"home","language":"en","label":"Home — English"},"home_ar":{"page_key":"home","language":"ar","label":"Home — العربية"},"training_en":{"page_key":"training","language":"en","label":"Training — English"},"training_ar":{"page_key":"training","language":"ar","label":"Training — العربية"},"consultation_en":{"page_key":"consultation","language":"en","label":"Consultation — English"},"consultation_ar":{"page_key":"consultation","language":"ar","label":"Consultation — العربية"},"operations_en":{"page_key":"operations","language":"en","label":"Operations — English"},"operations_ar":{"page_key":"operations","language":"ar","label":"Operations — العربية"},"bpo_en":{"page_key":"bpo","language":"en","label":"BPO — English"},"bpo_ar":{"page_key":"bpo","language":"ar","label":"BPO — العربية"}};
const profileRequestLimiter = rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:true,legacyHeaders:false});
const validProfileKey = key => Object.prototype.hasOwnProperty.call(PROFILE_ASSETS,String(key||''));

const AR_TRANSLATIONS = JSON.parse(fs.readFileSync(path.join(PUBLIC,'ar-translations.json'),'utf8'));
function decodeHtmlEntities(value){
 return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|bull|copy|mdash|ndash|rsquo|lsquo);/gi,(match,entity)=>{
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',bull:'•',copy:'©',mdash:'—',ndash:'–',rsquo:'’',lsquo:'‘'};
  if(entity[0]==='#'){const n=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);try{return Number.isFinite(n)?String.fromCodePoint(n):match}catch{return match}}
  return named[entity.toLowerCase()]??match;
 });
}
function encodeHtmlText(value){return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function translateArabicHtml(html){
 const protectedBlocks=[];
 let output=html.replace(/<(script|style|noscript|code|pre)\b[\s\S]*?<\/\1\s*>/gi,block=>{
  const token='__EGP_AR_PROTECTED_'+protectedBlocks.length+'__';protectedBlocks.push(block);return token;
 });
 output=output.replace(/>([^<>]+)</g,(whole,raw)=>{
  const decoded=decodeHtmlEntities(raw);
  const parts=decoded.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if(!parts)return whole;
  const key=parts[2].replace(/\s+/g,' ').trim();
  const translated=AR_TRANSLATIONS[key];
  if(!translated)return whole;
  return '>'+parts[1]+encodeHtmlText(translated)+parts[3]+'<';
 });
 output=output.replace(/\b(placeholder|title|aria-label|alt)\s*=\s*(["'])(.*?)\2/gi,(whole,name,quote,raw)=>{
  const key=decodeHtmlEntities(raw).replace(/\s+/g,' ').trim();
  const translated=AR_TRANSLATIONS[key];
  if(!translated)return whole;
  let safe=String(translated).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  safe=quote==='"'?safe.replace(/"/g,'&quot;'):safe.replace(/'/g,'&#39;');
  return name+'='+quote+safe+quote;
 });
 output=output.replace(/__EGP_AR_PROTECTED_(\d+)__/g,(_,i)=>protectedBlocks[Number(i)]||'');
 return output;
}

if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) throw new Error('Set SESSION_SECRET to a random value of at least 32 characters in Railway.');

const securityBaseline = require('./security-baseline.cjs');
app.set('trust proxy', 1);
app.use(securityBaseline.securityHeaders);app.use(securityBaseline.blockPrivatePaths);
app.use(helmet({contentSecurityPolicy:false, crossOriginEmbedderPolicy:false}));
// Canonicalize the bare domain without changing www, service URLs, or email DNS.
app.use((req,res,next)=>{
 if(/^expertsgp[.]com(?::[0-9]+)?$/i.test(req.get('host')||''))return res.redirect(308,'https://www.expertsgp.com'+(req.originalUrl.startsWith('/')?req.originalUrl:'/'));
 next();
});
// The CRM runs as a separate Railway service but is exposed under
// www.expertsgp.com/CRM. Register before body parsers so uploads and JSON
// reach its API intact; the proxy handles only the /CRM prefix.
app.all(/^\/crm(?:\/|$)/,(req,res)=>res.redirect(308,'/CRM'+req.originalUrl.slice(4)));
const crmPublicSignupLimiter=rateLimit({windowMs:60*60*1000,limit:15,standardHeaders:true,legacyHeaders:false,message:{error:'Too many CRM signup attempts. Please try again later.'}});
app.post(/^\/CRM\/api\/public\/trial-requests$/,crmPublicSignupLimiter,require('./crm-proxy'));
const {PRODUCT_SEO,productIcon,productImage,applyProductSeo}=require('./crm-seo');
async function readProductSeo(key){try{const q=await pool.query("SELECT seo_title,meta_description,canonical_url,robots_directive,social_image FROM seo_page_settings WHERE page_key=$1 AND language='en'",[key]);return q.rows[0]||{}}catch(e){console.error('Product SEO read failed:',key,e.message);return {}}}
function loadProductSeo(key){return async(req,res,next)=>{req.egpProductSeo=await readProductSeo(key);next()}}
 // Load website-managed metadata for the public CRM landing page only.
app.get(/^\/CRM\/?$/,async(req,res,next)=>{
 try{const q=await pool.query("SELECT seo_title,meta_description,canonical_url,robots_directive,social_image FROM seo_page_settings WHERE page_key='crm' AND language='en'");req.egpCrmSeo=q.rows[0]||{};}catch(e){console.error('CRM SEO read failed:',e.message);req.egpCrmSeo={}}
 req.egpCrmFavicon=productIcon('crm');next();
});
app.all(/^\/CRM(?:\/|$)/,require('./crm-proxy'));
// Public eSign product page; the existing case-sensitive /eSign/ remains the app.
app.get(/^\/(?:eSign|e-sign)\/?$/i,async(req,res)=>{
 const params=new URL(req.originalUrl,'https://www.expertsgp.com').searchParams;
 if(['register','reset','verify','token','settings','document','mail','view'].some(k=>params.has(k)))return res.redirect(308,'/eSign/app'+(params.size?'?'+params.toString():''));
 res.set('Cache-Control','no-store').type('html').send(applyProductSeo('esign',fs.readFileSync(path.join(PUBLIC,'esign-landing.html'),'utf8'),await readProductSeo('esign')));
});
app.get(/^\/(?:eSign|e-sign)\/app\/$/i,(req,res)=>res.redirect(308,'/eSign/app'+(req.originalUrl.includes('?')?'?'+req.originalUrl.split('?').slice(1).join('?'):'')));
app.all(/^\/(?:eSign|e-sign)(?:\/|$)/i,require('./sign-proxy'));
// Route AI Office at the same company domain while retaining its separate
// Railway service, database, admin session and employee time clock.
// Install before body parsers so upload streams pass through untouched.
app.all(/^\/office(?:\/|$)/,require('./office-proxy'));
// Experts GP People: independent HR service, routed before website sessions and body parsing.
app.get(/^\/People$/,(req,res)=>res.redirect(308,'/People/'+req.originalUrl.slice('/People'.length)));
app.get(/^\/People\/app\/$/,(req,res)=>res.redirect(308,'/People/app'+(req.originalUrl.includes('?')?'?'+req.originalUrl.split('?').slice(1).join('?'):'')));
app.get(/^\/people\/?$/i,loadProductSeo('people'));
app.get(/^\/social\/app\/$/i,(req,res)=>res.redirect(308,'/social/app'+(req.originalUrl.includes('?')?'?'+req.originalUrl.split('?').slice(1).join('?'):'')));
app.get(/^\/social\/?$/i,loadProductSeo('social'));
app.all(/^\/social(?:\/|$)/i,require('./social-proxy'));
app.all(/^\/people(?:\/|$)/i,require('./people-proxy'));
// Serve Desk under the company domain before body parsers and website sessions.
app.get(/^\/desk\/?$/,loadProductSeo('desk'));
app.all(/^\/desk(?:\/|$)/,require('./desk-proxy'));
app.get(/^\/Desk\/?$/,(req,res)=>res.redirect(308,'/desk'));
app.use('/api',securityBaseline.privateApi);
app.set('json escape',true);app.use('/api',securityBaseline.browserOrigin,securityBaseline.hideServerErrors);
app.use(express.json({limit:'1mb'}));
require('./tool-auth-email').register(app);
app.use(express.urlencoded({extended:false,limit:'20kb'}));
app.use('/api',securityBaseline.validateBody);
app.use(session({
  store:new PgSession({pool,tableName:'user_sessions',createTableIfMissing:true}),
  secret:process.env.SESSION_SECRET || 'development-only-change-this-secret-before-deploy',
  resave:false,saveUninitialized:false,
  cookie:{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:8*60*60*1000}
}));
app.use((req,res,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.get('origin')){try{const origin=new URL(req.get('origin'));if(origin.host!==req.get('host'))return res.status(403).json({error:'Cross-origin request blocked.'})}catch{return res.status(403).json({error:'Invalid request origin.'})}}if(req.path.startsWith('/api/admin'))res.set('Cache-Control','no-store');next()});
// Always consult the database for privileged requests so revocations apply to existing sessions.
app.use(async(req,res,next)=>{
 const route=req.path.replace(/\/+$/,'').toLowerCase();
 const isAdmin=/^\/api\/admin(?:\/|$)/.test(route);
 if(!isAdmin&&route!=='/api/auth/me'&&route!=='/api/auth/password')return next();
 const sessionUser=req.session.admin;
 if(!sessionUser)return next();
 try{
  const q=await pool.query('SELECT id,email,display_name,role,status,page_access FROM admins WHERE id=$1',[sessionUser.id]);
  const user=q.rows[0];
  if(!user||user.status!=='approved'){
   delete req.session.admin;
   if(route==='/api/auth/me')return res.json({user:null});
   return res.status(401).json({error:'Your administrator access is no longer approved.'});
  }
  req.session.admin=adminAccess.publicUser(user);
  if(isAdmin&&!adminAccess.allowed(user,req.method,req.path))return res.status(403).json({error:'You do not have access to this administrator page.'});
  next();
 }catch(e){console.error('Admin access verification failed',e);res.status(503).json({error:'Could not verify administrator access.'})}
});
const authLimiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:true,legacyHeaders:false,message:{error:'Too many attempts. Try again later.'}});
const contactLimiter=rateLimit({windowMs:60*60*1000,limit:8,standardHeaders:true,legacyHeaders:false});
const allowedPages=new Set(['home','about','training','consultation','operations','bpo','contact']);
const slugToPage=p=>allowedPages.has(p)?p:'home';
const pageMeta={
 home:["Business Solutions & Managed Services | Experts Group Plus","One accountable partner for training, consultation, operations and BPO. Carefully assessed expertise, tailored proposals and coordinated service delivery."],
 about:["About Us | Vetted Expertise, One Accountable Partner","Learn how Experts Group Plus assesses professional expertise, matches services to business needs and coordinates quality-focused delivery."],
 training:["Corporate Training & Employee Development | Experts Group Plus","Training for employees, departments and leaders, tailored to your business objectives and delivered with coordinated quality review."],
 consultation:["Business Consulting & Strategic Advisory | Experts Group Plus","Consultation matched to your industry, financial and operational challenges, with tailored diagnostics and practical advisory support."],
 operations:["Outsourced Business Operations | Experts Group Plus","Find the right specialists for marketing, design, technology, recruitment and operations, coordinated through one accountable partner."],
 bpo:["BPO & Business Process Outsourcing | Experts Group Plus","Managed BPO for customer service, sales support and back-office functions with clear agreements, ongoing oversight and quarterly feedback."],
 contact:["Contact Experts Group Plus | Schedule a Consultation","Speak with Experts Group Plus about corporate training, business consulting, outsourced operations or BPO. Schedule a conversation."]
};
const pageMetaAr={
 home:["خدمات الأعمال والاستشارات والتعهيد | خبراء جروب بلس","شريك واحد مسؤول عن التدريب والاستشارات والتشغيل وتعهيد العمليات، مع اختيار الخبرات المناسبة وتنسيق التنفيذ ومراجعة الجودة."],
 about:["من نحن | خبراء جروب بلس لخدمات الأعمال","اكتشف كيف تقيّم خبراء جروب بلس الخبرات المهنية وتختار الأنسب لاحتياجات شركتك وتنسق التنفيذ وتتابع الجودة."],
 training:["تدريب الشركات وتطوير الموظفين | خبراء جروب بلس","برامج تدريب للموظفين والإدارات والقيادات، مصممة وفق أهداف شركتك مع تنسيق التنفيذ ومراجعة الجودة."],
 consultation:["استشارات إدارية وتطوير الأعمال | خبراء جروب بلس","استشارات تناسب مجال شركتك وتحدياتها المالية والتشغيلية، بتشخيص مخصص وتوصيات عملية."],
 operations:["خدمات تشغيل وإدارة الأعمال | خبراء جروب بلس","اختر المتخصصين المناسبين للتسويق والتصميم والتقنية والتوظيف والتشغيل، مع جهة واحدة مسؤولة عن التنسيق."],
 bpo:["تعهيد العمليات وخدمات BPO للشركات | خبراء جروب بلس","حلول تعهيد مُدارة لدعم العملاء والمبيعات والأعمال المكتبية، بعقود واضحة ومتابعة للجودة وآراء العملاء كل ربع سنة."],
 contact:["تواصل معنا واحجز استشارة | خبراء جروب بلس","تواصل مع فريق خبراء جروب بلس لمناقشة احتياجات شركتك في التدريب والاستشارات الإدارية والتشغيل وخدمات تعهيد العمليات."]
};
function canonicalPath(lang,page){return `/${lang}/${page==='home'?'':page}`.replace(/\/$/,'/')}
function pageFromPath(url){const m=url.match(/^\/(en|ar)(?:\/([^/?#]+))?\/?$/);return m?{lang:m[1],page:slugToPage(m[2]||'home')}:null}
async function getWebsiteFavicon(){
 let faviconUrl='https://www.expertsgp.com/assets/egp-favicon.png';
 try{const f=await pool.query("SELECT value FROM site_preferences WHERE key='search_favicon_url'");const saved=f.rows[0]?.value;if(saved&&/^https:\/\//i.test(saved)){const parsed=new URL(saved);if(!(['www.expertsgp.com','expertsgp.com',new URL(SITE_URL).hostname].includes(parsed.hostname)&&['/favicon.ico','/favicon.png'].includes(parsed.pathname)))faviconUrl=saved}}catch(e){if(e.code!=='42P01')console.error('Favicon preference read failed:',e.message)}
 return faviconUrl;
}
async function addHead(html,lang,page){
 let [title,desc]=(lang==='ar'?pageMetaAr:pageMeta)[page];let seo={};
 try{const q=await pool.query('SELECT * FROM seo_page_settings WHERE page_key=$1 AND language=$2',[page,lang]);if(q.rows[0])seo=q.rows[0]}catch(e){if(e.code!=='42P01')console.error('SEO settings read failed:',e.message)}
 const faviconUrl=await getWebsiteFavicon();
 title=seo.seo_title||title;desc=seo.meta_description||desc;const url=SITE_URL+canonicalPath(lang,page);
 const escMeta=v=>String(v||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const canonical=safeUrl(seo.canonical_url)||url;const robots=seo.robots_directive||'index,follow,max-image-preview:large';const socialTitle=title;const socialDescription=desc;
 const serviceMeta={
  training:['Corporate Training','Corporate training programs for employees, departments and managers.'],
  consultation:['Business Consulting','Business diagnostics, strategic advisory and operational improvement.'],
  operations:['Business Operations Services','Specialist business operations across marketing, creative, technology and corporate functions.'],
  bpo:['Business Process Outsourcing','Customer support, sales support and back-office outsourcing services.']
 };
 const orgId=SITE_URL+'/#organization',siteId=SITE_URL+'/#website';
 const graph=[
  {'@type':'Organization','@id':orgId,'name':'Experts Group Plus','url':SITE_URL,'email':'info@expertsgp.com','telephone':'+201044111646','address':{'@type':'PostalAddress','addressLocality':'Cairo','addressCountry':'EG'},'sameAs':['https://www.linkedin.com/company/112247034','https://www.instagram.com/experts.group.plus?exln=OHVrOGIxY2xhMnBo','https://www.tiktok.com/@experts_group_plus?_r=1']},
  {'@type':'WebSite','@id':siteId,'name':'Experts Group Plus','url':SITE_URL,'inLanguage':['en','ar'],'publisher':{'@id':orgId}},
  {'@type':'WebPage','@id':url+'#webpage','url':url,'name':title,'description':desc,'inLanguage':lang,'isPartOf':{'@id':siteId},'about':{'@id':orgId}}
 ];
 if(serviceMeta[page]){
  const [serviceName,serviceDescription]=serviceMeta[page];
  graph.push({'@type':'Service','@id':url+'#service','name':lang==='ar'?title:serviceName,'description':lang==='ar'?desc:serviceDescription,'url':url,'provider':{'@id':orgId},'mainEntityOfPage':{'@id':url+'#webpage'}});
 }
 const head='\n<link rel="icon" href="'+escMeta(faviconUrl)+'">'+
 '\n<link rel="apple-touch-icon" sizes="192x192" href="/assets/egp-favicon.png">'+'\n<meta name="description" content="'+escMeta(desc)+'">'+
 '\n<meta name="robots" content="'+escMeta(robots)+'">'+
 '\n<link rel="canonical" href="'+escMeta(canonical)+'">'+
 '\n<link rel="alternate" hreflang="en" href="'+SITE_URL+canonicalPath('en',page)+'">'+
 '\n<link rel="alternate" hreflang="ar" href="'+SITE_URL+canonicalPath('ar',page)+'">'+
 '\n<link rel="alternate" hreflang="x-default" href="'+SITE_URL+canonicalPath('en',page)+'">'+
 '\n<meta property="og:type" content="website"><meta property="og:site_name" content="Experts Group Plus"><meta property="og:title" content="'+escMeta(socialTitle)+'"><meta property="og:description" content="'+escMeta(socialDescription)+'"><meta property="og:url" content="'+escMeta(canonical)+'">'+(seo.social_image?'<meta property="og:image" content="'+escMeta(seo.social_image)+'">':'')+'<meta property="og:locale" content="'+(lang==='ar'?'ar_EG':'en_US')+'"><meta property="og:locale:alternate" content="'+(lang==='ar'?'en_US':'ar_EG')+'">'+
 '\n<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+escMeta(socialTitle)+'"><meta name="twitter:description" content="'+escMeta(socialDescription)+'">'+
 '\n<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph})+'</script>';
 let output=html.replace(/<title>[^<]*<\/title>/i,`<title>${escMeta(title)}</title>`).replace(/<html lang="[^"]*"/i,`<html lang="${lang}" dir="${lang==='ar'?'rtl':'ltr'}"`);
 // Make the requested route's content visible in the initial HTML response, not only after client-side JavaScript runs.
 output=output.replace(/(<section\b[^>]*id=[\"']view-([^\"']+)[\"'][^>]*class=[\"'])([^\"']*)([\"'])/gi,(whole,start,view,classes,end)=>{const tokens=classes.split(/\s+/).filter(Boolean).filter(token=>token!=='hidden');if(view!==page)tokens.unshift('hidden');return start+tokens.join(' ')+end;});
 if(faviconUrl)output=output.replace(/<link\b(?=[^>]*\brel\s*=\s*[\"'](?:shortcut\s+)?icon[\"'])[^>]*>/gi,'');
 output=output.replace('</head>',head+'\n</head>');
 if(lang==='ar')output=translateArabicHtml(output);
 return output;
}
function requireAdmin(req,res,next){if(!req.session.admin)return res.status(401).json({error:'Authentication required.'});next()}
function requireOwner(req,res,next){if(!req.session.admin||req.session.admin.role!=='owner')return res.status(403).json({error:'Owner approval required.'});next()}
function safeUrl(raw){try{const u=new URL(raw);return ['https:','http:','mailto:','tel:'].includes(u.protocol)?u.href:null}catch{return null}}

app.post('/api/auth/password',requireAdmin,async(req,res)=>{try{const current=String(req.body.currentPassword||''),next=String(req.body.newPassword||'');if(next.length<14||next.length>128)return res.status(400).json({error:'New password must be at least 14 characters.'});const q=await pool.query('SELECT password_hash FROM admins WHERE id=$1',[req.session.admin.id]);if(!q.rows[0]||!(await bcrypt.compare(current,q.rows[0].password_hash)))return res.status(400).json({error:'Current password is incorrect.'});const hash=await bcrypt.hash(next,12);await pool.query('UPDATE admins SET password_hash=$1 WHERE id=$2',[hash,req.session.admin.id]);res.json({ok:true})}catch(e){console.error(e);res.status(500).json({error:'Could not update password.'})}});
app.post('/api/admin/links/bulk',requireAdmin,async(req,res)=>{try{const items=Array.isArray(req.body.items)?req.body.items.slice(0,250):[];let count=0;for(const item of items){const key=String(item.key||'').slice(0,120),label=String(item.label||key).slice(0,160),url=safeUrl(String(item.url||''));if(!/^[a-zA-Z0-9_.:-]+$/.test(key)||!url)continue;await pool.query(`INSERT INTO site_links(link_key,label,url) VALUES($1,$2,$3) ON CONFLICT(link_key) DO NOTHING`,[key,label,url]);count++}res.json({ok:true,count})}catch(e){console.error(e);res.status(500).json({error:'Could not import links.'})}});
const SEO_PAGES=[['home','Home'],['about','About'],['training','Training'],['consultation','Consultation'],['operations','Operations'],['bpo','BPO'],['contact','Contact'],['crm','CRM landing page'],['esign','eSign landing page'],['desk','Desk landing page'],['people','People landing page'],['social','Social landing page']];
app.get('/favicon-upload',async(req,res)=>{try{const q=await pool.query('SELECT mime_type,file_data FROM site_favicon_asset WHERE id=1');if(!q.rows.length)return res.status(404).end();res.set('Content-Type',q.rows[0].mime_type);res.set('Cache-Control','public, max-age=300');res.set('X-Content-Type-Options','nosniff');res.send(q.rows[0].file_data)}catch(e){console.error(e);res.status(500).end()}});
app.post('/api/admin/seo/favicon/upload',requireAdmin,async(req,res)=>{try{const {mimeType,data}=req.body||{};const types=['image/png','image/x-icon','image/vnd.microsoft.icon','image/svg+xml'];if(!types.includes(mimeType)||typeof data!=='string'||data.length>350000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return res.status(400).json({error:'Choose a PNG, ICO or SVG image under 250 KB.'});const file=Buffer.from(data,'base64');if(!file.length||file.length>250000)return res.status(400).json({error:'Image must be under 250 KB.'});if(mimeType==='image/png'&&file.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return res.status(400).json({error:'Invalid PNG file.'});if(mimeType.includes('icon')&&file.subarray(0,4).toString('hex')!=='00000100')return res.status(400).json({error:'Invalid ICO file.'});if(mimeType==='image/svg+xml'){const xml=file.toString('utf8');if(!/<svg[\s>]/i.test(xml)||/<script|onload\s*=|onerror\s*=|<foreignObject|<image|href\s*=/i.test(xml))return res.status(400).json({error:'SVG contains unsupported content.'})}await pool.query('INSERT INTO site_favicon_asset(id,mime_type,file_data) VALUES(1,$1,$2) ON CONFLICT(id) DO UPDATE SET mime_type=EXCLUDED.mime_type,file_data=EXCLUDED.file_data',[mimeType,file]);const url='https://www.expertsgp.com/favicon-upload';await pool.query("INSERT INTO site_preferences(key,value) VALUES('search_favicon_url',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[url]);res.json({ok:true,url})}catch(e){console.error(e);res.status(500).json({error:'Could not upload favicon.'})}});
require('./product-admin').register(app,{requireAdmin,requireOwner});
require('./people-admin').register(app,{requireAdmin});
require('./desk-admin').register(app,{requireAdmin});
require('./social-admin').register(app,{requireAdmin});
const ADMIN_NAVIGATION_KEYS=['seo','leads','analytics','websiteEdit','crmOwner','signOwner','peopleOwner','deskOwner','socialOwner','masterAdmin'];
function normalizeAdminNavigation(order){
 if(!Array.isArray(order))return ADMIN_NAVIGATION_KEYS.slice();
 const normalized=[];
 for(const raw of order){
  if(raw==='arrange')continue;
  const key=raw==='favicon'?'seo':raw==='admins'||raw==='security'?'masterAdmin':['links','operations','consultation','profilePdfs','reviews'].includes(raw)?'websiteEdit':raw;
  if(ADMIN_NAVIGATION_KEYS.includes(key)&&!normalized.includes(key))normalized.push(key);
 }
 for(const key of ADMIN_NAVIGATION_KEYS)if(!normalized.includes(key))normalized.push(key);
 return normalized;
}
app.get('/api/admin/navigation',requireAdmin,async(req,res)=>{try{const q=await pool.query("SELECT value FROM site_preferences WHERE key='admin_navigation_order'");res.json({order:normalizeAdminNavigation(q.rows[0]?JSON.parse(q.rows[0].value):[])})}catch(e){console.error(e);res.status(500).json({error:'Could not load navigation order.'})}});
app.put('/api/admin/navigation',requireAdmin,async(req,res)=>{try{const allowed=ADMIN_NAVIGATION_KEYS;const order=req.body?.order;if(!Array.isArray(order)||order.length!==allowed.length||new Set(order).size!==allowed.length||order.some(x=>!allowed.includes(x)))return res.status(400).json({error:'Invalid navigation order.'});await pool.query("INSERT INTO site_preferences(key,value) VALUES('admin_navigation_order',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify(order)]);res.json({ok:true,order})}catch(e){console.error(e);res.status(500).json({error:'Could not save navigation order.'})}});
app.get('/api/admin/seo/favicon',requireAdmin,async(req,res)=>{try{const q=await pool.query("SELECT value FROM site_preferences WHERE key='search_favicon_url'");res.json({url:await getWebsiteFavicon()})}catch(e){console.error(e);res.status(500).json({error:'Could not load favicon setting.'})}});
app.put('/api/admin/seo/favicon',requireAdmin,async(req,res)=>{try{const url=String(req.body?.url||'').trim();if(url&&(!url.startsWith('https://')||url.length>500||/^https:\/\/(?:www\.)?expertsgp\.com\/favicon\.(?:ico|png)(?:[?#].*)?$/i.test(url)))return res.status(400).json({error:'Enter a valid HTTPS image URL (maximum 500 characters); do not use the website favicon aliases.'});await pool.query("INSERT INTO site_preferences(key,value) VALUES('search_favicon_url',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[url]);res.json({ok:true,url})}catch(e){console.error(e);res.status(500).json({error:'Could not save favicon.'})}});
app.get('/api/admin/seo',requireAdmin,async(req,res)=>{try{const q=await pool.query('SELECT * FROM seo_page_settings ORDER BY page_key,language');res.json({pages:SEO_PAGES.map(([key,label])=>({key,label,languages:PRODUCT_SEO[key]?['en']:['en','ar'],...(PRODUCT_SEO[key]?{url:PRODUCT_SEO[key].route,icon:productIcon(key)}:{})})),settings:q.rows,faviconUrl:await getWebsiteFavicon()})}catch(e){console.error(e);res.status(500).json({error:'Could not load SEO settings.'})}});
app.put('/api/admin/seo/:page/:language',requireAdmin,async(req,res)=>{try{const page=String(req.params.page),language=String(req.params.language);if(!SEO_PAGES.some(x=>x[0]===page)||!['en','ar'].includes(language)||(PRODUCT_SEO[page]&&language!=='en'))return res.status(400).json({error:'Invalid page or language.'});const b=req.body||{},clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';const old=(await pool.query('SELECT * FROM seo_page_settings WHERE page_key=$1 AND language=$2',[page,language])).rows[0]||{};const title=clean(b.seo_title,180),description=clean(b.meta_description,500),canonical=clean(b.canonical_url??old.canonical_url,500),image=clean(b.social_image??old.social_image,500);if(!title||!description)return res.status(400).json({error:'SEO title and meta description are required.'});if(canonical&&!/^https:\/\//i.test(canonical))return res.status(400).json({error:'Canonical URL must use HTTPS.'});if(image&&!/^https:\/\//i.test(image))return res.status(400).json({error:'Social image URL must use HTTPS.'});const robots=['index,follow,max-image-preview:large','noindex,follow','index,nofollow','noindex,nofollow'].includes(b.robots_directive)?b.robots_directive:old.robots_directive||'index,follow,max-image-preview:large';const vals=[page,language,title,description,clean(b.focus_keyword,160),clean(b.additional_keywords,1000),canonical||null,robots,title,description,image||null,clean(b.seo_notes??old.seo_notes,4000)];const q=await pool.query('INSERT INTO seo_page_settings(page_key,language,seo_title,meta_description,focus_keyword,additional_keywords,canonical_url,robots_directive,social_title,social_description,social_image,seo_notes,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()) ON CONFLICT(page_key,language) DO UPDATE SET seo_title=EXCLUDED.seo_title,meta_description=EXCLUDED.meta_description,focus_keyword=EXCLUDED.focus_keyword,additional_keywords=EXCLUDED.additional_keywords,canonical_url=EXCLUDED.canonical_url,robots_directive=EXCLUDED.robots_directive,social_title=EXCLUDED.social_title,social_description=EXCLUDED.social_description,social_image=EXCLUDED.social_image,seo_notes=EXCLUDED.seo_notes,updated_at=NOW() RETURNING *',vals);res.json({ok:true,setting:q.rows[0]})}catch(e){console.error(e);res.status(500).json({error:'Could not save SEO settings.'})}});
async function fetchGscBridge(url,payload){
 let lastError=null;
 for(let attempt=0;attempt<3;attempt++){
  try{
   let response=await fetch(url,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});
   let hops=0;
   while(response.status>=300&&response.status<400&&hops<5){
    const location=response.headers.get('location');
    if(!location)throw new Error('Apps Script returned a redirect without a Location header.');
    const next=new URL(location,url);
    if(!['script.google.com','script.googleusercontent.com'].includes(next.hostname))throw new Error('Apps Script returned an unexpected redirect host.');
    if(next.hostname==='script.google.com'&&next.pathname.includes('/macros/s/')&&next.pathname.endsWith('/exec'))throw new Error('Apps Script redirected back to its execution URL.');
    response=await fetch(next,{method:'GET',redirect:'manual',headers:{'Accept':'application/json'}});
    hops++;
   }
   if(response.status>=300&&response.status<400)throw new Error('Too many Apps Script response redirects.');
   const text=await response.text();
   if(!response.ok)throw new Error('Apps Script response HTTP '+response.status+'.');
   let data;try{data=JSON.parse(text)}catch{
      const title=(text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'';
      const body=(text.match(/<body[^>]*>([\s\S]*?)<\/body>/i)||[])[1]||text;
      const hint=body.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g,' ').trim().slice(0,500);
     console.error('Apps Script non-JSON response',{status:response.status,contentType:response.headers.get('content-type'),url:response.url,title:title.slice(0,100),bodyHint:hint});
     throw new Error('Apps Script returned HTML instead of JSON ('+(response.headers.get('content-type')||'unknown content type')+'). '+(hint||title||'Check web app deployment and access permissions.'));
    }
    return data;
  }catch(error){lastError=error;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,600*(attempt+1)))}
 }
 throw lastError||new Error('Apps Script bridge request failed.');
}
app.get(['/api/admin/analytics/search-console','/api/admin/seo/search-console'],requireAdmin,async(req,res)=>{try{
 const bridgeUrl=process.env.GSC_BRIDGE_URL,bridgeSecret=process.env.GSC_BRIDGE_SECRET,site=process.env.GSC_PROPERTY||'sc-domain:expertsgp.com';
 if(!bridgeUrl||!bridgeSecret)return res.status(503).json({configured:false,error:'Google Search Console bridge is not configured.'});
 const date=/^\d{4}-\d{2}-\d{2}$/;
 const endDate=String(req.query.endDate||new Date(Date.now()-3*86400000).toISOString().slice(0,10));
 const startDate=String(req.query.startDate||new Date(Date.now()-30*86400000).toISOString().slice(0,10));
 if(!date.test(startDate)||!date.test(endDate)||startDate>endDate)return res.status(400).json({error:'Use valid startDate and endDate values (YYYY-MM-DD).'});
 const page=typeof req.query.page==='string'?req.query.page.slice(0,500):null;
 const result=await fetchGscBridge(bridgeUrl,{secret:bridgeSecret,action:page?'queries':'pageQueries',startDate,endDate,page:page||undefined});
 if(!result||!result.success)return res.status(502).json({configured:true,error:result?.error||'Apps Script bridge request failed.'});
 res.set('Cache-Control','no-store').json({configured:true,site,startDate,endDate,retrievedAt:result.retrievedAt,rows:result.data||[],rowCount:(result.data||[]).length});
 }catch(e){console.error('Search Console bridge request failed:',e.message);res.status(502).json({configured:true,error:'Unable to retrieve Google Search Console data through Apps Script.'})}});
 
const pseo = require('./pseo/server').register(app,{pool,requireAdmin,siteUrl:SITE_URL,readSearch:async()=>{const bridgeUrl=process.env.GSC_BRIDGE_URL,bridgeSecret=process.env.GSC_BRIDGE_SECRET;if(!bridgeUrl||!bridgeSecret){const e=new Error('Google Search Console bridge is not configured.');e.status=400;throw e}const startDate=new Date(Date.now()-30*86400000).toISOString().slice(0,10),endDate=new Date(Date.now()-3*86400000).toISOString().slice(0,10);const r=await fetchGscBridge(bridgeUrl,{secret:bridgeSecret,action:'pageQueries',startDate,endDate});if(!r||!r.success)throw new Error('Search Console retrieval failed');return {rows:r.data||[],startDate,endDate}}});
app.get('/health',(req,res)=>res.json({ok:true}));
app.get('/robots.txt',(req,res)=>res.set('Cache-Control','public, max-age=3600').type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /office\nDisallow: /api/\nSitemap: '+SITE_URL+'/sitemap.xml\n'));
app.get('/sitemap.xml',async(req,res)=>{
 const pages=['home','about','training','consultation','operations','bpo','contact'],langs=['en','ar'];
 const urls=pages.flatMap(p=>langs.map(l=>{
  const loc=SITE_URL+canonicalPath(l,p);
  const alternates=langs.map(a=>'<xhtml:link rel="alternate" hreflang="'+a+'" href="'+SITE_URL+canonicalPath(a,p)+'"/>').join('')+
   '<xhtml:link rel="alternate" hreflang="x-default" href="'+SITE_URL+canonicalPath('en',p)+'"/>';
  return '<url><loc>'+loc+'</loc>'+alternates+'</url>';
 })).join('');
 res.set('Cache-Control','public, max-age=3600').type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'+urls+'<url><loc>'+SITE_URL+'/CRM</loc><changefreq>weekly</changefreq><priority>0.8</priority></url><url><loc>'+SITE_URL+'/e-sign</loc><changefreq>weekly</changefreq><priority>0.8</priority></url><url><loc>'+SITE_URL+'/desk</loc><changefreq>weekly</changefreq><priority>0.8</priority></url><url><loc>'+SITE_URL+'/people</loc><changefreq>weekly</changefreq><priority>0.8</priority></url><url><loc>'+SITE_URL+'/social</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>'+await pseo.sitemap()+'</urlset>');
});

// Published metadata for client-side page navigation; no internal notes.
app.get('/api/public/seo/:language/:page',async(req,res)=>{
 try{
  const {language,page}=req.params;if(!['en','ar'].includes(language)||!allowedPages.has(page))return res.status(404).json({error:'Page not found.'});
  const [defaultTitle,defaultDescription]=(language==='ar'?pageMetaAr:pageMeta)[page];
  const q=await pool.query('SELECT seo_title,meta_description,canonical_url,robots_directive,social_image FROM seo_page_settings WHERE page_key=$1 AND language=$2',[page,language]),x=q.rows[0]||{};
  res.set('Cache-Control','no-store').json({title:x.seo_title||defaultTitle,description:x.meta_description||defaultDescription,canonical:safeUrl(x.canonical_url)||SITE_URL+canonicalPath(language,page),robots:x.robots_directive||'index,follow,max-image-preview:large',image:x.social_image||''});
 }catch(e){res.status(503).json({error:'Could not load published SEO.'})}
});
// Public content consumed by the bilingual website.
app.get('/api/public/content',async(req,res)=>{try{
 const [items,links]=await Promise.all([pool.query('SELECT content_type,item_key,data FROM content_items ORDER BY sort_order,id'),pool.query('SELECT link_key,url FROM site_links')]);
 const out={reviews:[],operations:[],consultation:[],links:{}};
 for(const r of items.rows){const k=r.content_type==='review'?'reviews':r.content_type==='operation'?'operations':'consultation';out[k].push({...r.data,_key:r.item_key})}
 for(const r of links.rows)out.links[r.link_key]=r.url;
 res.set('Cache-Control','public, max-age=60');res.json(out);
 }catch(e){console.error(e);res.status(500).json({error:'Unable to load site content.'})}});
app.get('/api/public/profile-downloads',async(req,res)=>{
 try{
  const q=await pool.query('SELECT profile_key,file_name,file_size FROM profile_download_assets');
  const uploaded=new Map(q.rows.map(row=>[row.profile_key,row]));
  res.set('Cache-Control','no-store').json({assets:Object.entries(PROFILE_ASSETS).map(([key,spec])=>{
   const file=uploaded.get(key);
   return {profile_key:key,page_key:spec.page_key,language:spec.language,label:spec.label,available:!!file,file_name:file?.file_name||null,file_size:file?.file_size||0};
  })});
 }catch(error){console.error('Public profile availability failed:',error.message);res.status(500).json({error:'Could not check profile availability.'})}
});
app.post('/api/profile-downloads/:key/request',profileRequestLimiter,async(req,res)=>{
 try{
  const key=String(req.params.key||''),spec=PROFILE_ASSETS[key];
  if(!validProfileKey(key))return res.status(404).json({error:'Unknown profile.'});
  const b=req.body||{},clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
  const name=clean(b.name,160),company=clean(b.company,180),email=clean(b.email,254),phone=clean(b.phone,32);
  if(name.length<2||company.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||(phone&&!/^[+0-9() .-]{7,32}$/.test(phone))){
   return res.status(400).json({error:'Enter a valid name, company and work email. If you include a phone number, enter a valid number.'});
  }
  const q=await pool.query('SELECT file_name,file_size,file_data FROM profile_download_assets WHERE profile_key=$1',[key]);
  if(!q.rows.length)return res.status(404).json({error:'This profile has not been uploaded yet. Please contact our team.'});
  const asset=q.rows[0],pdf=Buffer.isBuffer(asset.file_data)?asset.file_data:Buffer.from(asset.file_data);
  if(pdf.length<5||pdf.subarray(0,5).toString('ascii')!=='%PDF-')return res.status(500).json({error:'The stored profile PDF is invalid. Please contact the website administrator.'});
  await websiteCrmInquiries.savePdf(pool,
   [key,spec.page_key,spec.language,name,company,email,phone,asset.file_name,asset.file_size]);
  res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="Experts-Group-Plus-${key}.pdf"`,'Content-Length':String(pdf.length),'Cache-Control':'no-store, no-cache, must-revalidate','X-Content-Type-Options':'nosniff'});
  res.status(200).send(pdf);
 }catch(error){console.error('Profile download request failed:',error.message);res.status(500).json({error:'We could not prepare the PDF. Please try again.'})}
});

function escapeEmailHtml(value=''){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function sendContactNotification(id, lead){
 const isBpo=lead.scope==='Expert BPO — Custom Quotation';
 const sender=isBpo?(process.env.BPO_QUOTE_FROM||'Experts Group Plus BPO <bpo@expertsgp.com>'):process.env.RESEND_FROM;
 const recipient=isBpo?(process.env.BPO_QUOTE_TO||'admin@expertsgp.com'):process.env.CONTACT_NOTIFICATION_TO;
 const notificationTitle=isBpo?'New BPO quotation request':'New website inquiry';
 const fail=async(message)=>{
  const safe=String(message||'Email delivery failed.').slice(0,500);
  try{await pool.query('UPDATE contact_submissions SET notification_status=$1,notification_error=$2 WHERE id=$3',['failed',safe,id])}catch(dbErr){console.error('Could not record contact email failure:',dbErr.message)}
  console.error('Contact notification failed for lead',id,':',safe);
  return {ok:false,error:safe};
 };
 if(!process.env.RESEND_API_KEY||!sender||!recipient){
  return fail('Email notification is not configured. Check RESEND_API_KEY, RESEND_FROM and CONTACT_NOTIFICATION_TO in Railway.');
 }
 const field=(label,value)=>`<tr><td style="padding:10px 12px;color:#64748b;font-size:12px;border-bottom:1px solid #e2e8f0;width:150px">${escapeEmailHtml(label)}</td><td style="padding:10px 12px;color:#0f172a;font-size:14px;border-bottom:1px solid #e2e8f0">${escapeEmailHtml(value||'—')}</td></tr>`;
 const plain=[
  notificationTitle+' — Experts Group Plus','',
  `Name: ${lead.name}`,`Email: ${lead.email}`,`Company: ${lead.company||'—'}`,
  `Service interest: ${lead.scope||'—'}`,`Preferred contact: ${lead.preferred_contact||'—'}`,
  `Language: ${lead.language||'en'}`,'','Message:',lead.message||'—','',
  `Submission ID: ${id}`
 ].join('\n');
 const html=`<!doctype html><html><body style="margin:0;background:#f8fafc;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden">
 <tr><td style="background:#154695;padding:22px 26px;color:#fff"><div style="font-size:11px;letter-spacing:2px;font-weight:bold;color:#dfc87b">EXPERTS GROUP PLUS</div><h1 style="font-size:22px;line-height:1.3;margin:10px 0 0">${notificationTitle}</h1></td></tr>
 <tr><td style="padding:22px 26px"><p style="font-size:14px;line-height:1.6;color:#475569;margin:0 0 18px">${isBpo?'A visitor has configured a custom BPO package. Their selections and contact details are below.':'A visitor has submitted the contact form. Their details are below.'}</p>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${field('Name',lead.name)}${field('Email',lead.email)}${field('Company',lead.company)}${field('Service interest',lead.scope)}${field('Preferred contact',lead.preferred_contact)}${field('Language',lead.language)}${field('Submission ID',id)}</table>
 <h2 style="font-size:14px;margin:22px 0 9px;color:#154695">Message</h2><div style="white-space:pre-wrap;overflow-wrap:anywhere;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:15px;font-size:14px;line-height:1.65">${escapeEmailHtml(lead.message||'—')}</div>
 <p style="font-size:11px;color:#64748b;margin:22px 0 0">Reply directly to this email to respond to the visitor. This inquiry is also stored in the Experts Group Plus admin portal.</p>
 </td></tr></table></body></html>`;
 try{
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',
   headers:{'Authorization':`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`egp-contact-${id}`},
   body:JSON.stringify({
    from:sender,
    to:[recipient],
    reply_to:[lead.email],
    subject:`${notificationTitle} from ${String(lead.name).replace(/[\r\n]+/g,' ').slice(0,100)}`,
    text:plain,html,
    tags:[{name:'source',value:isBpo?'website-bpo-quote':'website-contact-form'}]
   }),
   signal:AbortSignal.timeout(12000)
  });
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)return fail(payload.message||payload.name||`Resend returned HTTP ${response.status}.`);
  await pool.query('UPDATE contact_submissions SET notification_status=$1,notification_id=$2,notification_error=NULL,notification_sent_at=NOW() WHERE id=$3',['sent',payload.id||null,id]);
  return {ok:true,id:payload.id||null};
 }catch(error){return fail(error.name==='TimeoutError'?'Resend request timed out.':error.message||'Email delivery failed.')}
}


async function notifySavedLead(id){
 const q=await pool.query('SELECT id,name,email,company,scope,message,preferred_contact,language,notification_status FROM contact_submissions WHERE id=$1',[id]);
 const lead=q.rows[0];if(!lead)return {ok:false,error:'Contact submission not found.'};
 if(lead.notification_status==='sent')return {ok:true,alreadySent:true};
 return sendContactNotification(id,lead);
}

const {validateQuote}=require('./bpo-quote');
app.post('/api/bpo-quote',contactLimiter,async(req,res)=>{
 if(req.body?.website)return res.status(201).json({ok:true});
 let quote;try{quote=validateQuote(req.body)}catch{return res.status(400).json({error:'Please provide valid contact details and package selections.'})}
 const scope='Expert BPO — Custom Quotation';
 try{
 const result=await pool.query('INSERT INTO contact_submissions(name,email,company,scope,message,preferred_contact,language) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[quote.name,quote.email,quote.company,scope,quote.message,quote.phone?'Email / phone':'Email',quote.language]);
 const id=result.rows[0].id;
 const delivery=await sendContactNotification(id,{...quote,scope,preferred_contact:quote.phone?'Email / phone':'Email'});
 res.status(201).json({ok:true,id,notification:delivery.ok?'accepted':'pending'});
 }catch(error){console.error('BPO quotation save failed:',error.message);res.status(500).json({error:'Could not save your quotation request. Please try again.'})}
});

app.post('/api/contact',contactLimiter,async(req,res)=>{try{
 const {name,email,company='',scope='',message='',preferredContact='',language='en',website=''}=req.body||{};
 if(website) return res.status(200).json({ok:true});
 if(typeof name!=='string'||name.trim().length<2||name.length>160||typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'Please provide a valid name and email.'});
 if(scope==='Expert BPO — Custom Quotation')return res.status(400).json({error:'Use the BPO quotation form.'});
 const clean=v=>typeof v==='string'?v.trim().slice(0,5000):'';
 const result=await websiteCrmInquiries.save(pool,[clean(name),clean(email),clean(company),clean(scope),clean(message),clean(preferredContact),language==='ar'?'ar':'en']);
 const id=result.rows[0].id;
 const lead={id,name:clean(name),email:clean(email),company:clean(company),scope:clean(scope),message:clean(message),preferred_contact:clean(preferredContact),language:language==='ar'?'ar':'en'};
 await sendContactNotification(id,lead); // Failure is tracked; it never removes or rejects the saved lead.
 res.status(201).json({ok:true,id,message:'Your inquiry has been received.'});
 }catch(e){console.error(e);res.status(500).json({error:'We could not save your inquiry. Please try again.'})}});

const adminAuthEmail=require('./admin-auth-email');
adminAuthEmail.register(app,{pool,limiter:authLimiter});
app.post('/api/auth/request-access',authLimiter,async(req,res)=>{try{
 const {email,password,name}=req.body||{};const em=String(email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)||typeof password!=='string'||password.length<14||password.length>128||String(name||'').trim().length<2)return res.status(400).json({error:'Enter a valid name, email and password (at least 14 characters).'});
 const hash=await bcrypt.hash(password,12);
 await pool.query(`INSERT INTO admins(email,password_hash,display_name,role,status) VALUES($1,$2,$3,'admin','pending')`,[em,hash,String(name).trim().slice(0,120)]);
 const sent=await adminAuthEmail.sendAccessReceipt(em);
 res.status(201).json({ok:true,message:'Access request submitted. An owner must approve your account before you can sign in.'+(sent?' Check your email for confirmation.':' The confirmation email could not be delivered; your request is saved.')});
 }catch(e){if(e.code==='23505')return res.status(409).json({error:'An account with this email already exists.'});console.error(e);res.status(500).json({error:'Could not submit access request.'})}});
app.post('/api/auth/login',authLimiter,async(req,res)=>{try{
 const email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||'');
 const q=await pool.query('SELECT * FROM admins WHERE email=$1',[email]);const user=q.rows[0];
 if(!user||!(await bcrypt.compare(password,user.password_hash)))return res.status(401).json({error:'Invalid email or password.'});
 if(user.status!=='approved')return res.status(403).json({error:user.status==='pending'?'Your account is awaiting owner approval.':'This account is not approved.'});
 await new Promise((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
 req.session.admin=adminAccess.publicUser(user);
 await pool.query('UPDATE admins SET last_login=NOW() WHERE id=$1',[user.id]);
 res.json({ok:true,user:req.session.admin});
 }catch(e){console.error(e);res.status(500).json({error:'Login failed.'})}});
app.get('/api/auth/me',(req,res)=>res.set('Cache-Control','no-store').json({user:req.session.admin||null}));
app.post('/api/auth/logout',(req,res)=>req.session.destroy(()=>{res.clearCookie('connect.sid');res.json({ok:true})}));

app.get('/api/admin/dashboard',requireAdmin,async(req,res)=>{try{
 const owner=req.session.admin.role==='owner',pages=req.session.admin.pages||[],has=p=>owner||pages.includes(p);
 const empty=()=>Promise.resolve({rows:[]});
 const [leads,admins,counts]=await Promise.all([
 has('leads')?pool.query('SELECT id,name,email,company,scope,message,preferred_contact,language,status,created_at,archived_at,notification_status,notification_error,notification_sent_at FROM contact_submissions ORDER BY created_at DESC LIMIT 500'):empty(),
 owner?pool.query('SELECT id,email,display_name,role,status,created_at,last_login,page_access FROM admins ORDER BY created_at DESC'):empty(),
 empty()]);
 res.json({leads:leads.rows,admins:admins.rows,counts:counts.rows});
 }catch(e){console.error(e);res.status(500).json({error:'Could not load dashboard.'})}});
app.get('/api/admin/profile-downloads',requireAdmin,async(req,res)=>{
 try{
  const q=await pool.query('SELECT profile_key,file_name,file_size,uploaded_at FROM profile_download_assets');
  const uploaded=new Map(q.rows.map(row=>[row.profile_key,row]));
  res.json(Object.entries(PROFILE_ASSETS).map(([key,spec])=>{
   const file=uploaded.get(key);
   return {profile_key:key,page_key:spec.page_key,language:spec.language,label:spec.label,available:!!file,file_name:file?.file_name||null,file_size:file?.file_size||0,uploaded_at:file?.uploaded_at||null};
  }));
 }catch(error){console.error(error);res.status(500).json({error:'Could not load profile PDFs.'})}
});
app.put('/api/admin/profile-downloads/:key',requireAdmin,express.raw({type:'application/pdf',limit:'15mb'}),async(req,res)=>{
 try{
  const key=String(req.params.key||''),spec=PROFILE_ASSETS[key],pdf=req.body;
  if(!spec)return res.status(404).json({error:'Unknown profile slot.'});
  if(!Buffer.isBuffer(pdf)||pdf.length<5||pdf.length>15*1024*1024||pdf.subarray(0,5).toString('ascii')!=='%PDF-')return res.status(400).json({error:'Upload a valid PDF file no larger than 15 MB.'});
  const submittedName=String(req.query.filename||'profile.pdf');
  const basename=path.basename(submittedName.replace(/\\/g,'/'));
  const safeBase=basename.replace(/[\u0000-\u001f\u007f"<>:*?|]/g,'_').trim().slice(0,145)||'profile.pdf';
  const fileName=safeBase.toLowerCase().endsWith('.pdf')?safeBase:safeBase+'.pdf';
  await pool.query('INSERT INTO profile_download_assets(profile_key,page_key,language,file_name,mime_type,file_size,file_data,uploaded_by,uploaded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NOW()) ON CONFLICT(profile_key) DO UPDATE SET page_key=EXCLUDED.page_key,language=EXCLUDED.language,file_name=EXCLUDED.file_name,mime_type=EXCLUDED.mime_type,file_size=EXCLUDED.file_size,file_data=EXCLUDED.file_data,uploaded_by=EXCLUDED.uploaded_by,uploaded_at=NOW()',
   [key,spec.page_key,spec.language,fileName,'application/pdf',pdf.length,pdf,req.session.admin.id]);
  res.json({ok:true,profile_key:key,file_name:fileName,file_size:pdf.length});
 }catch(error){console.error('Profile PDF upload failed:',error.message);res.status(500).json({error:'Could not upload this PDF.'})}
});
app.get('/api/admin/profile-downloads/:key/file',requireAdmin,async(req,res)=>{
 try{
  if(!validProfileKey(req.params.key))return res.status(404).json({error:'Unknown profile slot.'});
  const q=await pool.query('SELECT file_name,file_data FROM profile_download_assets WHERE profile_key=$1',[req.params.key]);
  if(!q.rows.length)return res.status(404).json({error:'No PDF is uploaded for this slot.'});
  const filename=String(q.rows[0].file_name||'profile.pdf').replace(/[^\x20-\x7E]/g,'_').replace(/[\r\n"]/g,'_');
  res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).send(q.rows[0].file_data);
 }catch(error){console.error(error);res.status(500).json({error:'Could not download this PDF.'})}
});
app.delete('/api/admin/profile-downloads/:key',requireAdmin,async(req,res)=>{
 try{
  if(!validProfileKey(req.params.key))return res.status(404).json({error:'Unknown profile slot.'});
  const result=await pool.query('DELETE FROM profile_download_assets WHERE profile_key=$1',[req.params.key]);
  res.json({ok:true,removed:result.rowCount===1});
 }catch(error){console.error(error);res.status(500).json({error:'Could not remove this PDF.'})}
});
app.get(['/api/admin/profile-download-requests','/api/admin/client-interaction/profile-downloads'],requireAdmin,async(req,res)=>{
 try{
  const includeContacts=req.path.toLowerCase().replace(/\/+$/,'')==='/api/admin/client-interaction/profile-downloads';
  const days=(includeContacts?[0,7,28,90]:[7,28,90]).includes(Number(req.query.days))?Number(req.query.days):28;
  const [count,rows,byProfile]=await Promise.all([
   pool.query("SELECT COUNT(*)::int AS total FROM profile_download_requests WHERE ($1::int=0 OR requested_at>=NOW()-($1::int*INTERVAL '1 day'))",[days]),
   includeContacts?pool.query("SELECT id,profile_key,page_key,language,full_name AS name,company_name AS company,email,phone_number AS phone,file_name,file_size,requested_at FROM profile_download_requests WHERE ($1::int=0 OR requested_at>=NOW()-($1::int*INTERVAL '1 day')) ORDER BY requested_at DESC,id DESC LIMIT 500",[days]):Promise.resolve({rows:[]}),
   pool.query("SELECT profile_key,COUNT(*)::int AS total FROM profile_download_requests WHERE ($1::int=0 OR requested_at>=NOW()-($1::int*INTERVAL '1 day')) GROUP BY profile_key ORDER BY total DESC",[days])
  ]);
  const labels=Object.fromEntries(Object.entries(PROFILE_ASSETS).map(([key,value])=>[key,value.label]));
  res.set('Cache-Control','no-store').json({ok:true,days,total:count.rows[0]?.total||0,requests:rows.rows.map(row=>({...row,profile_label:labels[row.profile_key]||row.profile_key})),byProfile:byProfile.rows.map(row=>({...row,profile_label:labels[row.profile_key]||row.profile_key}))});
 }catch(error){console.error('Profile download analytics failed:',error.message);res.status(500).json({error:'Could not load profile download analytics.'})}
});
// First-party, privacy-conscious analytics. Never store visitor IP addresses.
const analyticsLimiter=rateLimit({windowMs:60000,limit:90,standardHeaders:true,legacyHeaders:false});
const analyticsText=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):'';
const analyticsChoice=(value,choices,fallback='unknown')=>choices.includes(value)?value:fallback;
app.post('/api/analytics/event',analyticsLimiter,async(req,res)=>{
 try{
  const b=req.body||{},visitor=String(b.visitorId||''),sessionId=String(b.sessionId||''),event=String(b.eventName||'page_view');
  const eventTypes=['page_view','button_press','engaged_time','contact_submit'];
  if(!/^[a-f0-9-]{36}$/i.test(visitor)||!/^[a-f0-9-]{36}$/i.test(sessionId)||!eventTypes.includes(event))return res.status(400).json({error:'Invalid analytics event.'});
  const page=analyticsText(b.pagePath,300)||'/',label=analyticsText(b.eventLabel,160)||null;
  const durationMs=event==='engaged_time'?Math.round(Number(b.durationMs)):null;
  if(event==='engaged_time'&&(!Number.isFinite(durationMs)||durationMs<250||durationMs>30000))return res.status(400).json({error:'Invalid engagement duration.'});
  let referrer=null;
  try{const parsed=new URL(analyticsText(b.referrer,1000));if(['https:','http:'].includes(parsed.protocol)&&parsed.host!==req.get('host'))referrer=(parsed.origin+parsed.pathname).slice(0,300)}catch{}
  const suppliedSource=analyticsText(b.source,100),suppliedMedium=analyticsText(b.medium,100);
  let inferredHost='';try{inferredHost=new URL(referrer).hostname.replace(/^www\./,'')}catch{}
  const isSearch=/google|bing|yahoo|duckduckgo|baidu/i.test(inferredHost);
  const source=suppliedSource||(!referrer?'Direct':isSearch?inferredHost:'Referral');
  const medium=suppliedMedium||(!referrer?'direct':isSearch?'organic':'referral');
  const campaign=analyticsText(b.campaign,160)||null;
  const device=analyticsChoice(analyticsText(b.deviceCategory,20),['desktop','mobile','tablet'],'unknown');
  const browser=analyticsText(b.browser,50)||'Unknown',operatingSystem=analyticsText(b.operatingSystem,50)||'Unknown';
  const browserLanguage=analyticsText(b.language,24)||null,timezoneName=analyticsText(b.timezone,80)||null;
  await pool.query("INSERT INTO analytics_visitors(visitor_id,first_seen,last_seen,first_path,first_referrer,device_category,browser,operating_system,browser_language,timezone_name) VALUES($1,NOW(),NOW(),$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(visitor_id) DO UPDATE SET last_seen=NOW()",
   [visitor,page,referrer,device,browser,operatingSystem,browserLanguage,timezoneName]);
  await pool.query("INSERT INTO analytics_sessions(session_id,visitor_id,started_at,last_seen,landing_page,referrer,source,medium,campaign,device_category,browser,operating_system,browser_language,timezone_name) VALUES($1,$2,NOW(),NOW(),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(session_id) DO UPDATE SET last_seen=NOW()",
   [sessionId,visitor,page,referrer,source,medium,campaign,device,browser,operatingSystem,browserLanguage,timezoneName]);
  await pool.query("INSERT INTO analytics_events(session_id,visitor_id,event_name,event_label,page_path,referrer,duration_ms,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW())",
   [sessionId,visitor,event,label,page,referrer,durationMs]);
  res.status(202).json({ok:true});
 }catch(error){console.error('First-party analytics event failed:',error.message);res.status(500).json({error:'Could not record analytics event.'})}
});
app.get('/api/admin/analytics',requireAdmin,async(req,res)=>{
 const days=[7,28,90].includes(Number(req.query.days))?Number(req.query.days):28;
 const type=['all','page_view','button_press','contact_submit','engaged_time'].includes(String(req.query.type))?String(req.query.type):'all';
 const search=analyticsText(String(req.query.q||''),100);
 const pageNumber=Math.max(0,Math.min(10000,Math.floor(Number(req.query.page)||0))),pageSize=30,offset=pageNumber*pageSize;
 let client;
 try{
  client=await pool.connect();
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const summarySql="WITH period_events AS (SELECT visitor_id,session_id,event_name,duration_ms FROM analytics_events WHERE created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW()), viewed_sessions AS (SELECT DISTINCT session_id FROM period_events WHERE event_name='page_view') SELECT COUNT(DISTINCT visitor_id) FILTER(WHERE event_name='page_view')::int AS visitors, COUNT(DISTINCT session_id) FILTER(WHERE event_name='page_view')::int AS visits, COUNT(*) FILTER(WHERE event_name='page_view')::int AS page_views, COUNT(*) FILTER(WHERE event_name='button_press')::int AS button_presses, COUNT(DISTINCT session_id) FILTER(WHERE event_name='contact_submit' AND session_id IN (SELECT session_id FROM viewed_sessions))::int AS tracked_session_conversions, COALESCE(SUM(duration_ms) FILTER(WHERE event_name='engaged_time'),0)::bigint AS engaged_ms, COALESCE(ROUND(COALESCE(SUM(duration_ms) FILTER(WHERE event_name='engaged_time' AND session_id IN (SELECT session_id FROM viewed_sessions)),0)::numeric/NULLIF(COUNT(DISTINCT session_id) FILTER(WHERE event_name='page_view'),0)),0)::bigint AS average_visit_ms, TO_CHAR(NOW() AT TIME ZONE 'Africa/Cairo','YYYY-MM-DD') AS end_day FROM period_events";
  const pagesSql="SELECT COALESCE(page_path,'Unknown page') AS page_path,COUNT(*) FILTER(WHERE event_name='page_view')::int AS views,COALESCE(SUM(duration_ms) FILTER(WHERE event_name='engaged_time'),0)::bigint AS engaged_ms,COALESCE(ROUND(COALESCE(SUM(duration_ms) FILTER(WHERE event_name='engaged_time'),0)::numeric/NULLIF(COUNT(*) FILTER(WHERE event_name='page_view'),0)),0)::bigint AS average_page_ms FROM analytics_events WHERE created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW() AND event_name IN ('page_view','engaged_time') GROUP BY COALESCE(page_path,'Unknown page') ORDER BY views DESC,page_path";
  const buttonsSql="SELECT COALESCE(event_label,'Unlabelled button') AS button,COALESCE(page_path,'Unknown page') AS page_path,COUNT(*)::int AS presses FROM analytics_events WHERE event_name='button_press' AND created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW() GROUP BY 1,2 ORDER BY presses DESC,button,page_path";
  const dailySql="SELECT TO_CHAR(DATE_TRUNC('day',created_at AT TIME ZONE 'Africa/Cairo'),'YYYY-MM-DD') AS day,COUNT(DISTINCT visitor_id) FILTER(WHERE event_name='page_view')::int AS visitors,COUNT(*) FILTER(WHERE event_name='page_view')::int AS page_views,COALESCE(SUM(duration_ms) FILTER(WHERE event_name='engaged_time'),0)::bigint AS engaged_ms FROM analytics_events WHERE created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW() GROUP BY DATE_TRUNC('day',created_at AT TIME ZONE 'Africa/Cairo') ORDER BY DATE_TRUNC('day',created_at AT TIME ZONE 'Africa/Cairo')";
  const sourcesSql="SELECT COALESCE(NULLIF(source,''),'Unknown') AS source,COALESCE(NULLIF(medium,''),'—') AS medium,COALESCE(NULLIF(campaign,''),'—') AS campaign,COUNT(*)::int AS sessions,COUNT(DISTINCT visitor_id)::int AS visitors FROM analytics_sessions WHERE session_id IN (SELECT session_id FROM analytics_events WHERE event_name='page_view' AND created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW()) GROUP BY source,medium,campaign ORDER BY sessions DESC";
  const devicesSql="SELECT COALESCE(NULLIF(device_category,''),'unknown') AS device,COALESCE(NULLIF(browser,''),'Unknown') AS browser,COALESCE(NULLIF(operating_system,''),'Unknown') AS operating_system,COALESCE(NULLIF(browser_language,''),'Unknown') AS language,COALESCE(NULLIF(timezone_name,''),'Unknown') AS timezone,COUNT(*)::int AS sessions FROM analytics_sessions WHERE session_id IN (SELECT session_id FROM analytics_events WHERE event_name='page_view' AND created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW()) GROUP BY device_category,browser,operating_system,browser_language,timezone_name ORDER BY sessions DESC";
  const audienceSql="SELECT CASE WHEN v.first_seen>=NOW()-($1::int*INTERVAL '1 day') THEN 'New visitors' ELSE 'Returning visitors' END AS audience,COUNT(DISTINCT e.visitor_id)::int AS visitors FROM analytics_events e JOIN analytics_visitors v ON v.visitor_id=e.visitor_id WHERE e.event_name='page_view' AND e.created_at>=NOW()-($1::int*INTERVAL '1 day') AND e.created_at<=NOW() GROUP BY audience ORDER BY audience";
  const activityWhere=" FROM analytics_events e WHERE e.created_at>=NOW()-($1::int*INTERVAL '1 day') AND e.created_at<=NOW() AND ($2::text='all' OR e.event_name=$2) AND ($3::text='' OR COALESCE(e.event_label,'') ILIKE '%'||$3||'%' OR COALESCE(e.page_path,'') ILIKE '%'||$3||'%')";
  const activityCountSql='SELECT COUNT(*)::int AS total '+activityWhere;
  const activitySql="SELECT e.id,e.event_name,e.event_label,e.page_path,e.duration_ms,e.created_at,COALESCE(s.device_category,'unknown') AS device FROM analytics_events e LEFT JOIN analytics_sessions s ON s.session_id=e.session_id WHERE e.created_at>=NOW()-($1::int*INTERVAL '1 day') AND e.created_at<=NOW() AND ($2::text='all' OR e.event_name=$2) AND ($3::text='' OR COALESCE(e.event_label,'') ILIKE '%'||$3||'%' OR COALESCE(e.page_path,'') ILIKE '%'||$3||'%') ORDER BY e.created_at DESC,e.id DESC LIMIT $4 OFFSET $5";
  // Use saved inquiries for contact totals and daily counts; retain anonymous session conversion rate and lead-page permissions.
  const admin=req.session.admin,canViewContacts=admin.role==='owner'||(admin.pages||[]).includes('leads');
  const contactRowsSql="WITH selected AS (SELECT id,name,email,company,scope,created_at FROM contact_submissions WHERE created_at>=NOW()-($1::int*INTERVAL '1 day') AND created_at<=NOW()), counts_by_day AS (SELECT TO_CHAR(created_at AT TIME ZONE 'Africa/Cairo','YYYY-MM-DD') AS day,COUNT(*)::int AS conversions FROM selected GROUP BY 1) SELECT (SELECT COUNT(*)::int FROM selected) AS total,COALESCE((SELECT json_agg(d ORDER BY d.day) FROM counts_by_day d),'[]'::json) AS daily,CASE WHEN $2::boolean THEN COALESCE((SELECT json_agg(r ORDER BY r.created_at DESC,r.id DESC) FROM (SELECT id,name,email,company,scope,created_at FROM selected ORDER BY created_at DESC,id DESC LIMIT 500) r),'[]'::json) ELSE '[]'::json END AS rows";
  const [summary,pages,buttons,daily,sources,devices,audience,activityCount,activity,contacts]=await Promise.all([
   client.query(summarySql,[days]),client.query(pagesSql,[days]),client.query(buttonsSql,[days]),client.query(dailySql,[days]),
   client.query(sourcesSql,[days]),client.query(devicesSql,[days]),client.query(audienceSql,[days]),client.query(activityCountSql,[days,type,search]),client.query(activitySql,[days,type,search,pageSize,offset]),client.query(contactRowsSql,[days,canViewContacts])
  ]);
  await client.query('COMMIT');
  const contactData=contacts.rows[0]||{total:0,rows:[],daily:[]};
  const metrics=summary.rows[0]||{},visits=Number(metrics.visits)||0,converted=Number(metrics.tracked_session_conversions)||0;
  const conversionRate=visits?Math.round(1000*converted/visits)/10:null;
  const dailyMap=new Map(daily.rows.map(row=>[row.day,{...row,conversions:0}]));
  for(const row of contactData.daily)dailyMap.set(row.day,{...(dailyMap.get(row.day)||{day:row.day,visitors:0,page_views:0,engaged_ms:0}),conversions:row.conversions});
  res.json({ok:true,days,summary:{...metrics,conversion_rate:conversionRate,conversions:contactData.total},pages:pages.rows,buttons:buttons.rows,daily:[...dailyMap.values()].sort((a,b)=>a.day.localeCompare(b.day)),sources:sources.rows,devices:devices.rows,audience:audience.rows,activity:activity.rows,totalActivity:activityCount.rows[0]?.total||0,activityPage:pageNumber,activityPageSize:pageSize,activityType:type,activityQuery:search,contactBreakdown:canViewContacts?{total:contactData.total,rows:contactData.rows}:null});
 }catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});console.error('Analytics dashboard query failed:',error);res.status(500).json({error:'Could not load website analytics.'})}finally{if(client)client.release()}
});app.post('/api/admin/leads/:id/notify',requireAdmin,async(req,res)=>{try{const result=await notifySavedLead(req.params.id);res.status(result.ok?200:502).json(result)}catch(e){console.error(e);res.status(500).json({error:'Could not retry the email notification.'})}});
app.get('/api/admin/content/:type',requireAdmin,async(req,res)=>{const types={reviews:'review',operations:'operation',consultation:'consultation'};const type=types[req.params.type];if(!type)return res.status(404).json({error:'Unknown content type.'});const q=await pool.query('SELECT item_key,data,sort_order FROM content_items WHERE content_type=$1 ORDER BY sort_order,id',[type]);res.json(q.rows.map(r=>({...r.data,_key:r.item_key,_sort:r.sort_order}))) });
app.post('/api/admin/content/:type',requireAdmin,async(req,res)=>{const types={reviews:'review',operations:'operation',consultation:'consultation'};const type=types[req.params.type];if(!type)return res.status(404).json({error:'Unknown content type.'});try{const data=req.body||{};const key=String(data.id||`${type}-${Date.now()}`).slice(0,100);delete data._key;delete data._sort;data.id=key;const q=await pool.query('INSERT INTO content_items(content_type,item_key,data,sort_order) VALUES($1,$2,$3,COALESCE((SELECT MAX(sort_order)+1 FROM content_items WHERE content_type=$1),0)) RETURNING item_key',[type,key,data]);res.status(201).json({ok:true,id:q.rows[0].item_key})}catch(e){if(e.code==='23505')return res.status(409).json({error:'That item ID already exists.'});console.error(e);res.status(500).json({error:'Could not save content.'})}});
app.put('/api/admin/content/:type/:key',requireAdmin,async(req,res)=>{const types={reviews:'review',operations:'operation',consultation:'consultation'};const type=types[req.params.type];if(!type)return res.status(404).json({error:'Unknown content type.'});const data=req.body||{};delete data._key;delete data._sort;data.id=req.params.key;const q=await pool.query('UPDATE content_items SET data=$1,updated_at=NOW() WHERE content_type=$2 AND item_key=$3',[data,type,req.params.key]);res.json({ok:q.rowCount===1})});
app.delete('/api/admin/content/:type/:key',requireAdmin,async(req,res)=>{const types={reviews:'review',operations:'operation',consultation:'consultation'};const type=types[req.params.type];if(!type)return res.status(404).json({error:'Unknown content type.'});await pool.query('DELETE FROM content_items WHERE content_type=$1 AND item_key=$2',[type,req.params.key]);res.json({ok:true})});
app.get('/api/admin/links',requireAdmin,async(req,res)=>{const q=await pool.query('SELECT link_key,label,url,updated_at FROM site_links ORDER BY label');res.json(q.rows)});
app.put('/api/admin/links/:key',requireAdmin,async(req,res)=>{const key=String(req.params.key).trim().slice(0,120),label=String(req.body.label||key).slice(0,160),url=safeUrl(String(req.body.url||''));if(!/^[a-zA-Z0-9_.:-]+$/.test(key)||!url)return res.status(400).json({error:'Use a valid key and absolute http(s), mailto or tel URL.'});await pool.query(`INSERT INTO site_links(link_key,label,url) VALUES($1,$2,$3) ON CONFLICT(link_key) DO UPDATE SET label=EXCLUDED.label,url=EXCLUDED.url,updated_at=NOW()`,[key,label,url]);res.json({ok:true})});
app.delete('/api/admin/links/:key',requireAdmin,async(req,res)=>{await pool.query('DELETE FROM site_links WHERE link_key=$1',[req.params.key]);res.json({ok:true})});
app.patch('/api/admin/leads/:id',requireAdmin,async(req,res)=>{const status=['new','contacted','qualified','closed','spam'].includes(req.body.status)?req.body.status:null;if(!status)return res.status(400).json({error:'Invalid status.'});await pool.query('UPDATE contact_submissions SET status=$1 WHERE id=$2',[status,req.params.id]);res.json({ok:true})});
app.patch('/api/admin/leads/:id/archive',requireAdmin,async(req,res)=>{const archived=req.body.archived===true;if(typeof req.body.archived!=='boolean')return res.status(400).json({error:'Archived must be true or false.'});const q=await pool.query('UPDATE contact_submissions SET archived_at=CASE WHEN $1 THEN COALESCE(archived_at,NOW()) ELSE NULL END WHERE id=$2',[archived,req.params.id]);if(!q.rowCount)return res.status(404).json({error:'Contact submission not found.'});res.json({ok:true,archived})});
app.delete('/api/admin/leads/:id',requireAdmin,async(req,res)=>{const q=await pool.query('DELETE FROM contact_submissions WHERE id=$1',[req.params.id]);if(!q.rowCount)return res.status(404).json({error:'Contact submission not found.'});res.json({ok:true})});
app.patch('/api/admin/admins/:id/pages',requireOwner,async(req,res)=>{
 try{
  const id=req.params.id,pages=req.body?.pages;
  if(!/^\d+$/.test(id)||!adminAccess.validPages(pages))return res.status(400).json({error:'Invalid page permissions.'});
  if(String(req.session.admin.id)===id)return res.status(403).json({error:'Owner access cannot be changed.'});
  const q=await pool.query("UPDATE admins SET page_access=$1::jsonb WHERE id=$2 AND role<>'owner' AND status='approved' RETURNING id,page_access",[JSON.stringify(pages),id]);
  if(!q.rowCount)return res.status(404).json({error:'Approved administrator not found.'});
  res.json({ok:true,pages:q.rows[0].page_access});
 }catch(e){console.error(e);res.status(500).json({error:'Could not save page permissions.'})}
});
app.patch('/api/admin/admins/:id/approval',requireOwner,async(req,res)=>{const status=['approved','rejected'].includes(req.body.status)?req.body.status:null;if(!status)return res.status(400).json({error:'Invalid approval status.'});if(String(req.session.admin.id)===String(req.params.id))return res.status(400).json({error:'You cannot change your own approval.'});await pool.query('UPDATE admins SET status=$1,approved_by=$2,approved_at=CASE WHEN $1=\'approved\' THEN NOW() ELSE NULL END WHERE id=$3 AND role<>\'owner\'',[status,req.session.admin.id,req.params.id]);res.json({ok:true})});

// The /crm public-only proxy was superseded by the full /CRM reverse proxy above.

app.get('/favicon.ico',async(req,res)=>res.set('Cache-Control','no-cache').redirect(302,await getWebsiteFavicon()));
app.get('/favicon.png',async(req,res)=>res.set('Cache-Control','no-cache').redirect(302,await getWebsiteFavicon()));
app.use('/assets',express.static(PUBLIC,{maxAge:'1d',setHeaders:(res,filePath)=>{if(/[\\/]products[\\/].*\.webp$/i.test(filePath))res.setHeader('Cache-Control','no-cache, must-revalidate');if(['seo-manager.js','pseo-ui.js','pseo-admin.css','pseo-public.css','visual-site-editor.js','analytics.js','integration.js','bpo-quote.js'].some(name=>filePath.endsWith(name)))res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate')}}));
app.get(['/admin','/admin/'],(req,res)=>{res.set('Cache-Control','no-store, max-age=0, must-revalidate');res.sendFile(path.join(PUBLIC,'admin.html'))});
// Match the exact alias; Express string routes also match a trailing slash.
app.get(/^\/en$/,(req,res)=>res.redirect(301,'/en/'+req.originalUrl.slice(req.path.length)));
app.get(['/','/en/','/ar','/ar/','/en/:page','/ar/:page'],async(req,res,next)=>{const route=pageFromPath(req.path);if(!route)return next();let html=fs.readFileSync(path.join(ROOT,'public-site.html'),'utf8');if(req.query.eg_editor==='1'&&req.session.admin){html=html.replace('<script src="/assets/analytics.js" defer></script>','').replace('</head>', '<script>window.__EGP_VISUAL_PREVIEW=true;(()=>{const original=window.fetch.bind(window);window.fetch=(input,options)=>{const method=String(options?.method||input?.method||"GET").toUpperCase();return ["GET","HEAD"].includes(method)?original(input,options):Promise.reject(new Error("Submissions are disabled in the editor preview"))};document.addEventListener("submit",e=>{e.preventDefault();e.stopImmediatePropagation()},true);window.open=()=>null;})();</script></head>');res.set('X-Robots-Tag','noindex, nofollow')}res.set('Cache-Control','no-store, no-cache, must-revalidate, proxy-revalidate').set('Pragma','no-cache').set('Expires','0');res.type('html').send(await addHead(html,route.lang,route.page))});
app.get('*',(req,res)=>{if(req.path.includes('.'))return res.status(404).send('Not found');res.redirect(302,'/en/')});

app.use(securityBaseline.safeError);
app.listen(PORT,()=>{console.log(`Experts Group Plus platform listening on ${PORT}`);websiteCrmInquiries.start(pool);pseo.start();require('./social-admin').probe()});



