'use strict';
const CFG=window.APP_CONFIG;
const db=supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{storageKey:'siparis-takip-session',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const app=document.getElementById('app'), sheet=document.getElementById('sheet');
CustomerOrderHistory.bind(showOrder);

// Safari before 15.4 has no native dialog API. Keep every existing sheet flow usable.
(function prepareSheet() {
 if (typeof sheet.showModal === 'function' && typeof sheet.close === 'function') return;
 const backdrop=document.createElement('div');
 backdrop.className='sheet-backdrop';backdrop.hidden=true;
 document.body.appendChild(backdrop);
 sheet.classList.add('legacy-sheet');
 sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');
 sheet.setAttribute('tabindex','-1');
 Object.defineProperty(sheet,'open',{get:()=>sheet.hasAttribute('open')});
 let previousFocus,previousHidden,scrollY=0,bodyStyle;
 const focusable=()=>Array.from(sheet.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')).filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length);
 sheet.showModal=function(){
  if(sheet.open)return;
  previousFocus=document.activeElement;previousHidden=app.getAttribute('aria-hidden');
  scrollY=window.pageYOffset;
  bodyStyle={position:document.body.style.position,top:document.body.style.top,width:document.body.style.width};
  sheet.setAttribute('open','');backdrop.hidden=false;
  document.body.style.position='fixed';document.body.style.top=-scrollY+'px';document.body.style.width='100%';
  sheet.scrollTop=0;(focusable()[0]||sheet).focus();
  app.setAttribute('aria-hidden','true');
 };
 sheet.close=function(value){
  if(!sheet.open)return;
  if(value!==undefined)sheet.returnValue=String(value);
  sheet.removeAttribute('open');backdrop.hidden=true;
  if(previousHidden===null)app.removeAttribute('aria-hidden');else app.setAttribute('aria-hidden',previousHidden);
  Object.assign(document.body.style,bodyStyle);window.scrollTo(0,scrollY);
  if(previousFocus&&previousFocus.isConnected)previousFocus.focus();
  sheet.dispatchEvent(new Event('close'));
 };
 document.addEventListener('focusin',event=>{
  if(sheet.open&&!sheet.contains(event.target))(focusable()[0]||sheet).focus();
 });
 document.addEventListener('keydown',event=>{
  if(!sheet.open)return;
  if(event.key==='Escape'){
   event.preventDefault();
   if(sheet.dispatchEvent(new Event('cancel',{cancelable:true})))sheet.close();
  }else if(event.key==='Tab'){
   const items=focusable(),first=items[0],last=items[items.length-1];
   if(!first){event.preventDefault();sheet.focus();}
   else if(event.shiftKey&&(document.activeElement===first||document.activeElement===sheet)){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
 });
})();

const S={user:null,admin:false,manageAccounts:false,tab:'orders',filter:'pending',search:'',tabSearch:'',offset:0,orders:[],counts:{},total:0,request:0,detail:null,cities:[],candidates:[],updated:null,report:null,reportLoading:false,reportError:'',reportStart:'',reportEnd:'',reportMetric:'amount',reportRequest:0,missingIds:[],missingActive:false,missingBusy:false};
MobileOrderIntake.bind({db,sheet,getUser:()=>S.user,sheetHeader,esc:v=>esc(v),toast:message=>toast(message),onCreated:()=>loadOrders()});
const labels={handover:'DHL Alımı Bekleyen',support:'Destek Gerekiyor',all:'Tümü',pending:'Bekleyen',prepared:'Hazırlanan',shipped:'Kargoda',arrived:'Varış Şubesinde',distribution:'Dağıtımda',delivered:'Teslim',return_label:'İade Etiketi',undelivered:'Teslim Edilemeyenler',returning:'Geri Geliyor',cancelled:'İptal'};
const paths={pin:'M12 21s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12 M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',return:'M9 4 4 9l5 5 M4 9h10a6 6 0 0 1 0 12h-3',chart:'M4 3v18h17 M8 16v-5 M13 16V7 M18 16v-8',box:'M12 3 3 8v9l9 5 9-5V8z M3 8l9 5 9-5 M12 13v9 M7 5.8l9 5v4',home:'m3 10 9-7 9 7v10H3z M9 20v-7h6v7',list:'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',truck:'M3 6h11v12H3z M14 10h4l3 4v4h-7 M8 18a2 2 0 1 1-4 0 M20 18a2 2 0 1 1-4 0',user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-3a8 6 0 0 1 16 0v3',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',refresh:'M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-3l2 7 M19 16a8 8 0 0 1-13 3l-2-7',arrow:'M5 12h14 M14 7l5 5-5 5',edit:'m16 3 5 5-12 12-6 1 1-6z M13 6l5 5',lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4 M12 14v3',check:'m5 12 4 4 10-10',close:'m6 6 12 12 M6 18 18 6',download:'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',phone:'M5 3h4l2 5-3 2a14 14 0 0 0 6 6l2-3 5 2v4c0 4-7 1-12-4S1 3 5 3',logout:'M9 3H3v18h6 M8 12h13 M16 7l5 5-5 5',shield:'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z M8 12l3 3 5-6',chevron:'m9 5 7 7-7 7'};
const icon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.box}"/></svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const phone=v=>{const d=String(v||'').replace(/\D/g,'');return /^05\d{9}$/.test(d)?d:/^5\d{9}$/.test(d)?'0'+d:/^905\d{9}$/.test(d)?'0'+d.slice(2):/^00905\d{9}$/.test(d)?'0'+d.slice(4):null;};
const pretty=v=>{const p=phone(v);return p?`${p.slice(0,4)} ${p.slice(4,7)} ${p.slice(7,9)} ${p.slice(9)}`:v||'—';};
const orderTakerNames=new Map();
function sharedReadOnly(o){return o?.shared_ozkan===true&&!S.admin&&phone(S.user?.app_metadata?.seller_phone)!=='05079970697';}
function orderTakerName(o){
 if(String(o.sistem_notu||'').includes('WEB-SIPARIS:'))return 'Web Sitesi · Ortak';
 if(o.shared_ozkan===true)return 'Özkan · Ortak';
 const name=String(o.siparis_alan??'').trim();
 const key=phone(o.seller_phone||o.siparis_tel)||phone(name)||(!S.admin?phone(S.user?.app_metadata?.seller_phone):null);
 return orderTakerNames.get(key)||(name&&!/^[+\d\s().-]+$/.test(name)&&name!=='—'?name:'')||(key?pretty(key):'Satıcı belirtilmemiş');
}
async function loadOrderTakerNames(user){
 try{
  const {data,error}=await db.from('gazi_order_takers').select('phone,display_name');
  if(error)throw error;
  if(S.user!==user)return;
  orderTakerNames.clear();
  for(const row of data||[]){const key=phone(row.phone);if(key&&row.display_name)orderTakerNames.set(key,row.display_name);}
  for(const slot of app.querySelectorAll('[data-order-seller]')){
   const order=S.orders.find(o=>String(o.siparis_no)===slot.dataset.orderSeller);
   if(order)slot.textContent=orderTakerName(order);
  }
 }catch(error){console.warn('Satıcı adları alınamadı',error.message);}
}
const money=v=>{const n=Number(String(v||'0').replace(',','.'));return Number.isFinite(n)?new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:2}).format(n):esc(v);};
const date=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d.getTime())?esc(v):new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'short',year:'numeric'}).format(d);};
let toastTimer,searchTimer,deferredInstall;
function toast(message){const e=document.getElementById('toast');e.textContent=message;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),5000);}
function errText(error){const m=error?.message||'';return /Sipariş|Geçersiz|kontrol edin|adedi|tutarı|Satıcı|yalnızca|Yalnızca|Şehir|alan|gerekli/i.test(m)?m:'İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.';}
function installCard(){return isInstalled()?'':`<div class="install-card install-app-card"><img src="assets/siparis-takip-mobile-192.png" alt="" width="44" height="44"><div><strong>Sipariş Takip</strong><p>Telefonuna ekle, uygulama gibi aç.</p></div><button type="button" data-action="install">Ana Ekrana Ekle</button></div>`;}
function isInstalled(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone;}
function renderLogin(admin=false){S.admin=admin;app.innerHTML=`<section class="login">${signature()}<div class="row"><div class="brand-icon mobile-app-mark"><img src="assets/siparis-takip-mobile-192.png" alt="" width="44" height="44"></div><div><div class="brand-title">Sipariş Takip</div><div class="sub">SATIŞTAN TESLİMATA</div></div></div><div class="login-art"><div class="box-art">${icon('box')}</div><div class="mini-tag">${icon('check')} Her adım kontrolünde</div></div><div class="eyebrow">${admin?'YÖNETİCİ GİRİŞİ':'SATICI PANELİ'}</div><h1>${admin?'Hesapları yönet.':'Siparişlerin,<br>hep yanında.'}</h1><p class="intro">${admin?'Mevcut Gazi yönetici hesabınla giriş yap.':'Kargolarını takip et, bekleyen siparişlerini kolayca düzenle.'}</p><form id="login-form"><div class="field"><label for="username">${admin?'E-posta adresi':'Telefon numaran'}</label><input id="username" name="username" type="${admin?'email':'tel'}" inputmode="${admin?'email':'tel'}" autocomplete="username" placeholder="${admin?'Yönetici e-postan':'05xx xxx xx xx'}" required ${admin?'':'maxlength="20"'}></div><div class="field"><label for="password">Şifren</label><div class="password-wrap"><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Şifreni gir" required><button type="button" data-action="toggle-password" aria-label="Şifreyi göster">${icon('eye')}</button></div></div><p id="login-error" class="form-error" role="alert"></p><button class="primary" type="submit">Giriş yap ${icon('arrow')}</button></form><p class="hint">${admin?'Satıcı hesaplarını oluşturabilir ve şifrelerini yenileyebilirsin.':'Hesabın yöneticin tarafından açılır. Şifreni unuttuysan yöneticinle iletişime geç.'}</p>${installCard()}<div class="login-footer"><span>${icon('shield')} Güvenli, kişisel erişim</span><button class="text-btn" data-action="login-mode">${admin?'Satıcı girişi':'Yönetici girişi'}</button></div></section>`;}
function header(){return `<header class="topbar topbar--compact">${signature()}<div class="topbar-actions"><button class="secondary price-list-button" type="button" data-action="price-list">Fiyat listemiz</button><button class="new-order-button" type="button" data-action="new-order">${icon('edit')} Yeni sipariş</button></div><button class="icon-btn" data-action="refresh" aria-label="Siparişleri yenile">${icon('refresh')}</button></header>${navigator.onLine?'':'<div class="offline">Çevrimdışısın. Güncel kayıtlar için internete bağlan.</div>'}`;}
const cargoNav=[['orders','list','Bekleyen','pending'],['ready','box','Hazırlandı','cargo_prepared'],['shipments','truck','Kargolandı','cargo_transit'],['distribution','pin','Dağıtımda','distribution'],['completed','check','Tamamlandı','delivered'],['returns','return','İade','return_label']];
function nav(){const button=([t,i,l,f])=>{const active=f?S.tab!=='account'&&S.tab!=='reports'&&!S.search.trim()&&S.filter===f:S.tab===t;return `<button class="nav-item ${active?'active':''}" data-tab="${t}" ${active?'aria-current="page"':''}>${icon(i)}<span>${l}</span></button>`;};return `<nav class="bottom-nav" aria-label="Ana menü"><div class="cargo-nav">${[...cargoNav,...(S.admin?[['reports','chart','Raporlar']]:[]),['account','user','Hesabım']].map(button).join('')}</div></nav>`;}

function signature(){return '<div class="oz-signature"><span></span><b>-Oz Yazılım-</b><span></span></div>';}
function parcelTotal(key,c=S.counts){
 if(key==='inTransit')return ['shipped','arrived','distribution'].every(k=>typeof c[k+'_parcels']==='number')?c.shipped_parcels+c.arrived_parcels+c.distribution_parcels:null;
 return c[key+'_parcels'];
}
function parcelMarkup(key,c=S.counts){const n=parcelTotal(key,c);return `<small class="counter-parcels ${key==='handover'?'handover-parcels':''}">${n==null?'—':n.toLocaleString('tr-TR')} parça</small>`;}
function scrollToOrderCards(){
 const behavior=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 (document.querySelector('#orders .order')||document.getElementById('orders'))?.scrollIntoView({behavior,block:'center'});
}
function missingPendingNotice(){
 return S.missingIds.length?`<button type="button" class="missing-pending-notice" data-filter="missing_pending"><span class="missing-pending-triangle" aria-hidden="true">⚠</span><span>Eksik bilgili sipariş var<small>${S.missingIds.length} bekleyen sipariş · Kontrol et</small></span>${icon('chevron')}</button>`:'';
}
function receiptPendingNotice(){
 const count=S.counts.receipt_pending;
 return count>0?`<button type="button" class="missing-pending-notice receipt-pending-notice" data-filter="receipt_pending" aria-pressed="${S.filter==='receipt_pending'}"><span class="missing-pending-triangle" aria-hidden="true">⚠</span><span>Dekont bekleyen siparişin var<small>${count.toLocaleString('tr-TR')} bekleyen sipariş · Kontrol et</small></span>${icon('chevron')}</button>`:'';
}
function syncMissingPending(data){
 S.counts.receipt_pending=data.counts?.receipt_pending;
 S.counts.receipt_pending_parcels=data.counts?.receipt_pending_parcels;
 S.missingIds=Array.isArray(data.missing_pending_ids)?[...new Set(data.missing_pending_ids.map(Number).filter(Number.isSafeInteger))]:[];
 const slot=document.getElementById('missing-pending-slot');if(slot)slot.innerHTML=missingPendingNotice();
 const receiptSlot=document.getElementById('receipt-pending-slot');if(receiptSlot)receiptSlot.innerHTML=receiptPendingNotice();
}
function missingQueueNavigation(){
 return S.missingActive&&S.missingIds.length?`<div class="missing-queue-navigation"><span>Eksik bilgili ${S.missingIds.length} bekleyen sipariş</span><button type="button" data-action="missing-next">Sıradaki ${icon('chevron')}</button></div>`:'';
}
async function openNextMissing(){
 if(S.missingBusy||!S.user)return;
 if(!S.missingIds.length){const active=S.missingActive;S.missingActive=false;if(active&&sheet.open)sheet.close();toast('Eksik bilgili bekleyen sipariş kalmadı.');return;}
 S.missingBusy=true;S.missingActive=true;
 const user=S.user;
 try{
  // Details can change after the list response. Skip resolved or prepared orders.
  const index=S.missingIds.indexOf(Number(S.detail?.siparis_no));
  const ids=[...S.missingIds.slice(index+1),...S.missingIds.slice(0,index+1)];
  for(const id of ids){
   const order=await showOrder(id);
   if(S.user!==user)return;
   if(!order)return;
   if(order.status==='pending'&&missingDeliveryFields(order).length){renderDetail();return;}
   S.missingIds=S.missingIds.filter(value=>value!==id);
   const slot=document.getElementById('missing-pending-slot');if(slot)slot.innerHTML=missingPendingNotice();
  }
  S.missingActive=false;if(sheet.open)sheet.close();toast('Eksik bilgili bekleyen sipariş kalmadı.');
 }finally{S.missingBusy=false;}
}
function overview(){const c=S.counts;return `<section class="overview"><div class="overview-top"><div><div class="eyebrow">TOPLAM SİPARİŞİN</div><div class="stat-count"><div class="big-num">${c.all??'—'}</div>${parcelMarkup('all',c)}</div></div><button class="problem-stat" data-filter="problem"><span>DESTEK / TESLİM EDİLEMEDİ</span><div class="stat-count"><strong>${c.undelivered==null?'—':(c.undelivered+(c.support||0))}</strong>${parcelMarkup('problem',c)}</div><small>Siparişleri gör ${icon('chevron')}</small></button></div><div class="overview-grid">${[['pending','Bekleyen'],['inTransit','Kargoda'],['delivered','Teslim edildi'],['handover','DHL Alımı Bekleyen']].map(([s,l])=>`<button class="stat ${s==='handover'?'stat-handover':''}" aria-pressed="${S.filter===(s==='inTransit'?'in_transit':s)}" data-filter="${s==='inTransit'?'in_transit':s}"><div class="stat-count"><strong>${s==='inTransit'?(c.shipped==null?'—':c.shipped+(c.arrived||0)+(c.distribution||0)):(c[s]??'—')}</strong>${parcelMarkup(s,c)}</div><span>${l}</span></button>`).join('')}</div><div id="missing-pending-slot" class="missing-pending-slot" aria-live="polite">${missingPendingNotice()}</div><div id="receipt-pending-slot" class="missing-pending-slot" aria-live="polite">${receiptPendingNotice()}</div></section>`;}
const trackingText=v=>String(v||'').replace(/_/g,' ').trim();
function orderLabel(o){if(hasReturnLabel(o))return returnStage(o);return labels[o.status]||(o.status==='problem'?'Destek Gerekiyor':'Kargoda');}
function cargoMovementTime(event) {
  function parse(value) {
    let text = String(value ?? "").trim();
    const local = text.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})(.*)$/);
    if (local) text = local[3] + "-" + local[2].padStart(2, "0") + "-" + local[1].padStart(2, "0") + local[4];
    const m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?(Z|[+-]\d{2}:?\d{2})?$/i);
    if (!m) return null;
    const [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4] || 0, m[5] || 0, m[6] || 0].map(Number);
    const ms = Number((m[7] || "").padEnd(3, "0"));
    const utc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    const date = new Date(utc);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
        date.getUTCHours() !== hour || date.getUTCMinutes() !== minute || date.getUTCSeconds() !== second) return null;
    // DHL dates without an offset are recorded in Türkiye time.
    let offset = 180;
    if (m[8]) {
      if (m[8].toUpperCase() === "Z") offset = 0;
      else {
        const zone = m[8].replace(":", "");
        const hours = Number(zone.slice(1, 3)), minutes = Number(zone.slice(3, 5));
        if (hours > 23 || minutes > 59) return null;
        offset = (hours * 60 + minutes) * (zone[0] === "-" ? -1 : 1);
      }
    }
    return { time: utc - offset * 60000, hasTime: m[4] !== undefined };
  }
  const dates = [event?.eventDateTime2, event?.eventDateTime].map(parse).filter(Boolean);
  return (dates.find(date => date.hasTime) || dates[0])?.time ?? -Infinity;
}

function sortCargoMovements(movements) {
  if (!Array.isArray(movements)) return [];
  return movements.map((event, index) => ({event, index, time: cargoMovementTime(event)}))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(item => item.event);
}


function trackingEvents(o){return sortCargoMovements(o.kargo_hareketleri);}
function branchPhone(value){const first=String(value||'').split(/\s+[-–/]\s+|[,;]/)[0],digits=first.replace(/\D/g,'');const local=/^0[2-5]\d{9}$/.test(digits)?digits:/^[2-5]\d{9}$/.test(digits)?'0'+digits:/^90[2-5]\d{9}$/.test(digits)?'0'+digits.slice(2):/^0090[2-5]\d{9}$/.test(digits)?'0'+digits.slice(4):null;return local?{href:'+90'+local.slice(1),label:`${local.slice(0,4)} ${local.slice(4,7)} ${local.slice(7,9)} ${local.slice(9)}`}:null;}
function destinationBranch(events){
 const branchKey=e=>String(e.locationAddress||e.location||'').trim().toLocaleLowerCase('tr-TR');
 const atDestination=e=>/varış (?:birimine|şubesi|şubesinde)|varis (?:birimine|subesi|subesinde)|arrives at destination|teslim edilemedi|undelivered/i.test(trackingText(e.eventStatus))||String(e.eventSequence)==='3';
 const arrival=events.find(atDestination)||events.find(e=>/adresinize yönlendirildi|teslim edildi|out for delivery|^delivered$/i.test(trackingText(e.eventStatus)));
 if(!arrival||!branchKey(arrival)||/aktarma|transfer hub/i.test(branchKey(arrival)))return null;
 const matches=events.filter(e=>branchKey(e)===branchKey(arrival)),contact=matches.map(e=>branchPhone(e.locationPhone)).find(Boolean);
 return {name:String(arrival.locationAddress||arrival.location).trim(),index:events.indexOf(matches[0]),phone:contact||null};
}
function destinationContact(events){const branch=destinationBranch(events);return branch?.phone?{index:branch.index,...branch.phone}:null;}
function trackingMarkup(o,detail=false){if(!detail&&!o.kargo_takip_kodu&&!o.shipmentStatus)return '';const events=trackingEvents(o),contact=destinationContact(events),current=trackingText(o.shipmentStatus)||trackingText(events[0]?.eventStatus)||trackingText(o.kargo_durumu)||'Durum bekleniyor';return `<details class="tracking"><summary><div><div class="tracking-label">${detail?'KARGO HAREKETLERİ':'KARGO TAKİBİ'}</div><strong>${esc(current)}</strong><div class="tracking-time">${esc(o.kargo_gunc_saat||events[0]?.eventDateTime||'')}</div></div>${icon('chevron','tracking-arrow')}</summary><div class="tracking-body">${o.kargo_takip_kodu?`<div class="tracking-code">Takip no: ${esc(o.kargo_takip_kodu)}</div>`:''}${events.length?`<ol class="tracking-events">${events.map((e,i)=>`<li class="${i===0?'latest':''}"><strong>${esc(trackingText(e.eventStatus)||'Kargo hareketi')}</strong><time>${esc(e.eventDateTime||e.eventDateTime2||'')}</time><span>${esc([e.location,e.locationAddress].filter(Boolean).join(' · '))}${contact?.index===i?` <a class="branch-phone" href="tel:${contact.href}" aria-label="Varış şubesini ara: ${esc(e.locationAddress||e.location)}">${icon('phone')} ${esc(contact.label)}</a>`:''}</span>${e.description?`<p>${esc(e.description)}</p>`:''}</li>`).join('')}</ol>`:'<p class="hint">Geçmiş kargo hareketleri henüz sisteme gelmedi.</p>'}</div></details>`;}
function canEdit(o){return !sharedReadOnly(o)&&o?.status==='pending'&&o.kargo_durumu==='Bekliyor';}
function customerPhoneMarkup(o){const d=String(o.musteri_tel||'').replace(/\D/g,'');const p=/^0\d{10}$/.test(d)?d:/^\d{10}$/.test(d)?'0'+d:/^90\d{10}$/.test(d)?'0'+d.slice(2):/^0090\d{10}$/.test(d)?'0'+d.slice(4):null;if(!p)return '<span class="customer-phone-missing">Müşteri telefonu yok</span>';const label=p.slice(0,4)+' '+p.slice(4,7)+' '+p.slice(7,9)+' '+p.slice(9);return '<a class="customer-phone" href="tel:+90'+p.slice(1)+'" aria-label="Müşteriyi ara: '+esc(o.ad_soyad||'')+'">'+icon('phone')+' '+esc(label)+'</a>';}
function whatsappOrderMessage(o){
 const tracking=String(o.kargo_takip_kodu||'').trim(),events=trackingEvents(o);
 const status=trackingText(o.shipmentStatus)||trackingText(events[0]?.eventStatus)||trackingText(o.kargo_durumu)||labels[o.status]||'';
 const emoji={delivered:'\u2705',returning:'\u21A9\uFE0F',undelivered:'\u26A0\uFE0F',support:'\u26A0\uFE0F',distribution:'\u{1F69A}',arrived:'\u{1F4CD}',pending:'\u23F3',prepared:'\u{1F4E6}',cancelled:'\u274C'}[o.status]||'\u{1F69A}';
 const lines=['Merhaba \u{1F44B}'];
 if(tracking)lines.push(`\u{1F69A} DHL Kargo\n\u{1F50E} Gönderi takip numaranız: ${tracking}`);
 if(status)lines.push(`${emoji} Siparişiniz ${status}${/aşamasında[.!]?$/i.test(status)?'':' aşamasında'}.`);
 else lines.push('\u{1F4E6} Siparişiniz hakkında bilgi vermek için yazıyorum.');
 const branch=destinationBranch(events);
 if(branch)lines.push(`\u{1F4CD} Varış şubesi: ${branch.name}${branch.phone?`\n\u260E\uFE0F Şube telefonu: ${branch.phone.label}`:''}`);
 return lines.join('\n\n');
}
function whatsappContactMarkup(o){const p=phone(o.musteri_tel);if(!p)return '';const message=whatsappOrderMessage(o);const href='https://api.whatsapp.com/send?phone=90'+p.slice(1)+'&text='+encodeURIComponent(message);return '<a class="whatsapp-contact" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Müşteriyle WhatsApp üzerinden yazış: '+esc(o.ad_soyad||'')+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5A11.8 11.8 0 0 0 12 .1C5.4.1.1 5.4.1 12c0 2.1.5 4.1 1.6 5.9L0 24l6.3-1.7A12 12 0 0 0 12 23.8h.1c6.6 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.2-3.5-8.4ZM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.8 1 1-3.7-.2-.4A9.8 9.8 0 1 1 12 21.8Zm5.4-7.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.3-.5-2.5-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6.3-.5c.1-.2 0-.4 0-.6l-1-2.3c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.8.4-.3.3-1.1 1.1-1.1 2.6s1.1 3 1.3 3.2c.1.2 2.2 3.4 5.4 4.8.7.3 1.3.5 1.8.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.4Z"/></svg></a>';}
function canAddSupportNote(o){return !sharedReadOnly(o)&&['support','undelivered'].includes(o?.status);}
let supportNoteToken=0;
async function loadSupportNotes(rows){
 const tokens=new Map(rows.map(o=>{o._supportNoteToken=++supportNoteToken;return [o,o._supportNoteToken];}));
 const ids=rows.map(o=>Number(o.siparis_no)).filter(id=>Number.isSafeInteger(id)&&id>0);if(!ids.length)return;
 try{const {data,error}=await db.rpc('seller_support_notes',{p_order_ids:ids});if(error)throw error;for(const o of rows){if(o._supportNoteToken!==tokens.get(o))continue;o.support_note=data?.[String(o.siparis_no)]||null;o._supportNoteLoaded=true;}}
 catch(error){for(const o of rows)if(o._supportNoteToken===tokens.get(o))o._supportNoteLoaded=false;throw error;}
}
function supportNoteButton(o){
 if(!canAddSupportNote(o))return '';
 if(!o._supportNoteLoaded)return `<button type="button" class="support-note-button support-note-unknown" data-action="support-note" data-note-order="${Number(o.siparis_no)}" data-support-note="${Number(o.siparis_no)}" aria-label="Görüşme açıklamasını yükle" title="Görüşme açıklamasını yükle">${icon('edit')}<span>Açıklamayı yükle</span></button>`;
 const saved=Boolean(String(o.support_note?.note||'').trim());
 return `<button type="button" class="support-note-button ${saved?'support-note-saved':'support-note-missing'}" data-action="support-note" data-note-order="${Number(o.siparis_no)}" data-support-note="${Number(o.siparis_no)}" aria-label="${saved?'Görüşme açıklamasını görüntüle':'Görüşme açıklaması ekle'}" title="${saved?'Açıklama var · Görüntüle':'Görüşme açıklaması ekle'}">${icon(saved?'check':'edit')}<span>${saved?'Açıklama var':'Açıklama ekle'}</span></button>`;
}
async function openSupportNote(id){
 const o=S.orders.find(o=>Number(o.siparis_no)===Number(id));if(!o)return;
 const userId=S.user?.id,request=++detailRequest;S.detail=null;
 try{await loadSupportNotes([o]);}catch{toast('Açıklama yüklenemedi. Yeniden deneyin.');return;}
 if(S.user?.id!==userId||request!==detailRequest)return;
 const editable=canAddSupportNote(o),note=o.support_note;
 sheet.innerHTML=sheetHeader('Görüşme açıklaması · #'+o.siparis_no)+`<div class="sheet-content"><p class="hint">${esc(o.ad_soyad||'Müşteri')} · Müşteriyle görüşme sonucunu bu siparişe kaydedin.</p>${editable?`<form id="support-note-form" data-note-order="${Number(o.siparis_no)}"><div class="field"><label for="support-note-text">Görüşme açıklaması</label><textarea id="support-note-text" name="note" required maxlength="2000" rows="5" placeholder="Örnek: Müşteriyle görüşüldü, yarın şubeden teslim alacak.">${esc(note?.note||'')}</textarea></div><p id="support-note-error" class="form-error" role="alert"></p><button type="submit" class="primary">Açıklamayı kaydet</button></form>`:`<p class="support-note-text">${esc(note?.note||'')}</p><p class="hint">Sipariş destek aşamasından çıktığı için açıklama yalnızca görüntülenir.</p>`}${note?.updated_at?`<p class="hint">Son kayıt: ${date(note.updated_at)}</p>`:''}</div>`;
 if(!sheet.open)sheet.showModal();
}
let supportNoteSaving=false;
async function saveSupportNote(form){
 if(supportNoteSaving)return;
 const o=S.orders.find(o=>Number(o.siparis_no)===Number(form.dataset.noteOrder));if(!o||!canAddSupportNote(o))return;
 const text=form.elements.note.value.trim(),errorBox=form.querySelector('[role="alert"]'),button=form.querySelector('[type="submit"]');errorBox.textContent='';
 if(!text){errorBox.textContent='Görüşme açıklaması yazın.';return;}
 if(!navigator.onLine){errorBox.textContent='Kaydetmek için internete bağlanın.';return;}
 const userId=S.user?.id;supportNoteSaving=true;button.disabled=true;button.textContent='Kaydediliyor…';
 try{
  const {data,error}=await db.rpc('seller_save_support_note',{p_id:Number(o.siparis_no),p_note:text,p_previous_updated_at:o.support_note?.updated_at||null});
  if(error)throw error;if(S.user?.id!==userId)return;
  o.support_note=data;o._supportNoteLoaded=true;o._supportNoteToken=++supportNoteToken;
  for(const item of S.orders.filter(item=>Number(item.siparis_no)===Number(o.siparis_no))){item.support_note=data;item._supportNoteLoaded=true;}
  for(const button of document.querySelectorAll(`[data-support-note="${Number(o.siparis_no)}"]`))button.outerHTML=supportNoteButton(o);
  if(form.isConnected)sheet.close();toast('Görüşme açıklaması kaydedildi.');
 }catch(error){if(form.isConnected)errorBox.textContent=error.code==='40001'?'Açıklama başka bir oturumda değişti. Kapatıp yeniden açın.':errText(error);else toast(errText(error));}
 finally{supportNoteSaving=false;if(button.isConnected){button.disabled=false;button.textContent='Açıklamayı kaydet';}}
}

function orderDate(value){
 const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:T| |$)/);
 if(!match)return '—';
 const [,year,month,day]=match;
 const d=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));
 return d.getUTCFullYear()===Number(year)&&d.getUTCMonth()===Number(month)-1&&d.getUTCDate()===Number(day)?`${day}.${month}.${year}`:'—';
}
function packageCountMarkup(value){
 const count=Number(value),valid=Number.isSafeInteger(count)&&count>=1&&count<=100;
 const hue=valid?(count===1?42:((count-1)*137.508+145)%360):null;
 return `<span class="package-count${valid?(count===1?' package-count--gold':''):' package-count--empty'}"${valid?` style="--count-hue:${hue.toFixed(3)}"`:''} aria-label="${valid?count+' paket':'Paket adedi belirtilmemiş'}">${valid?count:'—'}</span>`;
}
function hasReturnLabel(o){return Boolean(String(o?.iade_kodu||'').trim());}
function safeReturnLabel(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='mn.tc'&&!u.username&&!u.password&&!u.port&&u.pathname==='/'&&/^[A-Za-z0-9]+$/.test(u.searchParams.get('rtnid')||'')?u.href:null;}catch{return null;}}
function returnStage(o){return o.iade_durumu && o.iade_durumu !== 'Etiket Oluşturuldu' ? o.iade_durumu : 'İade teslim bekliyor';}
function returnMovementMarkup(o){
 if(!hasReturnLabel(o))return '';
 const events=sortCargoMovements(o.iade_hareketleri||[]);
 return `<details class="tracking"><summary><strong>İade Hareketleri · ${esc(returnStage(o))}</strong>${icon('chevron')}</summary><div class="tracking-body"><p>İade takip no: ${esc(o.iade_takip_kodu||'DHL teslim alımı bekleniyor')}</p>${o.iade_teslim_tarihi?`<p>Teslim: ${date(o.iade_teslim_tarihi)}</p>`:''}<ol class="tracking-events">${events.map(e=>`<li><strong>${esc(e.eventStatus||'İade hareketi')}</strong><time>${esc(e.eventDateTime||'')}</time><span>${esc(e.location||'')}</span><p>${esc(e.description||'')}</p></li>`).join('')||`<li>İade teslim bekliyor · ${date(o.iade_tarihi)}</li>`}</ol>${o.iade_takip_hatasi?`<p class="hint">${esc(o.iade_takip_hatasi)}</p>`:''}</div></details>`;
}
function returnLabelMarkup(o){const note=typeof o.iade_notu==='string'?o.iade_notu.trim():'';
 const noteMarkup=note?`<p style="overflow-wrap:anywhere;white-space:pre-wrap"><strong>İade açıklaması:</strong> ${esc(note)}</p>`:'';
 if(!hasReturnLabel(o))return noteMarkup?`<section class="return-label"><div>${noteMarkup}</div></section>`:'';
 const url=safeReturnLabel(o.iade_etiket_url);return `<section class="return-label"><div><strong>${esc(returnStage(o))}</strong><p>İade kodu: ${esc(o.iade_kodu)}</p>${o.iade_tarihi?`<p>${date(o.iade_tarihi)}</p>`:''}${noteMarkup}</div>${url?`<a class="return-label-open" href="${esc(url)}" data-return-preview="${esc(o.iade_kodu)}" target="_blank" rel="noopener noreferrer">İade Fişini Aç ${icon('arrow')}</a>`:'<span class="hint">Fiş bağlantısı henüz yok.</span>'}</section>`;}
async function loadCustomerNoteIcons(orders){
 const ids=orders.map(o=>Number(o.siparis_no)).filter(n=>Number.isSafeInteger(n)&&n>0);if(!ids.length)return;
 try{const {data,error}=await db.rpc('seller_customer_notes',{p_order_ids:ids});if(error)throw error;for(const o of orders)o.customer_note=String(data?.[String(o.siparis_no)]||'');}
 catch{toast('Müşteri notları yüklenemedi. Yenile düğmesiyle tekrar deneyin.');}
}
function customerNoteIcon(o){return String(o.customer_note||'').trim()?`<button type="button" class="customer-note-card" data-action="customer-note" data-note-order="${Number(o.siparis_no)}"><span>Müşteri notu</span><strong>${esc(o.customer_note)}</strong></button>`:'';}
function showCustomerNote(id){const o=S.orders.find(o=>Number(o.siparis_no)===Number(id));if(!o?.customer_note)return;++detailRequest;S.detail=null;sheet.innerHTML=`<div class="sheet-head"><div><div class="eyebrow">MÜŞTERİ NOTU</div><h2 id="sheet-title">${esc(o.ad_soyad||'Müşteri')}</h2></div><button class="icon-btn" type="button" data-action="close-sheet" aria-label="Kapat">${icon('close')}</button></div><div class="sheet-content customer-note-readonly"><p>${esc(o.customer_note)}</p><button type="button" class="secondary" data-action="close-sheet">Kapat</button></div>`;if(!sheet.open)sheet.showModal();}
function hasZeroOrderTotal(value) {
  if (typeof value === "number") return Number.isFinite(value) && value === 0;
  if (typeof value !== "string" || !value.trim()) return false;
  const amount = value.trim().replace(/\s*(?:TL|TRY|₺)\s*$/i, "").replace(/\s/g, "");
  return /^[+-]?0+(?:[.,]0+)*$/.test(amount);
}
function splitBadge(o){return o.bolunme_ana_siparis_no?'<span class="badge split-order" title="Ana sipariş #'+Number(o.bolunme_ana_siparis_no)+' · '+Number(o.bolunme_sira)+'/2">Bölünmüş sipariş · '+Number(o.bolunme_sira)+'/2</span>':'';}
function deliveryBadge(o){return o.subeden_teslim===true?'<span class="badge branch-delivery">Şubeden teslim</span>':'';}
function originalMessageCard(o){return `<details class="card-original-message" data-original-message="${Number(o.siparis_no)}"><summary>Orjinal mesaj <span class="original-message-arrow" aria-hidden="true"></span></summary><div class="original-message-text" role="status">Mesajı görmek için açın.</div></details>`;}
function orderWriteSnapshot(o){const original={...o};for(const key of Object.keys(original))if(['customer_order_history','receipts','receiptError','_extrasToken'].includes(key)||key.startsWith('_loading_'))delete original[key];return original;}
document.addEventListener('toggle',async event=>{
 const panel=event.target;
 if(!panel.matches||!panel.matches('details[data-original-message]')||!panel.open||panel.dataset.loaded||panel.dataset.loading)return;
 const content=panel.querySelector('.original-message-text');
 panel.dataset.loading='true';content.textContent='Orjinal mesaj yükleniyor…';
 try{
  const {data,error}=await db.rpc('seller_original_order_message',{p_id:Number(panel.dataset.originalMessage)});
  if(error)throw error;
  content.textContent=data?.message||'Bu siparişin orjinal mesajı kayıtlı değil.';
  const previous=Array.isArray(data?.previous_messages)?data.previous_messages:[];
  panel.querySelector('.previous-whatsapp-messages')?.remove();
  if(previous.length){
   const history=document.createElement('div');
   history.className='previous-whatsapp-messages';
   history.style.cssText='margin-top:12px;border-top:1px solid #ddd;padding-top:10px';
   const heading=document.createElement('strong');
   heading.textContent='Önceki Mesajlar ('+previous.length+')';
   history.appendChild(heading);
   previous.forEach((item,index)=>{
    const entry=document.createElement('div');
    entry.style.marginTop='10px';
    const caption=document.createElement('small');
    const date=item.degistirilme_tarihi||item.kayit_tarihi;
    const stamp=date&&Number.isFinite(Date.parse(date))?new Date(date).toLocaleString('tr-TR'):'Tarih belirtilmemiş';
    caption.textContent='Önceki mesaj '+(index+1)+' · '+stamp;
    const message=document.createElement('div');
    message.className='original-message-text';
    message.style.cssText='white-space:pre-wrap;margin-top:4px';
    message.textContent=item.mesaj||'';
    entry.append(caption,message);
    history.appendChild(entry);
   });
   content.after(history);
  }
  panel.dataset.loaded='true';
 }catch(error){content.textContent='Mesaj alınamadı. Kapatıp yeniden açarak tekrar deneyin.';}
 finally{delete panel.dataset.loading;}
},true);

let extrasToken=0;
function markExtras(rows,kinds=['history','receipts','note','followup']){for(const o of rows){o._extrasToken=++extrasToken;for(const kind of kinds)o['_loading_'+kind]=true;}}
function extraContent(o,kind){
 if(o['_loading_'+kind])return kind==='followup'?supportNoteButton(o):kind==='note'?'':`<small role="status">${kind==='history'?'Sipariş geçmişi':kind==='receipts'?'Dekont durumu':'Müşteri notu'} yükleniyor…</small>`;
 const renderers={history:()=>CustomerOrderHistory.markup(o),receipts:()=>OrderReceipts.badge(o),note:()=>customerNoteIcon(o),followup:()=>supportNoteButton(o)};return renderers[kind]();
}
function extraSlot(o,kind){if(!o['_loading_'+kind])return extraContent(o,kind);return `<span class="order-extra" style="display:contents" data-order-extra="${kind}:${Number(o.siparis_no)}:${o._extrasToken}">${extraContent(o,kind)}</span>`;}
async function hydrateExtras(rows,isCurrent,root,kinds=['history','receipts','note','followup']){
 const loaders={history:()=>CustomerOrderHistory.load(db,rows),receipts:()=>OrderReceipts.load(db,rows),note:()=>loadCustomerNoteIcons(rows),followup:()=>loadSupportNotes(rows)};
 await Promise.allSettled(kinds.map(async kind=>{
  try{await loaders[kind]();}catch(error){console.warn('Ek sipariş bilgisi alınamadı',kind);}
  for(const o of rows)o['_loading_'+kind]=false;
  if(!isCurrent())return;
  for(const o of rows)for(const slot of root.querySelectorAll(`[data-order-extra="${kind}:${Number(o.siparis_no)}:${o._extrasToken}"]`)){
   slot.outerHTML=extraContent(o,kind);
  }
 }));
}

function missingDeliveryFields(order){
  const empty=value=>!String(value??"").trim();
  const fields=[];
  if(order.teslim_sekli_kontrol===true||order.subeden_teslim==null||/^(teslim( şekli)? seç(in|iniz)?|seç(in|iniz)?)$/i.test(String(order.teslim_subesi??" ").trim().toLocaleLowerCase("tr-TR")))fields.push("Teslim şekli seçilmeli");
  if(empty(order.sehir))fields.push("İl eksik");
  if(empty(order.ilce))fields.push("İlçe eksik");
  if(empty(order.sehir_kodu))fields.push("İl kodu eksik");
  if(empty(order.ilce_kodu))fields.push("İlçe kodu eksik");
  if(order.subeden_teslim===true){
    if(empty(order.teslim_subesi)||/^(dhl( kargo)?( şubesi)?|kargo( şubesi)?|şube( seç(in|iniz)?)?|teslim alınacak (dhl )?şube(si)?|seç(in|iniz)?)$/i.test(String(order.teslim_subesi).trim().replace(/\s+/g," ").toLocaleLowerCase("tr-TR")))fields.push("Teslim şubesi eksik");
  }else if(empty(order.adres))fields.push("Adres eksik");
  return fields;
}
function deliveryWarning(order){
  const fields=missingDeliveryFields(order);
  return fields.length?`<div class="order-data-warning"><strong><span aria-hidden="true">⚠</span> Eksik teslimat bilgisi</strong><span class="order-data-warning-fields">${fields.map(label=>`<span class="order-field-missing">${label}</span>`).join("")}</span></div>`:"";
}

function card(o){return `<article class="order${o.shared_ozkan===true?' order-shared-ozkan':''}${String(o.sistem_notu||'').includes('WEB-SIPARIS:')?' order-web-source':''}${missingDeliveryFields(o).length?' order-has-missing-data':''}${hasZeroOrderTotal(o.toplam_tutar)?' order-zero-total':''}"><div class="order-open" role="button" tabindex="0" data-order="${o.siparis_no}" aria-label="${esc(o.ad_soyad)}, sipariş ${o.siparis_no}, ${esc(orderLabel(o))}"><div class="order-header"><div class="order-meta">${o.subeden_teslim===true?'<div class="order-delivery-badges">'+deliveryBadge(o)+'</div>':''}<span class="order-id" aria-label="Sipariş ${o.siparis_no}">#${o.siparis_no}</span><span class="order-date" aria-label="Sipariş tarihi: ${orderDate(o.tarih)}">${orderDate(o.tarih)}</span><span class="order-status-badges"><span class="order-status-person"><span class="badge ${hasReturnLabel(o)?'return-label-status':o.status}">${esc(o.status==='undelivered'?'Teslim Edilemedi':orderLabel(o))}</span><small class="order-seller" data-order-seller="${o.siparis_no}">${esc(orderTakerName(o))}</small></span>${splitBadge(o)}</span></div></div><div class="order-body"><div class="parcel-stack">${packageCountMarkup(o.kargo_adet)}<div class="parcel">${icon(o.status==='delivered'?'check':'box')}</div></div><div class="customer-info"><div class="customer">${esc(o.ad_soyad||'İsimsiz müşteri')}</div>${deliveryWarning(o)}${extraSlot(o,'receipts')}${extraSlot(o,'note')}<div class="product">${esc(o.urun_bilgisi||'Ürün bilgisi yok')}</div><div class="sub">${String(o.sehir??'').trim()?esc(o.sehir):'<span class="order-field-missing">İl eksik</span>'} · ${String(o.ilce??'').trim()?esc(o.ilce):'<span class="order-field-missing">İlçe eksik</span>'}<div class="customer-contacts${canAddSupportNote(o)?' customer-contacts-support':''}">${customerPhoneMarkup(o)}<div class="customer-contact-actions">${extraSlot(o,'followup')}${whatsappContactMarkup(o)}</div></div></div></div></div>${o.status==='support'&&o.teslimat_aciklama?`<p class="support-reason">${icon('shield')} ${esc(o.teslimat_aciklama)}</p>`:''}${returnLabelMarkup(o)}<div class="order-footer"><span class="price">${money(o.toplam_tutar)}</span><span class="order-action">${canEdit(o)?'Düzenle':'Siparişi gör'} ${icon(canEdit(o)?'edit':'chevron')}</span></div></div>${extraSlot(o,'history')}${originalMessageCard(o)}${trackingMarkup(o)}${returnMovementMarkup(o)}</article>`;}
function renderShell(){app.innerHTML=`<div class="shell">${header()}${S.tab==='reports'&&S.admin?reportMarkup():S.tab==='account'?accountMarkup():`<section class="hero"><div class="eyebrow">${S.tab==='home'?'HER ADIMDA YANINDA':S.tab==='shipments'?'GÖNDERİLERİN':'SANA ÖZEL'}</div><h1>${S.tab==='home'?'Bugün ne durumda?':(cargoNav.find(item=>item[0]===S.tab)?.[2]||'Siparişlerin')}</h1><p>${S.tab==='home'?'Siparişten teslimata, tüm süreç tek yerde.':'Seçili aşamadaki siparişlerini takip et.'}</p></section>${S.tab==='orders'?overview():''}<div class="section-head"><h2>${S.filter==='missing_pending'?'Eksik bilgili bekleyen siparişlerin':S.filter==='receipt_pending'?'Dekont bekleyen siparişlerin':S.tab==='home'?'Siparişlerin':'Sipariş listesi'}</h2><span id="result-count">${S.total} kayıt</span></div><div class="search-fields"><label class="search-field" for="search"><span>Tümünde ara</span><div class="search">${icon('search')}<input id="search" type="search" placeholder="Ad, no, telefon…" aria-label="Tüm siparişlerde ara" value="${esc(S.search)}" maxlength="100"></div></label><label class="search-field" for="tab-search"><span>Bu sekmede ara</span><div class="search">${icon('search')}<input id="tab-search" type="search" placeholder="Ad, no, telefon…" aria-label="Seçili sekmede ara" value="${esc(S.tabSearch)}" maxlength="100"></div></label></div><p id="search-scope" class="search-scope">${searchScope()}</p><div class="chips">${Object.keys(labels).map(k=>`<button class="chip ${S.filter===k?'active':''}" data-filter="${k}" aria-pressed="${S.filter===k}">${labels[k]}<small>${S.counts[k]??'—'}</small>${parcelMarkup(k)}</button>`).join('')}</div><div id="orders">${S.orders.map(card).join('')||'<div class="empty">'+icon('box')+'<div>Bu filtreye uygun sipariş bulunmuyor.</div></div>'}</div><div id="pagination">${pagination()}</div><p class="status-note">${S.updated?'Panel yenileme: '+esc(S.updated)+'. ':''}Kargo durumları sistemdeki son DHL güncellemesini gösterir.</p>${S.tab==='orders'?installCard():''}`}</div>${nav()}`;}
function reportDates(){const d=new Date(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(d);if(!S.reportEnd)S.reportEnd=today;if(!S.reportStart)S.reportStart=today.slice(0,8)+'01';}
function reportMarkup(){reportDates();const r=S.report,rows=r?.sellers||[],metric=S.reportMetric,max=Math.max(1,...rows.map(x=>Number(x[metric])||0));return `<section class="hero"><div class="eyebrow">YÖNETİCİ RAPORU</div><h1>Kim ne kadar sattı?</h1><p>Sipariş tarihine göre satıcı karşılaştırması.</p></section><form id="report-form" class="report-form"><div class="form-grid"><div class="field"><label for="start">Başlangıç</label><input id="start" name="start" type="date" value="${esc(S.reportStart)}" required></div><div class="field"><label for="end">Bitiş (dahil)</label><input id="end" name="end" type="date" value="${esc(S.reportEnd)}" required></div></div><button class="primary" type="submit" ${S.reportLoading?'disabled':''}>${S.reportLoading?'Sorgulanıyor…':'Raporu getir'}</button></form>${S.reportError?'<p class="form-error" role="alert">'+esc(S.reportError)+'</p>':''}${r?`<div class="report-totals"><div><span>Sipariş tutarı</span><strong>${money(r.amount)}</strong></div><div><span>Sipariş sayısı</span><strong>${r.orders}</strong></div></div><p class="hint">${date(r.start)} – ${date(r.end)} · İptal ve silinen siparişler hariç. Tutar, kayıtlı sipariş bedelidir; tahsilat veya net kazanç değildir. İade/sorunlu siparişler toplamda yer alır ve ayrıca gösterilir.${r.invalid_amounts?' '+r.invalid_amounts+' kaydın tutarı okunamadığı için tutar toplamına eklenmedi.':''}</p><div class="chips"><button class="chip ${metric==='amount'?'active':''}" data-action="report-metric" data-metric="amount">Tutar (₺)</button><button class="chip ${metric==='orders'?'active':''}" data-action="report-metric" data-metric="orders">Sipariş adedi</button></div><div class="report-chart" role="img" aria-label="Satıcıların ${metric==='amount'?'sipariş tutarı':'sipariş sayısı'} karşılaştırması">${rows.map(x=>`<div class="report-bar-row"><div class="between row"><span>${esc(x.name||pretty(x.phone)||'Satıcı belirtilmemiş')}</span><strong>${metric==='amount'?money(x.amount):x.orders+' sipariş'}</strong></div><div class="report-track"><div class="report-bar" style="width:${Math.max(0,Math.min(100,100*Number(x[metric])/max))}%"></div></div></div>`).join('')||'<div class="empty">Bu tarih aralığında sipariş yok.</div>'}</div><div class="report-table-wrap"><table class="report-table"><caption>Satıcı satış dökümü</caption><thead><tr><th>Satıcı</th><th>Adet</th><th>Tutar</th><th>Sorunlu / İade</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.name||pretty(x.phone))}</td><td>${x.orders}</td><td>${money(x.amount)}</td><td>${x.problem_orders}</td></tr>`).join('')}</tbody></table></div>`:''}`;}
async function loadReport(){if(!S.user||!S.admin||S.tab!=='reports')return;reportDates();if(S.reportStart>S.reportEnd){S.reportError='Başlangıç tarihi bitiş tarihinden sonra olamaz.';renderShell();return;}if(!navigator.onLine){S.reportError='Rapor için internete bağlan.';renderShell();return;}const id=++S.reportRequest;S.reportLoading=true;S.reportError='';S.report=null;renderShell();const {data,error}=await db.rpc('admin_sales_report',{p_start:S.reportStart,p_end:S.reportEnd});if(id!==S.reportRequest||!S.user||!S.admin||S.tab!=='reports')return;S.reportLoading=false;if(error)S.reportError=errText(error);else S.report=data;renderShell();}
function pagination(){return S.orders.length<S.total?'<button class="secondary load-more" data-action="more">Daha fazla göster</button>':'';}
function searchScope(){return S.search.trim()?'Arama sonuçları · Tüm siparişler':'Seçili sekme · '+(S.filter==='in_transit'?'Kargoda':({missing_pending:'Eksik Bilgili Bekleyen Siparişler',receipt_pending:'Dekont Bekleyen',cargo_prepared:'Hazırlandı · DHL alımı bekleniyor',cargo_transit:'Kargolandı · transfer süreci'}[S.filter]||labels[S.filter]));}
async function loadOrders(append=false){if(!S.user||S.manageAccounts||(S.tab==='account'||S.tab==='reports'))return;if(!navigator.onLine){toast('Güncel siparişler için internete bağlan.');return;}const id=++S.request;S.offset=append?S.orders.length:0;const target=document.getElementById('orders');if(!append&&target)target.innerHTML='<div class="skeleton"></div><div class="skeleton"></div>';const {data,error}=await db.rpc(S.admin?'admin_orders':'seller_orders',{p_filter:S.search.trim()?'all':S.filter,p_search:(S.search.trim()?S.search:S.tabSearch).trim(),p_offset:S.offset});if(id!==S.request||!S.user)return;if(error){if(target)target.innerHTML='<div class="error-box">'+esc(errText(error))+'<button class="text-btn" data-action="refresh">Tekrar dene</button></div>';return;}rememberReturnList(data,append,id);markExtras(data.orders||[]);if(id!==S.request||!S.user)return;S.orders=append?[...S.orders,...data.orders]:data.orders;S.counts=data.counts;syncMissingPending(data);S.total=data.total;S.updated=new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});if(['search','tab-search'].includes(document.activeElement?.id)){document.getElementById('orders').innerHTML=S.orders.map(card).join('')||'<div class="empty">Sonuç bulunamadı.</div>';document.getElementById('pagination').innerHTML=pagination();document.getElementById('result-count').textContent=S.total+' kayıt';document.getElementById('search-scope').textContent=searchScope();}else renderShell();void hydrateExtras(data.orders||[],()=>!!S.user&&app.isConnected!==false,app);}
// Compare server records before display-only history/receipt metadata is attached.
let returnListSnapshot=null,returnListChecking=false;
function returnListKey(){return JSON.stringify([S.user?.id,S.admin,S.tab,S.filter,S.search,S.tabSearch]);}
function returnRecordSignature(value){
 return JSON.stringify(value,function(key,item){
  if(key==='kargo_gunc_saat')return undefined;
  if(item&&typeof item==='object'&&!Array.isArray(item))return Object.keys(item).sort().reduce((out,k)=>{out[k]=item[k];return out;},{});
  return item;
 });
}
function rememberReturnList(data,append,request){
 const key=returnListKey();
 const page={offset:S.offset,signature:returnRecordSignature(data.orders||[])};
 const pages=append&&returnListSnapshot?.key===key?[...returnListSnapshot.pages,page]:[page];
 returnListSnapshot={key,pages,total:data.total,request};
}
async function checkOrdersOnReturn(){
 if(returnListChecking||!S.user||S.manageAccounts||sheet.open||document.visibilityState==='hidden'||!navigator.onLine||['account','reports'].includes(S.tab))return;
 const snapshot=returnListSnapshot,request=S.request;
 // A different screen or an in-flight list request owns the next render.
 if(!snapshot||snapshot.key!==returnListKey()||snapshot.request!==request)return;
 const isCurrent=()=>S.user&&S.request===request&&returnListSnapshot===snapshot&&returnListKey()===snapshot.key&&!sheet.open&&document.visibilityState!=='hidden';
 returnListChecking=true;
 try{
  for(const page of snapshot.pages){
   const {data,error}=await db.rpc(S.admin?'admin_orders':'seller_orders',{p_filter:S.search.trim()?'all':S.filter,p_search:(S.search.trim()?S.search:S.tabSearch).trim(),p_offset:page.offset});
   if(!isCurrent()||error||!data)return;
   syncMissingPending(data);
   if(data.total!==snapshot.total||returnRecordSignature(data.orders||[])!==page.signature){
    await loadOrders();
    if(S.request===request+1&&returnListSnapshot?.request===S.request&&returnListKey()===snapshot.key&&!sheet.open){window.scrollTo(0,0);toast('Kayıtlar değişti, liste güncellendi.');}
    return;
   }
  }
 }catch(error){console.warn('Dönüşte liste kontrol edilemedi',error.message);}
 finally{returnListChecking=false;}
}

async function openPriceList() {
 const user = S.user;
 if (!user) return;
 sheet.innerHTML = sheetHeader('Fiyat listemiz') + '<div class="sheet-content" id="price-list-content"><p role="status">Yükleniyor…</p></div>';
 const content = sheet.querySelector('#price-list-content');
 if (!sheet.open) sheet.showModal();
 const {data,error} = await db.from('gazi_price_list').select('product,price_min,price_max,note')
  .eq('published',true).order('id');
 if (!content.isConnected || !sheet.open || S.user !== user) return;
 if (error) {
  content.innerHTML = '<p role="alert">Fiyat listesi yüklenemedi.</p><button type="button" class="secondary" data-action="price-list">Tekrar dene</button>';
  return;
 }
 content.innerHTML = data.length ? '<p class="hint">Fiyatlar kova başınadır. Üst fiyat 1 kova, alt fiyat 10 kova için geçerlidir. Ara adetlerde kova başına fiyat, sipariş adedi arttıkça bu aralık içinde düşer.</p><ul class="price-list-items">' + data.map(row =>
  `<li><span><strong>${esc(row.product)}</strong>${row.note ? `<small>${esc(row.note)}</small>` : ''}</span>
  <span>${money(row.price_min)}${row.price_max != null && Number(row.price_max) !== Number(row.price_min) ? ' – ' + money(row.price_max) : ''}</span></li>`).join('') + '</ul>'
  : '<p>Yayımlanmış fiyat bulunamadı.</p>';
}
const cariAdminId = '9775e1fa-43ea-42d7-8d86-848df4e42fff';
const cariKinds = {
 opening:['Açılış bakiyesi','Alacak için pozitif, borç için negatif tutar girin.'],
 cash:['Nakit tahsilat (eski kayıt)',''],
 remittance:['Havale alındı','Satışçıya havaleyle ödenen tutar bakiyeyi azaltır.'],
 payout:['Satışçıya ödeme','İşletmenin satışçıya yaptığı ödeme bakiyeyi azaltır.'],
 customer_transaction:['Müşteriden Alınan / Verilen','Müşteriyle yapılan para işlemini seçin.'],
 customer_remittance:['Müşteriden alınan','Müşteriden alınan tutar bakiyeyi azaltır.'],
 customer_refund:['Müşteriye gönderilen','Müşteriye gönderilen para iadesi bakiyeyi artırır.'],
 seller_cash:['Satışçıdan Elden Alınan / Verilen','Yönü seçin: satışçıdan alınan tutar bakiyeyi artırır, satışçıya verilen tutar azaltır.'],
 seller_cash_received:['Satışçıdan Elden Alınan','Satışçıdan alınan tutar bakiyeyi artırır.'],
 seller_cash_paid:['Satışçıya Elden Verilen','Satışçıya verilen tutar bakiyeyi azaltır.'],
 period_commission:['Hesap kesimi','(Satılan kova − iade edilen kova) × 60 TL'],
 return_commission:['Yalnızca iade (Kova Sayısı)','Seçilen iade dönemindeki her kova için bakiyeden 60 TL düşülür.'],
 depot_commission:['Depodan Satış','Girilen cironun %5’i satışçının alacağına eklenir.'],
 adjustment:['Düzeltme','Bakiyeyi artırmak için pozitif, azaltmak için negatif tutar girin.'],
 reversal:['İptal','Asıl kaydın ters hareketi eklenir.']
};
function cariBalanceClass(value) {
 const amount = Number(value);
 return amount > 0 ? 'cari-positive' : amount < 0 ? 'cari-negative' : 'cari-neutral';
}
function cariButton() {
 return S.user && (!S.admin || S.user.id === cariAdminId)
  ? '<button class="secondary" data-action="cari-open">Cari hesap</button>' : '';
}
function cariToday() {
 const date = new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(new Date());
 return date.split('/').reverse().join('-');
}
function cariError(error) {
 return ['22023','42501'].includes(error?.code) ? error.message :
  'İşlem tamamlanamadı. Bağlantıyı kontrol edip tekrar deneyin.';
}
async function openCari(account = null, label = '') {
 if (!cariButton()) return;
 const user = S.user;
 sheet.innerHTML = sheetHeader(esc(label || 'Cari hesap')) +
  '<div class="sheet-content" id="cari-content"><p role="status">Yükleniyor…</p></div>';
 const content = sheet.querySelector('#cari-content');
 if (!sheet.open) sheet.showModal();
 const active = () => content.isConnected && sheet.open && S.user === user;
 const {data,error} = await db.rpc('gazi_cari_statement',{p_account:account,p_before:null,p_extended:true});
 if (!active()) return;
 if (error) {
  content.innerHTML = '<p class="form-error" role="alert"></p><button type="button" class="secondary">Tekrar dene</button>';
  content.querySelector('p').textContent = cariError(error);
  content.querySelector('button').onclick = () => openCari(account,label);
  return;
 }
 if (data.accounts) {
  // The review is a separate admin-only control; it never changes cari money movements.
  const reviewResult = await db.rpc('gazi_cari_review_list');
  if (!active()) return;
  const canReview = !reviewResult.error && Array.isArray(reviewResult.data);
  const reviews = new Map((canReview ? reviewResult.data : []).map(item => [String(item.account_id),{
   latest_id:String(item.latest_id),processed:item.processed === true
  }]));
  content.innerHTML =
   (canReview
    ? '<p class="hint cari-review-hint">Her satışçının yanındaki tiki kullanın. Yeni cari hareket geldiğinde işaret kendiliğinden kalkar.</p>'
    : '<p class="form-error" role="alert">İşlendi işaretleri yüklenemedi. Cariyi tekrar açıp deneyin.</p>') +
   (data.accounts.map(item => {
    const marked = reviews.get(String(item.id))?.processed === true;
    return `<div class="cari-account-row">
     <button class="secondary cari-account" type="button" data-cari-account="${esc(item.id)}">
      <span class="cari-account-name">${esc(item.label)}</span><strong class="${cariBalanceClass(item.balance)}">${money(item.balance)}</strong>
     </button>
     ${canReview ? `<button type="button" class="cari-review-toggle ${marked?'is-processed':''}"
      data-cari-review="${esc(item.id)}" aria-pressed="${marked?'true':'false'}"
      aria-label="${esc(item.label)} cari hesabı: ${marked?'İşlendi işaretini kaldır':'İşlendi olarak işaretle'}">
      <span class="cari-review-check" aria-hidden="true">${marked?'✓':'○'}</span>
      <span class="cari-review-text">${marked?'İşlendi':'İşaretle'}</span>
     </button>` : ''}
    </div>`;
   }).join('') || '<p>Satışçı hesabı bulunamadı.</p>') +
   '<p class="form-error" id="cari-review-error" role="alert"></p>';
  content.querySelectorAll('[data-cari-account]').forEach(button => {
   button.onclick = () => openCari(button.dataset.cariAccount,button.firstElementChild.textContent);
  });
  content.querySelectorAll('[data-cari-review]').forEach(button => {
   button.onclick = async () => {
    const id = button.dataset.cariReview;
    const review = reviews.get(id) || {latest_id:'0',processed:false};
    const markProcessed = !review.processed;
    const status = content.querySelector('#cari-review-error');
    status.textContent = '';
    button.disabled = true;
    const result = await db.rpc('gazi_cari_review_set',{
     p_account:id,p_seen_latest:review.latest_id,p_processed:markProcessed
    });
    if (!active() || !button.isConnected) return;
    button.disabled = false;
    if (result.error) {
     status.textContent = cariError(result.error);
     return;
    }
    const updated = {
     latest_id:String(result.data?.latest_id ?? review.latest_id),
     processed:result.data?.processed === true
    };
    reviews.set(id,updated);
    button.classList.toggle('is-processed',updated.processed);
    button.setAttribute('aria-pressed',String(updated.processed));
    button.setAttribute('aria-label',button.closest('.cari-account-row').querySelector('.cari-account-name').textContent+
     ' cari hesabı: '+(updated.processed?'İşlendi işaretini kaldır':'İşlendi olarak işaretle'));
    button.querySelector('.cari-review-check').textContent = updated.processed ? '✓' : '○';
    button.querySelector('.cari-review-text').textContent = updated.processed ? 'İşlendi' : 'İşaretle';
    if (markProcessed && !updated.processed) {
     status.textContent = 'Bu hesaba yeni bir hareket geldi. Hareketleri kontrol edip yeniden işaretleyin.';
    }
   };
  });
  return;
 }
 const balance = Number(data.balance);
 const direction = balance > 0 ? (data.admin ? 'Satışçıya borcumuz var' : 'Alacağın var') :
  balance < 0 ? (data.admin ? 'Satışçıdan alacağımız var' : 'Borcun var') : 'Borcun veya alacağın yok';
 content.innerHTML = `${data.admin ? '<button class="text-btn" id="cari-back" type="button">← Satışçı hesapları</button>' : ''}
  <div class="detail-block"><h3 class="${cariBalanceClass(balance)}">${money(data.balance)}</h3><p class="${cariBalanceClass(balance)}">${direction}</p>
   ${data.credit_total == null ? '' : `<p>Toplam alacak: ${money(data.credit_total)} · Toplam borç: ${money(data.debit_total)}</p>`}</div>
  <div class="detail-block" id="cari-entry"></div>
  <h3>Hareketler</h3><div id="cari-history"></div>
  <button class="secondary" id="cari-more" type="button" hidden>Daha fazla hareket</button>
  <p class="form-error" id="cari-history-error" role="alert"></p>`;
 if (data.admin) content.querySelector('#cari-back').onclick = () => openCari();
 const entry = content.querySelector('#cari-entry');
 const history = content.querySelector('#cari-history');
 const more = content.querySelector('#cari-more');
 const kinds = data.admin ? ['period_commission','return_commission','depot_commission','customer_transaction','seller_cash','payout'] : ['customer_transaction','depot_commission'];
 const refresh = () => openCari(account,label);
 const restore = () => renderCariForm({entry,account,kinds,active,refresh});
 restore();
 const append = page => {
  if (!page.entries.length && !history.children.length) history.innerHTML = '<p>Henüz hareket yok.</p>';
  for (const row of page.entries) {
   const item = document.createElement('div');
   item.className = 'seller-row';
   const movementLabel = cariKinds[row.kind]?.[0] || 'Cari hareket';
   const delta = Number(row.delta);
   const calculation = row.balance_after == null ? '' : `<p class="cari-running-balance">
    Kalan bakiye: <strong>${money(row.balance_after)}</strong><br>
    <span>${money(Number(row.balance_after) - delta)} ${delta < 0 ? '−' : '+'} ${money(Math.abs(delta))} = ${money(row.balance_after)}</span>
   </p>`;
   item.innerHTML = `<div class="row between"><strong>${esc(movementLabel)}</strong>
    <strong>${Number(row.delta)>0?'+':''}${money(row.delta)}</strong></div>
    <p class="sub">${esc(row.date.split('-').reverse().join('.'))}${data.admin?' · #'+esc(row.id):''}${row.reversed?' · İptal edildi':''}
    ${row.reverses_id?' · İptal edilen kayıt #'+esc(row.reverses_id):''}</p>
    ${row.customer?`<p>${esc(row.customer)}</p>`:''}${row.note?`<p>${esc(row.note)}</p>`:''}${calculation}`;
   if (data.admin && row.kind !== 'reversal' && !row.reversed) {
    const cancel = document.createElement('button');
    cancel.className = 'text-btn';
    cancel.type = 'button';
    cancel.textContent = 'Hareketi iptal et';
    cancel.onclick = () => {
     if (entry.querySelector('form > fieldset')?.disabled) return;
     renderCariForm({entry,account,kinds:['reversal'],active,refresh,reversal:row,restore});
     entry.querySelector('[name="note"]').focus();
     entry.scrollIntoView({block:'nearest'});
    };
    item.appendChild(cancel);
   }
   history.appendChild(item);
  }
  more.hidden = !page.next;
  more.onclick = async () => {
   more.disabled = true;
   const status = content.querySelector('#cari-history-error');
   status.textContent = '';
   const result = await db.rpc('gazi_cari_statement',{p_account:account,p_before:page.next,p_extended:true});
   if (!active()) return;
   more.disabled = false;
   if (result.error) status.textContent = cariError(result.error);
   else append(result.data);
  };
 };
 append(data);
}
function renderCariForm({entry,account,kinds,active,refresh,reversal,restore}) {
 const seller = !S.admin && !reversal;
 const today = cariToday();
 const dateField = (name,label,value='',required=true) => `<label class="field">${label}<input type="date"
  name="${name}" min="1900-01-01" max="${today}" value="${value}" ${required?'required':''}></label>`;
 const hasCommission = kinds.includes('period_commission') || kinds.includes('depot_commission');
 entry.innerHTML = `<h3>${reversal?'Hareketi iptal et':seller?'Cari hareket ekle':'Hareket ekle'}</h3>
  ${reversal?`<p>${esc(cariKinds[reversal.kind][0])} · #${esc(reversal.id)} · ${money(reversal.delta)}</p>`:''}
  <form><fieldset class="cari-fields">
  ${kinds.length>1?`<label class="field">Hareket türü<select name="kind">${kinds.map(kind=>`<option value="${kind}">${cariKinds[kind][0]}</option>`).join('')}</select></label>`:''}
    ${hasCommission?`<fieldset class="cari-fields" id="cari-period" hidden disabled>
   <fieldset class="cari-fields" id="cari-sales">
    ${dateField('start','Satış dönemi başlangıcı')}
    ${dateField('sale_end','Satış dönemi bitişi',today)}
    <label class="field">Satılan kova<input type="number" name="sold" min="0" max="1000000" step="1" inputmode="numeric" required></label>
   </fieldset>
   <label class="field">İade edilen kova<input type="number" name="returned" min="0" max="1000000" step="1" inputmode="numeric" value="0" required></label>
   <fieldset class="cari-fields" id="cari-returns">
    <p class="hint">İade tarihlerini satış döneminden bağımsız seçebilirsiniz.</p>
    ${dateField('return_start','İade başlangıç tarihi','',false)}
    ${dateField('return_end','İade bitiş tarihi','',false)}
   </fieldset></fieldset>`:''}
  ${kinds.includes('seller_cash')?'<label class="field" id="cari-cash-direction" hidden><span>İşlem yönü</span><select name="cash_direction"><option value="received">Satışçıdan elden alınan</option><option value="paid">Satışçıya elden verilen</option></select></label>':''}
  ${kinds.includes('customer_transaction')?'<label class="field" id="cari-customer-direction" hidden><span>İşlem yönü</span><select name="customer_direction"><option value="received">Müşteriden alınan</option><option value="sent">Müşteriye gönderilen (para iadesi vb.)</option></select></label><label class="field" id="cari-customer-name" hidden><span>Müşteri adı soyadı</span><input type="text" name="customer" maxlength="160" autocomplete="name"></label>':''}
  ${reversal?'':'<label class="field" id="cari-amount"><span>Tutar (TL)</span><input name="amount" inputmode="decimal" maxlength="16" required></label>'}
  <div id="cari-date">${dateField('date','<span>İşlem tarihi</span>',today)}</div>
  <label class="field" id="cari-note"><span id="cari-note-label">Açıklama</span><textarea name="note" maxlength="500" rows="2"></textarea></label>
  ${hasCommission?'<p id="cari-preview" class="hint" aria-live="polite"></p>':''}
  <p class="hint" id="cari-effect"></p><p class="form-error" role="alert"></p>
  <button class="primary" type="submit">${reversal?'İptali kaydet':'Kaydet'}</button>
  ${reversal?'<button class="text-btn" type="button">Vazgeç</button>':''}</fieldset></form>`;
 const form = entry.querySelector('form');
 const select = form.elements.namedItem('kind');
 const note = form.elements.namedItem('note');
 const kind = () => {
  const selected = select?.value || kinds[0];
  return selected === 'customer_transaction'
   ? (form.elements.namedItem('customer_direction')?.value === 'sent' ? 'customer_refund' : 'customer_remittance')
   : selected;
 };
 const describe = () => {
  const type = kind();
  const returnOnly = type === 'return_commission';
  const period = type === 'period_commission' || returnOnly;
  const depot = type === 'depot_commission';
  const customerTransaction = type === 'customer_remittance' || type === 'customer_refund';
  const customerDirection = form.querySelector('#cari-customer-direction');
  if (customerDirection) {
   customerDirection.hidden = !customerTransaction;
   customerDirection.querySelector('select').disabled = !customerTransaction;
  }
  const customerName = form.querySelector('#cari-customer-name');
  if (customerName) {
   customerName.hidden = !customerTransaction;
   const input = customerName.querySelector('input');
   input.disabled = !customerTransaction;
   input.required = customerTransaction;
  }
  entry.querySelector('#cari-effect').textContent = cariKinds[type][1];
  const cashDirection = form.querySelector('#cari-cash-direction');
  if (cashDirection) cashDirection.hidden = cashDirection.querySelector('select').disabled = type !== 'seller_cash';
  if (note) {
   note.required = ['adjustment','reversal'].includes(type);
   entry.querySelector('#cari-note-label').textContent = note.required ? 'İşlem nedeni' : 'Açıklama (isteğe bağlı)';
  }
  if (!hasCommission) return;
  const fields = new FormData(form);
  const returnedField = form.elements.namedItem('returned');
  const returned = Number(returnedField.value);
  const sold = returnOnly ? '0' : form.elements.namedItem('sold').value;
  const amount = String(fields.get('amount') || '').replace(',','.');
  const periodFields = form.querySelector('#cari-period');
  periodFields.hidden = periodFields.disabled = !period;
  const sales = form.querySelector('#cari-sales');
  sales.hidden = sales.disabled = returnOnly;
  returnedField.min = returnOnly ? '1' : '0';
  for (const input of form.querySelectorAll('#cari-returns input')) input.required = returnOnly || returned > 0;
  const amountLabel = form.querySelector('#cari-amount');
  amountLabel.hidden = form.elements.namedItem('amount').disabled = period;
  amountLabel.querySelector('span').textContent = depot ? 'Depodan teslim cirosu (TL)' : 'Tutar (TL)';
  form.querySelector('#cari-date').hidden = form.elements.namedItem('date').disabled = period;
  form.querySelector('#cari-note').hidden = note.disabled = period || depot;
  form.querySelector('#cari-preview').textContent = period && sold !== ''
   ? 'Net komisyon: '+money((Number(sold)-returned)*60)
   : depot && Number(amount)>0 ? 'Komisyon: '+money(Math.round(Number(amount)*5)/100) : '';
 };
 if (select) select.onchange = describe;
 const directionSelect = form.elements.namedItem('customer_direction');
 if (directionSelect) directionSelect.onchange = describe;
 if (hasCommission) form.oninput = describe;
 if (restore) form.querySelector('[type="button"]').onclick = restore;
 describe();
 form.onsubmit = async event => {
  event.preventDefault();
  const fields = form.querySelector('fieldset');
  if (fields.disabled) return;
  const errorBox = form.querySelector('[role="alert"]');
  const values = new FormData(form);
  const amount = String(values.get('amount') || '').trim().replace(',','.');
  const type = kind();
  const returnOnly = type === 'return_commission';
  const period = type === 'period_commission' || returnOnly;
  const depot = type === 'depot_commission';
  const positiveOnly = ['remittance','payout','depot_commission','customer_remittance','customer_refund','seller_cash'].includes(type);
  errorBox.textContent = '';
  if (!period && !reversal && (!/^-?[0-9]{1,12}(\.[0-9]{1,2})?$/.test(amount) ||
      Number(amount) === 0 || (positiveOnly && Number(amount) < 0))) {
   errorBox.textContent = 'Geçerli bir tutar girin. Kuruş için virgül kullanabilirsiniz.';
   return;
  }
  const customerName = String(values.get('customer') || '').trim();
  if ((type === 'customer_remittance' || type === 'customer_refund') && !customerName) {
   errorBox.textContent = 'Müşteri adı ve soyadını girin.';
   return;
  }
  const returned = Number(values.get('returned'));
  const returnStart = values.get('return_start') || null;
  const returnEnd = values.get('return_end') || null;
  if (period && !returned && (returnStart || returnEnd)) {
   errorBox.textContent = 'İade tarihlerini kullanmak için iade edilen kova sayısını girin.';
   return;
  }
  const payload = {p_account:account,p_kind:returnOnly?'period_commission':type==='seller_cash'?(values.get('cash_direction')==='paid'?'seller_cash_paid':'seller_cash_received'):type,
   p_date:period ? values.get(returnOnly?'return_end':'sale_end') : values.get('date')};
  if (period) payload.p_details = {
   start:values.get('start'),sold:Number(values.get('sold')),returned,
   return_start:returnStart,return_end:returnEnd
  };
  else if (depot) payload.p_details = {revenue:amount};
  else Object.assign(payload,{p_amount:reversal?null:Number(amount),p_note:values.get('note')?.trim() || (type==='seller_cash'?(values.get('cash_direction')==='paid'?'Satışçıya elden verildi':'Satışçıdan elden alındı'):null),
   p_customer:(type === 'customer_remittance' || type === 'customer_refund') ? customerName : null,p_reverses:reversal?.id || null});
  const userId = S.user.id;
  fields.disabled = true;
  try {
   const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
   if (!active() || !form.isConnected) return;
   const key = 'gazi-cari:' + userId + ':' + Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
   let requestId = sessionStorage.getItem(key);
   if (!requestId) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    requestId = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    sessionStorage.setItem(key,requestId);
   }
   const {error} = await db.rpc(period || depot ? 'gazi_cari_commission' : 'gazi_cari_post',{p_request:requestId,...payload});
   if (error) throw error;
   sessionStorage.removeItem(key);
   if (active() && form.isConnected) {
    toast('Cari hareket kaydedildi.');
    await refresh();
   }
  } catch (error) {
   errorBox.textContent = cariError(error);
  } finally {
   fields.disabled = false;
  }
 };
}
function accountMarkup(){if(S.admin)return adminAccountMarkup();return `<section class="hero"><div class="eyebrow">KİŞİSEL ALANIN</div><h1>Hesabım.</h1><p>Güvenli erişimin, telefonunda.</p></section><div class="account-card"><div class="row"><div class="avatar">${icon('user')}</div><div><h3>${esc(pretty(S.user.app_metadata.seller_phone))}</h3><div class="sub">Satıcı hesabı</div></div></div><div class="info-row">${icon('shield')} Yalnızca kendi siparişlerini görürsün.</div><div class="info-row">${icon('edit')} Bekleyen siparişlerini düzenleyebilirsin.</div><div class="info-row">${icon('lock')} Hazırlanan ve kargodaki siparişler yalnızca görüntülenir.</div></div>${cariButton()}<button class="secondary" data-action="password-change">${icon('lock')} Şifremi değiştir</button>${installCard()}<button class="text-btn" data-action="logout">Güvenli çıkış yap</button>`;}
function adminAccountMarkup(){return `<section class="hero"><div class="eyebrow">YÖNETİCİ HESABI</div><h1>Hesabım.</h1><p>Tüm siparişler senin kontrolünde.</p></section><div class="account-card"><h3>${esc(pretty(S.user.app_metadata.admin_phone||CFG.adminPhone))}</h3><div class="sub">Yönetici · ${esc(S.user.email)}</div><div class="info-row">${icon('shield')} Tüm satıcıların siparişlerini görebilirsin.</div><div class="info-row">${icon('edit')} Yalnızca hazırlanmamış (bekleyen) siparişleri düzenleyebilirsin.</div></div><button class="secondary" data-action="manage-sellers">${icon('user')} Satıcı hesaplarını yönet</button>${cariButton()}<button class="secondary" data-action="password-change">${icon('lock')} Şifremi değiştir</button>${installCard()}<button class="text-btn" data-action="logout">Güvenli çıkış yap</button>`;}
async function authenticate(form){const button=form.querySelector('[type=submit]'),errorBox=document.getElementById('login-error');button.disabled=true;errorBox.textContent='';const username=form.username.value.trim(), p=phone(username);if(!S.admin&&!p){errorBox.textContent='Geçerli bir cep telefonu numarası gir.';button.disabled=false;return;}const {data,error}=await db.auth.signInWithPassword({email:S.admin?username:p===CFG.adminPhone?CFG.adminEmail:p+'@'+CFG.sellerEmailDomain,password:form.password.value});form.password.value='';if(error){errorBox.textContent='Telefon/e-posta veya şifre hatalı. Hesabının açıldığından emin ol.';button.disabled=false;return;}await enter(data.user);}
async function enter(user){const m=user.app_metadata||{};if(m.role!=='seller'&&!(m.firma==='gazi'&&m.role!=='seller')){await db.auth.signOut();renderLogin();toast('Bu hesabın panele erişim izni yok.');return;}if(m.role==='seller'&&!phone(m.seller_phone)){await db.auth.signOut();renderLogin();toast('Hesap sahipliği doğrulanamadı.');return;}orderTakerNames.clear();S.counts={};S.missingIds=[];S.missingActive=false;S.user=user;S.admin=m.role!=='seller';S.tab='orders';S.filter='pending';S.manageAccounts=false;renderShell();await Promise.all([loadOrderTakerNames(user),loadOrders()]);}
let detailRequest=0;
async function showOrder(id){if(!navigator.onLine){toast('Sipariş detayı için internete bağlan.');return;}const request=++detailRequest;const {data,error}=await db.rpc(S.admin?'admin_order_detail':'seller_order_detail',{p_id:Number(id)});if(request!==detailRequest||!S.user)return;if(error){toast(errText(error));return;}markExtras([data],['history']);S.detail=data;renderDetail();if(!sheet.open)sheet.showModal();void hydrateExtras([data],()=>request===detailRequest&&S.detail===data&&sheet.open,sheet,['history']);return data;}
function cancelPendingOrder(){
 if(!canEdit(S.detail))return;
 sheet.innerHTML=sheetHeader('Bekleyen siparişi iptal et')+`<div class="sheet-content"><p class="hint">#${S.detail.siparis_no} · ${esc(S.detail.ad_soyad)}<br>İptal açıklaması Gazi panelinde de görünecek.</p><form id="cancel-order-form"><div class="field"><label for="cancel_reason">İptal açıklaması</label><textarea id="cancel_reason" name="reason" required minlength="3" maxlength="2000" rows="4" placeholder="Siparişi neden iptal ediyorsun?"></textarea></div><p id="cancel-error" class="form-error" role="alert"></p><button type="submit" class="primary cancel-order-confirm">Açıklamayla iptal et</button><button type="button" class="secondary" data-action="cancel-order-back">Vazgeç</button></form></div>`;
}
let cancellingOrder=false;
async function saveCancelPending(form){
 if(cancellingOrder||!canEdit(S.detail))return;
 const reason=form.reason.value.trim(),errorBox=document.getElementById('cancel-error');
 if(reason.length<3){errorBox.textContent='İptal açıklaması en az 3 karakter olmalı.';return;}
 if(!navigator.onLine){errorBox.textContent='İptal için internete bağlan.';return;}
 const order=S.detail,userId=S.user?.id,button=form.querySelector('[type="submit"]');
 cancellingOrder=true;button.disabled=true;errorBox.textContent='';
 try{
  const {data,error}=await db.rpc(S.admin?'admin_cancel_pending':'seller_cancel_pending',{p_id:order.siparis_no,p_reason:reason,p_original:orderWriteSnapshot(order)});
  if(S.user?.id!==userId)return;
  if(error)throw error;
  await Promise.all([CustomerOrderHistory.load(db,[data]),OrderReceipts.load(db,[data])]);if(S.detail?.siparis_no===order.siparis_no){++detailRequest;S.detail=data;renderDetail();}
  toast('Sipariş açıklamanla birlikte iptal edildi.');await loadOrders();
 }catch(error){if(form.isConnected)errorBox.textContent=errText(error);else toast(errText(error));}
 finally{cancellingOrder=false;button.disabled=false;}
}
function sheetHeader(title){return `<div class="sheet-head"><h2 id="sheet-title">${title}</h2><button class="icon-btn" data-action="close-sheet" aria-label="Kapat">${icon('close')}</button></div>`;}
function safeTracking(url){try{const u=new URL(url);return u.protocol==='https:'?u.href:null;}catch{return null;}}
function renderDetail(){
 const o=S.detail,track=safeTracking(o.kargo_takip_url);
 sheet.innerHTML=sheetHeader('Sipariş #'+o.siparis_no)+`<div class="sheet-content" id="orderDetails">${missingQueueNavigation()}
 <section class="detail-overview" aria-label="Sipariş özeti"><div class="detail-overview-main"><span class="detail-eyebrow">SİPARİŞ #${o.siparis_no}</span><h3>${esc(o.ad_soyad||'Müşteri')}</h3><div class="detail-overview-status"><span class="badge ${hasReturnLabel(o)?'return-label-status':o.status}">${esc(orderLabel(o))}</span>${splitBadge(o)}${deliveryBadge(o)}</div></div><div class="detail-overview-total"><strong>${money(o.toplam_tutar)}</strong><span>${esc(o.odeme_sekli||'Belirtilmemiş')}</span></div></section>
 <div class="detail-compact-meta">${customerPhoneMarkup(o)}<span>${date(o.tarih)}</span>${o.siparis_alan?'<span class="detail-taker">Sipariş alan: '+esc(orderTakerName(o))+'</span>':''}</div>
 <div class="detail-layout"><div class="detail-group detail-block"><div class="detail-title">Teslimat adresi</div><div class="detail-delivery-type">${o.subeden_teslim===true?'Şubeden teslim'+(o.teslim_subesi?' · '+esc(o.teslim_subesi):''):'Adrese teslim'}</div>${o.teslim_sekli_kontrol?'<p class="support-detail-reason" role="alert">Teslim şeklini kontrol edin.</p>':''}<p class="detail-address-text">${esc(o.adres||'—')}</p><div class="detail-city-line"><strong>${esc(o.sehir||'—')} / ${esc(o.ilce||'—')}</strong></div><div class="detail-address-tools">Kodlar: ${esc(o.sehir_kodu||'—')} / ${esc(o.ilce_kodu||'—')}</div></div>
 <div class="detail-group detail-block"><div class="detail-title">Ürün bilgisi</div><div class="detail-product-lines">${esc(o.urun_bilgisi||'—')}</div><div class="detail-parcel-line">${packageCountMarkup(o.kargo_adet)}<strong>${esc(CargoWeights.display(o.kargo_kg,o.kargo_adet)||'—')} kg</strong></div></div>
 ${o.notlar?'<div class="detail-group detail-note"><div class="detail-title">Sipariş notu</div><div class="note-text">'+esc(o.notlar)+'</div></div>':''}
 ${o.sistem_notu?'<div class="detail-group detail-system-note"><div class="detail-title">Sistem notu</div><div class="note-text">'+esc(o.sistem_notu)+'</div></div>':''}</div>
 ${o.status==='support'&&o.teslimat_aciklama?'<div class="detail-group"><div class="detail-title">Destek gerekiyor</div><p>'+esc(o.teslimat_aciklama)+'</p></div>':''}
 ${OrderReceipts.markup(o)}${returnLabelMarkup(o)}<section class="detail-disclosures" aria-label="Sipariş geçmişi, orjinal mesaj ve kargo hareketleri">${extraSlot(o,'history')}${originalMessageCard(o)}${trackingMarkup(o,true)}${returnMovementMarkup(o)}</section>${o.iptal_nedeni?'<div class="detail-group"><div class="detail-title">İptal nedeni</div><p>'+esc(o.iptal_nedeni)+'</p></div>':''}${track?`<a class="secondary" href="${esc(track)}" target="_blank" rel="noopener noreferrer">${icon('truck')} DHL takip sayfası</a>`:''}</div>
 <div class="sheet-actions">${canEdit(o)?'<button type="button" class="cancel-order-button" data-action="cancel-order">Sipariş iptal</button><button class="primary" data-action="edit-order">'+icon('edit')+' Düzenle</button>':'<p class="hint">'+icon('lock')+' Bu aşamadaki siparişler yalnızca görüntülenir.</p>'}<button type="button" class="secondary sheet-close" data-action="close-sheet">Kapat</button></div>`;
 OrderReceipts.mount(db,o,sheet,()=>loadOrders());
}

const field=(key,label,value,extra='')=>`<div class="field"><label for="${key}">${label}</label><input id="${key}" name="${key}" value="${esc(value)}" ${extra}></div>`;
let branchSelector=null;
async function requestDeliveryBranches(body){
 const {data,error}=await db.auth.getSession();
 if(error||!data.session?.access_token)throw new Error('Oturum gerekli. Yeniden giriş yapın.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch('https://n8n.ozkanceylan.uk/webhook/gazi_subeler',{method:'POST',body:new URLSearchParams({...body,accessToken:data.session.access_token,publicKey:CFG.supabaseKey}),signal:controller.signal});
  const result=await response.json();
  if(!response.ok||result.success!==true||result.environment!=='production'||!Array.isArray(result.branches))throw new Error(result.message||'Şube listesi alınamadı.');
  return result;
 }catch(error){throw new Error(error.name==='AbortError'?'Şube listesi zaman aşımına uğradı. Yeniden deneyin.':error.message||'Şube listesi alınamadı.');}
 finally{clearTimeout(timer);}
}
function deliveryFields(o){return `<div class="field"><label for="delivery_select">Teslim şekli</label><select id="delivery_select"><option value="" ${o.teslim_sekli_kontrol?'selected':''} disabled>Teslim şeklini seçin</option><option value="false" ${!o.teslim_sekli_kontrol&&!o.subeden_teslim?'selected':''}>Adrese teslim</option><option value="true" ${!o.teslim_sekli_kontrol&&o.subeden_teslim?'selected':''}>Şubeden teslim</option></select></div><div class="field" id="delivery_branch_field" ${o.subeden_teslim?'':'hidden'}><label for="delivery_branch_select">Teslim alınacak DHL şubesi</label><select id="delivery_branch_select" disabled><option>Önce il ve ilçe seçin</option></select><input type="hidden" id="delivery_branch" value="${esc(o.teslim_subesi||'')}"><p id="delivery_branch_info" class="hint" role="status"></p><button type="button" class="text-btn" id="delivery_branch_retry" hidden>Şubeleri yeniden getir</button></div>`;}
async function editOrder(){if(!S.detail||!canEdit(S.detail))return;const o=S.detail;branchSelector=null;if(!S.cities.length){const {data,error}=await db.from('sehir').select('id,name').order('name');if(error){toast('Şehir listesi alınamadı.');return;}S.cities=data;}const city=S.cities.find(c=>c.id===o.sehir_kodu)||S.cities.find(c=>c.name.toLocaleUpperCase('tr-TR')===(o.sehir||'').toLocaleUpperCase('tr-TR'));sheet.innerHTML=sheetHeader(S.admin?'Siparişi düzenle':'Bekleyen siparişi düzenle')+`<div class="sheet-content"><p class="hint">#${o.siparis_no} · Sipariş işleme alınırsa değişiklik kaydedilemez.</p><form id="edit-form">${field('ad_soyad','Müşteri adı',o.ad_soyad,'required maxlength="120" autocomplete="name"')}${field('musteri_tel','Müşteri telefonu',o.musteri_tel,'type="tel" inputmode="tel" required maxlength="20"')}<div class="form-grid"><div class="field"><label for="city">Şehir</label><select id="city" required><option value="">Şehir seç</option>${S.cities.map(c=>`<option value="${esc(c.id)}" ${city?.id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label for="district">İlçe</label><select id="district" required><option value="">İlçe seç</option></select></div></div>${deliveryFields(o)}<div class="field"><label for="adres">Adres</label><textarea id="adres" name="adres" required maxlength="1000">${esc(o.adres)}</textarea></div>${field('urun_bilgisi','Ürün bilgisi',o.urun_bilgisi,'required maxlength="1000"')}<div class="form-grid">${field('toplam_tutar','Tutar (₺)',o.toplam_tutar,'inputmode="decimal" required maxlength="12"')}${field('kargo_adet','Paket adedi',o.kargo_adet||'1','type="number" min="1" max="99" required')}</div>${field('kargo_kg','Paket KG (örnek: 5+10+5+6)',CargoWeights.display(o.kargo_kg,o.kargo_adet),'required maxlength="200" placeholder="5+10+5+6"')}${field('odeme_sekli','Ödeme şekli',o.odeme_sekli,'maxlength="100"')}<div class="field"><label for="notlar">Sipariş notu</label><textarea id="notlar" name="notlar" maxlength="2000">${esc(o.notlar)}</textarea></div><p id="edit-error" class="form-error" role="alert"></p><button type="submit" class="primary">Değişiklikleri kaydet ${icon('check')}</button></form></div>`;await loadDistricts(city?.id,o);
 if(!document.getElementById('delivery_select'))return;
 document.getElementById('delivery_select').addEventListener('change',event=>{document.getElementById('delivery_branch_field').hidden=event.target.value!=='true';});
 branchSelector=MobileBranches.bind({order:o,locked:false,request:requestDeliveryBranches});
}
function normalizeDistrictKey(value){return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').replace(/[^a-z0-9]/g,'');}
function deduplicateDistricts(rows){const unique=new Map(),score=row=>{const code=String(row.code??'').trim(),legacyId=/^\d{2}-/.test(String(row.id??''));return (/^\d{2}$/.test(code)?2:0)+(legacyId?1:0);};for(const row of rows||[]){const key=normalizeDistrictKey(row.name);if(!key)continue;const current=unique.get(key);if(!current||score(row)>score(current))unique.set(key,row);}return [...unique.values()].sort((a,b)=>String(a.name??'').localeCompare(String(b.name??''),'tr'));}
async function loadDistricts(cityId,o=null){const select=document.getElementById('district');if(!select)return;select.disabled=true;select.innerHTML='<option value="">İlçe yükleniyor…</option>';if(!cityId){select.innerHTML='<option value="">Önce şehir seç</option>';select.disabled=false;return;}const {data,error}=await db.from('ilce').select('id,name,code').eq('city_id',cityId).order('name');if(!document.getElementById('district')||document.getElementById('city').value!==cityId)return;if(error){select.innerHTML='<option value="">İlçeler yüklenemedi</option>';select.disabled=false;return;}const districts=deduplicateDistricts(data||[]);select.innerHTML='<option value="">İlçe seç</option>'+districts.map(d=>`<option value="${esc(d.code)}" ${o&&(d.code===o.ilce_kodu||d.name.toLocaleUpperCase('tr-TR')===(o.ilce||'').toLocaleUpperCase('tr-TR'))?'selected':''}>${esc(d.name)}</option>`).join('');select.disabled=false;}
async function saveEdit(form){if(!canEdit(S.detail)){toast('Yalnızca hazırlanmamış siparişleri düzenleyebilirsin.');return;}const button=form.querySelector('[type=submit]'),errorBox=document.getElementById('edit-error');button.disabled=true;errorBox.textContent='';if(!navigator.onLine){errorBox.textContent='Kaydetmek için internete bağlan.';button.disabled=false;return;}const delivery=document.getElementById('delivery_select');
 if(!['true','false'].includes(delivery.value)){errorBox.textContent='Teslim şeklini seçin.';button.disabled=false;return;}
 const citySelect=document.getElementById('city'),districtSelect=document.getElementById('district');
 if(!citySelect?.value||citySelect.disabled){errorBox.textContent='Devam etmek için il seçin.';button.disabled=false;citySelect?.focus();return;}
 if(!districtSelect?.value||districtSelect.disabled){errorBox.textContent='Devam etmek için ilçe seçin.';button.disabled=false;districtSelect?.focus();return;}
 if(delivery.value==='true'&&(!document.getElementById('delivery_branch')?.value.trim()||!branchSelector?.valid())){errorBox.textContent='Teslim alınacak DHL şubesini listeden seçin.';button.disabled=false;document.getElementById('delivery_branch_select')?.focus();return;}
 const changes=Object.fromEntries(new FormData(form));
 changes.subeden_teslim=delivery.value==='true';changes.teslim_subesi=changes.subeden_teslim?document.getElementById('delivery_branch').value.trim():null;changes.teslim_sekli_kontrol=false;try{changes.kargo_kg=CargoWeights.normalize(changes.kargo_kg,changes.kargo_adet);}catch(error){errorBox.textContent=error.message;button.disabled=false;return;}changes.sehir_kodu=document.getElementById('city').value;changes.ilce_kodu=document.getElementById('district').value;const {data,error}=await db.rpc(S.admin?'admin_update_order':'seller_update_pending',{p_id:S.detail.siparis_no,p_changes:changes,p_original:orderWriteSnapshot(S.detail)});button.disabled=false;if(error){errorBox.textContent=errText(error);return;}await Promise.all([CustomerOrderHistory.load(db,[data]),OrderReceipts.load(db,[data])]);S.detail=data;renderDetail();toast('Sipariş bilgileri kaydedildi.');await loadOrders();if(S.missingActive&&!missingDeliveryFields(data).length)await openNextMissing();}
function renderAdmin(){app.innerHTML=`<div class="shell">${header()}<section class="hero"><div class="eyebrow">YÖNETİCİ ALANI</div><h1>Satıcı hesapları.</h1><button class="text-btn" data-action="orders-home">← Siparişlere dön</button><p>Telefonu doğrula, kişisel şifreyle hesabını aç.</p></section><div class="detail-block"><p class="hint">Liste “Sipariş Alan” telefonuna göre çıkarılır. Eski kayıtlarda hatalı numara olabilir; hesabı açmadan önce satıcıya ait olduğunu doğrula. Her hesap kendi telefonuyla eşleşen siparişleri ve Özkan’ın ortak siparişlerini görür.</p></div><div id="admin-list" class="admin-list">${adminList()}</div><button class="text-btn" data-action="logout">Çıkış yap</button></div>`;}
function adminList(){return S.candidates.map(c=>`<div class="seller-row"><div class="row between"><div><h3>${esc(pretty(c.phone))}</h3><div class="sub">${c.orders} sipariş · ${c.user_id?'Hesap açık':'Henüz hesap yok'}</div></div><span class="badge ${c.user_id?'delivered':'pending'}">${c.user_id?'Aktif':'Yeni'}</span></div><div class="seller-actions"><button data-seller="${c.phone}" data-mode="${c.user_id?'reset':'create'}">${c.user_id?'Şifreyi yenile':'Hesap oluştur'}</button></div></div>`).join('')||'<div class="loading">Satıcılar yükleniyor…</div>';}
async function loadCandidates(){const {data,error}=await db.rpc('seller_admin_candidates');if(error){toast(errText(error));return;}if(!S.user||!S.admin)return;S.candidates=data;if(S.manageAccounts)renderAdmin();}
function sellerAccount(p,mode){sheet.innerHTML=sheetHeader(mode==='create'?'Satıcı hesabı oluştur':'Satıcı şifresini yenile')+`<div class="sheet-content"><h3>${esc(pretty(p))}</h3><p class="hint">Bu numaranın ilgili satıcıya ait olduğunu doğrula. Şifreyi satıcıya güvenli bir yolla kendin ilet.</p><form id="seller-form" data-phone="${p}" data-mode="${mode}"><div class="field"><label for="new_password">Kişisel şifre (en az 6 karakter)</label><div class="password-wrap"><input id="new_password" name="password" type="password" minlength="6" maxlength="128" autocomplete="new-password" required><button type="button" data-action="toggle-password" aria-label="Şifreyi göster">${icon('eye')}</button></div></div><button type="button" class="text-btn" data-action="generate-password">Güçlü şifre oluştur</button><p id="seller-error" class="form-error" role="alert"></p><button type="submit" class="primary">${mode==='create'?'Hesabı oluştur':'Şifreyi kaydet'}</button></form></div>`;sheet.showModal();}
async function saveSeller(form){const button=form.querySelector('[type=submit]'),errorBox=document.getElementById('seller-error');button.disabled=true;errorBox.textContent='';const {data,error}=await db.functions.invoke('seller-admin',{body:{phone:form.dataset.phone,action:form.dataset.mode,password:form.password.value}});button.disabled=false;if(error){let message='Hesap işlemi tamamlanamadı.';try{message=(await error.context.json()).error||message;}catch{}errorBox.textContent=message;return;}if(!data?.ok){errorBox.textContent=data?.error||'İşlem tamamlanamadı.';return;}form.password.value='';sheet.close();toast('Satıcı hesabı güncellendi. Şifreyi satıcıya güvenli yolla ilet.');await loadCandidates();}
function changePassword(){sheet.innerHTML=sheetHeader('Şifremi değiştir')+`<div class="sheet-content"><form id="password-form">${field('new_password','Yeni şifre','','type="password" minlength="6" maxlength="128" autocomplete="new-password" required')}${field('confirm_password','Yeni şifreyi tekrar gir','','type="password" minlength="6" maxlength="128" autocomplete="new-password" required')}<p id="password-error" class="form-error" role="alert"></p><button class="primary" type="submit">Şifreyi kaydet</button></form></div>`;sheet.showModal();}
async function savePassword(form){const b=form.querySelector('button'),e=document.getElementById('password-error');e.textContent='';if(form.new_password.value!==form.confirm_password.value){e.textContent='Şifreler eşleşmiyor.';return;}b.disabled=true;const {error}=await db.auth.updateUser({password:form.new_password.value});b.disabled=false;if(error){e.textContent='Şifre değiştirilemedi. Yeniden giriş yapıp tekrar dene.';return;}form.reset();sheet.close();toast('Şifren güncellendi.');}
async function install(){if(deferredInstall){await deferredInstall.prompt();const result=await deferredInstall.userChoice;if(result.outcome==='accepted')toast('Uygulama ana ekranına ekleniyor.');deferredInstall=null;return;}const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;sheet.innerHTML=sheetHeader('Ana ekranına ekle')+`<div class="sheet-content"><div class="detail-block"><h3>${ios?'iPhone / iPad':'Telefonunda uygulama gibi kullan'}</h3><p>${ios?'Safari’de bu sayfayı aç. Paylaş simgesine dokun, “Ana Ekrana Ekle”yi seç ve “Ekle”ye bas.':'Chrome’da sağ üstteki menüyü aç. “Uygulamayı yükle” veya “Ana ekrana ekle” seçeneğine dokun.'}</p><p class="hint">Ana ekrandaki Sipariş Takip simgesinden paneline hızlıca girebilirsin.</p></div></div>`;if(!sheet.open)sheet.showModal();}
async function logout(){orderTakerNames.clear();++S.reportRequest;S.report=null;S.reportError='';++S.request;++detailRequest;clearTimeout(searchTimer);S.missingIds=[];S.missingActive=false;S.user=null;S.manageAccounts=false;S.orders=[];S.counts={};S.candidates=[];S.detail=null;S.search='';S.tabSearch='';S.filter='all';if(sheet.open)sheet.close();sheet.innerHTML='';const {error}=await db.auth.signOut({scope:'local'});renderLogin();if(error){await db.auth.signOut({scope:'local'});toast('Oturum kapatıldı.');}}
document.addEventListener('click',async event=>{if(event.target.closest('a.customer-phone,a.whatsapp-contact,a.branch-phone,a.return-label-open'))return;const el=event.target.closest('button,[data-order]');if(!el)return;if(el.dataset.order){S.missingActive=S.filter==='missing_pending';return showOrder(el.dataset.order);}if(el.dataset.tab){if(el.dataset.tab==='reports'&&!S.admin)return;clearTimeout(searchTimer);++S.request;++S.reportRequest;S.tab=el.dataset.tab;S.search='';S.tabSearch='';S.orders=[];S.total=0;S.filter=cargoNav.find(item=>item[0]===S.tab)?.[3]||'all';renderShell();window.scrollTo(0,0);return S.tab==='reports'?loadReport():loadOrders();}if(el.dataset.filter){clearTimeout(searchTimer);++S.request;S.search='';S.tabSearch='';S.filter=el.dataset.filter;S.orders=[];renderShell();const scrollToMissing=el.dataset.filter==='missing_pending',request=S.request+1;await loadOrders();if(scrollToMissing&&S.user&&S.request===request&&S.filter==='missing_pending'&&!sheet.open)scrollToOrderCards();return;}if(el.dataset.seller)return sellerAccount(el.dataset.seller,el.dataset.mode);switch(el.dataset.action){case'missing-next':return openNextMissing();case'support-note':return openSupportNote(el.dataset.noteOrder);case'customer-note':return showCustomerNote(el.dataset.noteOrder);case'login-mode':return renderLogin(!S.admin);case'toggle-password':{const input=el.parentElement.querySelector('input');input.type=input.type==='password'?'text':'password';el.setAttribute('aria-label',input.type==='password'?'Şifreyi göster':'Şifreyi gizle');break;}case'report-metric':S.reportMetric=el.dataset.metric;return renderShell();case'refresh':return S.manageAccounts?loadCandidates():S.tab==='reports'?loadReport():loadOrders();case'manage-sellers':if(!S.admin)return;S.manageAccounts=true;renderAdmin();return loadCandidates();case'orders-home':S.manageAccounts=false;S.tab='orders';S.filter='pending';renderShell();return loadOrders();case'more':el.disabled=true;return loadOrders(true);case'close-sheet':sheet.close();break;case'cancel-order':return cancelPendingOrder();case'cancel-order-back':return renderDetail();case'edit-order':return editOrder();case'install':return install();case'logout':return logout();case'price-list':return openPriceList();case'cari-open':return openCari();case'password-change':return changePassword();case'generate-password':{const values=crypto.getRandomValues(new Uint32Array(18));const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@';const input=document.getElementById('new_password');input.value=Array.from(values,n=>alphabet[n%alphabet.length]).join('');input.type='text';break;}}});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='report-form'){S.reportStart=e.target.start.value;S.reportEnd=e.target.end.value;loadReport();}if(e.target.id==='login-form')authenticate(e.target);if(e.target.id==='support-note-form')saveSupportNote(e.target);if(e.target.id==='edit-form')saveEdit(e.target);if(e.target.id==='cancel-order-form')saveCancelPending(e.target);if(e.target.id==='seller-form')saveSeller(e.target);if(e.target.id==='password-form')savePassword(e.target);});
document.addEventListener('input',e=>{if(!['search','tab-search'].includes(e.target.id))return;const global=e.target.id==='search';S[global?'search':'tabSearch']=e.target.value;S[global?'tabSearch':'search']='';document.getElementById(global?'tab-search':'search').value='';++S.request;clearTimeout(searchTimer);document.getElementById('search-scope').textContent=searchScope();document.getElementById('pagination').innerHTML='';searchTimer=setTimeout(()=>loadOrders(),350);});
document.addEventListener('change',e=>{if(e.target.id==='city')loadDistricts(e.target.value);});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;});
window.addEventListener('appinstalled',()=>{deferredInstall=null;document.querySelectorAll('.install-card').forEach(card=>card.remove());toast('Sipariş Takip ana ekranına eklendi.');});
window.addEventListener('offline',()=>{toast('Bağlantı kesildi. Düzenleme için internet gerekli.');});
window.addEventListener('online',()=>{toast('Yeniden çevrimiçisin.');if(S.user&&!S.manageAccounts&&S.tab!=='account')(S.tab==='reports'?loadReport():checkOrdersOnReturn());});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.user&&!S.manageAccounts&&!sheet.open&&S.tab!=='account'&&navigator.onLine)(S.tab==='reports'?loadReport():checkOrdersOnReturn());});
db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'&&S.user){++S.request;S.missingIds=[];S.missingActive=false;S.user=null;S.orders=[];S.detail=null;if(sheet.open)sheet.close();sheet.innerHTML='';renderLogin();}});
(async()=>{app.innerHTML='<div class="loading">Sipariş Takip açılıyor…</div>';const {data:{session}}=await db.auth.getSession();if(session){const {data:{user},error}=await db.auth.getUser();if(!error&&user)await enter(user);else{await db.auth.signOut({scope:'local'});renderLogin();}}else renderLogin();})();

document.addEventListener('keydown',event=>{const el=event.target.closest('.order-open[data-order]');if(!el||event.target!==el||!['Enter',' '].includes(event.key))return;event.preventDefault();showOrder(el.dataset.order);});


document.addEventListener('click', event => {
  const link = event.target.closest('a[data-return-preview]');
  if (!link || !link.dataset.returnPreview || !window.HTMLDialogElement) return;
  event.preventDefault();
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'DHL iade fişi');
  dialog.style.cssText = 'position:fixed;inset:0;margin:auto;width:min(92vw,480px);max-width:calc(100vw - 24px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);padding:12px;border:0;border-radius:14px;background:white;color:#182b1e;box-shadow:0 8px 40px #0008;display:flex;flex-direction:column;overflow:hidden';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '✕ Kapat';
  close.style.cssText = 'display:block;margin:0 0 8px auto;padding:8px 14px;min-height:44px';
  close.onclick = () => dialog.close();
  const frame = document.createElement('iframe');
  frame.title = 'DHL iade fişi';
  frame.style.cssText = 'display:block;width:100%;height:min(75vw,65vh,460px);height:min(75vw,65dvh,460px);min-height:0;flex:0 1 auto;border:0';
  frame.src = 'https://gazi.ozkanceylan.uk/iade-fisi.html?' + new URLSearchParams({
    ref: link.dataset.returnPreview,
    url: link.href
  });
  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex;align-items:center;gap:8px;flex:0 0 auto';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'DHL Linkini Kopyala';
  copy.style.minHeight = '44px';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      copy.textContent = 'Link kopyalandı';
    } catch {
      copy.textContent = 'Tekrar dene';
    }
  };
  toolbar.append(copy, close);
  dialog.append(toolbar, frame);
  dialog.addEventListener('close', () => { dialog.remove(); link.focus(); }, {once:true});
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
});
