'use strict';
// Register each page here; role definitions and navigation derive their access keys from this catalog.
(function(root){
 const pages=[
  {key:'pipeline',label:'Pipeline',permission:'pipeline'},
  {key:'closedDeals',label:'Won / Lost',permission:'pipeline'},
  {key:'clients',label:'Clients',permission:'clients'},
  {key:'activities',label:'Activities',permission:'activities'},
  {key:'calendar',label:'Calendar',permission:'calendar',requires:'activities',defaultOn:true},
  {key:'automations',label:'Automations',permission:'automations'},
  {key:'inbox',label:'Inbox',permission:'inbox',defaultOn:true},
  {key:'marketingCampaigns',label:'Marketing Campaigns',permission:null,adminOnly:true},
  {key:'insights',label:'Insights',permission:'insights',requires:'pipeline',defaultOn:true},
  {key:'settings',label:'Settings (workspace administration)',permission:'settings'},
  {key:'team',label:'Teams and Roles',permission:'team',adminOnly:true}
 ];
 const extra=[{key:'insights_manage',label:'Insights — edit reports',requires:'insights',defaultOn:true}];
 const definitions=[...new Map(pages.filter(p=>p.permission).map(p=>[p.permission,{key:p.permission,label:p.permission==='pipeline'?'Pipeline & Won / Lost':p.label,requires:p.requires,defaultOn:!!p.defaultOn,adminOnly:!!p.adminOnly}])).values(),...extra];
 function allowed(flags,key){const def=definitions.find(d=>d.key===key);if(!def)return false;return (!def.requires||allowed(flags,def.requires))&&(def.defaultOn?flags?.[key]!==false:flags?.[key]===true)}
 function clean(input,existing={}){if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Provide role permissions');const out={...existing};for(const d of definitions){if(Object.hasOwn(input,d.key)){if(typeof input[d.key]!=='boolean')throw Error('Invalid permission flag');out[d.key]=input[d.key]}}for(const d of definitions)if(d.requires&&out[d.key]===true&&!allowed(out,d.requires))throw Error(d.label+' requires '+d.requires+' access.');return out}
 const api={pages,definitions,allowed,clean};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.crmPermissionCatalog=api;
})(typeof window!=='undefined'?window:globalThis);

window.mountNativeCrmOwner=function(ownerRoot){
let nativePage='users',ownerBundles=null,backupRefreshTimer=null;
let ownerSearchTerm='',ownerAccessFilter='all';
const ownerPortalApi=['','api','admin','products','crm'].join('/');
let ownerUser=null,companyRows=[],selectedCompany=null,ownerTab='users',ownerRoles=[],ownerDrawer=null,trialRows=[],archivedWorkspaces=[];
const O$=s=>ownerRoot.querySelector(s);
const Oesc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const Odate=v=>v?new Date(v).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const Oapi=async(path,opts={})=>{const r=await fetch(ownerPortalApi+path,{...opts,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(opts.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||'Request failed');return d};
const Opost=(p,v)=>Oapi(p,{method:'POST',body:JSON.stringify(v)});
const Opatch=(p,v)=>Oapi(p,{method:'PATCH',body:JSON.stringify(v)});
const Odel=p=>Oapi(p,{method:'DELETE'});
function Otoast(message){const n=document.createElement('div');n.className='crm-owner-toast';n.textContent=message;ownerRoot.append(n);setTimeout(()=>n.remove(),2600)}
function OrenderLoading(message){ownerRoot.innerHTML='<div class="owner-loading">'+Oesc(message)+'</div>'}
function Ofield(label,name,type='text',value='',required=false){return '<div class="field"><label>'+label+'</label><input name="'+name+'" type="'+type+'" value="'+Oesc(value)+'" '+(required?'required':'')+'></div>'}
function Oselect(label,name,options,selected){return '<div class="field"><label>'+label+'</label><select name="'+name+'">'+options.map(x=>'<option value="'+Oesc(x.value??x)+'" '+((x.value??x)===selected?'selected':'')+'>'+Oesc(x.label??x)+'</option>').join('')+'</select></div>'}
function OcloseDrawer(){if(ownerDrawer){ownerDrawer.remove();ownerDrawer=null}}
function OopenDrawer(title,subtitle,body){OcloseDrawer();const shade=document.createElement('div');shade.className='owner-drawer-shade';shade.onclick=e=>{if(e.target===shade)OcloseDrawer()};shade.innerHTML='<aside class="owner-drawer"><header><div><h2>'+title+'</h2><p>'+subtitle+'</p></div><button class="icon-button" id="ownerDrawerClose">×</button></header><div class="owner-drawer-body">'+body+'</div></aside>';ownerRoot.append(shade);ownerDrawer=shade;shade.querySelector('#ownerDrawerClose').onclick=OcloseDrawer;return shade}
function OloginGate(message='Website owner authorization is required.'){ownerUser=null;ownerRoot.innerHTML='<div class="card owner-login"><h1>CRM Owner Console</h1><p class="muted">'+Oesc(message)+'</p><p><a class="btn primary" href="/admin#crmOwner" target="_top">Return to website admin portal</a></p></div>';}
async function Oinit(){try{sessionStorage.removeItem('ownerConsoleToken');const me=await Oapi('/me');ownerUser=me.user;if(ownerUser.role!=='platform_owner')return OloginGate('Website owner access is required.');await OloadCompanies()}catch(e){OloginGate(e.message)}}
async function OloadCompanies(){const [r,t]=await Promise.all([Oapi('/platform/companies'),Oapi('/platform/trial-requests')]);companyRows=r.companies||[];archivedWorkspaces=r.archivedWorkspaces||[];trialRows=t.requests||[];Orender()}
function Ostat(label,value,sub){return '<div class="stat"><small>'+label+'</small><strong>'+value+'</strong><small>'+sub+'</small></div>'}
function Opage(){return nativePage}
function Onav(){return '<nav class="owner-page-nav" aria-label="Owner console pages">'+[['users','Accounts &amp; users'],['pricing','Packages &amp; pricing'],['backups','Deletion &amp; backups'],['finance','Company Office Finance']].map(([key,label])=>'<button type="button" class="btn '+(Opage()===key?'primary':'light')+'" data-crm-owner-page="'+key+'">'+label+'</button>').join('')+'<button type="button" class="btn light" id="ownerRefresh">↻ Refresh</button></nav>'}
function OwireHeader(){O$('#ownerRefresh').onclick=()=>OloadCompanies().catch(e=>Otoast(e.message));ownerRoot.querySelectorAll('[data-crm-owner-page]').forEach(btn=>btn.onclick=()=>{nativePage=btn.dataset.crmOwnerPage;OcloseDrawer();Orender()})}
function Orender(){if(backupRefreshTimer){clearTimeout(backupRefreshTimer);backupRefreshTimer=null}if(!ownerRoot.isConnected)return;ownerRoot.innerHTML='<div class="owner-shell">'+Onav()+'<div class="owner-content">'+(Opage()==='finance'?'<section class="card owner-bundle-card" id="office-finance-owner"><p>Loading finance connection…</p></section>':Opage()==='pricing'?'<section class="card owner-bundle-card" id="ownerBundleSettings"><p>Loading feature bundles…</p></section>':Opage()==='backups'?'<section class="card owner-table-card" id="ownerDeletionBackups"><div class="owner-card-head"><div><h2>Deletion &amp; backups</h2><p>Review cleanup of stored backup copies after an account is deleted.</p></div></div><p class="owner-empty">Loading cleanup status…</p></section>':'<div class="owner-heading"><div><h1>Accounts &amp; users</h1><p>Manage company access, subscriptions and users.</p></div><button class="btn primary" id="ownerAddCompany">＋ Add company</button></div><div class="owner-stats">'+Ostat('Companies',Ogroups().length,'Registered companies')+Ostat('Active workspaces',companyRows.filter(c=>c.is_active).length,'Access enabled')+Ostat('Total users',companyRows.reduce((n,c)=>n+(+c.user_count||0),0),'Across all companies')+Ostat('Suspended workspaces',companyRows.filter(c=>!c.is_active).length,'Data retained')+'</div><section class="card owner-table-card"><div class="owner-card-head"><div><h2>Company accounts</h2><p>Expand an account to manage users, billing or permanent deletion.</p></div><div class="owner-account-filters"><input id="ownerCompanySearch" class="search" placeholder="Search companies or users…" value="'+Oesc(ownerSearchTerm)+'"><select id="ownerAccessFilter" aria-label="Filter workspace access">'+[['all','All accounts'],['active','Active'],['suspended','Suspended'],['pending','Pending']].map(([v,label])=>'<option value="'+v+'" '+(ownerAccessFilter===v?'selected':'')+'>'+label+'</option>').join('')+'</select></div></div><div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>COMPANY</th><th>USERS</th><th>ACCOUNT OWNER</th><th>BILLING STATUS</th><th>NEXT PAYMENT</th><th>LAST LOGIN</th><th>ACCESS</th></tr></thead><tbody>'+OgroupRows()+'</tbody></table></div>'+(companyRows.length||trialRows.length?'':'<div class="owner-empty">No company accounts or applications yet.</div>')+'</section>'+OarchiveSection()+(selectedCompany?Opanel():'') )+'</div></div>';OwireHeader();if(Opage()==='finance'){Ofinance();return}if(Opage()==='pricing'){ownerBundles?.render();return}if(Opage()==='backups'){OloadDeletionBackups();return}Owire()}
const expandedCompanyGroups=new Set();
function Ogroups(){
 const groups=new Map();
 for(const c of companyRows){
  const key=c.domain?'domain:'+c.domain:'workspace:'+c.id;
  if(!groups.has(key))groups.set(key,{key,name:c.name,domain:c.domain||'',workspaces:[]});
  groups.get(key).workspaces.push(c);
 }
 return [...groups.values()];
}
function Oday(v){return v?String(v).slice(0,10):'Not set'}
function ObillLabel(c){return c.billing_status==='paid'?(c.next_payment_date&&c.next_payment_date>new Date().toISOString().slice(0,10)?'Paid':'Payment overdue'):({admin:'Admin · Unlimited',trial:'Trial',payment_due:'Payment due',cancelled:'Cancelled',unconfigured:'Not configured'})[c.billing_status]||'Not configured'}
function Ocontact(c){return (c.members||[]).find(u=>u.id===c.billing_owner_user_id)}
function OtrialFor(u){return trialRows.find(t=>t.user_id===u.id&&t.company_id===u.company_id)}
function OappRow(t){
 const id=Oesc(t.id);
 return '<div class="owner-pending-row"><div><b>'+Oesc(t.full_name)+'</b><small>'+Oesc(t.email)+(t.phone?' · '+Oesc(t.phone):'')+'</small></div><div>'+Oesc(t.requested_plan||'')+'<small>'+Oesc(t.billing_period||'')+' · Applied '+Odate(t.created_at)+'</small></div><div><select aria-label="Application status" data-owner-trial-status="'+id+'">'+['new','contacted','closed'].map(k=>'<option value="'+k+'" '+(k===t.status?'selected':'')+'>'+k+'</option>').join('')+'</select></div><button class="btn primary" data-owner-trial-activate="'+id+'">Activate &amp; email</button><button class="btn small owner-danger" data-owner-delete-kind="application" data-owner-delete-id="'+id+'">Delete application</button></div>';
}
function OmemberRow(c,u){
 const t=OtrialFor(u),protectedUser=u.role==='platform_owner',pending=!u.email_verified_at;
 const entitled=c.billing_status==='admin'?true:c.billing_status==='paid'?c.next_payment_date>new Date().toISOString().slice(0,10):!u.trial_ends_at||new Date(u.trial_ends_at)>new Date();
 const status=!c.is_active?'Workspace suspended':pending?'Setup pending':!u.is_active||u.trial_active===false?'Disabled':!entitled?'Expired':'Active';
 const roles=(c.roles||[]).filter(r=>r.role_key!=='platform_owner');
 const role=protectedUser?'Platform owner':'<select aria-label="Role for '+Oesc(u.full_name)+'" data-inline-role="'+Oesc(u.id)+'">'+roles.map(r=>'<option value="'+Oesc(r.role_key)+'" '+(r.role_key===u.role?'selected':'')+'>'+Oesc(r.label)+'</option>').join('')+'</select>';
 const access=protectedUser?'Protected':pending?(t?'<label class="switch"><input type="checkbox" aria-label="Pending trial access" data-owner-trial-active="'+Oesc(t.id)+'" '+(t.is_active?'checked':'')+'><span></span></label>':'Awaiting verification'):'<label class="switch"><input type="checkbox" aria-label="User access" data-inline-user="'+Oesc(u.id)+'" '+(u.is_active&&u.trial_active!==false?'checked':'')+'><span></span></label>';
 return '<tr><td><b>'+Oesc(u.full_name)+'</b>'+(c.billing_owner_user_id===u.id?' <span class="status-pill completed">Account owner</span>':'')+'<small>'+Oesc(u.email)+' · '+(pending?'Verification pending':'Verified')+'</small>'+(t?.phone?'<small>'+Oesc(t.phone)+'</small>':'')+'</td><td>'+role+'</td><td><b '+(u.trial_ends_at?'data-owner-trial-countdown="'+Oesc(t?.id||u.id)+'" data-end="'+Oesc(u.trial_ends_at)+'"':'')+'>'+(u.trial_ends_at?Oremaining(u.trial_ends_at):'No trial')+'</b>'+(u.trial_ends_at?'<small>Ends '+Odate(u.trial_ends_at)+'</small>':'')+(t?'<button class="text-button" data-trial-edit="'+Oesc(t.id)+'">Edit expiry</button>':'')+'</td><td>'+Odate(u.last_login_at)+'</td><td>'+access+'<small>'+Oesc(status)+'</small></td><td>'+(pending?(t?'<button class="btn small" data-owner-trial-resend="'+Oesc(t.id)+'" '+(!t.is_active?'disabled':'')+'>Resend setup</button>':'<button class="btn small" data-inline-resend="'+Oesc(u.id)+'">Resend invite</button>'):'<span class="muted">Password set</span>')+(!protectedUser?'<button class="text-button owner-danger owner-delete-link" data-owner-delete-kind="user" data-owner-delete-id="'+Oesc(u.id)+'">Delete permanently</button>':'')+'</td></tr>';
}
function OgroupRows(){
 const groups=Ogroups(),pending=trialRows.filter(t=>!t.company_id);
 const domainOf=t=>t.domain||'';
 for(const t of pending){const d=domainOf(t),g=groups.find(g=>g.domain&&g.domain===d);if(g)(g.pending||(g.pending=[])).push(t);else{const key='application:'+(d||t.id);let p=groups.find(g=>g.key===key);if(!p){p={key,name:t.company,domain:'',workspaces:[],pending:[]};groups.push(p)}p.pending.push(t)}}
 const last=(rows,key)=>rows.map(r=>r[key]).filter(Boolean).sort((a,b)=>new Date(b)-new Date(a))[0];
 return groups.map(g=>{
  const rows=g.workspaces,open=expandedCompanyGroups.has(g.key),members=rows.flatMap(c=>c.members||[]),applications=g.pending||[],primary=rows[0],contact=primary&&Ocontact(primary);
  const active=rows.filter(c=>c.is_active).length,search=[g.name,g.domain,...rows.map(c=>c.name),...members.map(u=>u.email+' '+u.full_name),...applications.map(t=>t.email+' '+t.full_name)].join(' ').toLowerCase();
  const head='<tr data-owner-group="'+Oesc(g.key)+'" data-search="'+Oesc(search)+'" data-active="'+active+'" data-suspended="'+(rows.length-active)+'" data-pending="'+applications.length+'"><td><button class="owner-group-toggle" aria-expanded="'+open+'">'+(open?'▾':'▸')+' '+Oesc(g.name)+'</button><small class="owner-trial-company">'+Oesc(g.domain||(!rows.length?'Application awaiting activation':'Company domain unavailable'))+(rows.length>1?' · '+rows.length+' legacy workspaces':'')+'</small></td><td>'+members.length+'<small class="owner-trial-company">'+rows.reduce((n,c)=>n+Number(c.active_users||0),0)+' active'+(applications.length?' · '+applications.length+' pending':'')+'</small></td><td>'+(contact?Oesc(contact.full_name)+'<small class="owner-trial-company">'+Oesc(contact.email)+'</small>':'Not assigned')+'</td><td>'+(primary?Oesc(ObillLabel(primary))+'<small class="owner-trial-company">'+Oesc(primary.billing_plan||primary.trial_plan||'')+' '+Oesc(primary.billing_cycle||primary.trial_billing_period||'')+'</small>':'Pending application')+'</td><td>'+(primary?Oday(primary.next_payment_date):'—')+'</td><td>'+Odate(last(rows,'last_login'))+'</td><td><span class="status-pill '+(active?'completed':'upcoming')+'">'+(!rows.length?'Pending':active===rows.length?'Active':active?'Mixed':'Suspended')+'</span></td></tr>';
  if(!open)return head;
  return head+'<tr class="owner-group-detail" data-group-parent="'+Oesc(g.key)+'"><td colspan="7">'+rows.map(c=>'<div class="owner-account-detail"><div class="owner-workspace-head"><b>'+Oesc(c.name)+'</b><button class="btn" data-billing-edit="'+Oesc(c.id)+'">Billing &amp; account owner</button><button class="btn" data-inline-add="'+Oesc(c.id)+'">＋ Add user</button><button class="btn" data-inline-roles="'+Oesc(c.id)+'">Manage permissions</button>'+OjoinButton(c,rows)+''+(c.id===ownerUser.company_id||(c.members||[]).some(u=>u.role==='platform_owner')?'<small>Protected workspace</small>':'<label class="switch"><input type="checkbox" data-owner-company-active="'+Oesc(c.id)+'" '+(c.is_active?'checked':'')+' aria-label="Workspace access"><span></span></label><small>'+(c.is_active?'Access enabled':'Suspended · data retained')+'</small><button class="btn small owner-danger" data-owner-delete-kind="workspace" data-owner-delete-id="'+Oesc(c.id)+'">Delete workspace</button>')+'</div><div class="owner-account-meta"><span>Billing contact: '+Oesc(Ocontact(c)?.email||'Not assigned')+'</span><span>Next payment: '+Oday(c.next_payment_date)+'</span><span>Last activity: '+Odate(c.last_activity_at)+'</span><span>'+Oesc(ObillLabel(c))+'</span></div><div class="owner-table-wrap"><table class="owner-table owner-member-table"><thead><tr><th>USER / CONTACT</th><th>PERMISSION</th><th>INDIVIDUAL TRIAL</th><th>LAST LOGIN</th><th>USER ACCESS</th><th>ACTIONS</th></tr></thead><tbody>'+(c.members||[]).map(u=>OmemberRow(c,u)).join('')+'</tbody></table></div></div>').join('')+(applications.length?'<div class="owner-account-detail"><h3>Pending applications</h3>'+applications.map(OappRow).join('')+'</div>':'')+'</td></tr>';
 }).join('');
}
function ObillingDrawer(id){
 const c=companyRows.find(x=>x.id===id);if(!c)return;
 const options=[{value:'',label:'Not assigned'},...(c.members||[]).filter(u=>u.email_verified_at&&u.is_active).map(u=>({value:u.id,label:u.full_name+' · '+u.email}))];
 const body='<form id="ownerBillingForm">'+Oselect('Account owner / billing contact','billing_owner_user_id',options,c.billing_owner_user_id||'')+Oselect('Subscription plan','billing_plan',[{value:'',label:'Not selected'},{value:'core',label:'Core'},{value:'growth',label:'Growth'}],c.billing_plan||c.trial_plan||'')+Oselect('Billing cycle','billing_cycle',[{value:'',label:'Not selected'},{value:'monthly',label:'Monthly'},{value:'annual',label:'Annual'}],c.billing_cycle||c.trial_billing_period||'')+Oselect('Billing status','billing_status',[{value:'unconfigured',label:'Not configured'},{value:'trial',label:'Trial'},{value:'paid',label:'Paid subscription'},{value:'admin',label:'Admin · Unlimited'},{value:'payment_due',label:'Payment due (tracking only)'},{value:'cancelled',label:'Cancelled (tracking only)'}],c.billing_status||'unconfigured')+Ofield('Next payment / renewal date (UTC)','next_payment_date','date',c.next_payment_date||'')+'<p class="owner-notice">A paid subscription applies one plan and renewal date to all enabled users. Paid access ends at 00:00 UTC on that date unless renewed. Admin access includes all package features with no renewal date. Other billing statuses do not change individual trial dates. Workspace and user suspension remain separate. No payments or emails are sent.</p><div class="form-actions"><button type="button" class="btn" id="ownerCancel">Cancel</button><button class="btn primary">Save account billing</button></div><p id="ownerBillingError" role="alert"></p></form>';
 const el=OopenDrawer('Billing &amp; account owner',Oesc(c.name),body);el.querySelector('#ownerCancel').onclick=OcloseDrawer;el.querySelector('#ownerBillingForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('.primary');b.disabled=true;try{await Opatch('/platform/companies/'+id+'/billing',Object.fromEntries(new FormData(e.target)));OcloseDrawer();await OloadCompanies();Otoast('Account billing saved')}catch(err){el.querySelector('#ownerBillingError').textContent=err.message;b.disabled=false}};
}
function OtrialExpiryDrawer(id){
 const t=trialRows.find(t=>t.id===id);if(!t)return;
 const d=new Date(t.trial_ends_at),local=Number.isFinite(+d)?new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16):'';
 const el=OopenDrawer('Edit individual trial',Oesc(t.full_name),'<form id="ownerExpiryForm">'+Ofield('Trial expires (your local time)','trial_ends_at','datetime-local',local,true)+'<p class="muted">Changes only this user’s original trial expiry. Shared subscription renewal dates remain unchanged.</p><div class="form-actions"><button type="button" id="ownerCancel" class="btn">Cancel</button><button class="btn primary">Save expiry</button></div><p id="ownerExpiryError" role="alert"></p></form>');
 el.querySelector('#ownerCancel').onclick=OcloseDrawer;el.querySelector('#ownerExpiryForm').onsubmit=async e=>{e.preventDefault();try{await Opatch('/platform/trial-requests/'+id+'/expiry',{trial_ends_at:new Date(e.target.elements.trial_ends_at.value).toISOString()});OcloseDrawer();await OloadCompanies();Otoast('Trial expiry saved')}catch(err){el.querySelector('#ownerExpiryError').textContent=err.message}};
}
function OjoinTargets(source,rows){
 if(!source.domain)return [];
 return rows.filter(c=>c.id!==source.id&&c.is_active&&c.domain===source.domain&&(c.members||[]).some(u=>u.email_verified_at&&u.is_active&&['admin','platform_owner'].includes(u.role)));
}
function OjoinButton(c,rows){
 const members=c.members||[],u=members[0],trial=trialRows.find(t=>t.company_id===c.id&&t.user_id===u?.id);
 if(members.length!==1||!u?.email_verified_at||u.role==='platform_owner'||!trial||!OjoinTargets(c,rows).length)return '';
 return '<button class="btn" data-owner-join-trial="'+Oesc(trial.id)+'">Join existing workspace</button>';
}
function OjoinDrawer(id){
 const trial=trialRows.find(t=>t.id===id),source=companyRows.find(c=>c.id===trial?.company_id);if(!source)return;
 const choices=OjoinTargets(source,companyRows);
 const body='<p class="owner-notice">Approve this verified user to access another workspace from the same company. They join as Standard; their password and trial expiry stay unchanged. CRM records and their IDs are preserved during consolidation. If conflicting records or unsupported integration data are found, the transaction is rolled back. Ask users to sign in again after joining.</p><form id="ownerJoinForm">'+Oselect('Destination workspace','targetCompanyId',choices.map(c=>({value:c.id,label:c.name+' · '+c.slug})),choices[0]?.id)+'<label class="check-row"><input type="checkbox" name="authorization" required> I confirm this user is authorized to access the destination company’s CRM.</label><div class="form-actions"><button type="button" class="btn" id="ownerCancel">Cancel</button><button class="btn primary">Approve &amp; join</button></div><p id="ownerJoinError" role="status"></p></form>';
 const el=OopenDrawer('Join verified company user',Oesc(trial.full_name)+' · '+Oesc(trial.email),body);el.querySelector('#ownerCancel').onclick=OcloseDrawer;
 el.querySelector('#ownerJoinForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button[type="submit"],button.btn.primary'),error=el.querySelector('#ownerJoinError');b.disabled=true;try{const result=await Opost('/platform/trial-requests/'+id+'/join-workspace',{targetCompanyId:e.target.elements.targetCompanyId.value,confirm:e.target.elements.authorization.checked});OcloseDrawer();selectedCompany=result.company_id;ownerTab='users';await OloadCompanies();Otoast(result.message)}catch(err){error.textContent=err.message;b.disabled=false}};
}
function OarchiveSection(){
 if(!archivedWorkspaces.length)return '';
 return '<section class="card owner-trials-card"><div class="owner-card-head"><div><h2>Archived workspaces</h2><p>Previous workspace configuration retained after an approved user join. Joined users appear automatically in CRM deal-owner, client-owner and activity assignment lists.</p></div></div><div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>ARCHIVED WORKSPACE</th><th>JOINED INTO</th><th>ARCHIVED ON</th></tr></thead><tbody>'+archivedWorkspaces.map(c=>'<tr><td>'+Oesc(c.name)+'<small class="owner-trial-company">'+Oesc(c.slug)+'</small></td><td>'+Oesc(c.target_name)+'</td><td>'+Odate(c.merged_at)+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function Oremaining(end){
 if(!end)return 'Not started';
 const diff=new Date(end).getTime()-Date.now();if(!Number.isFinite(diff))return 'Not started';
 const days=Math.ceil(diff/86400000);return days>0?days+' day'+(days===1?'':'s')+' left':'Expired';
}
function Opanel(){const c=companyRows.find(x=>x.id===selectedCompany);if(!c)return'';return '<section class="card owner-panel"><div class="owner-card-head"><div><h2>'+Oesc(c.name)+'</h2><p>Company settings, user access and role configuration.</p></div><button class="btn" id="ownerCloseCompany">Close</button></div><div class="owner-panel-tabs"><button data-owner-tab="users" class="'+(ownerTab==='users'?'active':'')+'">Users</button><button data-owner-tab="roles" class="'+(ownerTab==='roles'?'active':'')+'">Roles & permissions</button></div><div id="ownerPanelBody" class="owner-panel-body"><div class="owner-empty">Loading…</div></div></section>'}

async function OdeleteDrawer(kind,id){
 const name={workspace:'workspace',user:'user',application:'application'}[kind];if(!name)return;
 const el=OopenDrawer('Delete '+name+' permanently','Review the impact before confirming.','<p class="owner-empty">Checking the account and related records…</p>');
 try{
  const p=await Oapi('/platform/deletion/'+kind+'/'+id);if(!el.isConnected)return;
  const total=p.counts.reduce((n,r)=>n+r.n,0),unlink=p.unlinked.reduce((n,r)=>n+r.n,0);
  const explanation=kind==='workspace'?'All records belonging to this workspace and its merged archives will be removed from the active CRM. Separate company workspaces and platform sales records are not deleted.':kind==='user'?'The login, linked trial, private settings and connections will be removed. Shared company deals, clients, files and history remain; matching current assignments will be cleared.':'The unprovisioned application and its linked processing records will be removed.';
  el.querySelector('.owner-drawer-body').innerHTML='<div class="owner-delete-warning"><strong>'+Oesc(p.label)+'</strong><p>'+Oesc(explanation)+'</p><p>Permanent deletion removes the account from the active CRM and erases its application archives. A background job then removes it from stored nightly backups. The Deletion &amp; backups page shows when that cleanup is verified complete. This action cannot be undone.</p></div><div class="owner-delete-counts"><div><b>'+total+'</b><small>Records to delete</small></div><div><b>'+unlink+'</b><small>Shared references to clear</small></div></div><details class="owner-delete-details"><summary>Review affected data</summary><ul>'+p.counts.map(r=>'<li>'+Oesc(r.tbl.replace(/_/g,' '))+' <b>'+r.n+'</b></li>').join('')+p.unlinked.map(r=>'<li>Clear '+Oesc(r.field)+' <b>'+r.n+'</b></li>').join('')+'</ul></details><form id="ownerPermanentDelete"><div class="field"><label for="ownerDeletePhrase">Type <b>DELETE</b> to confirm removal of '+Oesc(p.label)+'</label><input id="ownerDeletePhrase" name="confirmation" autocomplete="off" spellcheck="false" placeholder="DELETE" required></div><label class="owner-permission-row"><input type="checkbox" name="acknowledge" required> I understand this permanently removes the selected data and starts cleanup of its historical backup copies.</label><div class="form-actions"><button type="button" class="btn" id="ownerCancel">Cancel</button><button type="submit" class="btn owner-delete-confirm" disabled>Delete permanently</button></div><p id="ownerDeleteError" role="alert"></p></form>';
  const f=el.querySelector('#ownerPermanentDelete'),btn=f.querySelector('[type="submit"]');let busy=false;const update=()=>{btn.disabled=busy||f.elements.confirmation.value.trim().toUpperCase()!=='DELETE'||!f.elements.acknowledge.checked};
  f.oninput=update;f.onchange=update;el.querySelector('#ownerCancel').onclick=OcloseDrawer;
  f.onsubmit=async event=>{event.preventDefault();if(btn.disabled)return;busy=true;btn.disabled=true;try{const result=await Opost('/platform/deletion/'+kind+'/'+id,{confirmation:p.confirmation,acknowledge:f.elements.acknowledge.checked});selectedCompany=null;if(result.backupErasure)nativePage='backups';OcloseDrawer();await OloadCompanies();Otoast(result.backupErasure?'Account deleted. Historical backup cleanup is queued.':'Deleted from the active CRM and application archives.')}catch(e){el.querySelector('#ownerDeleteError').textContent=e.message;busy=false;update()}};
 }catch(e){if(el.isConnected)el.querySelector('.owner-drawer-body').innerHTML='<p class="owner-notice">'+Oesc(e.message)+'</p><button class="btn" id="ownerCancel">Close</button>';el.querySelector('#ownerCancel')?.addEventListener('click',OcloseDrawer)}
}
function OerasureStatus(status){
 const labels={pending:'Pending',running:'Cleaning backups',failed:'Needs attention',completed:'Completed'};
 const key=Object.hasOwn(labels,status)?status:'pending';
 return '<span class="owner-erasure-status" data-status="'+key+'">'+labels[key]+'</span>';
}
async function OloadDeletionBackups(){
 if(backupRefreshTimer){clearTimeout(backupRefreshTimer);backupRefreshTimer=null}
 const host=O$('#ownerDeletionBackups');if(!host)return;
 const results=await Promise.allSettled([Oapi('/platform/backup-erasures'),Oapi('/platform/deletion-archives')]);
 if(!host.isConnected||Opage()!=='backups')return;
 const jobs=results[0].status==='fulfilled'&&Array.isArray(results[0].value.erasures)?results[0].value.erasures:[];
 const archives=results[1].status==='fulfilled'&&Array.isArray(results[1].value.archives)?results[1].value.archives:[];
 const number=value=>Math.max(0,Number(value)||0);
 const rows=jobs.map(job=>'<tr><td><b>'+Oesc(({workspace:'Workspace',user:'User',application:'Application'})[job.targetKind]||'Account')+'</b><small class="owner-trial-company">'+Oesc(String(job.targetId||job.id||'').slice(0,8))+'</small></td><td>'+Odate(job.createdAt)+'</td><td>'+OerasureStatus(job.status)+(job.status==='failed'?'<small class="owner-erasure-error">Historical copies may still contain this account. '+Oesc(job.errorCode||'Cleanup needs review.')+'</small>':'')+'</td><td>'+number(job.objectsCompleted)+' / '+number(job.objectsTotal)+'</td><td>'+Odate(job.completedAt)+'</td></tr>').join('');
 const status=results[0].status==='rejected'?'<p class="owner-notice owner-erasure-notice" role="status">Backup cleanup status is unavailable. Refresh to try again.</p>':jobs.length?'<div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>DELETED ACCOUNT</th><th>REQUESTED</th><th>BACKUP CLEANUP</th><th>COPIES VERIFIED</th><th>COMPLETED</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="owner-empty">No historical backup cleanup requests yet.</p>';
 const old=results[1].status==='rejected'?'<p class="owner-empty">Legacy archives could not be loaded.</p>':archives.length?'<div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>TARGET</th><th>TYPE</th><th>CREATED</th><th>RECORDS</th><th>ARCHIVE</th></tr></thead><tbody>'+archives.map(r=>'<tr><td><b>'+Oesc(r.target_label)+'</b><small class="owner-trial-company">'+Oesc(String(r.id).slice(0,8))+'</small></td><td>'+Oesc(r.target_kind)+'</td><td>'+Odate(r.created_at)+'</td><td>'+(r.counts?.deleted||[]).reduce((n,x)=>n+number(x.n),0)+'</td><td><button type="button" class="btn small" data-owner-backup-id="'+Oesc(r.id)+'">Download JSON</button></td></tr>').join('')+'</tbody></table></div>':'<p class="owner-empty">No legacy deletion archives remain.</p>';
 host.innerHTML='<div class="owner-card-head"><div><h2>Deletion &amp; backups</h2><p>Disabled accounts retain their data. Permanent deletion removes live records and application archives, then cleans the account from stored nightly backups. Completion is shown after every stored copy is verified.</p></div></div>'+status+'<details class="owner-legacy-archives"><summary>Legacy application archives'+(archives.length?' ('+archives.length+')':'')+'</summary><p>Archives retained by earlier versions. Matching account records are erased when permanent deletion is confirmed.</p>'+old+'</details>';
 host.querySelectorAll('[data-owner-backup-id]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const id=b.dataset.ownerBackupId,response=await fetch(ownerPortalApi+'/platform/deletion-archives/'+id,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('Could not download backup');const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download='crm-deletion-backup-'+id+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){Otoast(e.message)}finally{b.disabled=false}});
 if(jobs.some(job=>['pending','running'].includes(job.status)))backupRefreshTimer=setTimeout(()=>{if(host.isConnected&&Opage()==='backups')OloadDeletionBackups()},15000);
}

function Owire(){
 ownerRoot.querySelectorAll('[data-owner-delete-kind]').forEach(b=>b.onclick=()=>OdeleteDrawer(b.dataset.ownerDeleteKind,b.dataset.ownerDeleteId));
 ownerRoot.querySelectorAll('[data-billing-edit]').forEach(b=>b.onclick=()=>ObillingDrawer(b.dataset.billingEdit));
 ownerRoot.querySelectorAll('[data-trial-edit]').forEach(b=>b.onclick=()=>OtrialExpiryDrawer(b.dataset.trialEdit));
 ownerRoot.querySelectorAll('[data-inline-role]').forEach(x=>x.onchange=async()=>{x.disabled=true;try{await Opatch('/platform/users/'+x.dataset.inlineRole,{role:x.value});await OloadCompanies();Otoast('Permission updated')}catch(e){Otoast(e.message);await OloadCompanies()}});
 ownerRoot.querySelectorAll('[data-inline-user]').forEach(x=>x.onchange=async()=>{x.disabled=true;try{if(!x.checked&&!confirm('Disable this user’s access without deleting their CRM records?')){x.checked=true;x.disabled=false;return}await Opatch('/platform/users/'+x.dataset.inlineUser+'/access',{is_active:x.checked});await OloadCompanies();Otoast('User access updated')}catch(e){Otoast(e.message);await OloadCompanies()}});
 ownerRoot.querySelectorAll('[data-inline-resend]').forEach(x=>x.onclick=async()=>{x.disabled=true;try{await Opost('/platform/users/'+x.dataset.inlineResend+'/resend-invite',{});Otoast('Invitation sent')}catch(e){Otoast(e.message)}finally{x.disabled=false}});
 ownerRoot.querySelectorAll('[data-inline-add]').forEach(b=>b.onclick=()=>{selectedCompany=b.dataset.inlineAdd;ownerRoles=companyRows.find(c=>c.id===selectedCompany)?.roles||[];OuserForm()});
 ownerRoot.querySelectorAll('[data-inline-roles]').forEach(b=>b.onclick=()=>{selectedCompany=b.dataset.inlineRoles;ownerTab='roles';Orender();O$('#ownerPanelBody')?.scrollIntoView({block:'nearest'})});
 ownerRoot.querySelectorAll('[data-owner-join-trial]').forEach(b=>b.onclick=()=>OjoinDrawer(b.dataset.ownerJoinTrial));
 ownerRoot.querySelectorAll('[data-owner-trial-status]').forEach(el=>el.onchange=async()=>{try{await Opatch('/platform/trial-requests/'+el.dataset.ownerTrialStatus,{status:el.value});await OloadCompanies();Otoast('Application status updated')}catch(err){Otoast(err.message);await OloadCompanies()}});
 ownerRoot.querySelectorAll('[data-owner-trial-activate]').forEach(el=>el.onclick=async()=>{if(!confirm('Activate this trial, join its company workspace or create one if needed, and email password setup instructions?'))return;el.disabled=true;try{const r=await Opost('/platform/trial-requests/'+el.dataset.ownerTrialActivate+'/activate',{});await OloadCompanies();Otoast(r.message||'Trial activated')}catch(err){Otoast(err.message);el.disabled=false}});
 ownerRoot.querySelectorAll('[data-owner-trial-active]').forEach(el=>el.onchange=async()=>{const enabled=el.checked;if(!enabled&&!confirm('Disable this CRM trial and block existing access?')){el.checked=true;return}el.disabled=true;try{const r=await Opost('/platform/trial-requests/'+el.dataset.ownerTrialActive+'/'+(enabled?'activate':'deactivate'),{});await OloadCompanies();Otoast(r.message||'Access updated')}catch(err){Otoast(err.message);await OloadCompanies()}});
 ownerRoot.querySelectorAll('[data-owner-trial-resend]').forEach(el=>el.onclick=async()=>{el.disabled=true;try{await Opost('/platform/trial-requests/'+el.dataset.ownerTrialResend+'/resend-invite',{});await OloadCompanies();Otoast('New setup email sent')}catch(err){Otoast(err.message);await OloadCompanies()}});
 O$('#ownerRefresh').onclick=OloadCompanies;O$('#ownerAddCompany').onclick=OcompanyForm;const s=O$('#ownerCompanySearch'),filter=O$('#ownerAccessFilter');const apply=()=>{ownerSearchTerm=s.value;ownerAccessFilter=filter.value;const v=ownerSearchTerm.trim().toLowerCase();ownerRoot.querySelectorAll('[data-owner-group]').forEach(r=>{r.hidden=!r.dataset.search.includes(v)||(ownerAccessFilter!=='all'&&Number(r.dataset[ownerAccessFilter])===0);ownerRoot.querySelectorAll('[data-group-parent]').forEach(d=>{if(d.dataset.groupParent===r.dataset.ownerGroup)d.hidden=r.hidden})})};s.oninput=apply;filter.onchange=apply;apply();ownerRoot.querySelectorAll('[data-owner-group]').forEach(r=>r.onclick=()=>{const k=r.dataset.ownerGroup;if(expandedCompanyGroups.has(k))expandedCompanyGroups.delete(k);else expandedCompanyGroups.add(k);Orender()});ownerRoot.querySelectorAll('[data-owner-open-workspace]').forEach(b=>b.onclick=()=>{selectedCompany=b.dataset.ownerOpenWorkspace;ownerTab='users';Orender();O$('#ownerPanelBody')?.scrollIntoView({block:'nearest'})});ownerRoot.querySelectorAll('[data-owner-company-active]').forEach(x=>x.onchange=async()=>{try{await Opatch('/platform/companies/'+x.dataset.ownerCompanyActive,{is_active:x.checked});await OloadCompanies();Otoast('Company access updated')}catch(e){Otoast(e.message)}});ownerRoot.querySelectorAll('[data-owner-tab]').forEach(x=>x.onclick=()=>{ownerTab=x.dataset.ownerTab;Orender();OloadPanel()});if(O$('#ownerCloseCompany'))O$('#ownerCloseCompany').onclick=()=>{selectedCompany=null;Orender()};if(O$('#ownerPanelBody'))OloadPanel()}
async function OloadPanel(){const body=O$('#ownerPanelBody');if(!body||!selectedCompany)return;try{if(ownerTab==='users'){const [u,r]=await Promise.all([Oapi('/platform/companies/'+selectedCompany+'/users'),Oapi('/platform/companies/'+selectedCompany+'/roles')]);ownerRoles=r.roles||[];body.innerHTML='<div class="owner-inline-actions"><button class="btn primary" id="ownerAddUser">＋ Add user</button></div><div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>USER</th><th>EMAIL</th><th>ROLE</th><th>LAST LOGIN</th><th>TRIAL</th><th>ACCESS</th><th></th></tr></thead><tbody>'+u.users.map(user=>'<tr><td><b>'+Oesc(user.full_name)+'</b></td><td>'+Oesc(user.email)+'<small class="owner-trial-company">'+(user.email_verified_at?'Verified business email':'Verification pending')+'</small></td><td><select data-owner-user-role="'+user.id+'">'+ownerRoles.map(r=>'<option value="'+Oesc(r.role_key)+'" '+(r.role_key===user.role?'selected':'')+'>'+Oesc(r.label)+'</option>').join('')+'</select></td><td>'+Odate(user.last_login_at)+'</td><td>'+(user.trial_ends_at?Oremaining(user.trial_ends_at)+'<small class="owner-trial-company">Ends '+Odate(user.trial_ends_at)+'</small>':'No trial')+'</td><td><label class="switch"><input type="checkbox" data-owner-user-active="'+user.id+'" '+(user.is_active?'checked':'')+'><span></span></label></td><td>'+(!user.email_verified_at?'<button class="text-button" data-owner-resend-invite="'+user.id+'">Resend invite</button> ':'')+''+(user.role==='platform_owner'?'Protected':'<button class="text-button owner-danger" data-owner-remove-user="'+user.id+'">Delete permanently</button>')+'</td></tr>').join('')+'</tbody></table></div>'+(u.users.length?'':'<div class="owner-empty">No users in this company.</div>');OwireUsers()}else{const r=await Oapi('/platform/companies/'+selectedCompany+'/roles');ownerRoles=r.roles||[];body.innerHTML='<div class="owner-inline-actions"><button class="btn primary" id="ownerAddRole">＋ Add role</button></div>'+ownerRoles.map(x=>'<div class="owner-role-item"><div><b>'+Oesc(x.label)+'</b><small>'+Oesc(x.role_key)+(x.is_system?' · Built-in':' · Custom')+' · '+Oesc(x.description||'')+'</small></div><button class="btn" data-owner-edit-role="'+x.id+'">Edit permissions</button></div>').join('');const add=O$('#ownerAddRole');if(add)add.onclick=()=>OroleForm();ownerRoot.querySelectorAll('[data-owner-edit-role]').forEach(b=>b.onclick=()=>OroleForm(b.dataset.ownerEditRole))}}catch(e){body.innerHTML='<div class="owner-empty">'+Oesc(e.message)+'</div>'}}
function OwireUsers(){ownerRoot.querySelectorAll('[data-owner-resend-invite]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await Opost('/platform/users/'+b.dataset.ownerResendInvite+'/resend-invite',{});Otoast(r.message||'Email invitation sent');await OloadPanel()}catch(e){Otoast(e.message);b.disabled=false}});const add=O$('#ownerAddUser');if(add)add.onclick=()=>OuserForm();ownerRoot.querySelectorAll('[data-owner-user-role]').forEach(x=>x.onchange=async()=>{try{await Opatch('/platform/users/'+x.dataset.ownerUserRole,{role:x.value});Otoast('Role updated')}catch(e){Otoast(e.message);OloadPanel()}});ownerRoot.querySelectorAll('[data-owner-user-active]').forEach(x=>x.onchange=async()=>{try{await Opatch('/platform/users/'+x.dataset.ownerUserActive,{is_active:x.checked});Otoast('User access updated')}catch(e){Otoast(e.message);OloadPanel()}});ownerRoot.querySelectorAll('[data-owner-remove-user]').forEach(x=>x.onclick=()=>OdeleteDrawer('user',x.dataset.ownerRemoveUser))}
function OuserForm(){const options=ownerRoles.map(r=>({value:r.role_key,label:r.label}));const body='<form id="ownerUserForm" class="owner-form-grid">'+Ofield('Full name','full_name','text','',true)+Ofield('Company email','email','email','',true)+Oselect('Role','role',options,'standard')+'<div class="form-actions owner-form-full"><button type="button" class="btn" id="ownerCancel">Cancel</button><button class="btn primary">Send verification invitation</button></div></form>';const el=OopenDrawer('Add company user','Create a login for '+Oesc(companyRows.find(x=>x.id===selectedCompany)?.name||'this company')+'.',body);el.querySelector('#ownerCancel').onclick=OcloseDrawer;el.querySelector('#ownerUserForm').onsubmit=async e=>{e.preventDefault();try{await Opost('/platform/companies/'+selectedCompany+'/users',Object.fromEntries(new FormData(e.target)));OcloseDrawer();selectedCompany=null;await OloadCompanies();Otoast('Invitation sent to company email')}catch(err){Otoast(err.message)}}}
async function OroleForm(id){const roles=(await Oapi('/platform/companies/'+selectedCompany+'/roles')).roles||[],role=id?roles.find(x=>x.id===id):{},p=role?.permissions||{},defs=window.crmPermissionCatalog.definitions,keys=defs.map(d=>d.key);const body='<form id="ownerRoleForm">'+Ofield('Role name','label','text',role.label||'',true)+(id?'':'<div class="field"><label>Role key</label><input name="role_key" pattern="[a-z][a-z0-9_]{1,40}" required></div>')+'<div class="field"><label>Description</label><textarea name="description" rows="2">'+Oesc(role.description||'')+'</textarea></div><div class="owner-permissions">'+defs.map(d=>'<label class="owner-permission-row"><input type="checkbox" name="perm_'+d.key+'" '+((id?window.crmPermissionCatalog.allowed(p,d.key):d.defaultOn&&!d.requires)?'checked':'')+'> '+Oesc(d.label)+'</label>').join('')+'</div><div class="form-actions"><button type="button" class="btn" id="ownerCancel">Cancel</button><button class="btn primary">Save role</button></div></form>';const el=OopenDrawer(id?'Edit role':'Create role','Configure the capabilities available to users with this role.',body);el.querySelector('#ownerCancel').onclick=OcloseDrawer;el.querySelector('#ownerRoleForm').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),permissions={};keys.forEach(k=>permissions[k]=e.target.elements['perm_'+k].checked);const v={label:f.label,description:f.description,permissions};try{if(id)await Opatch('/platform/roles/'+id,v);else await Opost('/platform/companies/'+selectedCompany+'/roles',{...v,role_key:f.role_key});OcloseDrawer();await OloadCompanies();Otoast('Role saved')}catch(err){Otoast(err.message)}}}
function OcompanyForm(){const body='<form id="ownerCompanyForm" class="owner-form-grid">'+Ofield('Company name','name','text','',true)+Ofield('First administrator name','admin_name','text','',true)+Ofield('Administrator company email','email','email','',true)+'<div class="form-actions owner-form-full"><button type="button" class="btn" id="ownerCancel">Cancel</button><button class="btn primary">Create workspace</button></div></form>';const el=OopenDrawer('Create company workspace','Create a separate customer tenant and its first company administrator.',body);el.querySelector('#ownerCancel').onclick=OcloseDrawer;el.querySelector('#ownerCompanyForm').onsubmit=async e=>{e.preventDefault();try{const result=await Opost('/platform/companies',Object.fromEntries(new FormData(e.target)));OcloseDrawer();await OloadCompanies();Otoast(result.message||'Company workspace created')}catch(err){Otoast(err.message)}}}
(function(){
  'use strict';
  let matrix=null,features=[],pricing=null;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function render(){
    const node=ownerRoot.querySelector('#ownerBundleSettings');if(!node)return;
    node.innerHTML='<p class="muted">Loading bundle capabilities…</p>';
    try{
      const result=await Oapi('/platform/bundle-features');
      if(!ownerRoot.querySelector('#ownerBundleSettings'))return;
      matrix=result.matrix;features=result.features;pricing=result.pricing;
      const categories=[...new Set(features.map(f=>f.category||'Other'))];
      node.innerHTML='<div class="owner-bundle-heading"><div><h2>CRM packages & pricing</h2><p>Set monthly prices, annual discount and exactly which capabilities each package includes. Changes apply only after you save.</p></div><button id="ownerBundleSave" type="button" class="btn primary">Save all package changes</button></div>'+
       '<div class="owner-bundle-pricing"><div class="owner-bundle-price-field"><label for="ownerPriceCore">Core · Monthly price (USD / user)</label><div class="owner-price-input"><span>$</span><input id="ownerPriceCore" type="number" min="1" max="100000" step="0.01" value="'+(pricing.coreMonthlyCents/100).toFixed(2)+'"></div></div>'+
       '<div class="owner-bundle-price-field"><label for="ownerPriceGrowth">Growth · Monthly price (USD / user)</label><div class="owner-price-input"><span>$</span><input id="ownerPriceGrowth" type="number" min="1" max="100000" step="0.01" value="'+(pricing.growthMonthlyCents/100).toFixed(2)+'"></div></div>'+
       '<div class="owner-bundle-price-field"><label for="ownerAnnualDiscount">Annual-contract discount (%)</label><div class="owner-price-input"><input id="ownerAnnualDiscount" type="number" min="0" max="75" step="1" value="'+pricing.annualDiscountPercent+'"><span>%</span></div></div></div>'+
       '<p class="owner-bundle-preview" id="ownerPricePreview"></p>'+
       '<div class="owner-bundle-filter"><strong>Included capabilities</strong><input id="ownerFeatureSearch" type="search" placeholder="Search calendar, meetings, workflows…" aria-label="Search bundle capabilities"><span id="ownerBundleCounts">'+features.length+' available capabilities</span></div>'+
       '<div class="owner-bundle-scroll"><table class="owner-bundle-table"><thead><tr><th>FEATURE / CAPABILITY</th><th>CORE</th><th>GROWTH</th></tr></thead><tbody>'+
       categories.map(category=>'<tr class="owner-bundle-group-row"><td colspan="3">'+esc(category)+'</td></tr>'+features.filter(f=>(f.category||'Other')===category).map(f=>'<tr class="owner-bundle-feature-row" data-feature-label="'+esc(f.label.toLowerCase())+'" data-feature-group="'+esc(category.toLowerCase())+'"><td><strong>'+esc(f.label)+'</strong></td><td><label class="owner-bundle-check"><input type="checkbox" data-owner-feature="'+esc(f.key)+'" data-owner-plan="core" '+(matrix[f.key]?.core?'checked':'')+'><span class="sr-only">Include '+esc(f.label)+' in Core</span></label></td><td><label class="owner-bundle-check"><input type="checkbox" data-owner-feature="'+esc(f.key)+'" data-owner-plan="growth" '+(matrix[f.key]?.growth?'checked':'')+'><span class="sr-only">Include '+esc(f.label)+' in Growth</span></label></td></tr>').join('')).join('')+
       '</tbody></table></div><p id="ownerBundleStatus" role="status" class="muted">Changes are not applied until you select Save all package changes. No payments are collected through these controls.</p>';
      const readPricing=()=>{
       const parse=value=>Math.round(Number(value)*100);
       return {coreMonthlyCents:parse(node.querySelector('#ownerPriceCore').value),growthMonthlyCents:parse(node.querySelector('#ownerPriceGrowth').value),annualDiscountPercent:Number(node.querySelector('#ownerAnnualDiscount').value),currency:'USD'};
      };
      const preview=()=>{
       const p=readPricing(),percent=p.annualDiscountPercent;
       const usd=v=>Number.isFinite(v)?'$'+(v/100).toFixed(2):'—';
       node.querySelector('#ownerPricePreview').textContent='Annual pricing preview · Core '+usd(Math.round(p.coreMonthlyCents*(100-percent)/100))+'/user/month (billed '+usd(Math.round(p.coreMonthlyCents*(100-percent)/100)*12)+'/year) · Growth '+usd(Math.round(p.growthMonthlyCents*(100-percent)/100))+'/user/month (billed '+usd(Math.round(p.growthMonthlyCents*(100-percent)/100)*12)+'/year)';
      };
      const refreshCounts=()=>{const total=plan=>features.filter(f=>node.querySelector('[data-owner-feature="'+f.key+'"][data-owner-plan="'+plan+'"]')?.checked).length;node.querySelector('#ownerBundleCounts').textContent='Core '+total('core')+' · Growth '+total('growth')+' · '+features.length+' total'};
      preview();refreshCounts();
      ['ownerPriceCore','ownerPriceGrowth','ownerAnnualDiscount'].forEach(id=>node.querySelector('#'+id).addEventListener('input',()=>{preview();node.querySelector('#ownerBundleStatus').textContent='Unsaved pricing changes. Press Save all package changes to publish.'}));
      node.querySelector('#ownerFeatureSearch').addEventListener('input',event=>{
       const term=event.target.value.toLowerCase().trim();
       node.querySelectorAll('.owner-bundle-feature-row').forEach(row=>{row.hidden=!!term&&!(row.dataset.featureLabel.includes(term)||row.dataset.featureGroup.includes(term))});
       node.querySelectorAll('.owner-bundle-group-row').forEach(row=>{let sibling=row.nextElementSibling,hasVisible=false;while(sibling&&!sibling.classList.contains('owner-bundle-group-row')){if(!sibling.hidden)hasVisible=true;sibling=sibling.nextElementSibling}row.hidden=!hasVisible});
      });
      node.querySelectorAll('[data-owner-feature]').forEach(el=>el.addEventListener('change',()=>{
        if(el.dataset.ownerPlan==='core'&&el.checked){const growth=node.querySelector('[data-owner-feature="'+el.dataset.ownerFeature+'"][data-owner-plan="growth"]');if(growth)growth.checked=true;}
        if(el.dataset.ownerPlan==='growth'&&!el.checked){const core=node.querySelector('[data-owner-feature="'+el.dataset.ownerFeature+'"][data-owner-plan="core"]');if(core)core.checked=false;}
        refreshCounts();node.querySelector('#ownerBundleStatus').textContent='Unsaved changes. Review and press Save bundle settings.';
      }));
      node.querySelector('#ownerBundleSave').onclick=async()=>{
        const save=node.querySelector('#ownerBundleSave');const status=node.querySelector('#ownerBundleStatus');
        const payload={};for(const f of features)payload[f.key]={
          core:!!node.querySelector('[data-owner-feature="'+f.key+'"][data-owner-plan="core"]').checked,
          growth:!!node.querySelector('[data-owner-feature="'+f.key+'"][data-owner-plan="growth"]').checked
        };
        const nextPricing=readPricing();
        if(!Number.isSafeInteger(nextPricing.coreMonthlyCents)||!Number.isSafeInteger(nextPricing.growthMonthlyCents)||nextPricing.coreMonthlyCents<100||nextPricing.growthMonthlyCents<nextPricing.coreMonthlyCents||nextPricing.growthMonthlyCents>10000000||!Number.isInteger(nextPricing.annualDiscountPercent)||nextPricing.annualDiscountPercent<0||nextPricing.annualDiscountPercent>75){status.textContent='Check the prices and discount: Core must be at least $1, Growth cannot cost less than Core, and discount must be 0–75%.';return}
        if(!confirm('Save Core/Growth prices, annual discount, and package capabilities for all customers? Feature access changes take effect immediately.'))return;
        save.disabled=true;status.textContent='Saving bundle settings…';
        try{const result=await Oapi('/platform/bundle-features',{method:'PUT',body:JSON.stringify({matrix:payload,pricing:nextPricing})});matrix=result.matrix;pricing=result.pricing;status.textContent='Saved successfully. Public pricing and company feature access now use these settings.';Otoast('Bundle settings saved')}
        catch(e){status.textContent='Could not save changes: '+e.message}
        finally{save.disabled=false}
      };
    }catch(e){node.innerHTML='<p class="muted">Could not load bundle settings: '+esc(e.message)+'</p>'}
  }
  ownerBundles={render};
})();
function Ofinance(){
"use strict";
const root=ownerRoot.querySelector('#office-finance-owner');
const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const ownerPortalApi=["","api","admin","products","crm"].join("/");
const req=async(path,method="GET",body)=>{
 const response=await fetch(ownerPortalApi+"/platform/"+path,{method,credentials:"same-origin",
  headers:{"Content-Type":"application/json"},
  body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||"Request failed");return data;
};
const explain=e=>{root.innerHTML='<section><p class="notice error">'+esc(e.message)+'</p><p><a href="/admin#crmOwner" target="_top" style="color:#e7bf78">Open website admin portal</a> and return here.</p></section>'};
const brandLink='<a href="https://ai-office-web-production-10a6e521.up.railway.app/" target="_blank" rel="noopener noreferrer" style="color:#edc987">Open Company Office</a>';
async function show(){
 try{
  const b=await req("office-finance-binding");
  const options=b.verified_workspace?[b.verified_workspace]:[];
  const linked=b.binding?.status==="bound"?b.binding:null;
  root.innerHTML=
   '<section><h2>Current connection</h2>'+
   (linked?'<p class="notice">Linked to <strong>'+esc(linked.company_name)+'</strong> (workspace '+esc(linked.company_id)+'). Linked '+esc(new Date(linked.updated_at).toLocaleString("en-GB"))+'.</p>'+
     '<p>'+brandLink+'</p><div class="actions"><button type="button" id="disconnectLink" class="secondary">Disconnect</button></div>':
     '<p class="notice">No CRM workspace has been authorized. The Company Office cannot import client financial records until one is selected below.</p>')+'</section>'+
   '<section><h2>Authorize the internal company account</h2>'+
   (options.length?'<form id="financeLinkForm"><label>Select a verified company workspace<select name="company_id" required><option value="">Choose verified workspace</option>'+
    options.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+' · '+esc(c.slug||"")+' · '+esc(c.domain||"")+'</option>').join("")+'</select></label>'+
    '<p>The selection must be the provider\'s own Experts Group Plus account, not a client or a demo account.</p>'+
    '<label>Type CONNECT EXPERTSGP FINANCE to confirm<input name="confirmation" autocomplete="off" required placeholder="CONNECT EXPERTSGP FINANCE"></label>'+
    '<div class="actions"><button type="submit">Authorize Company Office</button></div><p id="linkFeedback" role="status"></p></form>':
    '<p class="notice error">No active workspace could be verified for expertsgp.com. Check User Management for the existing internal workspace and a verified, active expertsgp.com administrator. Do not create a duplicate workspace. No customer workspace is eligible.</p>')+'</section>';
  const form=ownerRoot.querySelector('#financeLinkForm');
  form?.addEventListener("submit",async e=>{
   e.preventDefault();const btn=form.querySelector("button"),feedback=ownerRoot.querySelector('#linkFeedback');btn.disabled=true;
   try{
    const values=new FormData(form),company=options.find(x=>x.id===values.get("company_id"));
    if(!company||!confirm("Connect ONLY the internal Experts Group Plus CRM workspace '"+company.name+"' to Company Office financial reporting?"))return;
    await req("office-finance-binding","POST",{company_id:company.id,company_name:company.name,confirmation:values.get("confirmation")});
    await show();
   }catch(error){feedback.textContent=error.message;btn.disabled=false;}
  });
  ownerRoot.querySelector('#disconnectLink')?.addEventListener("click",async()=>{
   const value=prompt("To revoke Company Office financial access, type DISCONNECT EXPERTSGP FINANCE:");
   if(value!=="DISCONNECT EXPERTSGP FINANCE")return;
   try{await req("office-finance-binding/disconnect","POST",{confirmation:value});await show();}
   catch(error){alert(error.message);}
  });
 }catch(error){explain(error);}
}
show();
}
Oinit();const countdown=setInterval(()=>{if(!ownerRoot.isConnected){clearInterval(countdown);return;}ownerRoot.querySelectorAll('[data-owner-trial-countdown]').forEach(el=>el.textContent=Oremaining(el.dataset.end));},60000);
};
