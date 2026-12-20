'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('owner provisioning, workspace access, scheduling, manual fallback, suspension and CSRF',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'social-http-'));process.env.SOCIAL_DATA_DIR=dir;process.env.SOCIAL_OWNER_BRIDGE_KEY='b'.repeat(64);process.env.SOCIAL_ENCRYPTION_KEY='a'.repeat(64);
 const {server,db,tick}=require('../server');await new Promise(r=>server.listen(0,'127.0.0.1',r));const root='http://127.0.0.1:'+server.address().port+'/social';let cookie='';
 async function req(route,method='GET',data,owner=false,extra={}){const res=await fetch(root+route,{method,headers:{'Content-Type':'application/json',...(owner?{'x-social-owner-key':process.env.SOCIAL_OWNER_BRIDGE_KEY,'x-social-owner-actor':'owner@example.com'}:{}),...(cookie?{Cookie:cookie}:{}),...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})});const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return {status:res.status,data:await res.json()}}
 try{
 assert.equal((await req('/health')).status,200);
 assert.equal((await req('/api/platform-owner/overview')).status,403);
 assert.equal((await req('/api/data')).status,401);
 const w=await req('/api/platform-owner/workspaces','POST',{name:'Test Workspace',email:'admin@example.com',adminName:'Admin'},true);assert.equal(w.status,201);
 const token=w.data.invite.split('#invite=')[1];
 assert.equal((await req('/api/auth/activate','POST',{token,password:'secure-test-password'})).status,200);
 assert.equal((await req('/api/auth/login','POST',{email:'admin@example.com',password:'secure-test-password'})).status,200);
 const ch=await req('/api/channels','POST',{platform:'threads',name:'Test',mode:'manual'});assert.equal(ch.status,201);
 assert.equal((await req('/api/channels','POST',{platform:'x',name:'X'})).status,400);
 assert.equal((await req('/api/channels','POST',{platform:'threads',name:'CSRF'},false,{origin:'https://evil.example'})).status,403);
 const p=await req('/api/posts','POST',{channel:ch.data.id,format:'Post',caption:'Testing',submit:true});assert.equal(p.status,201);
 await tick();
 let d=await req('/api/data'); assert.equal(d.data.posts.length,1);assert.equal(d.data.posts[0].state,'manual');
 assert.equal((await req('/api/posts/'+d.data.posts[0].id,'PATCH',{action:'markPublished'})).status,200);
 const p2=await req('/api/platform-owner/workspaces','POST',{name:'Other Workspace',email:'other@example.com',adminName:'Other'},true);assert.equal(p2.status,201);
 const tok2=p2.data.invite.split('#invite=')[1];assert.equal((await req('/api/auth/activate','POST',{token:tok2,password:'secure-test-password'})).status,200);
 assert.equal((await req('/api/auth/login','POST',{email:'other@example.com',password:'secure-test-password'})).status,200);
 assert.equal((await req('/api/data')).data.posts.length,0);
 assert.equal((await req('/api/posts','POST',{channel:ch.data.id,format:'Post',caption:'Wrong tenant'})).status,404);
 assert.equal((await req('/api/platform-owner/workspaces/'+p2.data.id,'PATCH',{status:'suspended'},true)).status,200);
 assert.equal((await req('/api/data')).status,401);
 } finally{await new Promise(r=>server.close(r));db.close();fs.rmSync(dir,{recursive:true,force:true})}
});
