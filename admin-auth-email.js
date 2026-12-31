'use strict';
const crypto=require('node:crypto'),bcrypt=require('bcryptjs');
const FROM='Experts Group Plus Admin <admin@expertsgp.com>';
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const emailOf=v=>typeof v==='string'&&v.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.trim())?v.trim().toLowerCase():null;
const message='If an approved administrator account exists, a password-reset link will be sent.';
async function send(to,subject,text,request=fetch){if(!process.env.RESEND_API_KEY)return false;try{const response=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:FROM,to:[to],subject,text}),signal:AbortSignal.timeout(15000),redirect:'error'});if(!response.ok)throw Error('Resend rejected email');return true}catch(error){console.error('Admin email delivery failed:',error.name);return false}}
const sendAccessReceipt=to=>send(to,'Admin access request received — Experts Group Plus','Your Experts Group Plus admin account request was received. A platform owner must approve your access before you can sign in. If you did not request access, ignore this message.');
function register(app,{pool,limiter,request=fetch}){
 app.post('/api/auth/forgot-password',limiter,async(req,res)=>{res.set('Cache-Control','no-store');const email=emailOf(req.body?.email);if(!email)return res.status(400).json({error:'Enter a valid email address.'});if(!process.env.RESEND_API_KEY)return res.status(503).json({error:'Account email is temporarily unavailable.'});try{
  const a=(await pool.query("SELECT id,email FROM admins WHERE email=$1 AND status='approved'",[email])).rows[0];
  if(a){const raw=crypto.randomBytes(32).toString('hex'),digest=hash(raw);
   const inserted=await pool.query("INSERT INTO admin_password_resets(admin_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 minutes') ON CONFLICT(admin_id) DO UPDATE SET token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at WHERE admin_password_resets.created_at<now()-interval '2 minutes' RETURNING admin_id",[a.id,digest]);
   if(inserted.rowCount){const ok=await send(a.email,'Reset your administrator password — Experts Group Plus','Choose a new password: https://www.expertsgp.com/admin#admin-reset='+raw+'\n\nThis link expires in 30 minutes and can be used only once. If you did not request this, ignore it.',request);if(!ok)await pool.query('DELETE FROM admin_password_resets WHERE admin_id=$1 AND token_hash=$2',[a.id,digest])}
  }
  return res.json({ok:true,message});
 }catch(error){console.error('Admin reset request failed:',error.name);return res.json({ok:true,message})}});
 app.post('/api/auth/reset-password',limiter,async(req,res)=>{res.set('Cache-Control','no-store');const {token,password}=req.body||{};if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof password!=='string'||password.length<14||Buffer.byteLength(password)>72)return res.status(400).json({error:'Provide a valid reset link and a password of at least 14 characters (maximum 72 bytes).'});let c;try{c=await pool.connect();await c.query('BEGIN');const row=(await c.query("SELECT t.admin_id FROM admin_password_resets t JOIN admins a ON a.id=t.admin_id WHERE t.token_hash=$1 AND t.expires_at>now() AND a.status='approved' FOR UPDATE OF t,a",[hash(token)])).rows[0];if(!row){await c.query('ROLLBACK');return res.status(400).json({error:'This reset link is expired, used, or invalid.'})}
  await c.query('UPDATE admins SET password_hash=$1 WHERE id=$2',[await bcrypt.hash(password,12),row.admin_id]);
  await c.query('DELETE FROM admin_password_resets WHERE admin_id=$1',[row.admin_id]);
  await c.query("DELETE FROM user_sessions WHERE sess::jsonb->'admin'->>'id'=$1",[String(row.admin_id)]);
  await c.query('COMMIT');return res.json({ok:true,message:'Password updated. Please sign in with your new password.'});
 }catch(error){if(c)await c.query('ROLLBACK').catch(()=>{});console.error('Admin password reset failed:',error.name);return res.status(500).json({error:'Could not update your password. Please try again.'})}finally{if(c)c.release()}});
}
module.exports={register,sendAccessReceipt,emailOf};
