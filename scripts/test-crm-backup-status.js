'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/crm-owner-native.js','utf8');
const code=source.slice(source.indexOf('function OerasureStatus('),source.indexOf('\nfunction Owire(){',source.indexOf('function OerasureStatus(')));
async function render(status,{error=false,detached=false}={}){
 const host={isConnected:!detached,innerHTML:'initial',querySelectorAll:()=>[]};
 let scheduled=0;
 const context={Promise,Array,Number,Object,String,Date,Math,backupRefreshTimer:null,
  O$:()=>host,Opage:()=> 'backups',Oesc:value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),Odate:value=>value||'—',
  Oapi:async path=>{if(path.includes('backup-erasures')){if(error)throw Error('Unavailable');return {erasures:[{id:'00000000-0000-0000-0000-000000000001',targetKind:'workspace',targetId:'00000000-0000-0000-0000-000000000002',status,createdAt:'2026-12-10',completedAt:status==='completed'?'2026-12-10':null,objectsTotal:3,objectsCompleted:status==='completed'?3:status==='pending'?0:1,errorCode:'<unsafe>'}]}}return {archives:[]}},
  setTimeout:()=>{scheduled++;return scheduled},clearTimeout:()=>{}};
 vm.createContext(context);vm.runInContext(code,context);await context.OloadDeletionBackups();return {html:host.innerHTML,scheduled};
}
(async()=>{
 let result=await render('pending');assert.match(result.html,/data-status="pending">Pending/);assert.match(result.html,/0 \/ 3/);assert.doesNotMatch(result.html,/data-status="completed"/);assert.equal(result.scheduled,1);
 result=await render('running');assert.match(result.html,/Cleaning backups/);assert.match(result.html,/1 \/ 3/);assert.equal(result.scheduled,1);
 result=await render('failed');assert.match(result.html,/Historical copies may still contain this account/);assert.match(result.html,/&lt;unsafe&gt;/);assert.doesNotMatch(result.html,/<unsafe>/);assert.equal(result.scheduled,0);
 result=await render('completed');assert.match(result.html,/data-status="completed">Completed/);assert.match(result.html,/3 \/ 3/);assert.equal(result.scheduled,0);
 result=await render('pending',{error:true});assert.match(result.html,/Backup cleanup status is unavailable/);assert.doesNotMatch(result.html,/No historical backup cleanup requests yet/);
 result=await render('pending',{detached:true});assert.equal(result.html,'initial');assert.equal(result.scheduled,0);
 console.log('CRM owner backup status: pending, partial, failure, completion and detached-page checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
