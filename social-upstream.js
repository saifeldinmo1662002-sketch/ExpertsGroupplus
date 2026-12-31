'use strict';
const fallback='social-web-production-30d17e84.up.railway.app';
// The operator configures the fixed Railway upstream; never accept a request-supplied host.
function host(){const value=String(process.env.SOCIAL_UPSTREAM_HOST||fallback).trim().toLowerCase();if(!/^[a-z0-9-]+\.up\.railway\.app$/.test(value))throw Error('Invalid Social upstream hostname');return value}
module.exports={host};
