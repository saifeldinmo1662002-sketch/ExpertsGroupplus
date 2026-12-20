(()=> {
const nav=document.querySelector('.admin-nav'); if(!nav)return;
const seoButton=nav.querySelector('[data-tab="seo"]');
if(!seoButton)return;
const defaultOrder=[...nav.querySelectorAll('button[data-tab]')].map(b=>b.dataset.tab);
const originalGo=window.go;
let savedOrder=null;
let orderLoaded=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={pages:[],settings:[],page:'home',language:'en',faviconUrl:'/assets/egp-favicon.png'},seoVersion=0;
async function request(url,options={}){const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json'},...options});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Request failed');return j}

function markTab(tab){window.setAdminActiveTab?.(tab);nav.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));}
function applyOrder(order){
 const elements=new Map([...nav.querySelectorAll('[data-tab]')].map(b=>[b.dataset.tab,b]));
 for(const key of order){const el=elements.get(key);if(el)nav.appendChild(el)}
}
async function loadOrder(){
 try{
  const result=await request('/api/admin/navigation');
  if(Array.isArray(result.order)&&result.order.length===defaultOrder.length&&new Set(result.order).size===defaultOrder.length&&result.order.every(key=>defaultOrder.includes(key))){
   savedOrder=result.order.slice();applyOrder(savedOrder);
  }else{savedOrder=defaultOrder.slice();applyOrder(savedOrder)}
  orderLoaded=true;return true;
 }catch(err){return false}
}
window.mountAdminPageOrder=async function(root){
 if(!root?.isConnected||!window.canAccessAdminPage?.('arrange'))return;
 root.innerHTML='<p class="note">Loading sidebar order…</p>';
 if(!await loadOrder()){
  if(!root.isConnected)return;
  root.innerHTML='<p class="note">Could not load the saved order.</p><button type="button" class="btn light small" data-order-retry>Retry</button>';
  root.querySelector('[data-order-retry]').onclick=()=>window.mountAdminPageOrder(root);return;
 }
 if(!root.isConnected||!window.canAccessAdminPage?.('arrange'))return;
 let order=savedOrder.slice(),busy=false,message='';
 const labels=new Map([...nav.querySelectorAll('[data-tab]')].map(el=>[el.dataset.tab,el.textContent.trim()]));
 const visibleKeys=()=>order.filter(key=>window.canAccessAdminPage(key));
 const dirty=()=>JSON.stringify(order)!==JSON.stringify(savedOrder);
 function draw(){
  if(!root.isConnected)return;
  root.innerHTML='<p class="note">Move the current sidebar pages up or down, then save. The order applies across the admin portal; website content and access permissions are unchanged.</p><div class="master-order-list" id="arrange-list"></div><div class="master-order-footer"><button class="btn primary" id="arrange-save" type="button">Save order</button><button class="btn light" id="arrange-reset" type="button">Discard changes</button><button class="btn light" id="arrange-default" type="button">Restore default</button></div><p class="note master-order-status" id="arrange-status" role="status"></p>';
  const list=root.querySelector('#arrange-list'),visible=visibleKeys();
  visible.forEach((key,i)=>{
   const row=document.createElement('div');row.className='master-order-row';
   const number=document.createElement('span');number.className='master-order-number';number.textContent=String(i+1).padStart(2,'0');
   const label=document.createElement('strong');label.textContent=labels.get(key)||key;
   const controls=document.createElement('div');controls.className='master-order-controls';
   for(const [delta,arrow,word] of [[-1,'↑','up'],[1,'↓','down']]){
    const button=document.createElement('button');button.type='button';button.className='btn light small';button.textContent=arrow;button.title='Move '+label.textContent+' '+word;button.setAttribute('aria-label',button.title);button.disabled=busy||i+delta<0||i+delta>=visible.length;
    button.onclick=()=>{const a=order.indexOf(key),z=order.indexOf(visible[i+delta]);[order[a],order[z]]=[order[z],order[a]];message='Unsaved changes';draw();const next=root.querySelectorAll('.master-order-controls')[i+delta]?.children[delta<0?0:1];next?.focus()};controls.append(button);
   }
   row.append(number,label,controls);list.append(row);
  });
  const save=root.querySelector('#arrange-save'),reset=root.querySelector('#arrange-reset'),restore=root.querySelector('#arrange-default');
  root.querySelector('#arrange-status').textContent=message;save.disabled=busy||!dirty();reset.disabled=busy||!dirty();restore.disabled=busy;
  save.onclick=async()=>{
   if(busy||!dirty()||!window.canAccessAdminPage('arrange'))return;
   busy=true;message='Saving…';draw();
   try{const result=await request('/api/admin/navigation',{method:'PUT',body:JSON.stringify({order})});savedOrder=result.order.slice();order=savedOrder.slice();applyOrder(savedOrder);message='Saved. The admin sidebar has been updated.'}
   catch(err){message=err.message}finally{busy=false;draw()}
  };
  reset.onclick=()=>{order=savedOrder.slice();message='Unsaved changes discarded.';draw()};
  restore.onclick=()=>{const visibleSet=new Set(visibleKeys()),defaults=defaultOrder.filter(key=>visibleSet.has(key));let i=0;order=order.map(key=>visibleSet.has(key)?defaults[i++]:key);message=dirty()?'Default order loaded. Save to apply.':'Already in default order.';draw()};
 }
 draw();
};
function openSeo(tab){
 markTab(tab);
 if(!window.canEditSeoMetadata?.()){renderFaviconOnly();return;}
 load().catch(err=>{const root=document.querySelector('#content');if(root)root.innerHTML='<section class="panel">'+esc(err.message)+'</section>'});
}

const seoRecommendations={"en":{"home":["Business Consulting, Training & BPO | Experts Group Plus","Grow your business with corporate training, strategic consulting, outsourced operations and BPO services from Experts Group Plus.","business consulting","corporate training, business consulting services, business process outsourcing, BPO services, outsourced operations"],"about":["About Experts Group Plus | Business Services Partner","Discover how Experts Group Plus supports organizations through practical training, business consulting, operations and outsourcing services.","business services","about Experts Group Plus, business consulting company, corporate services, business solutions"],"training":["Corporate Training & Employee Development | Experts Group Plus","Build employee and leadership capabilities with practical corporate training programs designed around your team's needs and business goals.","corporate training","employee development, leadership training, management training, staff training programs"],"consultation":["Business Consulting & Strategic Advisory | Experts Group Plus","Improve business performance with management consulting, strategic planning, operational reviews and practical advisory support.","business consulting","management consulting, strategic advisory, business strategy, operational improvement"],"operations":["Outsourced Business Operations | Experts Group Plus","Access flexible business operations support across marketing, creative, technology and corporate functions, tailored to your organization.","outsourced business operations","business operations support, outsourced operations, marketing operations, technology services"],"bpo":["BPO & Business Process Outsourcing | Experts Group Plus","Explore business process outsourcing for customer support, sales support and back-office operations with Experts Group Plus.","business process outsourcing","BPO services, customer support outsourcing, sales support outsourcing, back office outsourcing"],"contact":["Contact Experts Group Plus | Schedule a Consultation","Speak with Experts Group Plus about corporate training, business consulting, outsourced operations or BPO. Schedule a conversation.","contact Experts Group Plus","schedule a consultation, business services inquiry, contact business consultants"]},"ar":{"home":["خدمات الأعمال والاستشارات والتعهيد | خبراء جروب بلس","نساعد الشركات على تطوير أعمالها من خلال التدريب المؤسسي والاستشارات الإدارية وخدمات التشغيل وتعهيد العمليات، بحلول تناسب احتياجات كل شركة.","خدمات الأعمال","استشارات إدارية، تدريب الشركات، خدمات التعهيد، تشغيل الأعمال، حلول الأعمال"],"about":["من نحن | خبراء جروب بلس لخدمات الأعمال","تعرّف على خبراء جروب بلس وكيف نساعد الشركات في التدريب وتطوير الأداء والاستشارات الإدارية وتشغيل الأعمال وخدمات التعهيد.","خبراء جروب بلس","من نحن، شركة خدمات أعمال، حلول للشركات، استشارات وتدريب"],"training":["تدريب الشركات وتطوير الموظفين | خبراء جروب بلس","برامج تدريب عملي للشركات والموظفين والمديرين، مصممة لتطوير المهارات ورفع كفاءة الفرق وتحسين الأداء في بيئة العمل.","تدريب الشركات","تطوير الموظفين، تدريب المديرين، برامج تدريب مؤسسي، تطوير المهارات"],"consultation":["استشارات إدارية وتطوير الأعمال | خبراء جروب بلس","استشارات إدارية واستراتيجية لمساعدة الشركات على تقييم الأداء وتطوير خطط العمل وتحسين العمليات واتخاذ قرارات أفضل.","استشارات إدارية","استشارات للشركات، تطوير الأعمال، التخطيط الاستراتيجي، تحسين العمليات"],"operations":["خدمات تشغيل وإدارة الأعمال | خبراء جروب بلس","دعم مرن لتشغيل الأعمال في التسويق والتصميم والتقنية والوظائف الإدارية، بما يتناسب مع طبيعة شركتك واحتياجاتها.","تشغيل الأعمال","إدارة العمليات، خدمات تشغيل للشركات، دعم الأعمال، خدمات التسويق والتقنية"],"bpo":["تعهيد العمليات وخدمات BPO للشركات | خبراء جروب بلس","حلول تعهيد العمليات للشركات تشمل دعم العملاء ومساندة المبيعات والأعمال المكتبية والإدارية، مع مرونة تناسب حجم العمل.","تعهيد العمليات","خدمات BPO، تعهيد خدمة العملاء، دعم المبيعات، تعهيد الأعمال الإدارية"],"contact":["تواصل معنا واحجز استشارة | خبراء جروب بلس","تواصل مع فريق خبراء جروب بلس لمناقشة احتياجات شركتك في التدريب والاستشارات الإدارية والتشغيل وخدمات تعهيد العمليات.","تواصل معنا","احجز استشارة، التواصل مع خبراء جروب بلس، استفسارات خدمات الشركات"]}};
seoRecommendations.en.crm=["CRM Software for Sales Teams | Experts Group Plus","Manage sales pipelines, customer relationships, email campaigns and automated follow-ups in one branded CRM. Start your free 14-day trial.","CRM software","sales CRM, sales pipeline management, CRM for small businesses, workflow automation, email marketing CRM, customer relationship management, mobile CRM, CRM Egypt"];
const productRoutes={crm:'/CRM',esign:'/e-sign',desk:'/desk',people:'/people',social:'/social'};
const productAssets={crm:'CRM',esign:'e-sign',desk:'Desk',people:'People',social:'Social'};
const isProduct=page=>Object.prototype.hasOwnProperty.call(productRoutes,page);
const selectedIcon=()=>isProduct(state.page)?'/assets/products/'+productAssets[state.page]+'_Favicon_Light.webp':state.faviconUrl||DEFAULT_ICON;
seoRecommendations.en.esign=["Electronic Signature Software | Experts GP eSign","Prepare, send and track agreements with electronic signatures, reusable templates, recipient workflows and document audit trails in one workspace.","electronic signature software","e-signature, digital document signing, electronic signatures, contract management, signing workflows, document templates"];
seoRecommendations.en.desk=["Help Desk & Ticketing Software | Experts GP Desk","Manage support tickets, customer conversations, customizable stages, internal notes and team workloads with Experts GP Desk help desk software.","help desk","help desk software, ticketing system, customer support software, support tickets, service desk, customer service management"];
seoRecommendations.en.people=["HR Software & Employee Management | Experts GP People","Manage employees, shifts, attendance, leave, payroll and employee self-service in one organized HR workspace with Experts GP People.","HR software","HR management software, employee management, attendance tracking, workforce scheduling, leave management, payroll, employee self-service"];
function recommendation(page=state.page,language=state.language){const row=seoRecommendations[isProduct(page)?'en':language]?.[page];if(!row)throw Error('SEO recommendations unavailable for '+page);const [title,description,keyword,keywords]=row;return {seo_title:title,meta_description:description,focus_keyword:keyword,additional_keywords:keywords,canonical_url:'',robots_directive:'index,follow,max-image-preview:large',social_title:title,social_description:description,social_image:'',seo_notes:''}}
function current(page=state.page,language=state.language){return {...recommendation(page,language),...state.settings.find(x=>x.page_key===page&&x.language===language)}}
async function load(){const version=++seoVersion;const data=await request('/api/admin/seo');if(version!==seoVersion)return;state=Object.assign(state,data);render()}


const DEFAULT_ICON='/assets/egp-favicon.png';
seoRecommendations.en.social=["Social Media Scheduling & Management | Experts GP Social","Plan campaigns, organize media, review content and schedule social posts from a single workspace.","social media scheduling","social media management, social media scheduler, content calendar, team publishing"];
const pageUrl=()=>isProduct(state.page)?location.origin+productRoutes[state.page]:location.origin+'/'+state.language+'/'+(state.page==='home'?'':state.page);
function faviconPanel(editable){
 if(isProduct(state.page))return '<section class="panel seo-compact"><div class="seo-card-head"><div><h2>Product favicon</h2><p class="note">Approved product icon automatically assigned to this landing page.</p></div><div class="seo-icon"><img data-seo-icon alt="Product favicon" src="'+esc(selectedIcon())+'"></div></div><p class="note">The main website favicon remains separately managed. Google may use one favicon for the entire domain.</p></section>';
 return '<section class="panel seo-compact"><div class="seo-card-head"><div><h2>Search result favicon</h2><p class="note">One icon for browser tabs and Google Search, across the main website.</p></div><div class="seo-icon"><img data-seo-icon alt="Favicon" src="'+esc(selectedIcon())+'"></div></div>'+(editable?'<div class="field"><label>Upload square image</label><input id="seo-favicon-file" type="file" accept=".png,.ico,.svg,image/png,image/x-icon,image/svg+xml"></div><div class="actions"><button class="btn primary small" type="button" id="seo-favicon-upload">Upload and save</button><span class="note">48 × 48 px or larger · Max 250 KB</span></div><details class="seo-advanced"><summary>Use image URL instead</summary><div class="field"><label>HTTPS image URL</label><input id="seo-favicon-url" type="url" value="'+esc(state.faviconUrl||'')+'"></div><button type="button" class="btn light small" id="seo-favicon-save">Save URL</button></details><p class="note" id="seo-favicon-status" role="status"></p>':'<p class="note">Favicon changes require permission.</p>')+'</section>';
}
function updateFavicon(root,url){if(isProduct(state.page))return;state.faviconUrl=url||DEFAULT_ICON;root.querySelectorAll('[data-seo-icon]').forEach(img=>{img.onerror=()=>{img.onerror=null;img.src=DEFAULT_ICON};img.src=state.faviconUrl+(state.faviconUrl.includes('/favicon-upload')?'?preview='+Date.now():'')})}
function initializeFavicon(root){
 const input=root.querySelector('#seo-favicon-url'),status=root.querySelector('#seo-favicon-status'),upload=root.querySelector('#seo-favicon-upload'),save=root.querySelector('#seo-favicon-save');if(!input)return;
 updateFavicon(root,state.faviconUrl);
 request('/api/admin/seo/favicon').then(d=>{if(!input.isConnected)return;input.value=d.url||'';updateFavicon(root,d.url)}).catch(e=>{if(input.isConnected)status.textContent=e.message});
 async function run(button,fn){button.disabled=true;status.textContent='Saving…';try{const result=await fn();input.value=result.url||'';updateFavicon(root,result.url);status.textContent='Saved. Google updates after recrawling.'}catch(e){status.textContent=e.message}finally{button.disabled=false}}
 save.onclick=()=>run(save,()=>request('/api/admin/seo/favicon',{method:'PUT',body:JSON.stringify({url:input.value.trim()})}));
 upload.onclick=()=>{const file=root.querySelector('#seo-favicon-file').files[0];if(!file){status.textContent='Choose an image first.';return}if(file.size>250000){status.textContent='Choose a file smaller than 250 KB.';return}run(upload,async()=>{const mimeType=file.name.toLowerCase().endsWith('.ico')?'image/x-icon':file.name.toLowerCase().endsWith('.svg')?'image/svg+xml':file.type;const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Could not read image.'));reader.readAsDataURL(file)});return request('/api/admin/seo/favicon/upload',{method:'POST',body:JSON.stringify({mimeType,data})})})};
}
function renderFaviconOnly(){state.page='home';const root=document.querySelector('#content');if(!root)return;root.innerHTML='<div class="heading"><div><h1>SEO Manager</h1><p class="note">Manage the shared website favicon. Other SEO settings require permission.</p></div></div><div class="seo-top-grid">'+faviconPanel(true)+'</div>';initializeFavicon(root)}
function render(){
 const root=document.querySelector('#content');if(!root)return;if(isProduct(state.page))state.language='en';const selectedPage=state.page,selectedLanguage=state.language,x=current(selectedPage,selectedLanguage),url=pageUrl(),rec=recommendation(selectedPage,selectedLanguage);
 root.innerHTML='<div class="heading"><div><h1>SEO Manager</h1><p class="note">Control how each page appears in search, in English and Arabic.</p></div></div>'+
 '<div class="seo-top-grid">'+faviconPanel(window.canAccessAdminPage?.('favicon'))+'<section class="panel seo-compact"><h2>Page navigation</h2><p class="note">Choose the page to optimize.</p><div class="seo-picker"><div class="field"><label>Website page</label><select id="seo-page" aria-label="Website page">'+state.pages.map(p=>'<option value="'+esc(p.key)+'" '+(p.key===state.page?'selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select></div><div class="field"><label>Language</label><select id="seo-language" aria-label="Language" '+(isProduct(state.page)?'disabled':'')+'><option value="en" '+(state.language==='en'?'selected':'')+'>English</option><option value="ar" '+(state.language==='ar'?'selected':'')+'>العربية</option></select></div></div><div class="seo-route"><span class="note">Live page</span><a id="seo-live-url" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a></div><div class="actions"><a id="seo-google-link" class="btn primary small" href="https://www.google.com/search?q='+encodeURIComponent('site:'+url)+'" target="_blank" rel="noopener noreferrer">View on Google ↗</a><a id="seo-open-link" class="btn light small" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open website ↗</a></div><p class="note">Google may show older results until it recrawls the page.</p></section></div>'+
 '<form id="seo-form"><div class="seo-edit-grid"><section class="panel seo-compact"><div class="seo-card-head"><div><h2>Search appearance</h2><p class="note">Edit and publish your search metadata.</p></div><button type="button" class="btn light small" id="seo-use-recommendation">Use recommendations</button></div><div class="field"><label>SEO title</label><input name="seo_title" maxlength="180" required value="'+esc(x.seo_title)+'"><div class="seo-field-help"><span>Clear, page-specific title</span><span id="seo-tc"></span></div></div><div class="field"><label>Meta description</label><textarea name="meta_description" rows="3" maxlength="500" required>'+esc(x.meta_description)+'</textarea><div class="seo-field-help"><span>Explain why visitors should click</span><span id="seo-dc"></span></div></div><div class="field"><label>Main keyword</label><input name="focus_keyword" maxlength="160" value="'+esc(x.focus_keyword)+'"></div><div class="field"><label>Related keywords</label><textarea name="additional_keywords" rows="2" maxlength="1000">'+esc(x.additional_keywords)+'</textarea><p class="note">Keywords guide your content. A keyword list alone does not improve rankings.</p></div>'+
 '<details class="seo-advanced"><summary>Advanced search settings</summary><div class="field"><label>Allow this page in search results</label><select name="robots_directive"><option value="index,follow,max-image-preview:large">Yes — normal public page (recommended)</option><option value="noindex,follow">No — keep page out of search</option><option value="index,nofollow">Yes — do not follow page links</option><option value="noindex,nofollow">No — also do not follow page links</option></select><p class="note">Indexing allows Google to include a page in search results. It does not guarantee inclusion.</p></div><div class="field"><label>Preferred page URL (canonical)</label><input name="canonical_url" type="url" value="'+esc(x.canonical_url)+'" placeholder="'+esc(url)+'"><p class="note">Usually leave blank; the correct URL is used automatically.</p></div><div class="field"><label>Internal notes</label><textarea name="seo_notes" rows="2" maxlength="4000">'+esc(x.seo_notes)+'</textarea></div></details><div class="actions seo-save"><button class="btn primary" type="submit">Save SEO settings</button><span id="seo-status" class="note" role="status"></span></div></section>'+
 '<aside class="panel seo-compact"><div class="seo-card-head"><div><h2>Google search preview</h2><p class="note">Updates as you type · illustrative</p></div><span style="font:bold 25px Arial;color:#4285f4">G</span></div><div class="seo-result" dir="'+(state.language==='ar'?'rtl':'ltr')+'"><div class="seo-result-site"><img data-seo-icon alt="" src="'+esc(selectedIcon())+'"><div><strong>Experts Group Plus</strong><span id="seo-preview-url">'+esc(url)+'</span></div><span>⋮</span></div><div id="seo-preview-title" class="seo-result-title"></div><div id="seo-preview-desc" class="seo-result-desc"></div></div><p class="note">Actual Google results may differ.</p><hr class="seo-rule"><h3>SEO checklist</h3><div id="seo-checks" class="seo-check-list"></div><hr class="seo-rule"><strong>Social sharing synced automatically</strong><p class="note">Your SEO title and description are reused for social sharing. Existing sharing images stay unchanged.</p></aside></div></form>';
 updateFavicon(root,state.faviconUrl);initializeFavicon(root);
 window.mountPseo?.(root);
 const form=root.querySelector('#seo-form'),status=root.querySelector('#seo-status'),pageSelect=root.querySelector('#seo-page'),languageSelect=root.querySelector('#seo-language');
 const fields=['seo_title','meta_description','focus_keyword','additional_keywords','robots_directive','canonical_url','seo_notes'];
 const field=name=>form.querySelector('[name="'+name+'"]');
 pageSelect.value=selectedPage;languageSelect.value=selectedLanguage;languageSelect.disabled=isProduct(selectedPage);
 field('robots_directive').value=x.robots_directive||'index,follow,max-image-preview:large';
 if(!field('robots_directive').value){field('robots_directive').add(new Option('Current custom setting',x.robots_directive));field('robots_directive').value=x.robots_directive}
 const payload=()=>Object.fromEntries(fields.map(name=>[name,field(name).value]));
 const draft=()=>JSON.stringify(payload());let saved=draft(),saving=false;
 function preview(){const t=field('seo_title').value.trim(),d=field('meta_description').value.trim(),k=field('focus_keyword').value.trim().toLowerCase();root.querySelector('#seo-tc').textContent=t.length+' characters';root.querySelector('#seo-dc').textContent=d.length+' characters';root.querySelector('#seo-preview-title').textContent=t||'Page title';root.querySelector('#seo-preview-desc').textContent=d||'Page description';const checks=[['Concise title',t.length>=30&&t.length<=65],['Useful description',d.length>=110&&d.length<=170],['Main keyword in title',!!k&&t.toLowerCase().includes(k)],['Search visibility allowed',!field('robots_directive').value.includes('noindex')]];root.querySelector('#seo-checks').innerHTML=checks.map(([label,ok])=>'<div><span class="seo-check-icon '+(ok?'ok':'')+'">'+(ok?'✓':'○')+'</span>'+esc(label)+'</div>').join('')}
 function changePage(){
  const nextPage=pageSelect.value,nextLanguage=isProduct(nextPage)?'en':languageSelect.value;
  if(nextPage===selectedPage&&nextLanguage===selectedLanguage)return;
  if(saving||(draft()!==saved&&!window.confirm('Discard unsaved SEO changes?'))){pageSelect.value=selectedPage;languageSelect.value=selectedLanguage;return}
  if(!state.pages.some(p=>p.key===nextPage)||!seoRecommendations[nextLanguage]?.[nextPage]){pageSelect.value=selectedPage;languageSelect.value=selectedLanguage;status.textContent='Page settings unavailable. Refresh and try again.';return}
  state.page=nextPage;state.language=nextLanguage;
  try{render()}catch(error){state.page=selectedPage;state.language=selectedLanguage;render();root.querySelector('#seo-status').textContent='Could not open selected page: '+error.message}
 }
 pageSelect.addEventListener('change',changePage);languageSelect.addEventListener('change',changePage);
 if(isProduct(selectedPage))languageSelect.closest('.field').insertAdjacentHTML('beforeend','<p class="note">This product landing page is English-only.</p>');
 root.querySelector('#seo-use-recommendation').onclick=()=>{for(const key of ['seo_title','meta_description','focus_keyword','additional_keywords'])field(key).value=rec[key]||'';preview();status.textContent='Recommendations loaded. Save to publish.'};
 form.addEventListener('input',()=>{preview();status.textContent=draft()!==saved?'Unsaved changes':''});preview();
 form.onsubmit=async e=>{e.preventDefault();if(saving)return;saving=true;const button=form.querySelector('[type=submit]');button.disabled=true;pageSelect.disabled=true;languageSelect.disabled=true;status.textContent='Saving…';try{const submitted=payload();const result=await request('/api/admin/seo/'+selectedPage+'/'+selectedLanguage,{method:'PUT',body:JSON.stringify(submitted)});if(result.setting?.page_key!==selectedPage||result.setting?.language!==selectedLanguage)throw Error('Server returned settings for a different page. Refresh before saving again.');state.settings=state.settings.filter(s=>s.page_key!==selectedPage||s.language!==selectedLanguage);state.settings.push(result.setting);saved=JSON.stringify(submitted);status.textContent=draft()===saved?'Saved and published.':'Saved. You have additional unsaved changes.'}catch(e){status.textContent=e.message}finally{saving=false;button.disabled=false;pageSelect.disabled=false;languageSelect.disabled=isProduct(selectedPage)}};
}
if(typeof originalGo==='function'){
 window.go=function(tab){
  seoVersion++;
  tab=window.normalizeAdminTab?.(tab)||tab;
  if(window.canAccessAdminPage&&!window.canAccessAdminPage(tab))return;
  if(tab==='seo'){if(!orderLoaded)loadOrder();openSeo(tab);return}
  if(!orderLoaded)loadOrder();
  return originalGo(tab);
 };
}
loadOrder();
})();