/* HOMei – lớp máy chủ (Firebase): đăng nhập, lưu dữ liệu lên mây, link học viên */
'use strict';
(function(){
const CFG={apiKey:"AIzaSyCmwUuU8lltzJ-peszYsOtQ5v8nF1BGGpw",authDomain:"homei-12.firebaseapp.com",projectId:"homei-12",storageBucket:"homei-12.firebasestorage.app",messagingSenderId:"53939645811",appId:"1:53939645811:web:31d8c59db52f8b108ea906"};
const CHUNK=250000,DELAY=1500;
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DEV=(()=>{try{let d=localStorage.getItem('homei_dev');if(!d){d=Math.random().toString(36).slice(2,10);localStorage.setItem('homei_dev',d)}return d}catch{return'x'}})();
let META=null,app,auth,db,U=null,ref=null,D0=null,lastT=0,oldN=0,dirty=false,timer=null,busy=false,again=false,syncAt=0,syncErr='',unsub=null,signup=null;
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
 <form id="hmF" autocomplete="on">${up?`<label>Họ tên</label><input name="name" autocomplete="name" placeholder="VD: Nguyễn Văn Hùng" required><label>Số điện thoại</label><input name="phone" type="tel" autocomplete="tel" placeholder="VD: 0912 000 111" required>`:''}
 <label>Email</label><input name="email" type="email" autocomplete="${up?'email':'username'}" inputmode="email" autocapitalize="off" required>
 ${fg?'':`<label>Mật khẩu${up?' (ít nhất 6 ký tự)':''}</label><input name="pw" type="password" autocomplete="${up?'new-password':'current-password'}" minlength="6" required>`}
 <div class="e ${ok?'ok':''}">${esc(msg||'')}</div><button class="b" type="submit">${fg?'Gửi link':up?'Tạo tài khoản':'Đăng nhập'}</button></form>
 ${fg?'<button class="lk" data-m="in">‹ Quay lại đăng nhập</button>':up?'<div style="font-size:12px;color:#7a8583;margin-top:10px">Tạo tài khoản là bạn đồng ý dùng app đúng mục đích quản lý dạy lái. Dữ liệu của bạn chỉ mình bạn xem được.</div>':'<button class="lk" data-m="fg">Quên mật khẩu?</button>'}</div>`);
 el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{MODE=b.dataset.m;form()});
 el.querySelector('[data-pick]').onclick=e=>{e.preventDefault();MODE='pick';try{localStorage.removeItem('homei_role')}catch{}form()};
 $('#hmF').onsubmit=async e=>{e.preventDefault();const o=Object.fromEntries(new FormData(e.target));const btn=e.target.querySelector('.b'),er=e.target.querySelector('.e');
  const em=String(o.email||'').trim();btn.disabled=true;er.className='e';er.textContent='Đang xử lý…';
  try{if(fg){await auth.sendPasswordResetEmail(em);MODE='in';form('Đã gửi link vào '+em+'. Mở email (kể cả mục Spam) để đặt mật khẩu mới.',true);return}
   if(up){const nm=String(o.name||'').trim(),ph=String(o.phone||'').trim();if(nm.length<2){throw{code:'x/name'}}if(ph.replace(/\D/g,'').length<9){throw{code:'x/phone'}}
    signup={name:nm,phone:ph};const c=await auth.createUserWithEmailAndPassword(em,o.pw);try{await c.user.sendEmailVerification()}catch{}}
   else await auth.signInWithEmailAndPassword(em,o.pw)}
  catch(err){signup=null;btn.disabled=false;er.className='e';er.textContent=errMsg(err)}}}
function errMsg(e){const c=e&&e.code||'';return({'auth/invalid-credential':'Email hoặc mật khẩu không đúng.','auth/wrong-password':'Email hoặc mật khẩu không đúng.','auth/user-not-found':'Email này chưa có tài khoản. Bấm “Tạo tài khoản”.','auth/invalid-login-credentials':'Email hoặc mật khẩu không đúng.',
 'auth/email-already-in-use':'Email này đã có tài khoản. Hãy đăng nhập.','auth/weak-password':'Mật khẩu cần ít nhất 6 ký tự.','auth/invalid-email':'Email chưa đúng.','auth/missing-email':'Nhập email.',
 'auth/too-many-requests':'Thử sai nhiều lần. Đợi vài phút rồi thử lại.','auth/network-request-failed':'Không có mạng. Kiểm tra kết nối rồi thử lại.','auth/user-disabled':'Tài khoản đã bị khoá.',
 'x/name':'Nhập họ tên.','x/phone':'Số điện thoại chưa đúng.'})[c]||('Có lỗi: '+(e&&e.message||c))}

/* ---------- dữ liệu ---------- */
function blank(me){return{me:{name:me.name||'',phone:me.phone||'',route:''},role:'gv',diemOwn:'',hv:[],xe:[],cp:[],diem:[],vc:[],myvc:[],don:[],seq:1,cd:{posts:[],demo:false},k1:1,k2:1,noHm:1}}
const CK=()=>'homei_c_'+U.uid;
function cacheGet(){try{return JSON.parse(localStorage.getItem(CK()))}catch{return null}}
function cachePut(t,d){try{localStorage.setItem(CK(),JSON.stringify({t,d}))}catch{}}
async function pull(){const qs=await ref.collection('d').get();const parts=[];qs.forEach(x=>{const v=x.data();parts[v.i]=v.s});oldN=parts.length;return JSON.parse(parts.join(''))}
function strip(d){const c=Object.assign({},d);delete c.adm;delete c.cdAcc;if(c.cd)c.cd=Object.assign({},c.cd,{posts:[]});return c}
async function push(){if(busy){again=true;return}if(!dirty||!U)return;busy=true;dirty=false;const t=lastT;
 try{const s=JSON.stringify(strip(D0));const n=Math.max(1,Math.ceil(s.length/CHUNK)),b=db.batch();
  for(let i=0;i<n;i++)b.set(ref.collection('d').doc(String(i)),{i,s:s.slice(i*CHUNK,(i+1)*CHUNK)});
  for(let i=n;i<oldN;i++)b.delete(ref.collection('d').doc(String(i)));
  b.set(ref,{t,n,dev:DEV,seen:Date.now(),name:D0.me?.name||'',phone:D0.me?.phone||'',nHv:(D0.hv||[]).length,nXe:(D0.xe||[]).length,nCa:(D0.ca||[]).length,bytes:s.length},{merge:true});
  await b.commit();oldN=n;syncAt=Date.now();syncErr='';shares().catch(()=>{})}
 catch(e){dirty=true;syncErr=e&&e.code==='permission-denied'?'Tài khoản đang bị khoá hoặc không có quyền lưu.':'Chưa lưu lên mây được (mất mạng?). App sẽ tự thử lại.';setTimeout(sched,15000)}
 finally{busy=false;if(again){again=false;sched()}}}
function sched(){clearTimeout(timer);timer=setTimeout(push,DELAY)}

/* link học viên: mỗi học viên có link riêng → bản rút gọn chỉ gồm thông tin của học viên đó */
function shareOf(h){const d=D0,ca=(d.ca||[]).filter(k=>k.hv===h.id).map(k=>({hv:k.hv,st:k.st,date:k.date,start:k.start,end:k.end,kind:k.kind,xe:k.xe,gv:k.gv}));
 const xs=new Set(ca.map(k=>k.xe).concat(h.xe||[]));const tps=new Set(ca.map(k=>k.gv).concat(h.gv||[]));
 const hh=Object.assign({},h);delete hh.note;delete hh.cccd;delete hh.khoan;delete hh.addr;delete hh.dob;
 return{me:{name:d.me?.name||'',phone:d.me?.phone||''},hv:[hh],ca,xe:(d.xe||[]).filter(x=>xs.has(x.id)).map(x=>({id:x.id,plate:x.plate,model:x.model})),
  tp:(d.tp||[]).filter(t=>tps.has(t.id)).map(t=>({id:t.id,name:t.name,phone:t.phone})),thu:d.thu?(d.thu).filter(z=>z.hv===h.id).map(z=>({hv:z.hv,amt:z.amt})):null}}
async function shares(){const k='homei_sh_'+U.uid;let old={};try{old=JSON.parse(localStorage.getItem(k))||{}}catch{}
 const now={},b=db.batch();let ops=0;
 for(const h of(D0.hv||[])){if(!h.tok)continue;const s=JSON.stringify(shareOf(h));const hs=hash(s);now[h.tok]=hs;if(old[h.tok]!==hs){b.set(db.doc('share/'+h.tok),{owner:U.uid,t:Date.now(),d:s});ops++}}
 for(const tk in old)if(!(tk in now)){b.delete(db.doc('share/'+tk));ops++}
 if(!ops)return;await b.commit();try{localStorage.setItem(k,JSON.stringify(now))}catch{}}
function hash(s){let h=5381;for(let i=0;i<s.length;i++)h=(h*33^s.charCodeAt(i))>>>0;return h.toString(36)+s.length}

/* ---------- khởi động ---------- */
auth.onAuthStateChanged(async u=>{if(!u){U=null;if(unsub){unsub();unsub=null}if(window.HM_started){location.reload();return}form();return}
 if(U&&U.uid===u.uid)return;U=u;ref=db.doc('users/'+u.uid);loading('Đang tải dữ liệu…');
 let meta=null,off=false;META=null;try{const s=await ref.get();meta=s.exists?s.data():null}catch(e){if(e&&e.code==='permission-denied'){fatal('Máy chủ chưa mở quyền truy cập dữ liệu. Báo ban quản trị HOMei.');return}off=true}
 META=meta;if(meta&&meta.locked)return lockedView(meta);
 const c=cacheGet();let d=null;
 try{if(off){d=c&&c.d;if(!d){fatal('Không có mạng nên chưa tải được dữ liệu. Kiểm tra mạng rồi tải lại.');return}lastT=c.t;dirty=false}
  else if(meta&&meta.n){if(c&&c.t>meta.t){d=c.d;lastT=c.t;oldN=meta.n;dirty=true}else{d=await pull();lastT=meta.t||Date.now();cachePut(lastT,d)}}
  else{const info=signup||{name:u.displayName||'',phone:''};d=c&&c.d||blank(info);lastT=Date.now();
   await ref.set({email:u.email||'',name:info.name,phone:info.phone,created:firebase.firestore.FieldValue.serverTimestamp(),seen:Date.now(),t:0,n:0},{merge:true});dirty=true}}
 catch(e){if(c&&c.d){d=c.d;lastT=c.t}else{fatal('Không tải được dữ liệu: '+(e&&e.message||e));return}}
 if(signup&&u.displayName!==signup.name){try{await u.updateProfile({displayName:signup.name})}catch{}}
 D0=d;start();if(dirty)sched();
 try{ref.set({seen:Date.now()},{merge:true}).catch(()=>{})}catch{}
 unsub=ref.onSnapshot(s=>{const m=s.data();if(!m)return;if(m.locked){lockedView(m);return}
  if(m.t>lastT&&m.dev!==DEV&&!dirty&&!busy){pull().then(nd=>{lastT=m.t;oldN=m.n;D0=nd;cachePut(lastT,nd);if(window.HM_set){window.HM_set(nd);window.HM_toast&&window.HM_toast('Đã cập nhật dữ liệu từ máy khác')}}).catch(()=>{})}},()=>{})});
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
 async logout(){try{clearTimeout(timer);if(dirty)await push()}catch{}if(dirty&&!confirmLeave())return;try{if(U){localStorage.removeItem('homei_c_'+U.uid)}}catch{}await auth.signOut();location.reload()},
 async resetPw(btn){try{await auth.sendPasswordResetEmail(U.email);btn.textContent='Đã gửi link đổi mật khẩu vào email'}catch(e){btn.textContent=errMsg(e)}btn.disabled=true},
 exportData(){const b=new Blob([JSON.stringify(D0,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='homei-du-lieu-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove()},
 verified:()=>!!(U&&U.emailVerified)
};
function confirmLeave(){const b=document.querySelector('[data-hm-out]');if(b&&!b.dataset.sure){b.dataset.sure=1;b.textContent='Chưa lưu xong. Bấm lần nữa để vẫn đăng xuất';return false}return true}
})();
