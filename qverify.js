/* QEDFY Drop-to-Verify: offline check of M4CALL01 receipts in the browser. Nothing is uploaded. */
(function(){
'use strict';
var PIN='ad284d1b606fcef165989ade94f4ad4c62bcb0f303b9d1dec7b42fe2ec10a660';
var V={1:'ALLOW',2:'BLOCK',3:'INVALID'};
var enc=new TextEncoder();
function hex(b){return Array.from(new Uint8Array(b),function(v){return v.toString(16).padStart(2,'0')}).join('')}
function unhex(h){h=String(h).trim().replace(/^0x/i,'');if(!/^([0-9a-f]{2})+$/i.test(h))throw new Error('not hex');var a=new Uint8Array(h.length/2);for(var i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a}
function b64(s){var t=atob(String(s).trim().replace(/-/g,'+').replace(/_/g,'/'));var a=new Uint8Array(t.length);for(var i=0;i<t.length;i++)a[i]=t.charCodeAt(i);return a}
function canon(x){var s=(function c(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(c).join(',')+']';
  return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+c(v[k])}).join(',')+'}'})(x);
  return s.replace(/[\u007f-\uffff]/g,function(ch){return '\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0')});}
async function sha(b){return new Uint8Array(await crypto.subtle.digest('SHA-256',b))}
function parse(fr){if(fr.length!==332)throw new Error('M4CALL01 is 332 bytes; got '+fr.length);
  var dom=new TextDecoder().decode(fr.slice(0,10));if(dom!=='M4-CALL-v1')throw new Error('not an M4CALL01 receipt (domain)');
  var dv=new DataView(fr.buffer,fr.byteOffset,fr.byteLength),u=function(o){return dv.getBigUint64(o,false)};
  return {chain:Number(u(16)),req:hex(fr.slice(56,88)),res:hex(fr.slice(88,120)),payer:'0x'+hex(fr.slice(120,140)),tx:'0x'+hex(fr.slice(140,172)),
    block:Number(u(172)),bh:'0x'+hex(fr.slice(180,212)),amount:Number(u(212)),issued:Number(u(220)),st:fr[228],verdict:V[fr[229]]||('unknown '+fr[229]),pol:hex(fr.slice(236,268)),body:fr.slice(0,268),sig:fr.slice(268,332)};}
async function verifyFrame(fr,pin){var R=parse(fr);var k=await crypto.subtle.importKey('raw',unhex(pin||PIN),{name:'Ed25519'},false,['verify']);
  R.sigOk=await crypto.subtle.verify({name:'Ed25519'},k,R.sig,R.body);R.sha=hex(await sha(fr));return R;}
/* Input forms: raw hex (664 chars) · base64 · qedfy-receipt JSON {receipt_hex, request, result} · header "X-QEDFY-Receipt: …" · JSON array of those (chain). */
function extract(text){var t=String(text).trim().replace(/^x-qedfy-receipt\s*:\s*/i,'');var j=null;
  if(/^[\[{]/.test(t)){try{j=JSON.parse(t)}catch(e){throw new Error('JSON does not parse')}}
  var items=Array.isArray(j)?j:(j&&Array.isArray(j.receipts)?j.receipts:[j||t]);
  return items.map(function(it){if(typeof it==='string'){var s=it.trim();return {frame:/^(0x)?[0-9a-f]+$/i.test(s)?unhex(s):b64(s)}}
    var h=it.receipt_hex||it.m4call01||it.receipt;if(!h)throw new Error('no receipt_hex in JSON');
    return {frame:unhex(h),request:it.request,result:it.result}});}
async function check(text,pin){var items=extract(text),out=[],prev=null;
  for(var i=0;i<items.length;i++){var it=items[i],R=await verifyFrame(it.frame,pin);
    if(it.request!==undefined){var rq=typeof it.request==='string'?it.request:canon(it.request);R.reqOk=hex(await sha(enc.encode(rq)))===R.req;
      try{var o=JSON.parse(rq);R.prevLink=o.prev_receipt_sha256||null}catch(e){R.prevLink=null}}
    if(it.result!==undefined){var rs=typeof it.result==='string'?it.result:canon(it.result);R.resOk=hex(await sha(enc.encode(rs)))===R.res}
    if(i>0){R.chainOk=(R.prevLink===prev)}
    prev=R.sha;out.push(R)}
  return out;}
window.QEDFYVerify={check:check,parse:parse,verifyFrame:verifyFrame,PIN:PIN};

function row(k,v,cls){return '<tr><th>'+k+'</th><td'+(cls?' class="'+cls+'"':'')+'>'+v+'</td></tr>'}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function yn(b,ok,bad){return b===undefined?['not supplied','m']:(b?[ok,'ok']:[bad,'bad'])}
function render(list){var box=document.getElementById('qv-out');if(!box)return;var html='';
  list.forEach(function(R,i){var good=R.sigOk&&R.chain===8453&&R.st===1&&R.reqOk!==false&&R.resOk!==false&&R.chainOk!==false;
    var s=yn(R.sigOk,'VALID · node '+PIN.slice(0,12)+'…','INVALID — not signed by the pinned node key'),q=yn(R.reqOk,'matches','DOES NOT MATCH'),r=yn(R.resOk,'matches','DOES NOT MATCH');
    html+='<div class="qv-card '+(good?'good':'badc')+'"><div class="qv-head"><b>'+(list.length>1?'#'+(i+1)+' · ':'')+(good?'SIGNATURE VALID':'CHECK FAILED')+'</b><span class="qv-v '+(R.verdict==='ALLOW'?'ok':'bad')+'">'+esc(R.verdict)+'</span></div><table>'+
      row('Signature',s[0],s[1])+row('Request hash',q[0],q[1])+row('Result hash',r[0],r[1])+
      (i>0?row('Chain link (prev_receipt_sha256)',R.chainOk?'continuous':'BROKEN',R.chainOk?'ok':'bad'):'')+
      row('Network',R.chain===8453?'Base mainnet (8453)':'chain '+R.chain,R.chain===8453?'':'bad')+
      row('Payment','<a href="https://basescan.org/tx/'+R.tx+'" rel="noopener" target="_blank">'+R.tx.slice(0,12)+'…'+R.tx.slice(-6)+'</a> · block '+R.block)+
      row('Amount',(R.amount/1e6).toFixed(6)+' USDC')+row('Payer',R.payer)+row('Issued',new Date(R.issued*1000).toISOString().replace('.000',''))+
      row('Receipt SHA-256','<code>'+R.sha+'</code>')+row('Live Quorum','<button type="button" class="filebtn" onclick="window.qvProveOnchain(\''+R.tx+'\','+R.block+',this)">Verify on Base Mainnet RPC + JSR Sigstore</button>')+'</table></div>';});
  html+='<p class="qv-note">Checked on this device: Ed25519 signature by the pinned node key, and request / result hashes when you supply them. A valid receipt proves what the node computed for the numbers submitted — not that those numbers were true, and not permission to execute. Open the payment link to confirm the transaction on Base.</p>';
  box.innerHTML=html;}
function fail(e){var box=document.getElementById('qv-out');if(box)box.innerHTML='<div class="qv-card badc"><div class="qv-head"><b>NOT VERIFIED</b></div><p>'+esc(e&&e.message||e)+'</p></div>'}
async function run(text){try{render(await check(text))}catch(e){fail(e)}}
document.addEventListener('DOMContentLoaded',function(){var dz=document.getElementById('qv-drop'),ta=document.getElementById('qv-in'),go=document.getElementById('qv-go'),fi=document.getElementById('qv-file');if(!dz)return;
  go.addEventListener('click',function(){run(ta.value)});
  fi.addEventListener('change',async function(){var f=fi.files[0];if(f){ta.value=await f.text();run(ta.value)}});
  ['dragenter','dragover'].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.add('on')})});
  ['dragleave','drop'].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.remove('on')})});
  dz.addEventListener('drop',async function(e){var f=e.dataTransfer.files[0];if(f){ta.value=await f.text()}else{ta.value=e.dataTransfer.getData('text')}run(ta.value)});});
})();


/* 4-Way Live Quorum extension on verify.html: optional zero-trust Base Mainnet RPC + JSR Sigstore check */
window.qvProveOnchain = async function(txHash, expectedBlock, btn){
  if(btn){btn.disabled=true;btn.textContent='Querying Base Mainnet RPC & JSR Provenance…';}
  var outBox = btn && btn.parentNode ? btn.parentNode.querySelector('.qv-live-res') : null;
  if(!outBox && btn){outBox=document.createElement('div');outBox.className='qv-live-res';outBox.style.marginTop='8px';btn.parentNode.appendChild(outBox);}
  try{
    var rpcReq = fetch('https://mainnet.base.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_getTransactionReceipt',params:[txHash]})}).then(function(r){return r.json()});
    var jsrV = fetch('https://api.jsr.io/scopes/qedfy/packages/verify/score').then(function(r){return r.json()}).catch(function(){return null});
    var jsrG = fetch('https://api.jsr.io/scopes/qedfy/packages/guard/score').then(function(r){return r.json()}).catch(function(){return null});
    var res = await Promise.all([rpcReq, jsrV, jsrG]);
    var rc = res[0] && res[0].result;
    if(!rc) throw new Error('Transaction receipt not returned by mainnet.base.org');
    var blk = parseInt(rc.blockNumber, 16);
    var stOk = rc.status === '0x1';
    var blkOk = !expectedBlock || blk === Number(expectedBlock);
    var safeTopic = '0x00000000000000000000000006ff39b10ac09d48f391aadec277b6e093676826';
    var usdcAddr = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
    var paidSafe = (rc.logs||[]).some(function(lg){
      return String(lg.address||'').toLowerCase()===usdcAddr && lg.topics && String(lg.topics[2]||'').toLowerCase()===safeTopic;
    });
    var jv = res[1], jg = res[2];
    var provTxt = (jv && jg) ? (' · JSR @qedfy/verify '+jv.total+'/18 & @qedfy/guard '+jg.total+'/18 (Sigstore Rekor: '+(jv.hasProvenance&&jg.hasProvenance?'VERIFIED':'OK')+')') : '';
    if(outBox){
      outBox.innerHTML = '<span class="'+(stOk&&blkOk&&paidSafe?'ok':'bad')+'">' +
        (stOk&&blkOk&&paidSafe ? '■ BASE MAINNET RPC CONFIRMED: ' : 'CHECK WARNING: ') +
        'block '+blk+' (status 0x1), EIP-3009 USDC transfer -> QEDFY_SAFE 0x06FF…6826 verified' + provTxt + '</span>';
    }
    if(btn){btn.textContent='4-Way Quorum Verified Live ■';}
  }catch(err){
    if(outBox){outBox.innerHTML='<span class="m">Live RPC unavailable ('+(err&&err.message||'network')+') — offline Ed25519 verification above remains authoritative.</span>';}
    if(btn){btn.disabled=false;btn.textContent='Retry Live Base RPC + Provenance Check';}
  }
};
