'use strict';
const crypto=require('node:crypto');
const same=(a,b)=>typeof a==='string'&&a.length>=32&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const esc=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function validate(body){
 const to=String(body?.to||'').trim().toLowerCase(),kind=body?.kind;
 if(to.length>254||!(/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to))||!['verify','reset'].includes(kind))return null;
 let url;try{url=new URL(body.url)}catch{return null;}
 const field=kind==='verify'?'verify':'reset';
 if(url.origin!=='https://www.expertsgp.com'||url.pathname!=='/desk/app'||url.username||url.password||url.hash||[...url.searchParams.keys()].some(k=>k!==field)||!(/^[a-f0-9]{64}$/i.test(url.searchParams.get(field)||'')))return null;
 return {to,kind,url:url.toString(),businessName:String(body.businessName||'your business').slice(0,160)};
}
function register(app,{request=fetch}={}){
 const buckets=new Map();
 app.post('/api/internal/tools/desk/auth-email',async(req,res)=>{
  res.set('Cache-Control','no-store');if(!same(process.env.DESK_EMAIL_BRIDGE_KEY,req.get('x-tool-email-key')))return res.status(403).json({error:'Email service access denied.'});
  const v=validate(req.body);if(!v)return res.status(400).json({error:'Invalid account email request.'});
  if(!process.env.RESEND_API_KEY)return res.status(503).json({error:'Account email service is unavailable.'});
  const now=Date.now(),old=buckets.get(v.to),b=old&&now-old.since<3600000?old:{since:now,count:0};if(b.count>=12)return res.status(429).json({error:'Too many account emails. Try again later.'});b.count++;buckets.set(v.to,b);if(buckets.size>2500)for(const[k,x]of buckets)if(now-x.since>3600000)buckets.delete(k);
  const title=v.kind==='verify'?'Verify your business email':'Reset your password',description=v.kind==='verify'?'Confirm your email to activate '+v.businessName+' in Experts GP Desk. Your chosen password is already saved securely.':'Choose a new password for your Experts GP Desk account.';
  try{const r=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'desk-auth-'+crypto.createHash('sha256').update(v.to+'|'+v.url).digest('hex')},body:JSON.stringify({from:'Experts GP Desk <desk@expertsgp.com>',to:[v.to],subject:title+' — Experts GP Desk',html:'<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#152944;line-height:1.7"><h2>Experts GP Desk</h2><p>'+esc(description)+'</p><p><a style="display:inline-block;background:#c2a74d;color:#102341;text-decoration:none;border-radius:10px;padding:12px 20px" href="'+esc(v.url)+'">'+title+'</a></p><p>This secure link expires and can only be used once. If you did not request it, ignore this email.</p></div>',text:description+'\n\n'+title+': '+v.url+'\n\nIf you did not request this email, ignore it.'}),redirect:'error',signal:AbortSignal.timeout(15000)});const data=await r.json().catch(()=>({}));if(!r.ok||!data.id)throw Error('Provider declined email');res.json({sent:true,id:data.id});}catch(error){console.error('Desk account email unavailable:',error.name);res.status(502).json({error:'Account email could not be sent. Please retry.'});}
 });
}
module.exports={register,validate,same};
