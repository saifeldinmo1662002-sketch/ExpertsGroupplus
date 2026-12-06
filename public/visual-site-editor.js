(()=>{
'use strict';
const root=()=>document.querySelector('#content'),q=(s,r=document)=>r.querySelector(s);
const e=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const allowed=key=>window.canAccessAdminPage?.(key)===true;
const pages=[['home','Home'],['about','About us'],['training','Training'],['consultation','Consultation'],['operations','Operations'],['bpo','BPO'],['contact','Contact']];
let frame,dialog,selectedPage='home',language='en',cleanup=()=>{},refreshPosition=null;
const request=async(url,options={})=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,headers:{...(options.body&&typeof options.body==='string'?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});const data=await r.json().catch(()=>({}));if(!r.ok||data.ok===false)throw Error(data.error||'Could not complete this request.');return data};
const pencil='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5 5 5M4 20l4.5-1 12-12a2.1 2.1 0 0 0-3-3l-12 12L4 20Z"/></svg>';
const current=()=>frame?.isConnected&&q('#visual-site-preview')===frame;
function reload(keep=false){
 if(!current())return;
 if(keep){try{refreshPosition={y:frame.contentWindow.scrollY,x:frame.contentDocument.querySelector('#practice-track')?.scrollLeft||0}}catch{refreshPosition=null}}else refreshPosition=null;
 cleanup();cleanup=()=>{};
 q('#visual-preview-status').textContent='Loading live website preview…';
 frame.src='/'+language+'/'+(selectedPage==='home'?'':selectedPage)+'?eg_editor=1&r='+Date.now();
}
function openDialog(title,body){
 if(!current())return null;
 if(dialog?.open)dialog.close();
 dialog.innerHTML='<div class="visual-dialog-head"><h2>'+e(title)+'</h2><button type="button" class="btn light small" data-close>Close</button></div><div class="visual-dialog-body">'+body+'<p class="note" role="status"></p></div>';
 q('[data-close]',dialog).onclick=()=>dialog.close();dialog.showModal();return q('.visual-dialog-body',dialog);
}
function setStatus(body,message,error=false){const status=q('[role=status]',body);status.textContent=message;status.style.color=error?'#c2414b':''}
function handleSave(body,form,fn){form.onsubmit=async event=>{event.preventDefault();const button=q('[type=submit]',form);button.disabled=true;setStatus(body,'Saving…');try{await fn(new FormData(form));dialog.close();reload(true)}catch(err){setStatus(body,err.message,true)}finally{button.disabled=false}}}
function linkEditor(row){
 if(!allowed('links'))return;
 const body=openDialog('Edit website link','<form><div class="field"><label>Link label</label><input name="label" required maxlength="160" value="'+e(row.label||'Website link')+'"></div><div class="field"><label>Destination URL</label><input name="url" required value="'+e(row.url)+'" placeholder="https://…"></div><p class="note">Original destination: '+e(row.original)+'</p><p class="note">This changes the link destination, not the visible button text. Internal links follow the website language where applicable.</p><div class="visual-dialog-footer"><button class="btn primary" type="submit">Save link</button>'+(row.override?'<button type="button" class="btn light" data-reset>Reset this override</button>':'')+'</div></form>');
 if(!body)return;
 handleSave(body,q('form',body),async data=>{const raw=String(data.get('url')||'').trim();let url;try{url=new URL(raw,location.origin)}catch{throw Error('Enter a valid destination URL.')}if(!['https:','http:','mailto:','tel:'].includes(url.protocol))throw Error('Use an HTTP(S), mailto or tel link.');if(url.origin===location.origin&&/^\/ar(?:\/|$)/.test(url.pathname))url.pathname=url.pathname.replace(/^\/ar(?=\/|$)/,'/en');await request('/api/admin/links/'+encodeURIComponent(row.key),{method:'PUT',body:JSON.stringify({label:data.get('label'),url:url.href})})});
 const reset=q('[data-reset]',body);if(reset)reset.onclick=async()=>{reset.disabled=true;try{await request('/api/admin/links/'+encodeURIComponent(row.key),{method:'DELETE'});dialog.close();reload(true)}catch(err){setStatus(body,err.message,true);reset.disabled=false}};
}
const fields={
 consultation:[['title','Title'],['category','Category'],['icon','Icon name'],['desc','Description','textarea']],
 operations:[['title','Service title'],['tag','Category / tag'],['icon','Icon name'],['desc','Short description','textarea'],['detailedDesc','Pop-up description','textarea'],['benefits','Benefits (one per line)','textarea'],['advantage','Key advantage','textarea'],['externalUrl','External link (optional)'],['externalLabel','External button label (optional)']]
};
async function contentEditor(type,key){
 if(!allowed(type)||!fields[type])return;
 const title=type==='consultation'?'Consultation capability':'Operations service';
 const body=openDialog((key?'Edit ':'Add ')+title,'<p class="note">Loading…</p>');if(!body)return;
 try{
  const rows=await request('/api/admin/content/'+type);if(!body.isConnected)return;
  const item=key?rows.find(x=>String(x._key)===String(key)||String(x.id)===String(key)):{};if(!item)throw Error('This item is not available in the CMS. Refresh the preview.');
  body.innerHTML='<form>'+fields[type].map(([name,label,kind])=>{let val=item[name]??'';if(Array.isArray(val))val=val.join('\n');return '<div class="field"><label>'+e(label)+'</label>'+(kind==='textarea'?'<textarea name="'+name+'" '+(name==='desc'?'required':'')+'>'+e(val)+'</textarea>':'<input name="'+name+'" value="'+e(val)+'" '+(name==='title'?'required':'')+'>')+'</div>'}).join('')+'<div class="visual-dialog-footer"><button type="submit" class="btn primary">Save changes</button>'+(key?'<button type="button" class="btn danger" data-delete>Delete item</button>':'')+'</div></form><p class="note" role="status"></p>';
  handleSave(body,q('form',body),async data=>{const payload={...item,...Object.fromEntries(data)};delete payload._key;delete payload._sort;if(payload.benefits!==undefined)payload.benefits=String(payload.benefits).split('\n').map(x=>x.trim()).filter(Boolean);if(payload.externalUrl){const url=new URL(payload.externalUrl,location.origin);if(!['http:','https:'].includes(url.protocol))throw Error('External service link must be HTTP(S).');payload.externalUrl=url.href}await request('/api/admin/content/'+type+(key?'/'+encodeURIComponent(item._key):''),{method:key?'PUT':'POST',body:JSON.stringify(payload)})});
  const del=q('[data-delete]',body);if(del)del.onclick=async()=>{if(!confirm('Delete this item from the live website?'))return;del.disabled=true;try{await request('/api/admin/content/'+type+'/'+encodeURIComponent(item._key),{method:'DELETE'});dialog.close();reload(true)}catch(err){setStatus(body,err.message,true);del.disabled=false}};
 }catch(err){body.innerHTML='<p class="note" role="status">'+e(err.message)+'</p>'}
}
async function pdfEditor(key){
 if(!allowed('profilePdfs'))return;
 const body=openDialog('Edit profile PDF','<p class="note">Loading…</p>');if(!body)return;
 try{const rows=await request('/api/admin/profile-downloads');if(!body.isConnected)return;
  const item=rows.find(x=>x.profile_key===key);if(!item)throw Error('Unknown profile.');
  body.innerHTML='<form><p><strong>'+e(item.label||key)+'</strong></p><p class="note">'+(item.available?'Current file: '+e(item.file_name):'No PDF uploaded yet.')+'</p><div class="field"><label>Upload or replace PDF (max. 15 MB)</label><input required type="file" name="file" accept="application/pdf,.pdf"></div><p class="note">The public download request form stays in place. This replaces the underlying PDF for the selected page and language.</p><div class="visual-dialog-footer"><button type="submit" class="btn primary">Save PDF</button>'+(item.available?'<a class="btn light" href="/api/admin/profile-downloads/'+encodeURIComponent(key)+'/file" target="_blank" rel="noopener">View current PDF</a><button type="button" class="btn danger" data-delete>Remove PDF</button>':'')+'</div></form><p class="note" role="status"></p>';
  handleSave(body,q('form',body),async data=>{const file=data.get('file');if(!file||!file.name.toLowerCase().endsWith('.pdf')||file.size>15*1024*1024||!file.size)throw Error('Choose a PDF up to 15 MB.');await request('/api/admin/profile-downloads/'+encodeURIComponent(key)+'?filename='+encodeURIComponent(file.name),{method:'PUT',headers:{'Content-Type':'application/pdf'},body:file})});
  const del=q('[data-delete]',body);if(del)del.onclick=async()=>{if(!confirm('Remove this PDF from the public website?'))return;del.disabled=true;try{await request('/api/admin/profile-downloads/'+encodeURIComponent(key),{method:'DELETE'});dialog.close();reload(true)}catch(err){setStatus(body,err.message,true);del.disabled=false}};
 }catch(err){body.innerHTML='<p class="note" role="status">'+e(err.message)+'</p>'}
}
function attachPreview(){
 cleanup();cleanup=()=>{};if(!current())return;
 let doc,win;try{doc=frame.contentDocument;win=frame.contentWindow;if(!doc?.body||!win.__EGP_VISUAL_PREVIEW)throw Error('Preview unavailable. Sign in again or refresh.')}catch(err){q('#visual-preview-status').textContent=err.message;return}
 const overlay=doc.createElement('div');overlay.setAttribute('data-eg-editor-ui','');overlay.setAttribute('dir','ltr');
 overlay.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483646;overflow:hidden;';
 const style=doc.createElement('style');style.setAttribute('data-eg-editor-ui','');style.textContent='[data-eg-editor-ui] button{all:initial;box-sizing:border-box;position:absolute;display:grid;place-items:center;width:26px;height:26px;border:1px solid #fff;border-radius:8px;color:white;box-shadow:0 2px 9px #0005;pointer-events:auto;cursor:pointer;font:600 11px system-ui}[data-eg-editor-ui] button:hover{outline:2px solid #c2a74d;outline-offset:1px}[data-eg-editor-ui] button:focus-visible{outline:3px solid #c2a74d}';
 doc.head.append(style);doc.body.append(overlay);
 let raf=0,lastSig='',disposed=false;
 const visible=el=>{const rect=el.getBoundingClientRect();if(!rect.width||!rect.height||rect.bottom<0||rect.top>win.innerHeight||rect.right<0||rect.left>win.innerWidth)return null;const css=win.getComputedStyle(el);if(css.visibility==='hidden'||css.display==='none')return null;const x=Math.min(win.innerWidth-2,Math.max(2,rect.right-8)),y=Math.min(win.innerHeight-2,Math.max(2,rect.top+8));const hit=doc.elementFromPoint(x,y);if(hit&&!el.contains(hit)&&!hit.contains(el)&&!hit.closest('[data-eg-editor-ui]'))return null;return rect};
 const render=()=>{
  raf=0;if(disposed||!current())return;
  const entries=[];
  if(allowed('links'))for(const row of win.egVisualLinks?.()||[]){const r=visible(row.el);if(r)entries.push({el:row.el,key:'link:'+row.key,rect:r,label:'Edit link: '+row.label,color:'#154695',click:()=>linkEditor(row)})}
  for(const el of doc.querySelectorAll('[data-visual-content][data-visual-key]')){const type=el.dataset.visualContent,key=el.dataset.visualKey,r=visible(el);if(key&&r&&allowed(type))entries.push({el,key:type+':'+key,rect:r,label:'Edit '+type+' item',color:'#9c7c27',click:()=>contentEditor(type,key)})}
  if(allowed('profilePdfs'))for(const el of doc.querySelectorAll('[data-profile-download]')){const r=visible(el),key=el.dataset.profileDownload+'_'+(doc.documentElement.lang==='ar'?'ar':'en');if(r)entries.push({el,key:'pdf:'+key+':'+entries.length,rect:r,label:'Edit profile PDF',color:'#8054a0',click:()=>pdfEditor(key)})}
  const used=[];const points=entries.map(x=>{let left=Math.max(2,Math.min(win.innerWidth-29,x.rect.right-14)),top=Math.max(2,Math.min(win.innerHeight-29,x.rect.top-7));while(used.some(p=>Math.abs(p[0]-left)<27&&Math.abs(p[1]-top)<27)&&left>29)left-=28;used.push([left,top]);return {...x,left,top}});
  const sig=points.map(p=>p.key+'|'+Math.round(p.left)+'|'+Math.round(p.top)+'|'+p.label+'|'+(p.el.href||'')).join(';');
  if(sig===lastSig)return;lastSig=sig;overlay.replaceChildren();
  for(const p of points){const b=doc.createElement('button');b.type='button';b.innerHTML=pencil;b.title=p.label;b.setAttribute('aria-label',p.label);b.style.left=p.left+'px';b.style.top=p.top+'px';b.style.background=p.color;b.onclick=event=>{event.stopPropagation();event.preventDefault();p.click()};overlay.append(b)}
 };
 const schedule=()=>{if(!raf&&!disposed)raf=win.requestAnimationFrame(render)};
 const block=ev=>{const languageToggle=ev.target.closest('#language-toggle-desktop,#language-toggle-mobile');if(languageToggle){ev.preventDefault();ev.stopImmediatePropagation();language=language==='en'?'ar':'en';q('#visual-language').value=language;reload();return}const el=ev.target.closest('a[href],button[onclick],button[data-profile-download]');if(!el||el.closest('[data-eg-editor-ui]'))return;const nav=(el.getAttribute('onclick')||'').match(/navigateTo\(\s*['"]([a-z]+)['"]/);if(nav||el.matches('a[href],[data-profile-download]')){ev.preventDefault();ev.stopImmediatePropagation();let dest=nav?nav[1]:el.dataset.divisionLink;if(!dest&&el.tagName==='A'){try{const u=new URL(el.href);const match=u.origin===location.origin&&u.pathname.match(/^\/(?:en|ar)(?:\/([a-z]+))?\/?$/);if(match)dest=match[1]||'home'}catch{}}if(dest&&pages.some(p=>p[0]===dest)){selectedPage=dest;q('#visual-page').value=dest;syncAddButton();reload()}else if(el.matches('[data-profile-download]')&&allowed('profilePdfs'))pdfEditor(el.dataset.profileDownload+'_'+language);else if(el.matches('a[href^="#"]')&&el.getAttribute('href').length>1){doc.getElementById(el.getAttribute('href').slice(1))?.scrollIntoView()}}};
 // Window capture runs before the public site's delegated link handler.
 win.addEventListener('click',block,true);win.addEventListener('scroll',schedule,true);win.addEventListener('resize',schedule);
 doc.addEventListener('egp-cms-ready',schedule);
 const observer=new win.MutationObserver(records=>{if(records.some(r=>!r.target.closest?.('[data-eg-editor-ui]')))schedule()});observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','href','style','data-eg-visual-key']});
 const timer=window.setInterval(()=>{if(!current()){cleanup();return}schedule()},350);
 if(refreshPosition){const pos=refreshPosition;refreshPosition=null;const restore=()=>{win.scrollTo(0,pos.y);const track=doc.querySelector('#practice-track');if(track)track.scrollLeft=pos.x;schedule()};if(win.__EGP_CMS_READY)restore();else doc.addEventListener('egp-cms-ready',restore,{once:true})}
 cleanup=()=>{disposed=true;clearInterval(timer);observer.disconnect();if(raf)win.cancelAnimationFrame(raf);win.removeEventListener('click',block,true);win.removeEventListener('scroll',schedule,true);win.removeEventListener('resize',schedule);doc.removeEventListener('egp-cms-ready',schedule);overlay.remove();style.remove()};
 q('#visual-preview-status').textContent='Preview mode · edits save to live website. Forms and external navigation are disabled here.';schedule();
}
function syncAddButton(){const button=q('#visual-add-content');if(!button)return;const type=selectedPage;button.hidden=!fields[type]||!allowed(type);button.textContent=type==='consultation'?'+ Add capability':'+ Add service';button.onclick=()=>contentEditor(type,null)}
window.openVisualSiteEditor=()=>{
 if(!allowed('links'))return;cleanup();cleanup=()=>{};
 root().innerHTML='<div class="heading"><div><h1>Links Edit</h1><div class="muted">Edit the live website visually. Scroll the tablet and select a pencil to make changes.</div></div></div><section class="panel visual-editor"><div class="visual-toolbar"><div class="actions"><select id="visual-page" aria-label="Website page">'+pages.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select><select id="visual-language" aria-label="Website language"><option value="en">English</option><option value="ar">العربية</option></select></div><div class="actions"><button id="visual-add-content" class="btn light small" hidden type="button"></button><button id="visual-reload" class="btn light small" type="button">Refresh preview</button></div></div><div class="visual-legend"><span><i style="background:#154695"></i>Link</span>'+(allowed('consultation')||allowed('operations')?'<span><i style="background:#9c7c27"></i>Service / consultation</span>':'')+(allowed('profilePdfs')?'<span><i style="background:#8054a0"></i>Profile PDF</span>':'')+'</div><div class="visual-tablet-stage"><div class="visual-tablet"><iframe title="Editable website tablet preview" id="visual-site-preview" sandbox="allow-scripts allow-same-origin" referrerpolicy="same-origin"></iframe></div></div><p class="note visual-editor-note" id="visual-preview-status" role="status"></p></section><dialog class="visual-editor-dialog" id="visual-editor-dialog"></dialog>';
 frame=q('#visual-site-preview');dialog=q('#visual-editor-dialog');q('#visual-page').value=selectedPage;q('#visual-language').value=language;
 q('#visual-page').onchange=event=>{selectedPage=event.target.value;syncAddButton();reload()};q('#visual-language').onchange=event=>{language=event.target.value;reload()};q('#visual-reload').onclick=()=>reload(true);
 frame.addEventListener('load',attachPreview);syncAddButton();reload();
};
})();
