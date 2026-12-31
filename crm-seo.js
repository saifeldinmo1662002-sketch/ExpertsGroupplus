'use strict';
const DEFAULTS=Object.freeze({"title":"CRM Software for Sales Teams | Experts Group Plus","description":"Manage sales pipelines, customer relationships, email campaigns and automated follow-ups in one branded CRM. Start your free 14-day trial.","keyword":"CRM software","keywords":"sales CRM, sales pipeline management, CRM for small businesses, workflow automation, email marketing CRM, customer relationship management, mobile CRM, CRM Egypt"});
const CANONICAL='https://www.expertsgp.com/CRM';
const PRODUCT_SEO=Object.freeze({social:{"label":"Social landing page","route":"/social","asset":"Social","name":"Experts GP Social","title":"Social Media Scheduling & Management | Experts GP Social","description":"Plan campaigns, organize media, review content and schedule social posts from a single workspace.","keyword":"social media scheduling","keywords":"social media management, social media scheduler, content calendar, team publishing"},crm:{...DEFAULTS,label:'CRM landing page',route:'/CRM',asset:'CRM',name:'Experts Group Plus CRM'},...{"esign":{"label":"eSign landing page","route":"/e-sign","asset":"e-sign","name":"Experts GP eSign","title":"Electronic Signature Software | Experts GP eSign","description":"Prepare, send and track agreements with electronic signatures, reusable templates, recipient workflows and document audit trails in one workspace.","keyword":"electronic signature software","keywords":"e-signature, digital document signing, electronic signatures, contract management, signing workflows, document templates"},"desk":{"label":"Desk landing page","route":"/desk","asset":"Desk","name":"Experts GP Desk","title":"Help Desk & Ticketing Software | Experts GP Desk","description":"Manage support tickets, customer conversations, customizable stages, internal notes and team workloads with Experts GP Desk help desk software.","keyword":"help desk","keywords":"help desk software, ticketing system, customer support software, support tickets, service desk, customer service management"},"people":{"label":"People landing page","route":"/people","asset":"People","name":"Experts GP People","title":"HR Software & Employee Management | Experts GP People","description":"Manage employees, shifts, attendance, leave, payroll and employee self-service in one organized HR workspace with Experts GP People.","keyword":"HR software","keywords":"HR management software, employee management, attendance tracking, workforce scheduling, leave management, payroll, employee self-service"}}});
const productIcon=key=>'https://www.expertsgp.com/assets/products/'+PRODUCT_SEO[key].asset+'_Favicon_Light_Transparent.webp';
const productImage=key=>'https://www.expertsgp.com/assets/products/'+PRODUCT_SEO[key].asset+'_Logo_Light.webp';
const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const safeHttps=value=>{try{const url=new URL(value);return url.protocol==='https:'?url.href:''}catch{return ''}};
function applyProductSeo(key,html,settings={},favicon=''){
 const defaults=PRODUCT_SEO[key];if(!defaults)throw Error('Unknown product SEO key');
 const title=settings.seo_title||defaults.title,description=settings.meta_description||defaults.description;
 const canonical=safeHttps(settings.canonical_url)||'https://www.expertsgp.com'+defaults.route,robots=settings.robots_directive||'index,follow,max-image-preview:large';
 const icon=safeHttps(favicon)||productIcon(key),image=safeHttps(settings.social_image)||productImage(key);
 const metaKeys=new Set(['description','robots','og:title','og:description','og:url','og:type','og:site_name','og:locale','og:image','twitter:card','twitter:title','twitter:description','twitter:image']);
 return html.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i,head=>{
  head=head.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi,'').replace(/<meta\b[^>]*>/gi,tag=>{const m=tag.match(/\b(?:name|property)\s*=\s*(['"])(.*?)\1/i);return m&&metaKeys.has(m[2].toLowerCase())?'':tag}).replace(/<link\b[^>]*>/gi,tag=>{const m=tag.match(/\brel\s*=\s*(['"])(.*?)\1/i);return m&&['canonical','icon','shortcut icon'].includes(m[2].toLowerCase())?'':tag});
  const meta=(attr,name,value)=>'<meta '+attr+'="'+name+'" content="'+esc(value)+'">';
  const additions=['<title>'+esc(title)+'</title>',meta('name','description',description),meta('name','robots',robots),'<link rel="canonical" href="'+esc(canonical)+'">','<link rel="icon" href="'+esc(icon)+'">',meta('property','og:type','website'),meta('property','og:site_name','Experts Group Plus'),meta('property','og:locale','en_US'),meta('property','og:title',title),meta('property','og:description',description),meta('property','og:url',canonical),meta('name','twitter:card',image?'summary_large_image':'summary'),meta('name','twitter:title',title),meta('name','twitter:description',description)];
  if(image)additions.push(meta('property','og:image',image),meta('name','twitter:image',image));
  const graph={'@context':'https://schema.org','@type':'SoftwareApplication','name':defaults.name,'url':canonical,'description':description,'applicationCategory':'BusinessApplication','operatingSystem':'Web','provider':{'@type':'Organization','name':'Experts Group Plus','url':'https://www.expertsgp.com'}};
  additions.push('<script type="application/ld+json">'+JSON.stringify(graph).replace(/</g,'\\u003c')+'</script>');
  return head.replace(/<\/head\s*>/i,'\n'+additions.join('\n')+'\n</head>');
 });
}
function applyCrmSeo(html,settings={},favicon=''){return applyProductSeo('crm',html,settings,favicon)}
// Only public GET landing HTML is rewritten. App/API traffic and non-HTML responses stay untouched.
function sendProductSeo(key,req,res,upstream,path){
 if(req.method!=='GET'||path.split('?')[0]!=='/'||upstream.statusCode!==200||!String(upstream.headers['content-type']||'').includes('text/html')||!req.egpProductSeo)return false;
 if(upstream.headers['content-encoding']&&upstream.headers['content-encoding']!=='identity')return false;
 const chunks=[];let size=0;const limit=4*1024*1024;
 upstream.on('data',chunk=>{size+=chunk.length;if(size>limit){upstream.destroy(Error('Landing page too large'));return}chunks.push(chunk)});
 upstream.on('error',()=>{if(!res.headersSent){for(const h of ['content-length','content-encoding','etag','last-modified'])res.removeHeader(h);res.status(502).send('Product landing temporarily unavailable.')}else res.end()});
 upstream.on('end',()=>{if(res.writableEnded)return;for(const h of ['content-length','content-encoding','etag','last-modified'])res.removeHeader(h);res.send(applyProductSeo(key,Buffer.concat(chunks).toString('utf8'),req.egpProductSeo))});
 return true;
}
module.exports={DEFAULTS,CANONICAL,PRODUCT_SEO,productIcon,productImage,applyCrmSeo,applyProductSeo,sendProductSeo};
