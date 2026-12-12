'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const proxy=require('../desk-proxy');
const id='00000000-0000-4000-8000-000000000000';
test('the public Desk proxy forwards newly supported workspace routes',()=>{
 for(const path of ['/ticket-views.js?v=desk-workspace-2','/api/reports/overview?days=30','/api/tickets/'+id+'/stage','/api/employees/'+id]){
  assert.equal(proxy.target('/desk'+path),path);
 }
});
test('the Desk proxy keeps private and malformed paths out of the public route',()=>{
 for(const path of ['/api/internal/crm/tickets','/api/owner/workspaces','/api/tickets/invalid/stage',
                    '/api/employees/'+id+'/password','/api/reports/overview/child','/api/%2e%2e/internal','//api/reports/overview']){
  assert.equal(proxy.target('/desk'+path),null,path);
 }
 const rejected=(path,method)=>proxy({originalUrl:'/desk'+path,method,headers:{}},{sendStatus:code=>code});
 assert.equal(rejected('/api/reports/overview','PATCH'),405);
 assert.equal(rejected('/api/tickets/'+id+'/stage','GET'),405);
 assert.equal(rejected('/api/employees/'+id,'POST'),405);
 assert.equal(proxy({originalUrl:'/desk/api/tickets/'+id+'/stage',method:'PATCH',headers:{origin:'https://other.example'}},
                    {sendStatus:code=>code}),403);
});
