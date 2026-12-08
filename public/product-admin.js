(()=>{
 const root=()=>document.querySelector('#content');
 const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const title=(t,s)=>'<div class="heading"><div><h1>'+t+'</h1><div class="muted">'+s+'</div></div></div>';
 const path='/api/admin/products/sign/accounts';
 async function request(url,opts={}){const r=await fetch(url,{credentials:'same-origin',...opts,headers:{'Content-Type':'application/json'}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Request failed');return j}
 const select=(name,values,current)=>'<select name="'+name+'" aria-label="'+name+'">'+values.map(x=>'<option value="'+safe(x)+'"'+(x===current?' selected':'')+'>'+safe(x.replace('_',' '))+'</option>').join('')+'</select>';
 function crm(){
  root().innerHTML=title('CRM Owner Console','Manage CRM workspaces, customers, subscriptions, pricing and backups.')+'<section class="panel" style="padding:8px"><p class="note">Use your existing verified CRM platform-owner credentials. <a href="/CRM/owner.html" target="_blank" rel="noopener">Open full screen ↗</a></p><iframe title="CRM Owner Console" src="/CRM/owner.html" style="width:100%;height:85vh;min-height:600px;border:0;border-radius:10px"></iframe></section>';
 }
 async function sign(){
  root().innerHTML=title('E-Sign Owner Console','Accounts, subscription records and document usage.')+'<section class="panel" id="signOwnerPanel"><p class="note">Loading E-Sign accounts…</p></section>';
  const panel=document.querySelector('#signOwnerPanel');
  try{
   const d=await request(path);if(!panel.isConnected)return;
   const accounts=d.accounts||[];
   panel.innerHTML='<p class="note">Manual subscription records only. Payment processing and automatic access restrictions are not enabled.</p><div class="cards">'+[['Accounts',accounts.length],['Verified',accounts.filter(a=>a.email_verified_at).length],['Active subscriptions',accounts.filter(a=>a.subscription_status==='active').length],['Documents',accounts.reduce((n,a)=>n+Number(a.document_count||0),0)]].map(([label,n])=>'<div class="panel"><strong>'+n+'</strong><div class="note">'+label+'</div></div>').join('')+'</div><div class="actions"><input type="search" id="signSearch" placeholder="Search account or company" aria-label="Search accounts"><button class="btn light" id="signRefresh">Refresh</button></div><div id="signRows"></div>';
   const rows=panel.querySelector('#signRows');
   const draw=()=>{const term=panel.querySelector('#signSearch').value.toLowerCase();const filtered=accounts.filter(a=>[a.name,a.email,a.company].join(' ').toLowerCase().includes(term));
   rows.innerHTML=filtered.length?filtered.map(a=>'<form class="panel" data-sign-id="'+safe(a.id)+'"><div class="heading"><div><h3>'+safe(a.name)+' · '+safe(a.company)+'</h3><p class="note">'+safe(a.email)+' · '+(a.email_verified_at?'Verified':'Not verified')+' · '+Number(a.document_count||0)+' documents</p></div></div><div class="modal-grid"><label>Plan<input name="plan" maxlength="80" required value="'+safe(a.subscription_plan)+'"></label><label>Status'+select('status',['preview','trial','active','past_due','cancelled'],a.subscription_status)+'</label><label>Billing cycle'+select('cycle',['none','monthly','annual'],a.billing_cycle)+'</label><label>Expiry date<input type="date" name="endsAt" value="'+safe(a.subscription_ends_at)+'"></label></div><div class="actions"><button class="btn primary small" type="submit">Save subscription</button><button class="btn light small" type="button" data-audit>History</button><span class="note" role="status"></span></div><div data-audit-results></div></form>').join(''):'<p class="note">No matching accounts.</p>';
   rows.querySelectorAll('[data-audit]').forEach(button=>button.onclick=async()=>{const form=button.closest('form'),out=form.querySelector('[data-audit-results]');out.textContent='Loading history…';try{const d=await request(path+'/'+form.dataset.signId+'/audit');out.replaceChildren();if(!d.audit?.length){out.textContent='No subscription changes yet.';return}for(const entry of d.audit){const p=document.createElement('p');p.className='note';p.textContent=new Date(entry.created_at).toLocaleString()+' · '+entry.actor+' · '+JSON.stringify(entry.before_state)+' → '+JSON.stringify(entry.after_state);out.append(p)}}catch(e){out.textContent=e.message}});
   rows.querySelectorAll('form').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button'),status=form.querySelector('[role=status]');button.disabled=true;status.textContent='Saving…';try{const body=Object.fromEntries(new FormData(form));body.endsAt=body.endsAt||null;const result=await request(path+'/'+form.dataset.signId,{method:'PATCH',body:JSON.stringify(body)});Object.assign(accounts.find(a=>a.id===form.dataset.signId),result.subscription);status.textContent='Saved.'}catch(e){status.textContent=e.message}finally{button.disabled=false}});
   };
   panel.querySelector('#signSearch').oninput=draw;panel.querySelector('#signRefresh').onclick=sign;draw();
  }catch(e){if(panel.isConnected){panel.textContent=e.message;const b=document.createElement('button');b.className='btn light';b.textContent='Retry';b.onclick=sign;panel.append(b)}}
 }
 window.openProductAdmin=product=>{if(!window.canAccessAdminPage?.(product==='crm'?'crmOwner':'signOwner'))return;return product==='crm'?crm():sign()};
})();
