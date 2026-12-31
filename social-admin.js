'use strict';
const {host}=require('./social-upstream');
const uuid='[a-f0-9-]{36}';
function permitted(admin){return !!admin&&(admin.role==='owner'||(admin.pages||[]).includes('socialOwner'))}
function allowed(s,method){return s==='overview'&&method==='GET'||s==='workspaces'&&method==='POST'||new RegExp('^(workspaces|users)/'+uuid+'$').test(s)&&method==='PATCH'||new RegExp('^(workspaces/'+uuid+'/users|users/'+uuid+'/recovery)$').test(s)&&method==='POST'}
async function ownerRequest(s,method,actor,body,request=fetch){
 const key=process.env.SOCIAL_OWNER_BRIDGE_KEY;
 if(!key||key.length<32||!actor)throw Object.assign(Error('Social owner integration is not configured.'),{status:503});
 const opts={method,headers:{'x-social-owner-key':key,'x-social-owner-actor':actor,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)};
 if(method!=='GET')opts.body=JSON.stringify(body||{});
 const r=await request('https://'+host()+'/social/api/platform-owner/'+s,opts);
 return {status:r.status,data:await r.json()};
}
async function probe(){try{const r=await ownerRequest('overview','GET','website-health-check');console.info('Social owner bridge check',{status:r.status,workspaceCount:Array.isArray(r.data.workspaces)?r.data.workspaces.length:null,emailConfigured:r.data.health?.emailConfigured===true})}catch(e){console.error('Social owner bridge check failed',{status:e.status||502})}}
function register(app,{requireAdmin,request=fetch}){app.all('/api/admin/products/social/*',requireAdmin,async(req,res)=>{res.set('Cache-Control','no-store');const actor=req.session?.admin;if(!permitted(actor))return res.status(403).json({error:'Social Owner Console permission is required.'});const suffix=req.params[0];if(!allowed(suffix,req.method))return res.status(404).json({error:'Owner route not found.'});try{const r=await ownerRequest(suffix,req.method,actor.email,req.body,request);return res.status(r.status).json(r.data)}catch(e){return res.status(e.status||502).json({error:e.status===503?e.message:'Social administration is temporarily unavailable.'})}})}
module.exports={register,allowed,permitted,ownerRequest,probe};
