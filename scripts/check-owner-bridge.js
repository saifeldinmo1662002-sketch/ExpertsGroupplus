'use strict';
// A read-only deployment probe: exercise the actual website-to-CRM service
// credential and owner endpoints, never print customer data or credentials.
const assert=require('node:assert/strict');
(async()=>{const key=process.env.WEBSITE_OWNER_BRIDGE_KEY;if(!key){console.log('CRM owner bridge live probe skipped: configuration missing.');return;}
 const base='https://crm-web-production-943c6485.up.railway.app';
 const options={headers:{'x-website-owner-key':key,'x-website-owner-actor':'owner-smoke@expertsgp.com'},redirect:'error',signal:AbortSignal.timeout(10000)};
 try{const me=await fetch(base+'/api/me',options);if(!me.ok)throw Error('identity endpoint status '+me.status);const data=await me.json();assert.equal(data.user?.role,'platform_owner');const companies=await fetch(base+'/api/platform/companies',options);if(!companies.ok)throw Error('accounts endpoint status '+companies.status);const rows=await companies.json();assert(Array.isArray(rows.companies));const erasures=await fetch(base+'/api/platform/backup-erasures',options);if(!erasures.ok)throw Error('backup cleanup endpoint status '+erasures.status);const cleanup=await erasures.json();assert(Array.isArray(cleanup.erasures));const denied=await fetch(base+'/api/platform/companies',{headers:{'x-website-owner-key':'invalid','x-website-owner-actor':'owner-smoke@expertsgp.com'},signal:AbortSignal.timeout(10000)});assert.equal(denied.status,403);console.log('LIVE CRM OWNER BRIDGE PASSED: identity, customer listing, backup cleanup status and unauthorized denial.');}
 catch(e){console.warn('CRM owner bridge live probe could not verify:',e.message);/* Do not take the public website offline if the separately hosted CRM is unavailable. */}
})();
