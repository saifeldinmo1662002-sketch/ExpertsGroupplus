'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const file of ['public/visual-site-editor.js','public/integration.js','server.js'])new vm.Script(fs.readFileSync(file,'utf8'),{filename:file});
for(const file of ['public/admin.html','public-site.html']){const source=fs.readFileSync(file,'utf8');for(const m of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new vm.Script(m[1],{filename:file})}}
const site=fs.readFileSync('public-site.html','utf8'),admin=fs.readFileSync('public/admin.html','utf8'),server=fs.readFileSync('server.js','utf8'),editor=fs.readFileSync('public/visual-site-editor.js','utf8');
assert(site.includes('data-visual-content="operations"'));assert(site.includes("card.dataset.visualContent='consultation'"));
assert(admin.includes('Website Edit'));assert(!/data-tab="(?:links|operations|consultation|profilePdfs)"/.test(admin));assert(admin.includes('data-tab="websiteEdit"'));assert(admin.includes('window.openVisualSiteEditor()'));
assert(server.includes("req.query.eg_editor==='1'&&req.session.admin"));assert(server.includes('_key:r.item_key'));
assert(editor.includes("sandbox=\"allow-scripts allow-same-origin\""));assert(editor.includes("allowed('profilePdfs')"));
assert(editor.includes("allowed('websiteEdit')"));assert(editor.includes('visual-expand'));assert(editor.includes("'/api/admin/links/'"));assert(editor.includes("'/api/admin/content/'"));
console.log('VISUAL_SITE_EDITOR_SYNTAX_AND_WIRING_PASSED');
