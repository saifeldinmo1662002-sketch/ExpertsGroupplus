'use strict';
const DEFAULTS=Object.freeze({"title":"CRM Software for Sales Teams | Experts Group Plus","description":"Manage sales pipelines, customer relationships, email campaigns and automated follow-ups in one branded CRM. Start your free 14-day trial.","keyword":"CRM software","keywords":"sales CRM, sales pipeline management, CRM for small businesses, workflow automation, email marketing CRM, customer relationship management, mobile CRM, CRM Egypt"});
const CANONICAL='https://www.expertsgp.com/CRM';
const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const safeHttps=value=>{try{const url=new URL(value);return url.protocol==='https:'?url.href:''}catch{return ''}};
function applyCrmSeo(html,settings={},favicon=''){
 const title=settings.seo_title||DEFAULTS.title,description=settings.meta_description||DEFAULTS.description;
 const canonical=safeHttps(settings.canonical_url)||CANONICAL,robots=settings.robots_directive||'index,follow,max-image-preview:large';
 const icon=safeHttps(favicon)||'https://www.expertsgp.com/assets/egp-favicon.png',image=safeHttps(settings.social_image)||'https://www.expertsgp.com/assets/products/CRM_Logo_Light.webp';
 const metaKeys=new Set(['description','robots','og:title','og:description','og:url','og:type','og:site_name','og:locale','og:image','twitter:card','twitter:title','twitter:description','twitter:image']);
 return html.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i,head=>{
  head=head.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi,'').replace(/<meta\b[^>]*>/gi,tag=>{const m=tag.match(/\b(?:name|property)\s*=\s*(['"])(.*?)\1/i);return m&&metaKeys.has(m[2].toLowerCase())?'':tag}).replace(/<link\b[^>]*>/gi,tag=>{const m=tag.match(/\brel\s*=\s*(['"])(.*?)\1/i);return m&&['canonical','icon','shortcut icon'].includes(m[2].toLowerCase())?'':tag});
  const meta=(attr,name,value)=>'<meta '+attr+'="'+name+'" content="'+esc(value)+'">';
  const additions=['<title>'+esc(title)+'</title>',meta('name','description',description),meta('name','robots',robots),'<link rel="canonical" href="'+esc(canonical)+'">','<link rel="icon" href="'+esc(icon)+'">',meta('property','og:type','website'),meta('property','og:site_name','Experts Group Plus'),meta('property','og:locale','en_US'),meta('property','og:title',title),meta('property','og:description',description),meta('property','og:url',canonical),meta('name','twitter:card',image?'summary_large_image':'summary'),meta('name','twitter:title',title),meta('name','twitter:description',description)];
  if(image)additions.push(meta('property','og:image',image),meta('name','twitter:image',image));
  const graph={'@context':'https://schema.org','@type':'SoftwareApplication','name':'Experts Group Plus CRM','url':canonical,'description':description,'applicationCategory':'BusinessApplication','operatingSystem':'Web','provider':{'@type':'Organization','name':'Experts Group Plus','url':'https://www.expertsgp.com'}};
  additions.push('<script type="application/ld+json">'+JSON.stringify(graph).replace(/</g,'\\u003c')+'</script>');
  return head.replace(/<\/head\s*>/i,'\n'+additions.join('\n')+'\n</head>');
 });
}
module.exports={DEFAULTS,CANONICAL,applyCrmSeo};
