'use strict';
const crypto=require('node:crypto'),net=require('node:net');
function headers(req,keyName){const key=process.env[keyName],ip=String(req.ip||req.socket?.remoteAddress||'');if(typeof key!=='string'||key.length<32||!net.isIP(ip))return{};const time=String(Math.floor(Date.now()/1000));return{'x-egp-client-ip':ip,'x-egp-proxy-time':time,'x-egp-proxy-signature':crypto.createHmac('sha256',key).update('client-ip|'+time+'|'+ip).digest('hex')};}
module.exports={headers};
