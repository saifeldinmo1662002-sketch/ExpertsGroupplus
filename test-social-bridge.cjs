'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const admin=require('./social-admin'),proxy=require('./social-proxy'),up=require('./social-upstream');
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
test('social owner bridge permission and endpoint allowlist',()=>{
 assert.equal(admin.permitted({role:'owner'}),true);assert.equal(admin.permitted({pages:['socialOwner']}),true);assert.equal(admin.permitted({role:'admin',pages:[]}),false);
 assert.equal(admin.allowed('users/'+id+'/recovery','POST'),true);assert.equal(admin.allowed('workspaces/'+id+'/users','POST'),true);assert.equal(admin.allowed('users/'+id,'DELETE'),false);assert.equal(proxy.target('/social/api/internal/account-migration'),null);assert.equal(proxy.target('/social/api/platform-owner/overview'),null);assert.equal(proxy.target('/social/api/auth/forgot'),'/social/api/auth/forgot');
});
test('signed owner request reaches only configured Railway upstream',async()=>{
 process.env.SOCIAL_OWNER_BRIDGE_KEY='a'.repeat(64);process.env.SOCIAL_UPSTREAM_HOST='social-example.up.railway.app';
 assert.equal(up.host(),'social-example.up.railway.app');
 const r=await admin.ownerRequest('overview','GET','owner@example.com',null,async(url,opts)=>{assert.equal(url,'https://social-example.up.railway.app/social/api/platform-owner/overview');assert.equal(opts.headers['x-social-owner-key'],'a'.repeat(64));assert.equal(opts.headers['x-social-owner-actor'],'owner@example.com');return {status:200,json:async()=>({workspaces:[]})}});
 assert.equal(r.status,200);process.env.SOCIAL_UPSTREAM_HOST='evil.example.com';assert.throws(()=>up.host());delete process.env.SOCIAL_UPSTREAM_HOST;delete process.env.SOCIAL_OWNER_BRIDGE_KEY;
});
