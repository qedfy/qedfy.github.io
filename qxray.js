/* QEDFY Safe X-Ray: read-only USDC balance of any Safe on Base from two public RPCs. No wallet connection. */
(function(){
'use strict';
var RPCS=['https://mainnet.base.org','https://base-rpc.publicnode.com'];
var USDC='0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
var $=function(id){return document.getElementById(id)};
function pad(a){return a.toLowerCase().replace(/^0x/,'').padStart(64,'0')}
async function rpc(url,method,params){var r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:method,params:params})});
  if(!r.ok)throw new Error(url+' HTTP '+r.status);var j=await r.json();if(j.error)throw new Error(url+': '+(j.error.message||'error'));return j.result}
async function readSafe(addr){if(!/^0x[0-9a-fA-F]{40}$/.test(addr))throw new Error('Enter a 0x… address (40 hex characters).');
  var head=await Promise.all(RPCS.map(function(u){return rpc(u,'eth_blockNumber',[])}));
  var blk='0x'+(Math.min.apply(null,head.map(function(h){return parseInt(h,16)}))-2).toString(16);
  var call=function(u,data){return rpc(u,'eth_call',[{to:data[0],data:data[1]},blk])};
  var bal=await Promise.all(RPCS.map(function(u){return call(u,[USDC,'0x70a08231'+pad(addr)])}));
  var b=bal.map(function(x){return BigInt(x)});
  var out={block:parseInt(blk,16),balances:b,agree:b[0]===b[1]};
  try{var th=await call(RPCS[0],[addr,'0xe75235b8']);var ow=await call(RPCS[0],[addr,'0xa0e67e2b']);
    out.threshold=parseInt(th,16);out.owners=Math.max(0,(ow.length-2)/64-2);out.isSafe=out.threshold>0&&out.owners>0}catch(e){out.isSafe=false}
  return out}
function usdc(a){var s=a.toString().padStart(7,'0');return s.slice(0,-6).replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+s.slice(-6,-4)}
window.QEDFYXray={readSafe:readSafe,RPCS:RPCS};
document.addEventListener('DOMContentLoaded',function(){var go=$('qx-go');if(!go)return;
  go.addEventListener('click',async function(){var o=$('qx-out');o.className='';o.textContent='Reading Base at a recent block from two public RPCs…';go.disabled=true;
    try{var r=await readSafe($('qx-addr').value.trim());
      if(!r.agree){o.className='qx-bad';o.textContent='The two RPCs disagree at block '+r.block+': '+usdc(r.balances[0])+' vs '+usdc(r.balances[1])+' USDC. Nothing was filled in; try again in a minute.';return}
      var amt=usdc(r.balances[0]);$('qp-reserve').value=amt.replace(/,/g,'');
      o.className='qx-ok';o.textContent=(r.isSafe?'Safe '+r.threshold+'-of-'+r.owners:'Address (not a Safe)')+' · '+amt+' USDC at block '+r.block+' (two RPCs agree). Filled in as RESERVE — set MUST KEEP and PAYOUT, then check.';
    }catch(e){o.className='qx-bad';o.textContent=String(e&&e.message||e)+' Nothing was filled in.'}finally{go.disabled=false}});});
})();
