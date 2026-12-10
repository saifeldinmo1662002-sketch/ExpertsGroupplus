'use strict';
const BASE='https://desk-web-production-3c9ef1dd.up.railway.app';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
function allowed(suffix,method){return(suffix==='settings'&&['GET','PATCH'].includes(method))||(suffix==='workspaces'&&method==='GET')||(new RegExp('^workspaces/'+uuid+'$').test(suffix)&&['PATCH','DELETE'].includes(method))||(new RegExp('^workspaces/'+uuid+'/users$').test(suffix)&&method==='GET')||(new RegExp('^users/'+uuid+'$').test(suffix)&&['PATCH','DELETE'].includes(method));}
function permitted(admin){return Boolean(admin&&(admin.role==='owner'||admin.pages?.includes('deskOwner')));}
function register(app,{requireAdmin,request=fetch}){
 app.all('/api/admin/products/desk/*',requireAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');const actor=req.session?.admin;if(!permitted(actor))return res.status(403).json({error:'Desk Owner Console permission is required.'});const suffix=req.params[0]||'';if(!allowed(suffix,req.method))return res.status(404).json({error:'Owner console route not found.'});const key=process.env.DESK_OWNER_API_KEY;if(!key||key.length<32)return res.status(503).json({error:'Desk owner integration is not configured.'});
  try{const options={method:req.method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)};if(req.method!=='GET')options.body=JSON.stringify({...req.body,actor:actor.email});const r=await request(BASE+'/api/owner/'+suffix,options);res.status(r.status).json(await r.json());}catch(error){res.status(502).json({error:'Desk administration is temporarily unavailable.'});}
 });
}
module.exports={register,allowed,permitted};
