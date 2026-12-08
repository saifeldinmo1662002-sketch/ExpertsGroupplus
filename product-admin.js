'use strict';
const CRM_BASE='https://crm-web-production-943c6485.up.railway.app';
const SIGN_BASE='https://sign-web-production-6236b704.up.railway.app';
function register(app,{requireAdmin,requireOwner}){
 const gates=[requireAdmin,requireOwner];
 registerCrm(app,{requireAdmin,requireOwner});
 async function forward(req,res,suffix){
  const key=process.env.PRODUCT_ADMIN_KEY;
  if(!key||key.length<32)return res.status(503).json({error:'E-Sign owner integration is not configured.'});
  try{
   const options={method:req.method,headers:{'x-product-admin-key':key,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(suffix.endsWith('/backup')?60000:15000)};
   if(['POST','PATCH','DELETE'].includes(req.method))options.body=JSON.stringify({...req.body,actor:req.session.admin.email});
   const upstream=await fetch(SIGN_BASE+'/api/platform-admin/accounts'+suffix,options);
   const payload=await upstream.json();
   res.set('Cache-Control','no-store');return res.status(upstream.status).json(payload);
  }catch(e){return res.status(502).json({error:'E-Sign administration is temporarily unavailable.'})}
 }
 app.get('/api/admin/products/sign/accounts',...gates,(req,res)=>forward(req,res,''));
 app.get('/api/admin/products/sign/accounts/:id/audit',...gates,(req,res)=>{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({error:'Invalid account ID.'});
  return forward(req,res,'/'+req.params.id+'/audit');
 });
 app.patch('/api/admin/products/sign/accounts/pricing',...gates,(req,res)=>forward(req,res,'/pricing'));
 app.patch('/api/admin/products/sign/accounts/:id',...gates,(req,res)=>{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({error:'Invalid account ID.'});
  return forward(req,res,'/'+req.params.id);
 });
 for(const action of ['access','payment','backup']){
  const handler=(req,res)=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({error:'Invalid account ID.'});return forward(req,res,'/'+req.params.id+'/'+action);};
  if(action==='backup')app.get('/api/admin/products/sign/accounts/:id/'+action,...gates,handler);else app.post('/api/admin/products/sign/accounts/:id/'+action,...gates,handler);
 }
 app.delete('/api/admin/products/sign/accounts/:id',...gates,(req,res)=>{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({error:'Invalid account ID.'});
  return forward(req,res,'/'+req.params.id);
 });
}
function crmAllowed(path,method){return (path==='me'&&method==='GET')||(/^platform(?:\/[A-Za-z0-9_-]+)+$/.test(path)&&['GET','POST','PATCH','PUT','DELETE'].includes(method));}
function registerCrm(app,{requireAdmin,requireOwner,request=fetch}){
 app.all('/api/admin/products/crm/*',requireAdmin,requireOwner,async(req,res)=>{
  const suffix=req.params[0]||'',key=process.env.WEBSITE_OWNER_BRIDGE_KEY,actor=req.session?.admin?.email;
  if(!crmAllowed(suffix,req.method))return res.status(404).json({error:'Owner console route not found.'});
  if(typeof key!=='string'||key.length<32||typeof actor!=='string'||actor.length>254)return res.status(503).json({error:'CRM owner integration is not configured.'});
  try{const target=new URL('/api/'+suffix,CRM_BASE);const incoming=new URL(req.originalUrl,'https://www.expertsgp.com');target.search=incoming.search;
   const options={method:req.method,headers:{'x-website-owner-key':key,'x-website-owner-actor':actor,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(90000)};
   if(['POST','PUT','PATCH','DELETE'].includes(req.method))options.body=JSON.stringify(req.body||{});
   const upstream=await request(target.toString(),options);res.set('Cache-Control','no-store');const type=upstream.headers.get('content-type');if(type)res.set('Content-Type',type);const disposition=upstream.headers.get('content-disposition');if(disposition)res.set('Content-Disposition',disposition);return res.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()));
  }catch(e){return res.status(502).json({error:'CRM owner administration is temporarily unavailable.'});}
 });
}
module.exports={register,registerCrm,crmAllowed};
