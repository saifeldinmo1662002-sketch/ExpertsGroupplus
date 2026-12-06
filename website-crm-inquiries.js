'use strict';
// Contact submissions and their delivery queue are inserted in the same transaction.
const ENDPOINT='https://crm-web-production-943c6485.up.railway.app/api/internal/website-inquiries';
const INSERT_SQL="WITH saved AS (INSERT INTO contact_submissions(name,email,company,scope,message,preferred_contact,language) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,email,company,scope,message,preferred_contact,language), queued AS (INSERT INTO website_crm_inquiry_outbox(submission_id,payload) SELECT id,to_jsonb(saved)||jsonb_build_object('id',id::text) FROM saved RETURNING submission_id) SELECT saved.id FROM saved JOIN queued ON queued.submission_id=saved.id";
async function save(pool,values){return pool.query(INSERT_SQL,values)}
const PDF_INSERT_SQL="WITH saved AS (INSERT INTO profile_download_requests(profile_key,page_key,language,full_name,company_name,email,phone_number,file_name,file_size) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *), queued AS (INSERT INTO website_crm_pdf_outbox(submission_id,payload) SELECT id,to_jsonb(saved)||jsonb_build_object('id',id::text) FROM saved RETURNING submission_id) SELECT saved.id FROM saved JOIN queued ON queued.submission_id=saved.id";
async function savePdf(pool,values){return pool.query(PDF_INSERT_SQL,values)}
async function send(payload,{secret=process.env.CRM_WEBSITE_INTAKE_SECRET,request=fetch,kind='contact'}={}){
 if(typeof secret!=='string'||secret.length<32)throw Error('CRM intake credentials are not configured');
 const endpoint=kind==='pdf'?ENDPOINT.replace('/website-inquiries','/pdf-downloads'):ENDPOINT;
 const response=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!response.ok)throw Error('CRM intake HTTP '+response.status);
 const result=await response.json();if(result.ok!==true||!/^[a-f0-9-]{36}$/i.test(result.dealId||''))throw Error('CRM intake did not confirm deal creation');
 return result.dealId;
}
let busy=false;
async function tick(pool){
 if(busy)return;busy=true;
 try{
  for(const [table,kind] of [['website_crm_inquiry_outbox','contact'],['website_crm_pdf_outbox','pdf']])for(let i=0;i<10;i++){
   const job=(await pool.query(`WITH chosen AS (SELECT submission_id FROM ${table} WHERE delivered_at IS NULL AND retry_at<=now() AND (leased_until IS NULL OR leased_until<now()) ORDER BY submission_id LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE ${table} q SET leased_until=now()+interval '1 minute',attempts=q.attempts+1 FROM chosen WHERE q.submission_id=chosen.submission_id RETURNING q.*`)).rows[0];if(!job)break;
   try{const dealId=await send(job.payload,{kind});await pool.query(`UPDATE ${table} SET crm_deal_id=$2,delivered_at=now(),leased_until=NULL,error=NULL WHERE submission_id=$1`,[job.submission_id,dealId]);}
   catch(e){await pool.query(`UPDATE ${table} SET leased_until=NULL,error=$2,retry_at=now()+make_interval(secs=>LEAST(3600,15*attempts)) WHERE submission_id=$1 AND delivered_at IS NULL`,[job.submission_id,String(e.message).slice(0,200)]);console.error('Website CRM inquiry delivery deferred:',e.message)}
  }
 }finally{busy=false}
}
function start(pool){const run=()=>tick(pool).catch(e=>console.error('Website CRM intake worker:',e.message));run();setInterval(run,5000).unref()}
module.exports={save,savePdf,send,tick,start,INSERT_SQL,PDF_INSERT_SQL};
