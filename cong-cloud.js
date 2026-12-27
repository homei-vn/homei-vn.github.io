/* Cổng kết nối HOMei ↔ Ôn tập 600 câu – bản thật (Firebase).
   Giữ nguyên các hàm của bản thử (đồng bộ, đọc từ bộ nhớ đệm G), dữ liệu thật nằm trên Firestore:
   cg_gv/{mã GV}, cg_hv/{mã HV}, cg_inv/{mã mời}, cg_req/{id}, cg_link/{uid học viên}. */
(function(){
'use strict';
const KEY='homei_cong_cloud';
const AB='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rnd=n=>Array.from({length:n},()=>AB[Math.floor(Math.random()*AB.length)]).join('');
const norm=c=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const fmt=(pre,c)=>{c=norm(c);return c.startsWith(pre)?pre+'-'+c.slice(pre.length):c};
const G={gv:{},hv:{},inv:[],req:[],link:{},prog:{}};
let db=null,me=null,role='',opt={},waking=null,subs=[],tick=null,pushT=null,pushH={};
const C={KEY,cloud:true,ready:false,load:()=>G};
function bump(){clearTimeout(tick);tick=setTimeout(()=>{try{window.dispatchEvent(new StorageEvent('storage',{key:KEY}))}catch(e){}},30)}
const W=p=>p.catch(e=>{console.warn('cong',e&&e.code||e)});
function gvPut(uid,o){if(!uid)return;const g=G.gv[uid]=Object.assign(G.gv[uid]||{id:uid},o);g.id=uid;return g}
function hvPut(uid,o){if(!uid)return;const h=G.hv[uid]=Object.assign(G.hv[uid]||{sid:uid},o);h.sid=uid;return h}
function invFrom(d){const x=d.data();gvPut(x.gvUid,{name:x.gvName,phone:x.gvPhone});return{code:d.id,gvId:x.gvUid,hvLocal:x.hvLocal,name:x.name,phone:x.phone,at:x.at,st:x.st,sid:x.sid||null}}
function reqFrom(d){const x=d.data();gvPut(x.gvUid,{name:x.gvName,phone:x.gvPhone});if(x.hv)hvPut(x.sid,x.hv);return{id:d.id,gvId:x.gvUid,sid:x.sid,hvLocal:x.hvLocal,at:x.at,st:x.st}}
function linkFrom(x){if(x.gv)gvPut(x.gvUid,x.gv);if(x.hv)hvPut(x.sid,x.hv);G.prog[x.sid]=x.prog||null;return{sid:x.sid,gvId:x.gvUid,hvLocal:x.hvLocal||null,share:!!x.share,at:x.at,src:x.src}}
function upsert(arr,o,k){const i=arr.findIndex(x=>x[k]===o[k]);if(i>=0)arr[i]=o;else arr.push(o)}

/* ---------- khởi động ---------- */
C.init=function(o){opt=o;db=o.db;me=o.uid;role=o.role;subs.forEach(u=>u());subs=[];
 if(role==='gv'){if(o.gvCode)gvPut(me,{code:o.gvCode});
  subs.push(db.collection('cg_link').where('gvUid','==',me).onSnapshot(q=>{Object.keys(G.link).forEach(s=>{if(G.link[s].gvId===me)delete G.link[s]});q.forEach(d=>{G.link[d.id]=linkFrom(d.data())});bump()},e=>console.warn(e)));
  subs.push(db.collection('cg_inv').where('gvUid','==',me).where('st','==','cho').onSnapshot(q=>{G.inv=G.inv.filter(i=>i.gvId!==me||i.st!=='cho'||i._local);q.forEach(d=>upsert(G.inv,invFrom(d),'code'));G.inv.forEach(i=>delete i._local);bump()},e=>console.warn(e)));
  subs.push(db.collection('cg_req').where('gvUid','==',me).where('st','==','cho').onSnapshot(q=>{G.req=G.req.filter(r=>r.gvId!==me||r.st!=='cho'||r._local);q.forEach(d=>upsert(G.req,reqFrom(d),'id'));G.req.forEach(r=>delete r._local);bump()},e=>console.warn(e)))}
 else{let code='';try{code=localStorage.getItem('ontap_hvcode_'+me)||''}catch(e){}if(code)hvPut(me,{code});
  subs.push(db.doc('cg_link/'+me).onSnapshot(d=>{if(d.exists)G.link[me]=linkFrom(d.data());else delete G.link[me];bump()},e=>console.warn(e)));
  subs.push(db.collection('cg_req').where('sid','==',me).where('st','==','cho').onSnapshot(q=>{G.req=G.req.filter(r=>r.sid!==me||r.st!=='cho');q.forEach(d=>upsert(G.req,reqFrom(d),'id'));bump()},e=>console.warn(e)))}
 C.ready=true;bump()};
/* app ôn tập: đăng nhập ẩn danh (riêng cho app ôn tập) khi cần */
C.configure=o=>{opt=Object.assign({},opt,o)};
C.wake=function(){if(C.ready)return Promise.resolve();if(waking)return waking;if(!opt.anon)return Promise.reject(new Error('no-anon'));waking=opt.anon().then(r=>{C.init(Object.assign({},opt,{uid:r.uid,db:r.db,role:'hv'}))}).catch(e=>{waking=null;console.warn('wake',e);throw e});return waking};
/* tra mã (giáo viên, học viên, lời mời) trên máy chủ rồi đưa vào bộ nhớ đệm */
C.find=async function(code){if(!C.ready)await C.wake();const c=norm(code);if(!c)return null;
 const tries=c.startsWith('GV')?[['cg_gv',fmt('GV',c)]]:c.startsWith('HV')?[['cg_hv',fmt('HV',c)]]:c.startsWith('M')?[['cg_inv',fmt('M',c)]]:[['cg_gv',fmt('GV','GV'+c)],['cg_inv',fmt('M','M'+c)]];
 for(const [col,id] of tries){let d;try{d=await db.doc(col+'/'+id).get()}catch(e){if(e&&e.code==='permission-denied')continue;throw e}if(!d.exists)continue;const x=d.data();
  if(col==='cg_gv')gvPut(x.uid,{code:d.id,name:x.name,phone:x.phone});
  if(col==='cg_hv')hvPut(x.uid,{code:d.id});/* mã học viên chỉ cho biết có học viên đó, tên và số điện thoại chỉ có sau khi học viên đồng ý */
  if(col==='cg_inv')upsert(G.inv,invFrom(d),'code');
  return d.id}
 return null};

/* ---------- giáo viên ---------- */
C.gvEnsure=function(id,name,phone){let g=G.gv[id];
 if(!g||!g.code){const code='GV-'+rnd(5);g=gvPut(id,{code,name,phone});W(db.doc('cg_gv/'+code).set({uid:id,name:name||'',phone:phone||''}));opt.saveCode&&opt.saveCode(code)}
 else if(g.name!==name||g.phone!==phone||!g._synced){g.name=name;g.phone=phone;g._synced=1;W(db.doc('cg_gv/'+g.code).set({uid:id,name:name||'',phone:phone||''}))}
 return Object.assign({},g)};
C.gvByCode=code=>{const c=norm(code);return Object.values(G.gv).find(g=>norm(g.code)===c)||null};
C.gvOf=id=>G.gv[id]||null;
/* ---------- học viên ---------- */
C.hvEnsure=function(sid,name,phone){sid=me;let h=G.hv[sid];
 if(!h||!h.code){const code='HV-'+rnd(6);h=hvPut(sid,{code});try{localStorage.setItem('ontap_hvcode_'+sid,code)}catch(e){}}
 h.name=name;h.phone=phone;W(db.doc('cg_hv/'+h.code).set({uid:sid}));
 const L=G.link[sid];if(L)W(db.doc('cg_link/'+sid).update({hv:{name,phone,code:h.code}}));
 return Object.assign({},h)};
C.hvByCode=code=>{const c=norm(code);return Object.values(G.hv).find(h=>norm(h.code)===c)||null};
C.hvOf=sid=>sid&&sid===me?G.hv[sid]&&G.hv[sid].code?G.hv[sid]:null:G.hv[sid]||null;
/* ---------- chiều 1: giáo viên mời ---------- */
C.invite=function(gvId,hvLocal,name,phone){let i=G.inv.find(x=>x.gvId===gvId&&x.hvLocal===hvLocal&&x.st==='cho');const g=G.gv[gvId]||{};
 if(!i){i={code:'M-'+rnd(6),gvId,hvLocal,name,phone,at:Date.now(),st:'cho',_local:1};G.inv.push(i)}else{i.name=name;i.phone=phone}
 W(db.doc('cg_inv/'+i.code).set({gvUid:gvId,hvLocal,name:name||'',phone:phone||'',at:i.at,st:'cho',gvName:g.name||'',gvPhone:g.phone||''}));bump();return Object.assign({},i)};
C.invByCode=code=>{const c=norm(code);return G.inv.find(i=>norm(i.code)===c)||null};
C.invCancel=function(code){const i=G.inv.find(x=>x.code===code);if(i&&i.st==='cho'){i.st='huy';W(db.doc('cg_inv/'+code).update({st:'huy'}));bump()}};
C.reqCancel=function(id){const r=G.req.find(x=>x.id===id);if(r&&r.st==='cho'){r.st='huy';W(db.doc('cg_req/'+id).update({st:'huy'}));bump()}};
/* ---------- chiều 2: giáo viên thêm bằng mã học viên ---------- */
C.request=function(gvId,sid,hvLocal){G.req.forEach(r=>{if(r.gvId===gvId&&r.hvLocal===hvLocal&&r.st==='cho'){r.st='huy';W(db.doc('cg_req/'+r.id).update({st:'huy'}))}});
 const id='r'+rnd(10).toLowerCase(),g=G.gv[gvId]||{},h=G.hv[sid]||{};const r={id,gvId,sid,hvLocal,at:Date.now(),st:'cho',_local:1};G.req.push(r);
 W(db.doc('cg_req/'+id).set({gvUid:gvId,sid,hvLocal,at:r.at,st:'cho',gvName:g.name||'',gvPhone:g.phone||'',hv:{code:h.code||''}}));bump();return Object.assign({},r)};
C.reqsFor=sid=>G.req.filter(r=>r.sid===sid&&r.st==='cho');
/* ---------- học viên đồng ý / từ chối / huỷ ---------- */
C.accept=function(o){const sid=me,h=G.hv[sid]||{},g=G.gv[o.gvId]||{},at=Date.now();
 const L={sid,gvUid:o.gvId,hvLocal:o.hvLocal||null,share:!!o.share,at,src:o.src,hv:{name:h.name||'',phone:h.phone||'',code:h.code||''},gv:{name:g.name||'',phone:g.phone||''},prog:null};
 G.link[sid]=linkFrom(L);pushH={};
 W(db.doc('cg_link/'+sid).set(L));
 if(o.src==='inv'){const i=G.inv.find(x=>x.code===o.ref);if(i){i.st='xong';i.sid=sid}W(db.doc('cg_inv/'+o.ref).update({st:'xong',sid}))}
 G.req.forEach(r=>{if(r.sid===sid&&r.st==='cho'&&(r.gvId===o.gvId||r.id===o.ref)){r.st='xong';W(db.doc('cg_req/'+r.id).update({st:'xong'}))}});
 bump();return Object.assign({},G.link[sid])};
C.decline=function(src,ref){if(src==='inv'){const i=G.inv.find(x=>x.code===ref);if(i)i.st='tuchoi';W(db.doc('cg_inv/'+ref).update({st:'tuchoi'}))}
 if(src==='req'){const r=G.req.find(x=>x.id===ref);if(r)r.st='tuchoi';W(db.doc('cg_req/'+ref).update({st:'tuchoi'}))}bump()};
C.unlink=function(sid){sid=me;delete G.link[sid];delete G.prog[sid];W(db.doc('cg_link/'+sid).delete());bump()};
C.linkOf=sid=>G.link[sid]||(role==='hv'&&G.link[me])||null;
/* ---------- tiến độ: chỉ gửi khi đang kết nối, gộp lại tối đa 3 giây/lần ---------- */
C.push=function(sid,p){sid=me;const L=G.link[sid];if(!L)return;const s=JSON.stringify(p);if(pushH[sid]===s)return;
 clearTimeout(pushT);pushT=setTimeout(()=>{if(!G.link[sid])return;pushH[sid]=s;const v=Object.assign({},p,{at:Date.now()});G.prog[sid]=v;W(db.doc('cg_link/'+sid).update({prog:v}))},3000)};
/* ---------- phía giáo viên đọc ---------- */
C.myLinks=gvId=>Object.values(G.link).filter(l=>l.gvId===gvId).map(l=>Object.assign({},l,{hv:G.hv[l.sid]||{},prog:G.prog[l.sid]||null}));
C.setLocal=function(sid,gvId,hvLocal){const l=G.link[sid];if(l&&l.gvId===gvId){l.hvLocal=hvLocal;W(db.doc('cg_link/'+sid).update({hvLocal}));bump()}};
C.pendingOf=gvId=>({inv:G.inv.filter(i=>i.gvId===gvId&&i.st==='cho'),req:G.req.filter(r=>r.gvId===gvId&&r.st==='cho').map(r=>Object.assign({},r,{hv:G.hv[r.sid]||{}}))});
C.tx=()=>{};/* bản thật không có dữ liệu mẫu */
C.qr=function(code,size){size=size||120;const c=String(code||'');if(!window.qrcode||!/^(GV|M)-/.test(c))return'';try{const u=new URL(c.startsWith('M-')?'on-tap/index.html?moi='+c:'on-tap/?gv='+c,location.href).href;const q=qrcode(0,'M');q.addData(u);q.make();return'<div style="background:#fff;padding:6px;border-radius:10px;width:'+size+'px;height:'+size+'px;flex:none" role="img" aria-label="Mã QR '+c+'">'+q.createSvgTag({scalable:true,margin:0}).replace('<svg ','<svg style="width:100%;height:100%;display:block" ')+'</div>'}catch(e){return''}};/* QR mở thẳng app ôn tập: ?gv=mã giáo viên hoặc ?moi=mã mời */
window.CONG=C;
})();
