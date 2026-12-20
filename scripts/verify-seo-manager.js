'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ui=fs.readFileSync('public/seo-manager.js','utf8'),html=fs.readFileSync('public/admin.html','utf8'),server=fs.readFileSync('server.js','utf8'),client=fs.readFileSync('public/integration.js','utf8');
for(const source of [ui,server,client])new vm.Script(source);
assert(ui.includes('seo-top-grid'));assert(ui.includes('Google search preview'));assert(ui.includes('View on Google'));
assert(!ui.includes('/api/admin/seo/search-console'));assert(!ui.includes('name="social_title"'));assert(!ui.includes('name="social_description"'));
assert(ui.includes('name="robots_directive"'));assert(ui.includes('name="canonical_url"'));assert(ui.includes('name="seo_notes"'));
assert(server.includes('const socialTitle=title;const socialDescription=desc;'));assert(server.includes('title,description,image||null'));assert(server.includes('b.social_image??old.social_image'));
assert(html.includes('/api/admin/analytics/search-console'));assert(client.includes('/api/public/seo/'));assert(client.includes('if(key===currentSeoRoute)return'));
const {DEFAULTS,PRODUCT_SEO,productIcon,applyCrmSeo,applyProductSeo}=require('../crm-seo');
const proxy=fs.readFileSync('crm-proxy.js','utf8'),init=fs.readFileSync('init-db.js','utf8');
const fixture='<html lang="en"><head><title>Old</title><meta name="description" content="Old"><meta property="og:title" content="Old"><link rel="canonical" href="https://upstream.invalid/"><link rel="icon" href="/old.png"><script src="/CRM/landing.js"></script></head><body>Original CRM content</body></html>';
const result=applyCrmSeo(fixture,{seo_title:'New & better CRM',meta_description:'Updated description',robots_directive:'noindex,follow'},'https://www.expertsgp.com/favicon-upload');
assert.equal((result.match(/<title>/g)||[]).length,1);assert(result.includes('<title>New &amp; better CRM</title>'));assert(result.includes('content="Updated description"'));assert(result.includes('content="noindex,follow"'));assert(result.includes('href="https://www.expertsgp.com/CRM"'));assert(result.includes('href="https://www.expertsgp.com/favicon-upload"'));assert(result.includes('<script src="/CRM/landing.js"></script>'));assert(result.includes('<body>Original CRM content</body>'));assert(!result.includes('upstream.invalid'));assert(!result.includes('content="Old"'));assert(applyCrmSeo(fixture).includes(DEFAULTS.title));
assert(ui.includes('seoRecommendations.en.crm'));assert(ui.includes('location.origin+productRoutes[state.page]'));assert(server.includes("['crm','CRM landing page']"));assert(proxy.includes('applyCrmSeo(htmlOrScript, req.egpCrmSeo, req.egpCrmFavicon)'));assert(init.includes("VALUES('crm','en',$1,$2,$3,$4,$1,$2) ON CONFLICT(page_key,language) DO NOTHING"));
for(const key of ['crm','esign','desk','people','social']){
 const p=PRODUCT_SEO[key],out=applyProductSeo(key,fixture);
 assert(out.includes(p.title.replace(/&/g,'&amp;')));assert(out.includes(p.description));assert(out.includes(productIcon(key)));assert(out.includes('https://www.expertsgp.com'+p.route));assert.equal((out.match(/<title>/g)||[]).length,1);assert(fs.existsSync('public/products/'+p.asset+'_Favicon_Light.webp'));
 const custom=applyProductSeo(key,fixture,{seo_title:'Custom '+key,robots_directive:'noindex,follow'});assert(custom.includes('Custom '+key));assert(custom.includes('noindex,follow'));
}
assert(server.includes("loadProductSeo('desk')"));assert(server.includes("loadProductSeo('people')"));assert(server.includes("applyProductSeo('esign'"));
for(const key of ['desk','people'])assert(fs.readFileSync(key+'-proxy.js','utf8').includes("sendProductSeo('"+key+"'"));
// Run the actual SEO renderer and its change handlers against a minimal DOM harness.
const section=ui.slice(ui.indexOf('const seoRecommendations='),ui.indexOf("if(typeof originalGo==='function')"));
const harness=String.raw`
let nodes={},markup='';
const root={querySelector(selector){return nodes[selector]},querySelectorAll(){return []},set innerHTML(value){
 markup=value;nodes={};
 const node=(value='')=>({value,disabled:false,textContent:'',innerHTML:'',addEventListener(type,fn){this[type]=fn},closest(){return {insertAdjacentHTML(){}}},add(option){this.value=option.value},querySelector(){return {disabled:false}}});
 for(const id of ['seo-page','seo-language','seo-status','seo-tc','seo-dc','seo-preview-title','seo-preview-desc','seo-checks','seo-use-recommendation'])nodes['#'+id]=node();
 const decode=s=>s.replace(/&quot;/g,'"').replace(/&amp;/g,'&');
 const formFields={};for(const name of ['seo_title','meta_description','focus_keyword','additional_keywords','robots_directive','canonical_url','seo_notes']){
  const input=value.match(new RegExp('<input name="'+name+'"[^>]*value="([^"]*)"'));
  const area=value.match(new RegExp('<textarea name="'+name+'"[^>]*>([\\s\\S]*?)</textarea>'));
  formFields[name]=node(decode(input?.[1]||area?.[1]||''));
 }
 nodes['#seo-form']={querySelector(selector){const m=selector.match(/name="([^"]+)"/);return m?formFields[m[1]]:node()},addEventListener(type,fn){this[type]=fn}};
 }};
const document={querySelector:()=>root},window={canAccessAdminPage:()=>false,confirm:()=>true},location={origin:'https://www.expertsgp.com'};
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
const state={page:'home',language:'en',pages:[{key:'home',label:'Home'},{key:'about',label:'About'},{key:'crm',label:'CRM landing page'},{key:'esign',label:'eSign landing page'},{key:'desk',label:'Desk landing page'},{key:'people',label:'People landing page'},{key:'social',label:'Social landing page'}],settings:[{page_key:'crm',language:'en',seo_title:'Custom CRM saved title',meta_description:'Custom CRM saved description'}]};
`;
const run=vm.runInNewContext(harness+section+String.raw`
render();
nodes['#seo-page'].value='crm';nodes['#seo-page'].change();
if(state.page!=='crm'||state.language!=='en'||!nodes['#seo-language'].disabled||!markup.includes('https://www.expertsgp.com/CRM')||nodes['#seo-preview-title'].textContent!=='Custom CRM saved title'||nodes['#seo-preview-desc'].textContent!=='Custom CRM saved description')throw Error('CRM selection did not refresh every SEO section');
nodes['#seo-use-recommendation'].onclick();
if(nodes['#seo-preview-title'].textContent!==seoRecommendations.en.crm[0]||nodes['#seo-preview-desc'].textContent!==seoRecommendations.en.crm[1])throw Error('Wrong CRM recommendation');
nodes['#seo-page'].value='about';nodes['#seo-page'].change();
if(state.page!=='about'||nodes['#seo-language'].disabled||!markup.includes('/en/about'))throw Error('Switch back to website failed');
nodes['#seo-language'].value='ar';nodes['#seo-language'].change();
if(state.language!=='ar'||!markup.includes('/ar/about'))throw Error('Arabic selection failed');
nodes['#seo-page'].value='crm';nodes['#seo-page'].change();
if(state.language!=='en'||!nodes['#seo-language'].disabled||nodes['#seo-preview-title'].textContent!=='Custom CRM saved title')throw Error('Switch from Arabic to CRM failed');
for(const key of ['esign','desk','people','social']){
 nodes['#seo-page'].value=key;nodes['#seo-page'].change();
 if(state.page!==key||state.language!=='en'||!nodes['#seo-language'].disabled||!markup.includes('https://www.expertsgp.com'+productRoutes[key])||!markup.includes(productAssets[key]+'_Favicon_Light.webp')||nodes['#seo-preview-title'].textContent!==seoRecommendations.en[key][0])throw Error('Incorrect product SEO selection: '+key);
}
true;
`);assert.equal(run,true);
console.log('SEO_MANAGER_LAYOUT_AND_METADATA_CHECKS_PASSED');
