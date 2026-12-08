'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{target}=require('../sign-proxy');
assert.equal(target('/e-sign/'),'/');assert.equal(target('/e-sign/sign'),'/sign');assert.equal(target('/e-sign/api/documents/abc/pdf?completed=1'),'/api/documents/abc/pdf?completed=1');assert.equal(target('/e-sign/pdfjs-legacy/pdf.worker.mjs'),'/pdfjs-legacy/pdf.worker.mjs');assert.equal(target('/e-sign/../api/admin'),null);assert.equal(target('/e-sign//evil.com'),null);assert.equal(target('/e-sign/owner.html'),null);assert(fs.readFileSync('server.js','utf8').includes("require('./sign-proxy')"));console.log('Standalone e-sign route and upstream allowlist checks passed.');

assert.equal(target('/eSign/'),'/');assert.equal(target('/eSign/api/mail/template'),'/api/mail/template');assert.equal(target('/eSign/sign'),'/sign');assert.equal(target('/eSign/pdfjs-legacy/pdf.mjs'),'/pdfjs-legacy/pdf.mjs');assert.equal(target('/unrelated/api/mail'),null);
