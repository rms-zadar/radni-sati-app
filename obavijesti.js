/* ---------- obavijesti na mobitel ---------- */
// S.obav: true uključeno, false isključeno po želji korisnika, undefined još nije odlučio. S.uredaj: adresa ovog uređaja u bazi.
const nativno=!!(window.Native&&Native.trazToken),jeIos=/iphone|ipad/i.test(navigator.userAgent);let obavZa=null;
if(naWebu&&!window.Native&&'serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(e=>console.warn(e));
function stanjeObav(){
  if(nativno)return S.obav===false?'iskljuceno':Native.smijeObavijesti()?'ukljuceno':'dopustenje';
  if(window.Native)return'apk';
  if(!naWebu||!('serviceWorker'in navigator)||!window.PushManager||!window.Notification)return jeIos&&naWebu&&!navigator.standalone?'ikona':'nema';
  if(Notification.permission==='denied')return'odbijeno';
  return Notification.permission==='granted'&&S.obav?'ukljuceno':'iskljuceno';
}
const u8=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function pretplati(){
  const r=await navigator.serviceWorker.ready,k=await rpc('kljuc_obavijesti');if(!k)throw new Error('Obavijesti još nisu spremne. Pokušaj kasnije.');
  let p=await r.pushManager.getSubscription();const kljuc=u8(k),stari=p&&p.options&&p.options.applicationServerKey;
  if(p&&stari&&new Uint8Array(stari).join()!==kljuc.join()){await p.unsubscribe();p=null}
  p=p||await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:kljuc});
  const j=p.toJSON();await rpc('prijavi_uredaj',{p_vrsta:'web',p_token:j.endpoint,p_kljucevi:j.keys});S.uredaj=j.endpoint;zapamti();
}
// Nakon svake prijave uređaj se veže uz osobu koja je sada prijavljena.
async function prijaviUredaj(){
  crtajObav();if(!S.ja||obavZa===S.ja.id||S.obav===false)return;
  const id=S.ja.id;
  // Ako Firebase ne odgovori, pokušaj ponovno za pet minuta.
  if(nativno){obavZa=id;S.uredaj=null;Native.trazToken();setTimeout(()=>{if(!S.uredaj&&obavZa===id)obavZa=null},300000);return}
  if(stanjeObav()!=='ukljuceno')return;
  obavZa=id;try{await pretplati()}catch(e){obavZa=null;console.warn(e)}
}
window.pushToken=async t=>{
  if(!S.ja||S.obav===false)return;
  try{await rpc('prijavi_uredaj',{p_vrsta:'android',p_token:t});S.uredaj=t;zapamti()}catch(e){obavZa=null;console.warn(e)}
};
window.dopustenjeStiglo=()=>{crtajObav()};
async function ukljuciObav(){
  const st=stanjeObav();
  if(st==='apk'){await pitaj('Nova verzija aplikacije','<p>Za obavijesti otvori ovu adresu u Chromeu, preuzmi aplikaciju i instaliraj je preko postojeće. Tvoji podaci ostaju.</p><p><b>rms-zadar.github.io/radni-sati-app</b></p>','U redu');return}
  if(nativno){S.obav=true;zapamti();obavZa=null;if(!Native.smijeObavijesti())Native.traziDopustenje();return prijaviUredaj()}
  // Preglednik smije pitati samo odmah nakon dodira, zato je ovo prvi korak.
  const d=await Notification.requestPermission();
  if(d!=='granted'){crtajObav();if(d==='denied')toast('Obavijesti su odbijene. Dopusti ih u postavkama mobitela.');return}
  await pretplati();S.obav=true;obavZa=S.ja.id;zapamti();crtajObav();toast('Obavijesti su uključene.');
}
async function iskljuciObav(){
  if(S.uredaj)await rpc('odjavi_uredaj',{p_token:S.uredaj});
  if(!nativno){const r=await navigator.serviceWorker.getRegistration(),p=r&&await r.pushManager.getSubscription();if(p)await p.unsubscribe()}
  S.obav=false;S.uredaj=null;obavZa=null;zapamti();crtajObav();toast('Obavijesti su isključene na ovom uređaju.');
}
const OBAV={
  ukljuceno:['Uključene su na ovom uređaju.','<button data-ob="proba">Pošalji probnu</button><button data-ob="ne">Isključi</button>'],
  iskljuceno:['Javit ćemo ti poruke, odobrenja i sve što čeka tebe.','<button class="da" data-ob="da">Uključi obavijesti</button>'],
  dopustenje:['Mobitel ih još ne dopušta.','<button class="da" data-ob="da">Uključi obavijesti</button>'],
  apk:['Za obavijesti treba nova verzija aplikacije.','<button class="da" data-ob="da">Kako do nje</button>'],
  odbijeno:['Odbijene su. Dopusti ih za ovu aplikaciju u postavkama mobitela ili preglednika.',''],
  ikona:['Na iPhoneu prvo dodaj aplikaciju na početni zaslon (Dijeli, pa „Dodaj na početni zaslon”) i otvori je preko te ikone.',''],
  nema:['Ovaj preglednik ne podržava obavijesti.','']};
function crtajObav(){
  const st=stanjeObav(),[t,g]=OBAV[st],e=$('pr-obav');if(e)e.innerHTML=`<p>${t}</p>${g?`<div class="gumbi">${g}</div>`:''}`;
  $('obav').hidden=!S.ja||ekran==='prijava'||S.obav===false||S.obavKasnije===danas||!['iskljuceno','dopustenje','apk'].includes(st);
}
const naObav=e=>{
  const b=e.target.closest('[data-ob]');if(!b)return;const a=b.dataset.ob;
  if(a==='kasnije'){S.obavKasnije=danas;zapamti();return crtajObav()}
  radi(b,a==='da'?ukljuciObav:a==='ne'?iskljuciObav:async()=>{await rpc('probna_obavijest');toast('Poslano. Stiže za nekoliko sekundi.')});
};
$('obav').onclick=naObav;$('pr-sadrzaj').addEventListener('click',naObav);

// Dodir na obavijest otvara mjesto na koje se odnosi.
let cekaCilj='';
function otvoriCilj(c){
  c=String(c||'');if(!c)return;if(!S.sesija||!S.ja||!S.ja.aktivan){cekaCilj=c;return}
  cekaCilj='';if($('dlg').open)$('dlg').close('');
  const[v,x]=c.split(/:(.*)/);
  if(v==='poruke')pokazi('poruke');
  else if(v==='razgovor'&&/^[0-9a-f-]{36}$/.test(x||'')&&jeAdmin())otvoriRazgovor(x);
  else if(v==='novosti'&&jeAdmin())pokazi('novosti');
  else if(v==='profil')otvoriProfil(S.ja.id);
  else if(v==='dan'){pokazi('dan');if(/^\d{4}-\d\d-\d\d$/.test(x||'')&&x<=danas)naDan(x)}
}
window.noviCilj=c=>{otvoriCilj(c);osvjezi()};
if(naWebu&&!window.Native&&'serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&'cilj'in e.data)noviCilj(e.data.cilj)});
function pocetniCilj(){
  let c=nativno?Native.cilj():'';const h=location.hash.match(/^#cilj=(.*)$/);
  if(h){try{c=decodeURIComponent(h[1])}catch(e){}history.replaceState(null,'',location.pathname+location.search)}
  otvoriCilj(c||cekaCilj);
}
