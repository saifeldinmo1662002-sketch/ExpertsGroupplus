'use strict';
const crypto = require('node:crypto');

// Baseline headers are deliberately compatible with the existing product proxies.
// Existing stricter Helmet policies remain authoritative.
function securityHeaders(req, res, next) {
  const set = (name, value) => { if (!res.getHeader(name)) res.setHeader(name, value); };
  set('X-Content-Type-Options', 'nosniff');
  set('Referrer-Policy', 'strict-origin-when-cross-origin');
  set('X-Frame-Options', 'SAMEORIGIN');
  set('Permissions-Policy', 'usb=(), serial=(), bluetooth=()');
  if (process.env.NODE_ENV === 'production' && req.secure) {
    set('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
}

// Do not let static handlers, SPA fallbacks or proxy gateways serve developer
// configuration or repository metadata. Leave /.well-known available for DNS/TLS.
function blockPrivatePaths(req, res, next) {
  let pathname;
  try { pathname = decodeURIComponent(req.path); } catch {
    return res.status(400).send('Invalid request.');
  }
  const segments = pathname.split(/[\\/]/);
  if (segments.some(segment => /^(?:\.env|\.dev|dev\.env)(?:$|\.)/i.test(segment) || /^(?:\.git|\.hg|\.svn|\.ssh|\.npmrc|\.pypirc|\.DS_Store)$/i.test(segment))) {
    return res.status(404).send('Not found.');
  }
  next();
}

function privateApi(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// A bounded per-process limiter; always use the app's verified client-IP helper.
// A fresh instance is required for each independently limited group of endpoints.
function fixedWindowLimit({max, windowMs, key, now = Date.now, maxKeys = 10000}) {
  if (!Number.isInteger(max) || max < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
    throw new Error('Invalid rate limiter configuration');
  }
  const buckets = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const t = now();
    if (t >= nextSweep) {
      for (const [k, value] of buckets) if (value.until <= t) buckets.delete(k);
      nextSweep = t + Math.min(windowMs, 60000);
    }
    // Store a fixed-length digest, not raw client identity or request payload.
    const k = crypto.createHash('sha256').update(String(key(req) || 'unknown')).digest('hex');
    let bucket = buckets.get(k);
    if (!bucket || bucket.until <= t) {
      if (!bucket && buckets.size >= maxKeys) {
        res.setHeader('Retry-After', '60');
        return res.status(429).json({error:'Too many requests. Try again later.'});
      }
      bucket = {count:0, until:t+windowMs};
      buckets.set(k,bucket);
    }
    if (bucket.count >= max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.until-t)/1000))));
      return res.status(429).json({error:'Too many requests. Try again later.'});
    }
    bucket.count++;
    next();
  };
}

// Express error fallback: avoid logging bodies, query strings or raw errors
// (which can contain SQL parameters and tokens); correlate using a random ID.
function safeError(err, req, res, next) {
  if (res.headersSent) return next(err);
  const candidate = Number(err.status || err.statusCode);
  const status = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
  const id = crypto.randomUUID();
  if (status >= 500) console.error('Unhandled request error', {id,status});
  res.setHeader('X-Request-Id', id);
  res.status(status).json({error: status >= 500 ? 'Could not complete the request.' :
    status === 413 ? 'Request too large.' : 'Invalid request.', requestId:id});
}

// Spreadsheet exports must not interpret user-entered text as formulas.
function csvCell(value) {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^[\s\u0000-\u001f]*[=+\-@]/u.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g,'""') + '"';
}

// Browser requests cannot opt into access from arbitrary origins. The public
// company domain and this service's Railway preview are explicit trust anchors.
// Origin-less server-to-server requests remain subject to normal authentication.
function browserOrigin(req, res, next) {
  if (['GET','HEAD'].includes(req.method)) return next();
  const origin=req.get('origin');
  if (req.get('sec-fetch-site')==='cross-site') {
    return res.status(403).json({error:'Cross-site request blocked.'});
  }
  if (!origin) return next();
  const allowed=new Set(['https://www.expertsgp.com','https://expertsgp.com','https://expertsgroupplus-production.up.railway.app']);
  const railway=process.env.RAILWAY_PUBLIC_DOMAIN;
  if (railway && /^[a-z0-9.-]+$/i.test(railway)) allowed.add('https://'+railway);
  if (process.env.NODE_ENV!=='production') {
    try {
      const u=new URL(origin);
      if (['http:','https:'].includes(u.protocol) && ['localhost','127.0.0.1','[::1]'].includes(u.hostname) && u.host===req.get('host')) allowed.add(u.origin);
    } catch {}
  }
  if (!allowed.has(origin)) return res.status(403).json({error:'Cross-origin request blocked.'});
  next();
}
// Validate JSON structure without silently rewriting passwords, prose, rich
// content or base64 files. Per-route schema, length and permission checks remain.
function validJsonTree(value) {
  const stack=[[value,0]];
  let seen=0;
  while(stack.length) {
    const [v,depth]=stack.pop();
    if (++seen>1000000 || depth>64) return false;
    if (v===null || typeof v==='string' || typeof v==='boolean') continue;
    if (typeof v==='number') { if(!Number.isFinite(v)) return false; continue; }
    if(typeof v!=='object') return false;
    if(!Array.isArray(v) && Object.getPrototypeOf(v)!==Object.prototype && Object.getPrototypeOf(v)!==null) return false;
    for (const k of Object.keys(v)) {
      if (k==='__proto__' || /[\u0000-\u001f\u007f]/u.test(k) ||
          (k==='constructor' && v[k] && typeof v[k]==='object' && Object.hasOwn(v[k],'prototype'))) return false;
      stack.push([v[k],depth+1]);
    }
  }
  return true;
}
function validateBody(req,res,next) {
  if(req.body!==undefined && !validJsonTree(req.body)) return res.status(400).json({error:'Invalid request data.'});
  next();
}
// Keep unexpected server failures internal. Do not change valid 4xx validation
// messages; they tell users how to correct their submissions.
function hideServerErrors(req,res,next) {
  const send=res.json;
  res.json=function(value) {
    if(this.statusCode>=500 && value && typeof value==='object' && Object.hasOwn(value,'error')) {
      const id=crypto.randomUUID();
      console.error('API request failed',{id,status:this.statusCode,method:req.method});
      this.setHeader('X-Request-Id',id);
      return send.call(this,{error:'Could not complete the request. Please try again.',requestId:id});
    }
    return send.call(this,value);
  };
  next();
}

module.exports = {securityHeaders, blockPrivatePaths, privateApi, fixedWindowLimit, safeError, csvCell, browserOrigin, validJsonTree, validateBody, hideServerErrors};

