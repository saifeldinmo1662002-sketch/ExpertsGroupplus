'use strict';
const BASE='https://people-web-production-08e86a4c.up.railway.app';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
function allowed(suffix,method){return (['overview','integrations'].includes(suffix)&&method==='GET')||(suffix==='settings'&&['PATCH','DELETE'].includes(method))||(suffix==='invite'&&method==='POST')||(new RegExp('^workspaces/'+uuid+'$').test(suffix)&&['PATCH','DELETE'].includes(method))||(new RegExp('^workspaces/'+uuid+'/users$').test(suffix)&&method==='GET')||(new RegExp('^workspaces/'+uuid+'/users/'+uuid+'$').test(suffix)&&['PATCH','DELETE'].includes(method))}
function permitted(admin){return Boolean(admin&&(admin.role==='owner'||(admin.pages||[]).includes('peopleOwner')))}
function register(app,{requireAdmin,request=fetch}){
 app.all('/api/admin/products/people/*',requireAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');const actor=req.session?.admin;if(!permitted(actor))return res.status(403).json({error:'People Owner Console permission is required.'});
  const suffix=req.params[0]||'',key=process.env.PEOPLE_OWNER_BRIDGE_KEY;if(!allowed(suffix,req.method))return res.status(404).json({error:'Owner console route not found.'});
  if(!key||key.length<32||!actor.email)return res.status(503).json({error:'People owner integration is not configured.'});
  try{const options={method:req.method,headers:{'x-people-owner-key':key,'x-people-owner-actor':actor.email,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)};
   if(req.method!=='GET')options.body=JSON.stringify(req.body||{});
   const response=await request(BASE+'/api/platform-owner/'+suffix,options);const data=await response.json();return res.status(response.status).json(data);
  }catch(e){return res.status(502).json({error:'People administration is temporarily unavailable.'})}
 });
}
module.exports={register,allowed,permitted};
