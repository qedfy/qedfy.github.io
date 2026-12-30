/* QEDFY wallet pay: x402 v2 exact, EIP-3009 USDC on Base, from the browser. No keys leave the wallet. */
(function(){
'use strict';
var NODE='https://api.qedfy.com';   // site_v10: оплата и пульс — через шлюз
var PIN='ad284d1b606fcef165989ade94f4ad4c62bcb0f303b9d1dec7b42fe2ec10a660';
var USDC='0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
var SAFE='0x06ff39b10ac09d48f391aadec277b6e093676826';
var MAX_ATOMS=250000; var CHAIN_HEX='0x2105';
var $=function(id){return document.getElementById(id)};
var acct=null;

function log(msg,cls){var el=$('qp-log');var p=document.createElement('div');p.textContent=msg;if(cls)p.className=cls;el.appendChild(p);}
function clearLog(){$('qp-log').textContent='';$('qp-result').hidden=true;}
function hex(b){return Array.from(new Uint8Array(b),function(v){return v.toString(16).padStart(2,'0')}).join('')}
function unhex(h){h=h.replace(/^0x/,'');var a=new Uint8Array(h.length/2);for(var i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a}
function canon(x){ // Python json.dumps(sort_keys, separators=(',',':'), ensure_ascii=True)
  var s=(function c(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(c).join(',')+']';
    return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+c(v[k])}).join(',')+'}'})(x);
  return s.replace(/[\u007f-\uffff]/g,function(ch){return '\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0')});}
async function sha(bytes){return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))}
var enc=new TextEncoder();
async function edVerify(sig,msg){var k=await crypto.subtle.importKey('raw',unhex(PIN),{name:'Ed25519'},false,['verify']);return crypto.subtle.verify({name:'Ed25519'},k,sig,msg)}
function atoms(str){str=String(str).trim().replace(/[\s,_]/g,'');if(!/^\d{1,12}(\.\d{1,6})?$/.test(str))throw new Error('Amounts: numbers in USDC, up to 6 decimals');var p=str.split('.');return Number(p[0])*1e6+Number((p[1]||'').padEnd(6,'0'))}
function tab(){var c=$('check');return (c&&c.getAttribute('data-tab'))||'payout'}
function safeInt(x){if(!Number.isSafeInteger(x))throw new Error('Amount too large');return x}
function obligations(){var lines=String(($('qp-obl')||{}).value||'').split('\n').map(function(l){return l.trim()}).filter(Boolean);
  if(lines.length>99)throw new Error('At most 99 obligation lines');
  return lines.map(function(l,i){var m=l.split(/[;,\s]+/);if(m.length!==2)throw new Error('Line '+(i+1)+': write "outflow, inflow" in USDC');return [atoms(m[0]),atoms(m[1])]});}
function idOf(s,i){if(!/^[A-Za-z0-9_-]{1,64}$/.test(s))throw new Error('Line '+(i+1)+': id must be 1-64 of A-Z a-z 0-9 _ -');return s;}
function intOf(s,i){if(!/^\d{1,15}$/.test(String(s)))throw new Error('Line '+(i+1)+': expiry/time must be a whole number');var n=Number(s);if(n<1)throw new Error('Line '+(i+1)+': expiry/time must be >= 1');return n;}
function ledgerOps(){var lines=String(($('ql-ops')||{}).value||'').split('\n').map(function(l){return l.trim()}).filter(Boolean);
  if(lines.length>512)throw new Error('At most 512 operations');
  return lines.map(function(l,i){var m=l.split(/\s+/),op=(m[0]||'').toLowerCase();
    if(op==='advance'){if(m.length!==2)throw new Error('Line '+(i+1)+': advance TIME');return {op:'advance',now:intOf(m[1],i)};}
    if(op==='reserve'){if(m.length!==4)throw new Error('Line '+(i+1)+': reserve ID AMOUNT EXPIRY');var a=safeInt(atoms(m[2]));if(a<1)throw new Error('Line '+(i+1)+': amount must be >= 1');return {op:'reserve',id:idOf(m[1],i),amount:a,expiry:intOf(m[3],i)};}
    if(op==='settle'||op==='expire'||op==='cancel'){if(m.length!==2)throw new Error('Line '+(i+1)+': '+op+' ID');return {op:op,id:idOf(m[1],i)};}
    throw new Error('Line '+(i+1)+': op must be reserve, settle, expire, cancel or advance');});}
function buildLedger(){var total=safeInt(atoms(($('ql-total')||{}).value));var ops=ledgerOps();
  return canon({kind:'ledger_conservation',graph:{unit:'USDC_micro',total:total,ops:ops}});}
function buildRequest(){var k=tab();
  if(k==='ledger'){return buildLedger();}
  if(k==='backing'){var h=safeInt(atoms($('qb-hold').value)),p=safeInt(atoms($('qb-pool').value)),a=safeInt(atoms($('qb-agent').value)),n=safeInt(atoms($('qb-need').value));
    if(n<=0)throw new Error('Agent needs: more than 0');
    return canon({kind:'backing_roots',graph:{unit:'USDC_micro',nodes:['treasury','pool','agent'],roots:{treasury:h},demands:{agent:n},edges:[['treasury','pool',p],['pool','agent',a]]}});}
  var r=safeInt(atoms($('qp-reserve').value)),f=safeInt(atoms($('qp-floor').value)),o=safeInt(atoms($('qp-payout').value));
  if(k==='horizon'){var ob=obligations(),paths=[0,1000,2500,5000].map(function(bps){return [o].concat(ob.map(function(s){return safeInt(s[0]-Math.floor(s[1]*(10000-bps)/10000))}))});
    return canon({kind:'time_reserve_netting',graph:{unit:'USDC_micro',reserve:r,floor:f,scenarios:paths}});}
  return canon({kind:'time_reserve_netting',graph:{unit:'USDC_micro',reserve:r,floor:f,scenarios:[[o]]}});}
var MEANING={payout:['The reserve stays above its floor. Execute only if your own policy also allows it.','The reserve would fall below its floor. Do not send this payout.'],
  horizon:['The floor holds now and on every step of your schedule, even with inflows cut by 10%, 25% and 50%.','At some step of your schedule, under at least one stress level, the reserve breaks its floor. Do not send this payout as planned.'],
  backing:['Every unit the agent needs is backed through the chain you described.','The chain you described cannot back what the agent needs. Do not rely on it.'],
  ledger:['The pool conserves: nothing is pledged twice and no balance goes negative across the batch.','The pool does not conserve: an operation double-pledges or drives a balance below zero. Do not clear this batch as written.']};
window.QEDFYBuildRequest=buildRequest;

async function stats(){var r=await fetch(NODE+'/v1/stats',{cache:'no-store'});if(r.status!==200)throw new Error('Node unreachable ('+r.status+')');
  var d=await r.json();if(d.node_pubkey!==PIN)throw new Error('Node key does not match the pinned key');
  var h=await sha(enc.encode(canon({domain:'QEDFY-P1-STATS-v1',node_pubkey:PIN,stats:d.stats})));
  if(hex(h)!==d.signed_sha256||!(await edVerify(unhex(d.signature),h)))throw new Error('Stats signature invalid');return d.stats;}

async function ensureWallet(){var eth=window.ethereum;if(!eth)throw new Error('No browser wallet found. Install Rabby or MetaMask, or open this page in the wallet app browser.');
  var a=await eth.request({method:'eth_requestAccounts'});acct=a[0];
  var cid=await eth.request({method:'eth_chainId'});
  if(cid!==CHAIN_HEX){try{await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:CHAIN_HEX}]})}
    catch(e){if(e&&e.code===4902){await eth.request({method:'wallet_addEthereumChain',params:[{chainId:CHAIN_HEX,chainName:'Base',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:['https://mainnet.base.org'],blockExplorerUrls:['https://basescan.org']}]})}else throw e}}
  return eth;}

async function usdcBalance(eth,addr){var data='0x70a08231'+addr.toLowerCase().replace(/^0x/,'').padStart(64,'0');var r=await eth.request({method:'eth_call',params:[{to:USDC,data:data},'latest']});return parseInt(r,16)}

function parseReceipt(fr){if(fr.length!==332)throw new Error('Receipt length');var dv=new DataView(fr.buffer,fr.byteOffset);
  var dom=new TextDecoder().decode(fr.slice(0,10));if(dom!=='M4-CALL-v1'||fr[228]!==1)throw new Error('Receipt domain/status');
  var u64=function(o){return Number(dv.getBigUint64(o,false))};var V={1:'ALLOW',2:'BLOCK',3:'INVALID'};if(!V[fr[229]])throw new Error('Receipt verdict');
  return {chain:u64(16),req:hex(fr.slice(56,88)),res:hex(fr.slice(88,120)),payer:'0x'+hex(fr.slice(120,140)),tx:'0x'+hex(fr.slice(140,172)),block:u64(172),amount:u64(212),issued:u64(220),verdict:V[fr[229]],body:fr.slice(0,268),sig:fr.slice(268)};}

var PKEY='qedfy_pay_pending_v1',RKEY='qedfy_pay_verified_receipt_v1',MEMP=null;
function holdErr(m){var e=new Error('HOLD: '+m+' Do not sign again.');e.hold=true;return e}
function store(){var s;try{s=window.localStorage;var t='qedfy_probe_'+Math.random().toString(36).slice(2);s.setItem(t,'1');var ok=s.getItem(t)==='1';s.removeItem(t);if(ok)return s}catch(e){}
  throw holdErr('browser storage is unavailable, so a signed payment cannot be kept safely. Nothing new was signed.')}
function readPending(){var s=store(),raw;try{raw=s.getItem(PKEY)}catch(e){throw holdErr('browser storage could not be read.')}if(raw===null)return null;var p;
  try{p=JSON.parse(raw)}catch(e){throw holdErr('the kept payment record is unreadable.')}
  if(!p||typeof p.pay!=='string'||typeof p.req!=='string'||!/^0x[0-9a-f]{40}$/.test(p.from)||!/^0x[0-9a-f]{64}$/.test(p.nonce)||!(p.vb>0)||!p.acc||p.state!=='sent')throw holdErr('the kept payment record is incomplete.');return p}
function writePending(p){var s=store(),v=JSON.stringify(p);try{s.setItem(PKEY,v)}catch(e){throw holdErr('the signed payment could not be saved.')}if(s.getItem(PKEY)!==v)throw holdErr('the signed payment could not be saved.')}
function clearPending(p){var s=store(),cur=s.getItem(PKEY);if(cur===null)return;var c;try{c=JSON.parse(cur)}catch(e){throw holdErr('the kept payment record is unreadable.')}
  if(c&&c.nonce===p.nonce){s.removeItem(PKEY);if(s.getItem(PKEY)!==null)throw holdErr('the settled payment record could not be cleared.')}}
function saveReceipt(p,out){var s=store(),v=JSON.stringify({nonce:p.nonce,tx:out.R.tx,m4call01:out.rhex,request:p.req,result:out.rawResult,verdict:out.R.verdict});
  try{s.setItem(RKEY,v)}catch(e){throw holdErr('the verified receipt could not be saved, so the signed payment is kept.')}
  if(s.getItem(RKEY)!==v)throw holdErr('the verified receipt could not be saved, so the signed payment is kept.')}
function savedReceipt(p){var s=store(),raw=s.getItem(RKEY);if(raw===null)return null;var r;try{r=JSON.parse(raw)}catch(e){return null}
  return (r&&r.nonce===p.nonce&&r.request===p.req&&typeof r.m4call01==='string'&&typeof r.result==='string')?r:null}
async function withLock(fn){
  if(typeof navigator==='undefined'||!navigator.locks||!navigator.locks.request)throw holdErr('Web Locks API is unavailable in this browser; HOLD to prevent cross-tab double signing.');
  return navigator.locks.request('qedfy-pay',{ifAvailable:true},function(l){if(!l)throw holdErr('a payment is already in progress in another tab of this site; finish it there.');return fn()})}
async function finalizedBlock(eth){var b;try{b=await eth.request({method:'eth_getBlockByNumber',params:['finalized',false]})}
  catch(e){throw holdErr('the Base RPC did not return the finalized block, so the earlier payment cannot be reconciled now.')}
  if(!b||typeof b.number!=='string'||!/^0x[0-9a-fA-F]+$/.test(b.number)||typeof b.timestamp!=='string'||!/^0x[0-9a-fA-F]+$/.test(b.timestamp))throw holdErr('the Base RPC returned an invalid finalized block.');
  var ts=parseInt(b.timestamp,16);if(!(ts>0))throw holdErr('the Base RPC returned an invalid finalized block.');return {number:b.number,ts:ts}}
async function authStateAt(eth,from,nonce,blockHex){var r;try{r=await eth.request({method:'eth_call',params:[{to:USDC,data:'0xe94a0102'+from.replace(/^0x/,'').padStart(64,'0')+nonce.replace(/^0x/,'')},blockHex]})}
  catch(e){throw holdErr('the Base RPC did not answer, so the earlier payment cannot be reconciled now.')}
  if(typeof r!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(r))throw holdErr('the Base RPC answer is not a valid authorizationState.');
  var v=r.slice(2).replace(/^0+/,'');if(v==='')return false;if(v==='1')return true;throw holdErr('unexpected authorizationState value from the Base RPC.')}
async function sendSigned(p){var st=0,body='',t0=Date.now();
  for(;;){try{var rr=await fetch(NODE+'/v1/call',{method:'POST',headers:{'content-type':'application/json','payment-signature':p.pay},body:p.req});st=rr.status;body=await rr.text()}catch(e){st=0;body=String(e&&e.message||e)}
    if(st===200||(st!==0&&st!==202&&st!==502&&st!==503&&st!==504)||Date.now()-t0>90000)break;
    log(st===202?'Payment included in a Base block, waiting for confirmations…':'No final answer yet ('+(st||'no connection')+'), re-sending the same signed payment…');await new Promise(function(x){setTimeout(x,5000)})}
  return {st:st,body:body}}
async function verifyParts(p,rhex,rawResult){var fr,R;
  try{if(typeof rhex!=='string'||!/^[0-9a-f]{664}$/.test(rhex))throw 0;JSON.parse(rawResult);fr=unhex(rhex);R=parseReceipt(fr)}
  catch(e){throw holdErr('HTTP 200 without a valid receipt. The signed payment is kept; press again to re-send the SAME authorization.')}
  var ok=await edVerify(R.sig,R.body);
  var reqOk=hex(await sha(enc.encode(p.req)))===R.req, resOk=hex(await sha(enc.encode(rawResult)))===R.res;
  if(!ok||!reqOk||!resOk||R.chain!==8453||R.amount!==+p.acc.amount||R.payer.toLowerCase()!==p.from||!/[1-9a-f]/.test(R.tx.slice(2)))
    throw holdErr('the receipt check FAILED (signature '+ok+', request '+reqOk+', result '+resOk+'). Do not rely on this answer. The signed payment is kept.');
  return {R:R,rawResult:rawResult,rhex:rhex}}
async function verifyReceipt(p,body){var d,k;
  try{d=JSON.parse(body);k=body.indexOf('"result":');if(k<0)throw 0}catch(e){throw holdErr('HTTP 200 without a valid receipt. The signed payment is kept; press again to re-send the SAME authorization.')}
  return verifyParts(p,d.m4call01,body.slice(k+9,body.length-1))}
async function newPayment(){var req=buildRequest();log('Request: '+req);
    var s=await stats();if(s.halted||!s.p1_enabled){throw new Error('The service is paused right now (signed status: halted). Nothing was charged.')}
    log('Signed node status verified. Price '+(s.price_atoms/1e6).toFixed(2)+' USDC.');
    var r=await fetch(NODE+'/v1/call',{method:'POST',headers:{'content-type':'application/json'},body:req});
    if(r.status!==402){var t=await r.text();throw new Error('Unexpected answer '+r.status+': '+t.slice(0,200)+' (nothing charged)')}
    var pr=JSON.parse(atob(r.headers.get('PAYMENT-REQUIRED')));var acc=pr.accepts[0];
    if(String(acc.payTo).toLowerCase()!==SAFE||acc.network!=='eip155:8453'||String(acc.asset).toLowerCase()!==USDC.toLowerCase()||!/^\d+$/.test(acc.amount)||+acc.amount<=0||+acc.amount>MAX_ATOMS)throw new Error('Unexpected payment terms; nothing was charged');
    var eth=await ensureWallet();log('Wallet '+acct);
    var bal=await usdcBalance(eth,acct);if(bal<+acc.amount)throw new Error('This wallet has '+(bal/1e6)+' USDC on Base; '+(acc.amount/1e6)+' needed. No ETH is needed.');
    var nonce='0x'+hex(crypto.getRandomValues(new Uint8Array(32)));var vb=Math.floor(Date.now()/1000)+240;
    var msg={from:acct,to:acc.payTo,value:acc.amount,validAfter:'0',validBefore:String(vb),nonce:nonce};
    var td={types:{EIP712Domain:[{name:'name',type:'string'},{name:'version',type:'string'},{name:'chainId',type:'uint256'},{name:'verifyingContract',type:'address'}],
      TransferWithAuthorization:[{name:'from',type:'address'},{name:'to',type:'address'},{name:'value',type:'uint256'},{name:'validAfter',type:'uint256'},{name:'validBefore',type:'uint256'},{name:'nonce',type:'bytes32'}]},
      primaryType:'TransferWithAuthorization',domain:{name:'USD Coin',version:'2',chainId:8453,verifyingContract:USDC},message:msg};
    store();   // r5: без рабочего хранилища подпись не запрашивается
    log('Sign in your wallet: '+(acc.amount/1e6)+' USDC to the QEDFY Safe (no gas).');
    var sig=await eth.request({method:'eth_signTypedData_v4',params:[acct,JSON.stringify(td)]});
    var pay=btoa(JSON.stringify({x402Version:2,accepted:acc,payload:{signature:sig,authorization:msg},extensions:{'payment-identifier':{info:{id:'web-'+hex(crypto.getRandomValues(new Uint8Array(12)))}}}}));
    var p={pay:pay,req:req,acc:acc,from:String(acct).toLowerCase(),nonce:nonce,vb:vb,state:'sent',t:Date.now()};
    try{writePending(p)}catch(e){MEMP=p;throw e}   // r5: сохранено ДО отправки
    return p}
async function finish(p,out){saveReceipt(p,out);clearPending(p);show(out.R,p.req,out.rawResult,out.rhex)}   // r6: квитанция сохранена ДО снятия записи
async function runLocked(){var p=null;
  if(MEMP){writePending(MEMP);MEMP=null}
  p=readPending();
  if(p){var sr=savedReceipt(p);
    if(sr){var o=await verifyParts(p,sr.m4call01,sr.result);log('Verified receipt for this payment found in this browser: no network call, no new signature.');await finish(p,o);return}
    var eth0=await ensureWallet();var fb=await finalizedBlock(eth0);var used=await authStateAt(eth0,p.from,p.nonce,fb.number);
    if(!used&&fb.ts>p.vb){log('Earlier authorization '+p.nonce.slice(0,10)+'… is unused at finalized Base block '+parseInt(fb.number,16)+' and that block is past its validBefore: it can never be charged.');clearPending(p);p=null}
    else{acct=p.from;log('HOLD: an earlier signed payment is not reconciled'+(used?' (nonce used at a finalized Base block: settled)':' (finalized Base block not yet past validBefore)')+'. Re-sending the SAME authorization; no new signature.')}}
  if(!p)p=await newPayment();
  var res=await sendSigned(p);
  if(res.st===200){var out=await verifyReceipt(p,res.body);await finish(p,out);return}
  throw holdErr('no verified receipt (answer '+(res.st||'no connection')+': '+String(res.body).slice(0,120)+'). The signed payment is kept. Press the button to re-send the SAME authorization to '+NODE+'/v1/call; a new signature is offered only after a finalized Base block is past validBefore and shows nonce '+p.nonce.slice(0,10)+'… unused.')}
async function run(){clearLog();var btn=$('qp-go');btn.disabled=true;
  try{await withLock(runLocked)}catch(e){log(String(e&&e.message||e),'qp-err')}finally{btn.disabled=false}}

function show(R,req,rawResult,rhex){var box=$('qp-result');box.hidden=false;var v=$('qp-verdict');v.textContent=R.verdict;v.className=R.verdict==='ALLOW'?'a':'b';
  var mm=MEANING[tab()]||MEANING.payout;$('qp-meaning').textContent=R.verdict==='ALLOW'?mm[0]:R.verdict==='BLOCK'?mm[1]:'Invalid input. Do not send.';
  $('qp-tx').href='https://basescan.org/tx/'+R.tx;$('qp-tx').textContent=R.tx.slice(0,10)+'…'+R.tx.slice(-4);
  log('Receipt verified: Ed25519 by node '+PIN.slice(0,16)+'…, bound to your request, the result and payment tx.','qp-ok');
  var file={qedfy_receipt:'M4CALL01',node_pubkey:PIN,verdict:R.verdict,request:req,result:JSON.parse(rawResult),receipt_hex:rhex,tx:R.tx,block:R.block,payer:R.payer,amount_atoms:R.amount,issued:R.issued,verify:'https://qedfy.com/verify.html (offline, in your browser) — or qedfy-mcp qedfy_verify_receipt'};
  var a=$('qp-dl');a.href=URL.createObjectURL(new Blob([JSON.stringify(file,null,1)],{type:'application/json'}));a.download='qedfy-receipt-'+R.tx.slice(2,10)+'.json';}

document.addEventListener('DOMContentLoaded',function(){var b=$('qp-go');if(b)b.addEventListener('click',run);});
})();
