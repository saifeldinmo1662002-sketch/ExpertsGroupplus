'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const a=require('../admin-access');
const owner={role:'owner',page_access:[]},legacy={role:'admin',page_access:null},restricted={role:'admin',page_access:['reviews','analytics']},none={role:'admin',page_access:[]};
assert.equal(a.pagesFor(owner).length,a.PAGES.length);
assert.equal(a.pagesFor(legacy).length,a.PAGES.length-3);assert(!a.pagesFor(legacy).includes('peopleOwner'));assert(!a.pagesFor(legacy).includes('deskOwner'));assert(!a.pagesFor(legacy).includes('socialOwner'));assert(a.pagesFor(owner).includes('socialOwner'));assert(a.validPages(['socialOwner']));assert(a.allowed({role:'admin',page_access:['socialOwner']},'GET','/api/admin/products/social/workspaces'));assert(!a.allowed({role:'admin',page_access:['socialOwner']},'GET','/api/admin/products/desk/workspaces'));assert(!a.allowed(legacy,'GET','/api/admin/products/social/workspaces'));assert(!a.allowed(none,'POST','/api/admin/products/social/workspaces'));assert(a.allowed(owner,'GET','/api/admin/products/social/workspaces'));assert(a.allowed({role:'admin',page_access:['deskOwner']},'GET','/api/admin/products/desk/workspaces'));assert(!a.allowed(legacy,'DELETE','/api/admin/products/desk/workspaces/fixture'));
assert.deepEqual(a.pagesFor(none),[]);
assert(a.validPages([]));assert(!a.validPages(['masterAdmin']));assert(!a.validPages(['reviews','reviews']));
for(const method of ['GET','POST','PUT','PATCH','DELETE']){
 assert(a.allowed(restricted,method,'/api/admin/content/reviews'));
 assert(!a.allowed(restricted,method,'/api/admin/content/operations'));
 assert(!a.allowed(restricted,method,'/api/admin/admins/12/pages'));
 assert(!a.allowed(restricted,method,'/api/admin/leads/12'));
 assert(!a.allowed(restricted,method,'/api/admin/seo/favicon'));
}
assert(a.allowed(restricted,'GET','/api/admin/analytics'));
assert(a.allowed(restricted,'GET','/api/admin/profile-download-requests'));
assert(!a.allowed(restricted,'GET','/api/admin/profile-downloads'));
assert(!a.allowed(none,'GET','/api/admin/dashboard'));
assert(a.allowed(none,'GET','/api/admin/navigation'));
assert(!a.allowed(none,'PUT','/api/admin/navigation'));
assert(a.allowed({role:'admin',page_access:['seo']},'GET','/api/admin/seo'));
assert(!a.allowed({role:'admin',page_access:['seo']},'PUT','/api/admin/seo/favicon/'));
assert(a.allowed({role:'admin',page_access:['leads']},'GET','/api/admin/dashboard'));
const reviewsOnly={role:'admin',page_access:['reviews']};assert(a.allowed(reviewsOnly,'POST','/api/admin/content/reviews'));assert(a.allowed(reviewsOnly,'PUT','/api/admin/content/reviews/example'));assert(a.allowed(reviewsOnly,'DELETE','/api/admin/content/reviews/example'));assert(!a.allowed(reviewsOnly,'POST','/api/admin/content/operations'));assert(!a.allowed(none,'POST','/api/admin/content/reviews'));
const operationsOnly={role:'admin',page_access:['operations']};assert(a.allowed(operationsOnly,'PUT','/api/admin/content/operations/example'));assert(!a.allowed(operationsOnly,'PUT','/api/admin/content/consultation/example'));assert(!a.allowed(operationsOnly,'PUT','/api/admin/links/example'));assert(!a.allowed(operationsOnly,'PUT','/api/admin/profile-downloads/home_en'));
const html=fs.readFileSync('public/admin.html','utf8'),server=fs.readFileSync('server.js','utf8');
for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
new vm.Script(server);new vm.Script(fs.readFileSync('public/seo-manager.js','utf8'));
assert(html.includes('id="masterAdminSection"'));assert(html.includes('name="pages"'));
assert(server.includes("app.patch('/api/admin/admins/:id/pages',requireOwner"));
assert(server.includes("status='approved' RETURNING id,page_access"));
assert(!a.allowed(legacy,'GET','/api/admin/products/sign/accounts'));
assert(!a.allowed(legacy,'PATCH','/api/admin/products/sign/accounts/example'));
assert(a.allowed(owner,'GET','/api/admin/products/sign/accounts'));
new vm.Script(fs.readFileSync('public/product-admin.js','utf8'));
assert(html.includes("if(['crmOwner','signOwner'].includes(tab))return me?.role==='owner'"));
assert(server.includes("require('./product-admin').register(app,{requireAdmin,requireOwner})"));
const navMarkup=html.slice(html.indexOf('<nav class="admin-nav"'),html.indexOf('</nav>',html.indexOf('<nav class="admin-nav"')));
const keys=[...navMarkup.matchAll(/data-tab="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(keys,['seo','leads','analytics','websiteEdit','crmOwner','signOwner','peopleOwner','deskOwner','socialOwner','masterAdmin']);
assert(html.includes('id="masterArrangeSection"'));assert(html.includes('window.mountAdminPageOrder(mount)'));assert(html.includes("tab==='arrange')return 'masterAdmin'"));
const navCode=server.slice(server.indexOf('const ADMIN_NAVIGATION_KEYS='),server.indexOf("app.get('/api/admin/navigation'"));
const normalize=order=>JSON.parse(vm.runInNewContext(navCode+';JSON.stringify(normalizeAdminNavigation(order))',{order}));
assert.deepEqual(normalize([]),keys);
assert.deepEqual(normalize(['arrange','analytics','reviews','operations','leads','overview','favicon','seo','masterAdmin']),['analytics','websiteEdit','leads','seo','masterAdmin','crmOwner','signOwner','peopleOwner','deskOwner','socialOwner']);
assert.deepEqual(normalize(['masterAdmin','websiteEdit','seo','favicon','leads','analytics','overview']),['masterAdmin','websiteEdit','seo','leads','analytics','crmOwner','signOwner','peopleOwner','deskOwner','socialOwner']);
assert(a.allowed({role:'admin',page_access:['arrange']},'PUT','/api/admin/navigation'));
assert(!a.allowed({role:'admin',page_access:['reviews']},'PUT','/api/admin/navigation'));
const seoSource=fs.readFileSync('public/seo-manager.js','utf8');
assert(seoSource.includes('window.mountAdminPageOrder=async function(root)'));assert(!seoSource.includes('!arrangeButton'));
assert(a.allowed({role:'admin',page_access:['analytics']},'GET','/api/admin/analytics/search-console'));assert(!a.allowed({role:'admin',page_access:['seo']},'GET','/api/admin/analytics/search-console'));
assert(!/data-tab="favicon"/.test(navMarkup));
assert(html.includes("if(tab==='favicon')return 'seo'"));
assert(a.allowed({role:'admin',page_access:['favicon']},'PUT','/api/admin/seo/favicon'));assert(!a.allowed({role:'admin',page_access:['favicon']},'PUT','/api/admin/seo/home/en'));
assert(seoSource.includes("if(!window.canEditSeoMetadata?.()){renderFaviconOnly();return;}"));
const pdfOnly={role:'admin',page_access:['profileRequests']},analyticsOnly={role:'admin',page_access:['analytics']},leadsOnly={role:'admin',page_access:['leads']};
assert(a.allowed(pdfOnly,'GET','/api/admin/client-interaction/profile-downloads'));assert(!a.allowed(pdfOnly,'GET','/api/admin/dashboard'));assert(!a.allowed(pdfOnly,'GET','/api/admin/analytics'));assert(!a.allowed(leadsOnly,'GET','/api/admin/client-interaction/profile-downloads'));assert(!a.allowed(analyticsOnly,'GET','/api/admin/client-interaction/profile-downloads'));assert(a.allowed(analyticsOnly,'GET','/api/admin/profile-download-requests'));assert(!a.allowed(pdfOnly,'DELETE','/api/admin/client-interaction/profile-downloads'));
assert(html.includes('>Client Interaction</button>'));assert(html.includes("clientInteractionSection('inquiries'"));assert(html.includes("clientInteractionSection('downloads'"));assert(html.includes('client-download-search'));assert(server.includes('includeContacts?pool.query("SELECT id,profile_key'));
const dashboardCode=html.slice(html.indexOf('function analyticsNumber('),html.indexOf('async function analytics(){'));
const metrics=vm.runInNewContext(dashboardCode+";JSON.stringify(analyticsPageMetrics([{page_path:'/en/',views:2,engaged_ms:4000},{page_path:'/en/about',views:8,engaged_ms:8000}],{page_views:10,engaged_ms:12000},'all',7))");
assert.equal(JSON.parse(metrics).averageMs,1200);assert.equal(JSON.parse(metrics).averagePerPage,5);
const specific=vm.runInNewContext(dashboardCode+";JSON.stringify(analyticsPageMetrics([{page_path:'/en/about',views:8,engaged_ms:8000}],{},'/en/about',7))");
assert.equal(JSON.parse(specific).averageMs,1000);assert.equal(JSON.parse(specific).views,8);
const series=vm.runInNewContext(dashboardCode+";JSON.stringify(analyticsDaySeries([{day:'2026-12-04',page_views:4}],7,'2026-12-05'))");
assert.equal(JSON.parse(series).length,8);assert.equal(JSON.parse(series).at(-2).page_views,4);assert.equal(JSON.parse(series).at(-1).page_views,0);
const dashboard=html.slice(html.indexOf('async function analytics(){'),html.indexOf('let clientInteractionVersion'));
assert(!dashboard.includes("analyticsReport('profiles'"));assert(!dashboard.includes("analyticsReport('devices'"));assert(!dashboard.includes("analyticsReport('buttons'"));assert(dashboard.includes('dash-button-popover'));assert(dashboard.includes('dash-page-select'));assert(dashboard.includes('const pageChoices='));assert(dashboard.includes('No recorded page views'));assert(dashboard.includes("analyticsReport('google-search'"));assert(dashboard.includes("analyticsReport('sources'"));assert(dashboard.includes("analyticsReport('activity'"));
assert(server.includes("ORDER BY views DESC,page_path"));assert(server.includes("created_at AT TIME ZONE 'Africa/Cairo'"));
assert(!a.PAGES.includes('overview'));assert(!a.validPages(['overview']));assert(!a.allowed({role:'admin',page_access:['overview']},'GET','/api/admin/dashboard'));assert.deepEqual(a.pagesFor({role:'admin',page_access:['overview','leads']}),['leads']);assert(!html.includes('async function overview()'));assert(html.includes("if(tab==='overview')return firstAdminPage()"));assert(html.includes("return canAccessAdminPage('analytics')?'analytics'"));
assert(dashboard.includes('dash-contact-popover'));assert(dashboard.includes("bindKpiPopover('contact')"));assert(dashboard.includes('esc(x.email'));assert(dashboard.includes('contactData.total'));assert(server.includes("client.query(contactRowsSql,[days,canViewContacts])"));assert(server.includes("admin.role==='owner'||(admin.pages||[]).includes('leads')"));assert(server.includes('contactBreakdown:canViewContacts?'));assert(server.includes('FROM contact_submissions WHERE created_at>=NOW()'));assert(server.includes("COUNT(DISTINCT session_id) FILTER(WHERE event_name='contact_submit' AND session_id IN (SELECT session_id FROM viewed_sessions))"));
assert(server.includes('conversions:contactData.total'));assert(server.includes('total:contactData.total,rows:contactData.rows'));assert(server.includes('CASE WHEN $2::boolean THEN'));assert(server.includes('counts_by_day'));assert(dashboard.includes('Session conversion rate'));assert(!dashboard.includes('saved inquiries may differ'));
assert(server.includes('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'));
assert(server.includes("COUNT(DISTINCT visitor_id) FILTER(WHERE event_name='page_view')"));
assert(server.includes("COUNT(DISTINCT e.visitor_id)::int AS visitors FROM analytics_events e"));
assert(!server.split('\n').find(line=>line.includes('const buttonsSql=')).includes('LIMIT'));
assert(dashboard.includes("m.conversion_rate==null?'—'"));
assert(dashboard.includes('tracked_session_conversions'));
assert(fs.readFileSync('public/integration.js','utf8').includes("if(data.id&&window.EGPAnalytics)"));
assert(fs.readFileSync('public/bpo-quote.js','utf8').includes("if(result.id&&window.EGPAnalytics)"));
assert(fs.readFileSync('public/analytics.js','utf8').includes('if(!event.isTrusted)return;'));
async function verifyAnalyticsSnapshot(){
 const route=server.slice(server.indexOf("app.get('/api/admin/analytics',"),server.indexOf("});app.post('/api/admin/leads/:id/notify'")+3);
 let handler;
 const app={get:(_path,_middleware,fn)=>{handler=fn}};
 let visits=100,converted=1,fail=false,allow=true,commands=[],released=false;
 const client={release(){released=true},async query(sql,args){
  commands.push(sql);
  if(sql.startsWith('BEGIN')||sql==='COMMIT'||sql==='ROLLBACK')return {rows:[]};
  if(fail)throw Error('simulated database failure');
  if(sql.includes('WITH period_events'))return {rows:[{visitors:Math.min(visits,70),visits,page_views:visits,button_presses:35,tracked_session_conversions:converted,engaged_ms:12000,average_visit_ms:120,end_day:'2026-12-07'}]};
  if(sql.includes('WITH selected AS')){assert.equal(args[1],allow);return {rows:[{total:3,daily:[{day:'2026-12-06',conversions:3}],rows:allow?[{name:'One'},{name:'Two'},{name:'Three'}]:[]}]};}
  if(sql.includes('AS presses'))return {rows:Array.from({length:35},(_,j)=>({button:'Button '+j,presses:1}))};
  if(sql.includes('DATE_TRUNC'))return {rows:[{day:'2026-12-07',visitors:Math.min(visits,70),page_views:visits}]};
  return {rows:[]};
 }};
 vm.runInNewContext(route,{app,requireAdmin:()=>{},pool:{connect:async()=>client},analyticsText:x=>x,console:{error:()=>{}}});
 async function call(){commands=[];released=false;let body,status=200;const res={json:x=>{body=x},status:n=>{status=n;return res}};await handler({query:{days:28},session:{admin:{role:'admin',pages:allow?['analytics','leads']:['analytics']}}},res);assert(released);return {body,status};}
 let r=await call();assert.equal(r.status,200);assert.equal(r.body.summary.conversions,3);assert.equal(r.body.contactBreakdown.rows.length,3);assert.equal(r.body.summary.conversion_rate,1);assert.equal(r.body.daily.reduce((sum,x)=>sum+x.conversions,0),3);assert.equal(r.body.buttons.reduce((sum,x)=>sum+x.presses,0),r.body.summary.button_presses);assert.equal(commands[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');assert.equal(commands.at(-1),'COMMIT');
 visits=0;converted=0;allow=false;r=await call();assert.equal(r.body.summary.conversion_rate,null);assert.equal(r.body.contactBreakdown,null);assert.equal(r.body.summary.conversions,3);
 fail=true;r=await call();assert.equal(r.status,500);assert.equal(commands.at(-1),'ROLLBACK');
}
verifyAnalyticsSnapshot().then(()=>console.log('ADMIN_PAGE_PERMISSIONS_AND_ANALYTICS_SNAPSHOT_PASSED')).catch(error=>{console.error(error);process.exitCode=1});

{const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');const script=fs.readFileSync('public/product-admin.js','utf8');new vm.Script(script);assert(script.includes('Accounts &amp; users'));assert(script.includes('Download account export'));assert(script.includes('Record payment'));const registered=[];const app={get:(...args)=>registered.push(args),post:(...args)=>registered.push(args),patch:(...args)=>registered.push(args),delete:(...args)=>registered.push(args),all:(...args)=>registered.push(args)};const requireAdmin=()=>{},requireOwner=()=>{};require('../product-admin').register(app,{requireAdmin,requireOwner});assert.equal(registered.length,9);for(const route of registered){assert.equal(route[1],requireAdmin);assert.equal(route[2],requireOwner);}console.log('eSign owner console controls and website owner authorization checks passed.');}

{const assert=require('node:assert/strict'),fs=require('node:fs');const {crmAllowed}=require('../product-admin');assert(crmAllowed('platform/companies','GET'));assert(crmAllowed('me','GET'));assert(!crmAllowed('me','POST'));assert(!crmAllowed('data','GET'));assert(!crmAllowed('platform/../data','GET'));const ui=fs.readFileSync('public/product-admin.js','utf8'),css=fs.readFileSync('public/product-admin.css','utf8');assert(ui.includes('mountNativeCrmOwner'));assert(!ui.includes('<iframe'));const native=fs.readFileSync('public/crm-owner-native.js','utf8');new (require('node:vm').Script)(native);assert(native.includes('data-crm-owner-page'));assert(!native.includes('ownerDeletePassword'));assert(native.includes('confirmation:p.confirmation'));assert(!native.includes('class="owner-topbar"'));assert(!ui.includes('Use your existing verified CRM platform-owner credentials'));assert(css.includes('repeat(6,minmax(0,1fr))'));assert(ui.includes('sign-table-labels'));console.log('Single-session CRM owner proxy and compact eSign console checks passed.');}

{const fs=require('node:fs'),assert=require('node:assert/strict');const ui=fs.readFileSync('public/product-admin.js','utf8');assert(ui.includes('signPricingForm'));assert(ui.includes("path+'/pricing'"));assert(ui.includes('sign-manage-dialog'));assert(ui.includes('dialog.showModal()'));assert(ui.includes('sign-compact-row'));assert(!ui.includes('<details class="sign-account">'));console.log('Editable eSign pricing and compact account preferences checks passed.');}

{const assert=require('node:assert/strict');const proxy=require('../social-proxy');assert.equal(proxy.target('/social'),'/social/');assert.equal(proxy.target('/social/app'),'/social/app');assert.equal(proxy.target('/social/health'),'/social/health');assert.equal(proxy.target('/social?ref=egp'),'/social/?ref=egp');assert.equal(proxy.target('/social/api/platform-owner/workspaces'),null);assert.equal(proxy.target('/social/../app'),null);assert.equal(proxy.target('/social/%2e%2e'),null);console.log('Social route normalization and public owner-route isolation checks passed.');}
