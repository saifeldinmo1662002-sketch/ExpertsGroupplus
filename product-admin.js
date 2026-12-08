'use strict';
const SIGN_BASE='https://sign-web-production-6236b704.up.railway.app';
function register(app,{requireAdmin,requireOwner}){
 const gates=[requireAdmin,requireOwner];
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
module.exports={register};
