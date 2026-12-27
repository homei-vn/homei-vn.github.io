/* HOMei – lớp máy chủ (Firebase): đăng nhập, lưu dữ liệu lên mây, link học viên */
'use strict';
(function(){
const CFG={apiKey:"AIzaSyCmwUuU8lltzJ-peszYsOtQ5v8nF1BGGpw",authDomain:"homei-12.firebaseapp.com",projectId:"homei-12",storageBucket:"homei-12.firebasestorage.app",messagingSenderId:"53939645811",appId:"1:53939645811:web:31d8c59db52f8b108ea906"};
const CHUNK=250000,DELAY=1500;
const dayStr=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const $=s=>document.querySelector(s);
/* ---------- mã hoá trên máy thầy ----------
   Dữ liệu được mã hoá (AES-GCM 256) bằng khoá K trước khi gửi lên máy chủ. K chỉ nằm trên máy thầy.
   Máy chủ chỉ giữ K đã được khoá lại bằng mật khẩu (wk) và bằng mã khôi phục (wr), nên chủ HOMei không mở được. */
const te=new TextEncoder(),td=new TextDecoder(),SUB=crypto.subtle,ITER=210000;
const b64=u=>{let s='';const b=new Uint8Array(u);for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(s)};
const ub64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function kdf(secret,salt){const base=await SUB.importKey('raw',te.encode(secret),'PBKDF2',false,['deriveKey']);return SUB.deriveKey({name:'PBKDF2',salt,iterations:ITER,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(key,bytes){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(await SUB.encrypt({name:'AES-GCM',iv},key,bytes))}
async function unseal(key,str){const [i,c]=String(str).split('.');return new Uint8Array(await SUB.decrypt({name:'AES-GCM',iv:ub64(i)},key,ub64(c)))}
async function wrapWith(secret,K){const salt=crypto.getRandomValues(new Uint8Array(16));return{s:b64(salt),c:await seal(await kdf(secret,salt),await SUB.exportKey('raw',K))}}
async function unwrapWith(secret,w){return SUB.importKey('raw',await unseal(await kdf(secret,ub64(w.s)),w.c),{name:'AES-GCM'},true,['encrypt','decrypt'])}
const newKey=()=>SUB.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
const normCode=c=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function genCode(){const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',b=crypto.getRandomValues(new Uint8Array(24));const s=Array.from(b,x=>A[x%32]).join('');return s.match(/.{4}/g).join('-')}
function idb(){return new Promise((ok,no)=>{const r=indexedDB.open('homei_keys',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function idbGet(k){try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('k').objectStore('k').get(k);q.onsuccess=()=>ok(q.result||null);q.onerror=()=>ok(null)})}catch{return null}}
async function idbPut(k,v){try{const d=await idb();await new Promise(ok=>{const t=d.transaction('k','readwrite');t.objectStore('k').put(v,k);t.oncomplete=ok;t.onerror=ok})}catch{}}
async function idbDel(k){try{const d=await idb();await new Promise(ok=>{const t=d.transaction('k','readwrite');t.objectStore('k').delete(k);t.oncomplete=ok;t.onerror=ok})}catch{}}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DEV=(()=>{try{let d=localStorage.getItem('homei_dev');if(!d){d=Math.random().toString(36).slice(2,10);localStorage.setItem('homei_dev',d)}return d}catch{return'x'}})();
let K=null,PW=null,META=null,app,auth,db,U=null,ref=null,D0=null,lastT=0,oldN=0,dirty=false,timer=null,busy=false,again=false,syncAt=0,syncErr='',unsub=null,signup=null;
try{app=firebase.initializeApp(CFG);auth=firebase.auth();auth.languageCode='vi';db=firebase.firestore()}catch(e){fatal('Không tải được máy chủ. Kiểm tra mạng rồi tải lại trang.');return}

/* ---------- giao diện đăng nhập ---------- */
const CSS=`#hmA{position:fixed;inset:0;z-index:9999;background:linear-gradient(160deg,#0f3d2e,#16181b 70%);color:#fff;overflow:auto;font:16px/1.45 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;padding:max(28px,env(safe-area-inset-top)) 20px 28px}
#hmA .w{max-width:400px;margin:0 auto}#hmA h1{font-size:34px;margin:18px 0 0;letter-spacing:-.5px}#hmA .s{color:#b9c8c2;margin:4px 0 22px}
#hmA .c{background:#fff;color:#1b1f1e;border-radius:18px;padding:18px}#hmA label{display:block;font-size:13px;color:#5b6563;margin:10px 0 4px}
#hmA input{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border:1px solid #d5dcda;border-radius:12px;background:#fafbfb;color:#1b1f1e}
#hmA .b{display:block;width:100%;border:0;border-radius:12px;padding:13px;font-size:16px;font-weight:700;margin-top:14px;background:#1f7a55;color:#fff}
#hmA .b.l{background:#eef3f1;color:#1f7a55}#hmA .lk{background:none;border:0;color:#1f7a55;font-size:14px;padding:10px 0 0;text-decoration:underline}
#hmA .e{color:#c23b3b;font-size:14px;margin-top:10px;min-height:1em}#hmA .ok{color:#1f7a55}#hmA .ft{color:#b9c8c2;font-size:13px;text-align:center;margin-top:18px}
#hmA .ft a{color:#fff}#hmA .tb{display:flex;gap:6px;background:#eef3f1;border-radius:12px;padding:4px;margin-bottom:6px}#hmA .tb button{flex:1;border:0;background:none;padding:9px;border-radius:9px;font-weight:700;color:#5b6563;font-size:15px}
#hmA .tb button.on{background:#fff;color:#1b1f1e;box-shadow:0 1px 3px rgba(0,0,0,.12)}#hmA .ld{text-align:center;padding:60px 0;color:#b9c8c2}
#hmA .gg{display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;color:#1b1f1e;border:1px solid #d5dcda;margin-top:10px}#hmA .or{display:flex;align-items:center;gap:10px;color:#7a8583;font-size:13px;margin:14px 0 2px}#hmA .or:before,#hmA .or:after{content:'';flex:1;height:1px;background:#e3e8e6}
#hmA .pk{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:#f3f7f5;border:1px solid #dbe6e1;border-radius:14px;padding:14px;margin-top:12px;color:#1b1f1e;text-decoration:none;font:inherit}
#hmA .pk b{display:block;font-size:17px}#hmA .pk small{display:block;color:#5b6563;font-size:13px;margin-top:2px}#hmA .pk>span:last-child{margin-left:auto;font-size:22px;color:#1f7a55}#hmA .pi{font-size:28px}`;
function shell(inner,nofoot){let el=$('#hmA');if(!el){const st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);el=document.createElement('div');el.id='hmA';document.body.appendChild(el)}
 el.innerHTML=`<div class="w"><h1>HOMei</h1><div class="s">${MODE==='pick'?'Ôn lý thuyết cho học viên · Quản lý dạy lái cho giáo viên':'Quản lý học viên, xe, lịch dạy và thu chi cho giáo viên dạy lái'}</div>${inner}${nofoot?'':'<div class="ft"><a href="#" data-pick>‹ Tôi là học viên</a></div>'}</div>`;return el}
function loading(t){shell(`<div class="ld">${esc(t||'Đang tải…')}</div>`,true)}
function fatal(t){shell(`<div class="c"><b>Có lỗi</b><div class="e">${esc(t)}</div><button class="b" onclick="location.reload()">Tải lại</button></div>`,true)}
let MODE=(()=>{try{return localStorage.getItem('homei_role')==='gv'?'in':'pick'}catch{return'pick'}})();
function pick(){const el=shell(`<div class="c"><b style="font-size:18px">Bạn là ai?</b>
 <a class="pk" href="on-tap/"><span class="pi">📘</span><span><b>Tôi là học viên</b><small>Ôn 600 câu lý thuyết, thi thử. Không cần tài khoản.</small></span><span>›</span></a>
 <button type="button" class="pk" data-m="in"><span class="pi">🚗</span><span><b>Tôi là giáo viên</b><small>Đăng nhập để quản lý học viên, xe, lịch, thu chi.</small></span><span>›</span></button>
 <div style="font-size:13px;color:#7a8583;margin-top:12px">Học viên được thầy/cô gửi link mời thì cứ mở đúng link đó, app tự đưa vào bước kết nối.</div></div>`,true);
 el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{MODE=b.dataset.m;try{localStorage.setItem('homei_role','gv')}catch{}form()})}
function form(msg,ok){if(MODE==='pick')return pick();const up=MODE==='up',fg=MODE==='fg';
 const el=shell(`<div class="c">${fg?'<b>Lấy lại mật khẩu</b><div style="font-size:14px;color:#5b6563;margin-top:4px">Nhập email đã đăng ký, chúng tôi gửi link đặt mật khẩu mới.</div>':`<div class="tb"><button type="button" class="${up?'':'on'}" data-m="in">Đăng nhập</button><button type="button" class="${up?'on':''}" data-m="up">Tạo tài khoản</button></div>`}
 ${fg?'':`<button type="button" class="b gg" id="hmG"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.7 2.3-8.7 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Tiếp tục với Google</button><div class="or"><span>hoặc dùng email</span></div>`}<form id="hmF" autocomplete="on">${up?`<label>Họ tên</label><input name="name" autocomplete="name" placeholder="VD: Nguyễn Văn Hùng" required><label>Số điện thoại</label><input name="phone" type="tel" autocomplete="tel" placeholder="VD: 0912 000 111" required>`:''}
 <label>Email</label><input name="email" type="email" autocomplete="${up?'email':'username'}" inputmode="email" autocapitalize="off" required>
 ${fg?'':`<label>Mật khẩu${up?' (ít nhất 6 ký tự)':''}</label><input name="pw" type="password" autocomplete="${up?'new-password':'current-password'}" minlength="6" required>`}
 <div class="e ${ok?'ok':''}">${esc(msg||'')}</div><button class="b" type="submit">${fg?'Gửi link':up?'Tạo tài khoản':'Đăng nhập'}</button></form>
 ${fg?'<button class="lk" data-m="in">‹ Quay lại đăng nhập</button>':up?'<div style="font-size:12px;color:#7a8583;margin-top:10px">Tạo tài khoản là bạn đồng ý dùng app đúng mục đích quản lý dạy lái. Dữ liệu của bạn chỉ mình bạn xem được.</div>':'<button class="lk" data-m="fg">Quên mật khẩu?</button>'}</div>`);
 el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{MODE=b.dataset.m;form()});
 el.querySelector('[data-pick]').onclick=e=>{e.preventDefault();MODE='pick';try{localStorage.removeItem('homei_role')}catch{}form()};
 const gb=$('#hmG');if(gb)gb.onclick=googleIn;
 $('#hmF').onsubmit=async e=>{e.preventDefault();const o=Object.fromEntries(new FormData(e.target));const btn=e.target.querySelector('.b'),er=e.target.querySelector('.e');
  const em=String(o.email||'').trim();btn.disabled=true;PW=o.pw||null;er.className='e';er.textContent='Đang xử lý…';
  try{if(fg){await auth.sendPasswordResetEmail(em);MODE='in';form('Đã gửi link vào '+em+'. Mở email (kể cả mục Spam) để đặt mật khẩu mới.',true);return}
   if(up){const nm=String(o.name||'').trim(),ph=String(o.phone||'').trim();if(nm.length<2){throw{code:'x/name'}}if(ph.replace(/\D/g,'').length<9){throw{code:'x/phone'}}
    signup={name:nm,phone:ph};const c=await auth.createUserWithEmailAndPassword(em,o.pw);try{await c.user.sendEmailVerification()}catch{}}
   else await auth.signInWithEmailAndPassword(em,o.pw)}
  catch(err){signup=null;btn.disabled=false;er.className='e';er.textContent=errMsg(err)}}}
async function googleIn(){const er=$('#hmF .e');try{if(er){er.className='e';er.textContent='Đang mở Google…'}try{localStorage.setItem('homei_role','gv')}catch{}
 const pv=new firebase.auth.GoogleAuthProvider();pv.setCustomParameters({prompt:'select_account'});PW=null;signup=null;await auth.signInWithPopup(pv)}
 catch(e){if(er){er.textContent=e&&e.code==='auth/popup-closed-by-user'||e&&e.code==='auth/cancelled-popup-request'?'':e&&e.code==='auth/popup-blocked'?'Trình duyệt chặn cửa sổ Google. Mở HOMei bằng Safari rồi thử lại, hoặc dùng email.':errMsg(e)}}}
const hasPw=()=>!!(U&&(U.providerData||[]).some(p=>p.providerId==='password'));
function errMsg(e){const c=e&&e.code||'';return({'auth/invalid-credential':'Email hoặc mật khẩu không đúng.','auth/wrong-password':'Email hoặc mật khẩu không đúng.','auth/user-not-found':'Email này chưa có tài khoản. Bấm “Tạo tài khoản”.','auth/invalid-login-credentials':'Email hoặc mật khẩu không đúng.',
 'auth/email-already-in-use':'Email này đã có tài khoản. Hãy đăng nhập.','auth/weak-password':'Mật khẩu cần ít nhất 6 ký tự.','auth/invalid-email':'Email chưa đúng.','auth/missing-email':'Nhập email.',
 'auth/account-exists-with-different-credential':'Email này đã có tài khoản. Đăng nhập bằng email và mật khẩu trước.','auth/unauthorized-domain':'Tên miền chưa được phép đăng nhập Google. Báo ban quản trị HOMei.','auth/too-many-requests':'Thử sai nhiều lần. Đợi vài phút rồi thử lại.','auth/network-request-failed':'Không có mạng. Kiểm tra kết nối rồi thử lại.','auth/user-disabled':'Tài khoản đã bị khoá.',
 'x/name':'Nhập họ tên.','x/phone':'Số điện thoại chưa đúng.'})[c]||('Có lỗi: '+(e&&e.message||c))}

/* ---------- dữ liệu ---------- */
function blank(me){return{me:{name:me.name||'',phone:me.phone||'',route:''},role:'gv',diemOwn:'',hv:[],xe:[],cp:[],diem:[],vc:[],myvc:[],don:[],seq:1,cd:{posts:[],demo:false},k1:1,k2:1,noHm:1}}
const CK=()=>'homei_c_'+U.uid;
function cacheGet(){try{return JSON.parse(localStorage.getItem(CK()))}catch{return null}}
function cachePut(t,d){try{localStorage.setItem(CK(),JSON.stringify({t,d}))}catch{}}
async function pull(){const qs=await ref.collection('d').get();const parts=[];qs.forEach(x=>{const v=x.data();parts[v.i]=v.s});oldN=parts.length;let s=parts.join('');if(s.startsWith('E1:')){if(!K)throw new Error('Chưa mở khoá dữ liệu');s=td.decode(await unseal(K,s.slice(3)))}return JSON.parse(s)}
function strip(d){const c=Object.assign({},d);delete c.adm;delete c.cdAcc;if(c.cd)c.cd=Object.assign({},c.cd,{posts:[]});return c}
async function push(){if(busy){again=true;return}if(!dirty||!U||!K)return;busy=true;dirty=false;const t=lastT;
 try{let s='E1:'+await seal(K,te.encode(JSON.stringify(strip(D0))));const n=Math.max(1,Math.ceil(s.length/CHUNK)),b=db.batch();
  for(let i=0;i<n;i++)b.set(ref.collection('d').doc(String(i)),{i,s:s.slice(i*CHUNK,(i+1)*CHUNK)});
  for(let i=n;i<oldN;i++)b.delete(ref.collection('d').doc(String(i)));
  b.set(ref,{t,n,dev:DEV,seen:dayStr(),name:D0.me?.name||'',phone:firebase.firestore.FieldValue.delete(),nHv:firebase.firestore.FieldValue.delete(),nXe:firebase.firestore.FieldValue.delete(),nCa:firebase.firestore.FieldValue.delete(),bytes:firebase.firestore.FieldValue.delete()},{merge:true});
  await b.commit();oldN=n;syncAt=Date.now();syncErr='';shares().catch(()=>{})}
 catch(e){dirty=true;syncErr=e&&e.code==='permission-denied'?'Tài khoản đang bị khoá hoặc không có quyền lưu.':'Chưa lưu lên mây được (mất mạng?). App sẽ tự thử lại.';setTimeout(sched,15000)}
 finally{busy=false;if(again){again=false;sched()}}}
function sched(){clearTimeout(timer);timer=setTimeout(push,DELAY)}

/* link học viên: mỗi học viên có link riêng → bản rút gọn chỉ gồm thông tin của học viên đó */
function shareOf(h){const d=D0,ca=(d.ca||[]).filter(k=>k.hv===h.id).map(k=>({hv:k.hv,st:k.st,date:k.date,start:k.start,end:k.end,kind:k.kind,xe:k.xe,gv:k.gv}));
 const xs=new Set(ca.map(k=>k.xe).concat(h.xe||[]));const tps=new Set(ca.map(k=>k.gv).concat(h.gv||[]));
 const hh={};['id','name','hang','status','dat','datM','datNi','datAt','ltP','gv','xe','start','tok','tokExp','hideFee'].forEach(k=>{if(h[k]!==undefined)hh[k]=h[k]});if(!h.hideFee){hh.fee=h.fee;hh.paid=h.paid}
 return{me:{name:d.me?.name||'',phone:d.me?.phone||''},hv:[hh],ca,xe:(d.xe||[]).filter(x=>xs.has(x.id)).map(x=>({id:x.id,plate:x.plate,model:x.model})),
  tp:(d.tp||[]).filter(t=>tps.has(t.id)).map(t=>({id:t.id,name:t.name,phone:t.phone})),thu:h.hideFee||!d.thu?null:(d.thu).filter(z=>z.hv===h.id).map(z=>({hv:z.hv,amt:z.amt}))}}
async function shares(){const k='homei_sh_'+U.uid;let old={};try{old=JSON.parse(localStorage.getItem(k))||{}}catch{}
 const now={},b=db.batch();let ops=0;
 for(const h of(D0.shareOn===true?D0.hv||[]:[])){if(!h.tok||(h.tokExp&&Date.now()>h.tokExp))continue;const s=JSON.stringify(shareOf(h));const hs=hash(s);now[h.tok]=hs;if(old[h.tok]!==hs){b.set(db.doc('share/'+h.tok),{owner:U.uid,t:Date.now(),d:s});ops++}}
 for(const tk in old)if(!(tk in now)){b.delete(db.doc('share/'+tk));ops++}
 if(!ops)return;await b.commit();try{localStorage.setItem(k,JSON.stringify(now))}catch{}}
function hash(s){let h=5381;for(let i=0;i<s.length;i++)h=(h*33^s.charCodeAt(i))>>>0;return h.toString(36)+s.length}

/* ---------- khởi động ---------- */
auth.onAuthStateChanged(async u=>{if(!u){U=null;K=null;if(unsub){unsub();unsub=null}if(window.HM_started){location.reload();return}form();return}
 if(U&&U.uid===u.uid)return;U=u;ref=db.doc('users/'+u.uid);boot()});
async function boot(){const u=U;loading('Đang tải dữ liệu…');
 let meta=null,off=false;META=null;try{const s=await ref.get();meta=s.exists?s.data():null}catch(e){if(e&&e.code==='permission-denied'){fatal('Máy chủ chưa mở quyền truy cập dữ liệu. Báo ban quản trị HOMei.');return}off=true}
 META=meta;if(meta&&meta.locked)return lockedView(meta);
 /* khoá mã hoá: lấy từ máy này, hoặc mở bằng mật khẩu, hoặc tạo mới */
 let newCode=null;if(!K)K=await idbGet('k_'+u.uid);
 if(!off){if(meta&&meta.enc){if(!K){if(!PW)return hasPw()?unlockView():recoverView('',true);try{if(!meta.wk)throw 0;K=await unwrapWith(PW,meta.wk);await idbPut('k_'+u.uid,K)}catch(e){return recoverView()}}}
  else{if(!PW&&hasPw())return unlockView(true);K=await newKey();newCode=genCode();const wk=PW?await wrapWith(PW,K):null,wr=await wrapWith(newCode,K);
   if(!meta){const info=signup||{name:u.displayName||''};await ref.set({email:u.email||'',name:info.name,created:firebase.firestore.FieldValue.serverTimestamp(),seen:dayStr(),t:0,n:0},{merge:true})}
   await ref.set(Object.assign({enc:1,wr,encAt:dayStr()},wk?{wk}:{}),{merge:true});await idbPut('k_'+u.uid,K);meta=Object.assign(meta||{t:0,n:0},{enc:1,wk,wr});META=meta;dirty=true}}
 else if(!K&&!(cacheGet()||{}).d){fatal('Không có mạng nên chưa mở được dữ liệu. Kiểm tra mạng rồi tải lại.');return}
 PW=null;
 const c=cacheGet();let d=null;
 try{if(off){d=c&&c.d;if(!d){fatal('Không có mạng nên chưa tải được dữ liệu. Kiểm tra mạng rồi tải lại.');return}lastT=c.t;dirty=false}
  else if(meta&&meta.n){if(c&&c.t>meta.t){d=c.d;lastT=c.t;oldN=meta.n;dirty=true}else{d=await pull();lastT=meta.t||Date.now();cachePut(lastT,d)}if(newCode)dirty=true}
  else{const info=signup||{name:u.displayName||''};d=c&&c.d||blank(info);lastT=Date.now();dirty=true}}
 catch(e){if(c&&c.d){d=c.d;lastT=c.t}else{fatal('Không tải được dữ liệu: '+(e&&e.message||e));return}}
 if(signup&&u.displayName!==signup.name){try{await u.updateProfile({displayName:signup.name})}catch{}}
 D0=d;
 const go=()=>{start();if(dirty)sched();try{ref.set({seen:dayStr()},{merge:true}).catch(()=>{})}catch{}
  unsub=ref.onSnapshot(s=>{const m=s.data();if(!m)return;if(m.locked){lockedView(m);return}
   if(m.t>lastT&&m.dev!==DEV&&!dirty&&!busy){pull().then(nd=>{lastT=m.t;oldN=m.n;D0=nd;cachePut(lastT,nd);if(window.HM_set){window.HM_set(nd);window.HM_toast&&window.HM_toast('Đã cập nhật dữ liệu từ máy khác')}}).catch(()=>{})}},()=>{})};
 if(newCode)codeView(newCode,go);else go()}
/* màn mở khoá khi máy này chưa có khoá (đăng nhập sẵn nhưng chưa nhập mật khẩu ở máy này) */
function unlockView(setup){shell(`<div class="c"><b>${setup?'Bật mã hoá dữ liệu':'Mở khoá dữ liệu trên máy này'}</b><div style="font-size:14px;color:#5b6563;margin-top:6px;line-height:1.5">${setup?'Dữ liệu của bạn sẽ được mã hoá ngay trên máy trước khi lưu lên máy chủ. Nhập mật khẩu tài khoản để bắt đầu.':'Dữ liệu của bạn được mã hoá. Nhập mật khẩu tài khoản <b>'+esc(U.email)+'</b> để mở trên máy này.'}</div>
 <form id="ulf"><label>Mật khẩu</label><input name="pw" type="password" autocomplete="current-password" required><div class="e"></div><button class="b">Mở khoá</button></form><button class="lk" onclick="HMC.logout()">Đăng xuất</button></div>`,true);
 $('#ulf').onsubmit=async e=>{e.preventDefault();const pw=e.target.pw.value,er=e.target.querySelector('.e'),b=e.target.querySelector('.b');b.disabled=true;er.textContent='Đang kiểm tra…';
  try{await auth.signInWithEmailAndPassword(U.email,pw);PW=pw;boot()}catch(err){b.disabled=false;er.textContent=errMsg(err)}}}
/* mật khẩu đã đổi (qua email) nên không mở được khoá cũ: dùng mã khôi phục */
function recoverView(msg,dev){shell(`<div class="c"><b>${dev?'Mở dữ liệu trên máy này':'Nhập mã khôi phục'}</b><div style="font-size:14px;color:#5b6563;margin-top:6px;line-height:1.5">${dev?'Dữ liệu của bạn được mã hoá. Lần đầu mở HOMei trên máy này, nhập <b>mã khôi phục</b> (dạng XXXX-XXXX-…) bạn đã lưu khi tạo tài khoản. Các lần sau máy tự mở.':'Mật khẩu của bạn đã đổi nên khoá dữ liệu cũ chưa mở được. Nhập <b>mã khôi phục</b> (dạng XXXX-XXXX-…) bạn đã lưu khi tạo tài khoản.'}</div>
 <form id="rcf"><label>Mã khôi phục</label><input name="code" autocapitalize="characters" autocomplete="off" required><div class="e">${esc(msg||'')}</div><button class="b">Mở dữ liệu</button></form>
 <details style="margin-top:12px;font-size:14px"><summary>Tôi mất cả mã khôi phục</summary><div style="color:#5b6563;margin-top:6px">Không ai mở được dữ liệu cũ, kể cả HOMei. Bạn có thể bắt đầu lại với dữ liệu trống.</div><button class="b l" id="rcnew">Xoá dữ liệu cũ, bắt đầu lại</button></details><button class="lk" onclick="HMC.logout()">Đăng xuất</button></div>`,true);
 const PWnow=PW;
 $('#rcf').onsubmit=async e=>{e.preventDefault();const er=e.target.querySelector('.e');er.textContent='Đang mở…';
  try{const k=await unwrapWith(normCode(e.target.code.value).match(/.{4}/g).join('-'),META.wr);K=k;await idbPut('k_'+U.uid,K);if(PWnow)await ref.set({wk:await wrapWith(PWnow,K)},{merge:true});PW=null;boot()}catch(err){er.textContent='Mã khôi phục không đúng.'}};
 $('#rcnew').onclick=async e=>{const b=e.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Bấm lần nữa: xoá vĩnh viễn dữ liệu cũ';return}
  try{const qs=await ref.collection('d').get(),bt=db.batch();qs.forEach(x=>bt.delete(x.ref));bt.set(ref,{enc:firebase.firestore.FieldValue.delete(),wk:firebase.firestore.FieldValue.delete(),wr:firebase.firestore.FieldValue.delete(),n:0,t:0},{merge:true});await bt.commit();try{localStorage.removeItem('homei_c_'+U.uid)}catch{}oldN=0;K=null;boot()}catch(err){b.textContent='Chưa xoá được: '+(err.code||err.message)}}}
/* hiện mã khôi phục một lần */
function codeView(code,next){shell(`<div class="c"><b>Mã khôi phục của bạn</b><div style="font-size:14px;color:#5b6563;margin-top:6px;line-height:1.5">Dữ liệu của bạn được mã hoá, HOMei cũng không mở được. Nếu quên mật khẩu, bạn cần <b>mã này</b> để lấy lại dữ liệu. Hãy chụp màn hình hoặc chép vào nơi an toàn. HOMei không lưu mã này.</div>
 <div style="font:700 20px/1.4 ui-monospace,Menlo,monospace;letter-spacing:1px;background:#f3f7f5;border-radius:12px;padding:14px;margin-top:12px;text-align:center;word-break:break-all" id="rcode">${esc(code)}</div>
 <button class="b l" id="rcopy">Sao chép mã</button><label style="display:flex;gap:8px;align-items:center;font-size:15px;color:#1b1f1e;margin-top:14px"><input type="checkbox" id="rok" style="width:22px;height:22px"> Tôi đã lưu mã khôi phục</label><button class="b" id="rgo" disabled>Tiếp tục</button></div>`,true);
 $('#rcopy').onclick=()=>{try{navigator.clipboard.writeText(code).then(()=>{$('#rcopy').textContent='Đã sao chép'})}catch{}};
 $('#rok').onchange=e=>{$('#rgo').disabled=!e.target.checked};$('#rgo').onclick=()=>next()}
function start(){if(window.HM_started){window.HM_set&&window.HM_set(D0);$('#hmA')?.remove();return}window.HM_started=true;
 if(window.CONG)try{CONG.init({role:'gv',uid:U.uid,db,gvCode:META&&META.gvCode,saveCode:c=>ref.set({gvCode:c},{merge:true}).catch(()=>{})})}catch(e){console.warn(e)}
 const src=$('#mainjs').textContent,s=document.createElement('script');s.textContent=src;document.body.appendChild(s);$('#hmA')?.remove()}
function lockedView(m){shell(`<div class="c"><b>Tài khoản đang tạm khoá</b><div style="margin-top:8px;font-size:15px">${esc(m.lockNote||'Tài khoản vi phạm quy định sử dụng.')}</div><div style="font-size:14px;color:#5b6563;margin-top:8px">Dữ liệu của bạn vẫn được giữ nguyên. Liên hệ ban quản trị HOMei để được mở lại.</div><button class="b l" onclick="HMC.logout()">Đăng xuất</button></div>`,true)}
window.addEventListener('online',()=>{if(dirty)sched()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty){clearTimeout(timer);push()}});
window.addEventListener('beforeunload',e=>{if(dirty||busy){push();e.preventDefault();e.returnValue=''}});

/* ---------- API cho app ---------- */
window.HMC={
 data:()=>D0,
 save(d){D0=d;lastT=Date.now();cachePut(lastT,d);dirty=true;sched()},
 email:()=>U&&U.email||'',
 uid:()=>U&&U.uid||'',
 status(){return syncErr?`<span style="color:var(--red)">${esc(syncErr)}</span>`:dirty||busy?'Đang lưu lên mây…':syncAt?'Đã lưu lên mây lúc '+new Date(syncAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}):'Dữ liệu đã đồng bộ với mây'},
 async logout(){try{clearTimeout(timer);if(dirty)await push()}catch{}if(dirty&&!confirmLeave())return;try{if(U){localStorage.removeItem('homei_c_'+U.uid);localStorage.removeItem('homei_sh_'+U.uid)}}catch{}if(U)await idbDel('k_'+U.uid);await auth.signOut();location.reload()},
 async resetPw(btn){try{await auth.sendPasswordResetEmail(U.email);btn.textContent='Đã gửi link đổi mật khẩu vào email'}catch(e){btn.textContent=errMsg(e)}btn.disabled=true},
 exportData(){const b=new Blob([JSON.stringify(D0,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='homei-du-lieu-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove()},
 verified:()=>!!(U&&U.emailVerified),
 hasPw:()=>hasPw(),
 enc:()=>!!(K&&META&&META.enc),
 shareCount:()=>{try{return Object.keys(JSON.parse(localStorage.getItem('homei_sh_'+U.uid))||{}).length}catch{return 0}},
 /* tạo mã khôi phục mới (mã cũ hết dùng được) */
 async newRecovery(){if(!K)throw new Error('Chưa mở khoá');const code=genCode();await ref.set({wr:await wrapWith(code,K)},{merge:true});return code},
 /* xoá toàn bộ: dữ liệu, link học viên, mã giáo viên, lời mời, tài khoản đăng nhập */
 async deleteAll(pw){const uid=U.uid;
  if(hasPw())await U.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(U.email,pw));else await U.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
  clearTimeout(timer);dirty=false;
  const ops=[];(await ref.collection('d').get()).forEach(x=>ops.push(x.ref));
  let toks={};try{toks=JSON.parse(localStorage.getItem('homei_sh_'+uid))||{}}catch{}(D0?.hv||[]).forEach(h=>{if(h.tok)toks[h.tok]=1});
  for(const t in toks){try{const d=await db.doc('share/'+t).get();if(d.exists&&d.data().owner===uid)ops.push(d.ref)}catch{}}
  if(META&&META.gvCode)ops.push(db.doc('cg_gv/'+META.gvCode));
  for(const col of['cg_inv','cg_req']){try{(await db.collection(col).where('gvUid','==',uid).get()).forEach(x=>ops.push(x.ref))}catch{}}
  for(let i=0;i<ops.length;i+=400){const b=db.batch();ops.slice(i,i+400).forEach(r=>b.delete(r));await b.commit()}
  await ref.delete();
  try{localStorage.removeItem('homei_c_'+uid);localStorage.removeItem('homei_sh_'+uid);localStorage.removeItem('homei_role')}catch{}await idbDel('k_'+uid);
  await U.delete();location.reload()}
};
function confirmLeave(){const b=document.querySelector('[data-hm-out]');if(b&&!b.dataset.sure){b.dataset.sure=1;b.textContent='Chưa lưu xong. Bấm lần nữa để vẫn đăng xuất';return false}return true}
})();
