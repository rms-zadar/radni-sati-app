'use strict';
const VERZIJA=12; // baza javlja najnoviju; ako je ova manja, aplikacija traži osvježavanje
const KAT=[['g','Gaža'],['s','Skladište']];
const TRAJ={pola:'8 do 12 sati',puna:'Više od 12 sati'};
const ZEMLJE='AL AD AM AT AZ BY BE BA BG CY CZ ME DK EE FI FR GR GE IE IS IT IL XK LV LI LT LU HU MT MD MC NL NO DE PL PT RO SM RS SK SI ES SE CH TR UA GB MK AE BH CN EG IN JP CA KZ QA KW MA OM US SA TN ZA AU BR SG KR'.split(' ');
let imena;try{imena=new Intl.DisplayNames(['hr'],{type:'region'})}catch(e){}
const zemlja=z=>z==='HR'?'Hrvatska':imena?imena.of(z):z;
const zemljeOpt=()=>['HR',...ZEMLJE.sort((a,b)=>zemlja(a).localeCompare(zemlja(b),'hr'))].map(z=>`<option value="${z}">${esc(zemlja(z))}</option>`).join('');
const MJ=['siječanj','veljača','ožujak','travanj','svibanj','lipanj','srpanj','kolovoz','rujan','listopad','studeni','prosinac'];
const DANI=['nedjelja','ponedjeljak','utorak','srijeda','četvrtak','petak','subota'];
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const kljuc=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const izK=k=>{const[a,b,c]=k.split('-').map(Number);return new Date(a,b-1,c)};
const pomak=(k,n)=>{const d=izK(k);d.setDate(d.getDate()+n);return kljuc(d)};
const prviMj=k=>k.slice(0,7)+'-01';
const zadnjiMj=k=>{const d=izK(prviMj(k));d.setMonth(d.getMonth()+1);d.setDate(0);return kljuc(d)};
const br=n=>String(+(+n).toFixed(2)).replace('.',',');
const eur=n=>(+n).toLocaleString('hr-HR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const dat=k=>{const d=izK(k);return d.getDate()+'. '+(d.getMonth()+1)+'. '+d.getFullYear()+'.'};
const datDan=k=>DANI[izK(k).getDay()].slice(0,3)+' '+dat(k);
const sati=x=>+x.g + +x.s;
const cent=l=>l.reduce((a,x)=>a+Math.round(x.iznos*100),0)/100;
const OBROCI=['Nijedan','Jedan','Dva'];
const dnevnicaOpis=z=>'dnevnica '+zemlja(z.dz)+' ('+TRAJ[z.dt].toLowerCase()+(z.obroci?', '+(z.obroci>1?'2 obroka':'1 obrok'):'')+')';
const opis=z=>[...KAT.filter(([k])=>+z[k]).map(([k,n])=>n.toLowerCase()+' '+satiOpis(z,k)),z.dt&&dnevnicaOpis(z)].filter(Boolean).join(', ')||'bez sati';

// Iznos u eurima: 1250 / 1250,50 / 1.250,50 / 1.250 (točka s tri znamenke su tisućice).
const novac=t=>{t=String(t).replace(/[\s€]/g,'');if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t))t=t.replace(/\./g,'');t=t.replace(',','.');return/^\d+(\.\d{1,2})?$/.test(t)?+t:NaN};

/* ---------- pohrana na mobitelu: prijava i neposlani upisi ---------- */
let S={v:5,sesija:null,ja:null,nacrti:{}};
try{const t=window.Native?Native.load():localStorage.getItem('radnisati');if(t){const p=JSON.parse(t);if(p.v===5)S=p;else if(p.v===3||p.v===4)S={...p,v:5,nacrti:{},sati:{}};else if(p.sesija)S={...S,sesija:p.sesija,ja:p.ja}}}catch(e){}
function zapamti(){
  const t=JSON.stringify(S);
  try{if(window.Native){if(!Native.save(t))throw 0}else localStorage.setItem('radnisati',t)}
  catch(e){toast('Spremanje na mobitel nije uspjelo. Provjeri slobodnu memoriju.')}
}
let tt;function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,4500)}

/* ---------- veza s bazom ---------- */
class NemaMreze extends Error{constructor(){super('Nema veze s internetom. Pokušaj ponovno.')}}
class Odjavljen extends Error{constructor(){super('Prijavi se ponovno.')}}
async function http(put,tijelo,token,metoda='POST'){
  let r;const h={'Content-Type':'application/json',apikey:CFG.kljuc};
  if(token)h.Authorization='Bearer '+token;
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),15000);
  let tekst;
  try{r=await fetch(CFG.url+put,{method:metoda,headers:h,body:JSON.stringify(tijelo),signal:ctl.signal});tekst=await r.text()}
  catch(e){throw new NemaMreze()}finally{clearTimeout(t)}
  let j=null;try{j=tekst?JSON.parse(tekst):null}catch(e){}
  if(!r.ok){
    if(r.status>=500)throw new NemaMreze();
    const e=new Error((j&&(j.message||j.msg||j.error_description))||'Greška '+r.status);
    e.status=r.status;e.kod=j&&(j.error_code||j.code);throw e;
  }
  return j;
}
const uSesiju=j=>({a:j.access_token,r:j.refresh_token,do:Date.now()+j.expires_in*1000});
let obnova=null;
function obnovi(){
  return obnova??=(async()=>{
    try{S.sesija=uSesiju(await http('/auth/v1/token?grant_type=refresh_token',{refresh_token:S.sesija.r}));zapamti()}
    catch(e){if(e instanceof NemaMreze||e.status===429)throw new NemaMreze();S.sesija=null;zapamti();throw new Odjavljen()}
    finally{obnova=null}
  })();
}
async function rpc(ime,arg={}){
  if(!S.sesija)throw new Odjavljen();
  if(S.sesija.do<Date.now()+60000)await obnovi();
  try{return await http('/rest/v1/rpc/'+ime,arg,S.sesija.a)}
  catch(e){if(e.status!==401)throw e;await obnovi();return http('/rest/v1/rpc/'+ime,arg,S.sesija.a)}
}
function greska(e){if(e instanceof Odjavljen)pokazi('prijava');toast(e.message)}
// Gumb je zaključan dok traje radnja, da dvostruki dodir ne pošalje dvaput.
async function radi(gumb,f){if(gumb)gumb.disabled=true;try{return await f()}catch(e){greska(e)}finally{if(gumb)gumb.disabled=false}}

/* ---------- dijalog ---------- */
function pitaj(naslov,html,gumb='Spremi'){
  return new Promise(ok=>{
    const d=$('dlg'),f=$('dlg-f');
    f.innerHTML=`<h2>${esc(naslov)}</h2>${html}<div class="gumbi"><button value="" formnovalidate>Odustani</button><button value="da" class="da">${esc(gumb)}</button></div>`;
    f.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();f.querySelector('.da').click()}};
    d.returnValue='';d.onclose=()=>{const fd=new FormData(f);ok(d.returnValue==='da'?{...Object.fromEntries(fd),fd}:null)};
    d.showModal();
  });
}

/* ---------- ekrani ---------- */
let ekran='',dan,mj,registracija=false,danas=kljuc(new Date()),mojiMj=S.sati||{};
const jeAdmin=()=>S.ja&&S.ja.uloga==='admin';
const TAB=()=>jeAdmin()?[['novosti','Novosti'],['izv','Izvještaj'],['isplate','Isplate'],['ekipa','Ekipa'],['dan','Moj upis']]:[['dan','Upis'],['dani','Dani'],['mj','Mjesec'],['poruke','Poruke']];
let naCekanju=0;
const znak=k=>!S.ja?0:k==='novosti'?naCekanju+(S.ja.neprocitano||0):k==='poruke'?S.ja.neprocitano||0:0;
function tabovi(){
  $('tabs').hidden=ekran==='prijava'||ekran==='ceka';
  $('tabs').innerHTML=TAB().map(([k,n])=>`<button data-t="${k}"${k===(jeAdmin()&&({mj:'dan',dani:'dan',poruke:'novosti',razgovor:'novosti',izvdan:'izv',gaze:'izv'})[ekran]||(ekran==='razgovor'?'poruke':ekran))?' aria-current="page"':''}>${n}${znak(k)?`<span class="znak">${znak(k)}</span>`:''}</button>`).join('');
}
$('tabs').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;otvNov.clear();if(b.dataset.t==='dan'){dan=danas;otkljucan=null}if(b.dataset.t==='mj')mj=danas.slice(0,7);pokazi(b.dataset.t)};
const zaglavlje=()=>{$('ime').innerHTML=S.ja?av(S.ja.id,S.ja.ime)+`<span>${esc(S.ja.ime)}</span>`:'Odjava'};
function pokazi(e){
  if(e==='poruke'&&!jeAdmin()){razgId=S.ja.id;e='razgovor'}
  const iz=ekran;ekran=e;
  for(const x of['prijava','ceka','dan','dani','mj','profil','poruke','razgovor','izvdan','novosti','izv','gaze','isplate','ekipa'])$('v-'+x).hidden=x!==e;
  $('ime').hidden=e==='prijava';zaglavlje();
  tabovi();scrollTo(0,0);crtajObav();
  if(e==='prijava')crtajPrijavu();
  if(e==='dan'){ucitajGaze(false);sklopi();dan??=danas;crtajDan();ucitajMj(dan.slice(0,7))}
  if(e==='mj'){mj??=danas.slice(0,7);crtajMj();ucitajMj(mj)}
  if(e==='dani')ucitajDane();
  if(e==='profil')ucitajProfil();
  if(e==='poruke')ucitajPoruke();
  if(e==='razgovor')crtajRazgovor();
  if(e==='izvdan')crtajIzvDan();
  if(e==='novosti')ucitajNovosti();
  if(e==='izv')crtajKopiju();
  if(e==='izv'){if(iz==='izvdan'&&izv)scrollTo(0,izvScroll);else if(!$('i-od').value)razdoblje(danas);else ucitajIzv()}
  if(e==='isplate'){otvIsplate.clear();ucitajStanje()}
  if(e==='ekipa'){otvoreni.clear();ucitajEkipu()} // svako otvaranje kartice počinje sklopljeno
}

/* prijava */
function crtajPrijavu(){
  $('p-naslov').textContent=registracija?'Novi račun':'Prijava';
  $('p-ime-blok').hidden=!registracija;$('p-ime').required=registracija;
  $('p-loz').autocomplete=registracija?'new-password':'current-password';
  $('p-gumb').textContent=registracija?'Napravi račun':'Prijavi se';
  const z=!registracija&&S.zadnji;$('p-bok').hidden=!z;$('p-bok').textContent=z?'Bok, '+z.ime+'! Upiši lozinku.':'';
  if(z&&!$('p-mail').value)$('p-mail').value=z.email;if(z&&$('p-mail').value===z.email)$('p-loz').focus();
  $('p-promjena').textContent=registracija?'Već imam račun':'Nemam račun';
}
$('p-promjena').onclick=()=>{registracija=!registracija;$('p-mail').value='';crtajPrijavu()};
$('p-mail').oninput=()=>{$('p-bok').hidden=true};
const AUTH={invalid_credentials:'Pogrešan e-mail ili lozinka.',user_already_exists:'Račun s tim e-mailom već postoji. Prijavi se.',email_exists:'Račun s tim e-mailom već postoji. Prijavi se.',weak_password:'Lozinka je preslaba. Odaberi dužu.',same_password:'Nova lozinka mora biti drugačija od sadašnje.',email_not_confirmed:'E-mail nije potvrđen. U Supabaseu isključi "Confirm email".',email_address_invalid:'E-mail adresa nije ispravna.',over_request_rate_limit:'Previše pokušaja. Pričekaj nekoliko minuta.'};
$('f-prijava').onsubmit=e=>{
  e.preventDefault();
  radi($('p-gumb'),async()=>{
    const email=$('p-mail').value.trim(),password=$('p-loz').value;let j;
    try{
      j=registracija?await http('/auth/v1/signup',{email,password,data:{ime:$('p-ime').value.trim()}})
        :await http('/auth/v1/token?grant_type=password',{email,password});
    }catch(x){if(AUTH[x.kod])x.message=AUTH[x.kod];throw x}
    if(!j.access_token)throw new Error(AUTH.email_not_confirmed);
    S.sesija=uSesiju(j);S.zadnji={email,ime:email};S.ja=null;S.gaze=null;S.sati=mojiMj={};naCekanju=0;$('i-od').value='';zapamti();$('p-loz').value='';registracija=false;
    await start();
  });
};
// Sadašnja lozinka se provjerava, da je ne može promijeniti netko tko uzme otključan mobitel.
async function promijeniLozinku(email){
  for(;;){
    const l=(i,n,a)=>`<label class="lab" for="q-${i}">${n}</label><input class="txt" id="q-${i}" name="${i}" type="password" autocomplete="${a}" ${i==='s'?'':'minlength="8" maxlength="72" '}required>`;
    const f=await pitaj('Promijeni lozinku',`<input type="hidden" name="username" autocomplete="username" value="${esc(email)}">${l('s','Sadašnja lozinka','current-password')}${l('l','Nova lozinka, barem 8 znakova','new-password')}${l('p','Ponovi novu lozinku','new-password')}`,'Promijeni');
    if(!f)return;
    if(f.l!==f.p){toast('Nove lozinke nisu jednake.');continue}
    if(f.l===f.s){toast(AUTH.same_password);continue}
    try{
      const id=S.ja.id,j=await http('/auth/v1/token?grant_type=password',{email,password:f.s});
      if(!S.ja||S.ja.id!==id)return;S.sesija=uSesiju(j);zapamti();
      await http('/auth/v1/user',{password:f.l},S.sesija.a,'PUT');toast('Lozinka je promijenjena.');return;
    }catch(e){toast(e.kod==='invalid_credentials'?'Sadašnja lozinka nije točna.':AUTH[e.kod]||e.message)}
  }
}
$('ime').onclick=()=>S.ja&&S.ja.aktivan?otvoriProfil(S.ja.id):odjava();
async function odjava(){
  const n=Object.keys(nacrti()).length;
  if(!await pitaj(S.ja?S.ja.ime:'Račun',n?`<p class="upoz">Neposlanih upisa na ovom mobitelu: ${n}. Ostaju spremljeni i šalju se nakon tvoje sljedeće prijave.</p>`:'<p>Želiš li se odjaviti?</p>','Odjavi se'))return;
  if(S.ja&&S.zadnji)S.zadnji.ime=S.ja.ime;
  const t=S.sesija&&S.sesija.a;S.sesija=null;S.ja=null;S.gaze=null;S.sati=mojiMj={};naCekanju=0;zapamti();pokazi('prijava');
  slike={};nov=izv=izvR=izvDan=razgId=prof=null;nacrtPoruke={};$('rz-t').value='';odabrani=new Set();$('f-raz').value=$('f-kat').value='';$('f-kor').innerHTML='<option value="">Svi</option>';
  for(const x of['pr-sadrzaj','po-sadrzaj','rz-lista','rz-naslov','iz-dan-sadrzaj','n-gore','n-dolje','i-sadrzaj','i-ljudi','s-sadrzaj','e-sadrzaj','dani-lista','mj-sadrzaj'])$(x).innerHTML='';
  dani=null;javiMobitelu();
  // Uređaj se prvo odjavi, da obavijesti ne stižu nakon odjave.
  const u=S.uredaj;S.uredaj=null;obavZa=null;zapamti();
  if(t)(u?http('/rest/v1/rpc/odjavi_uredaj',{p_token:u},t).catch(()=>{}):Promise.resolve()).then(()=>http('/auth/v1/logout?scope=local',{},t)).catch(()=>{});
}
// Mobitel sam navečer podsjeti radnika ako jučer nije upisan (radi samo u APK-u).
function javiMobitelu(){if(window.Native&&Native.podsjetnik)Native.podsjetnik(!!(S.ja&&S.ja.aktivan&&S.ja.uloga==='radnik'),S.ja?(S.ja.upisano||[]).join(','):'')}
$('c-opet').onclick=()=>radi($('c-opet'),start);

// Nova verzija: u APK-u je preuzima mobitel i zove novaVerzija(), a u pregledniku je dovoljno osvježiti stranicu.
const uApk=!!(window.Native&&Native.osvjezi),naWebu=location.protocol==='https:';let novaSpremna=false,brojWeba=0,webProvjera=0;
function traka(t){$('stara').textContent=t;$('stara').hidden=false}
window.novaVerzija=()=>{novaSpremna=true;traka('Nova verzija je spremna. Dodirni ovdje za osvježavanje.')};
function provjeriVerziju(j){
  if(novaSpremna)return;if(!(j.verzija>VERZIJA)){$('stara').hidden=true;return}
  traka(uApk||naWebu?'Postoji nova verzija. Dodirni ovdje za osvježavanje.':'Otvorena je stara verzija aplikacije. Zatvori je i otvori najnoviju.');
}
$('stara').onclick=()=>{
  if(uApk){if(novaSpremna)return Native.osvjezi();toast('Preuzimam novu verziju...');return Native.traziNovu()}
  if(naWebu)location.reload();
};
async function provjeriWeb(){
  if(!naWebu||novaSpremna||Date.now()-webProvjera<600000)return;webProvjera=Date.now();
  try{const r=await fetch('verzija.txt?v='+Date.now(),{cache:'no-store'}),n=r.ok?parseInt(await r.text()):0;if(!n)return;if(!brojWeba)brojWeba=n;else if(n>brojWeba)novaVerzija()}catch(e){}
}
provjeriWeb();setInterval(provjeriWeb,60000);
if(naWebu&&!window.Native)$(/android/i.test(navigator.userAgent)?'p-apk':/iphone|ipad/i.test(navigator.userAgent)&&!navigator.standalone?'p-ios':'p-nista').hidden=false;
// Neočekivana greška u prikazu ne smije ostaviti prazan ekran bez objašnjenja.
window.addEventListener('unhandledrejection',e=>{console.error(e.reason);toast('Nešto nije u redu s prikazom. Osvježi aplikaciju, a ako se ponovi, javi administratoru.')});
async function start(){
  if(!S.sesija)return pokazi('prijava');
  try{
    const j=await rpc('ja');if(!j)throw new Error('Račun ne postoji u bazi. Javi se administratoru.');
    danas=j.danas;S.ja=j;if(S.zadnji)S.zadnji.ime=j.ime;zapamti();javiMobitelu();provjeriVerziju(j);prijaviUredaj();
  }catch(e){
    if(e instanceof Odjavljen||!S.ja){pokazi('prijava');return toast(e.message)}
    toast(e.message);
  }
  if(!S.ja.aktivan)return pokazi('ceka');
  dan=danas;mj=danas.slice(0,7);
  pokazi(jeAdmin()?'novosti':'dan');ucitajSlike();posalji();if(cekaCilj)otvoriCilj(cekaCilj);
}

/* ---------- radno vrijeme: početak, kraj i pauze u koracima od 15 minuta ---------- */
// vr = {od:'16:00',do:'02:00',p:[{od,do}|{min}]}. Isti račun radi i baza, pa se iznosi uvijek slažu.
const uKv=t=>/^\d\d:\d\d$/.test(t||'')?+t.slice(0,2)*4+ +t.slice(3)/15:NaN;
const trajanje=m=>[m>=60&&Math.floor(m/60)+' h',m%60&&m%60+' min'].filter(Boolean).join(' ');
function racunVr(v){
  const a=uKv(v.od);let b=uKv(v.do);
  if(isNaN(a)||isNaN(b))return{e:'Odaberi početak i kraj.'};
  if(a===b)return{e:'Početak i kraj ne mogu biti isti.'};
  if(b<a)b+=96;
  const zauzeto=new Set();let min=0,e='';
  for(const x of v.p){
    if(x.min!==undefined){min+=x.min;continue}
    let c=uKv(x.od),d=uKv(x.do);
    if(isNaN(c)||isNaN(d)){e='Odaberi početak i kraj pauze.';break}
    if(c===d){e='Početak i kraj pauze ne mogu biti isti.';break}
    if(c<a)c+=96;if(d<c)d+=96;
    if(d>b){e='Pauza mora biti unutar radnog vremena.';break}
    for(let i=c;i<d;i++){if(zauzeto.has(i))e='Pauze se preklapaju.';zauzeto.add(i)}
    if(e)break;
  }
  const slotovi=[];for(let i=a;i<b;i++)if(!zauzeto.has(i))slotovi.push(i);
  const pauza=min+zauzeto.size*15,sati=(b-a)/4-pauza/60;
  if(!e&&sati<=0)e='Pauze ne mogu trajati koliko i rad.';
  return{e,ukupno:(b-a)/4,pauza,sati,slotovi,sutra:b>96,a,b};
}
// Nijedna dva termina ne smiju se preklapati, ni unutar pauze. Vraća [od, do] u četvrtinama sata ili null.
function preklop(x,y){
  if(!x||!y)return null;const p=racunVr(x),q=racunVr(y);if(p.e||q.e)return null;
  const a=Math.max(p.a,q.a),b=Math.min(p.b,q.b);return a<b?[a,b]:null;
}
const kvT=q=>String(Math.floor(q%96/4)).padStart(2,'0')+':'+String(q%4*15).padStart(2,'0');
function preklopHtml(n1,x,n2,y,[a,b]){
  const p=racunVr(x),q=racunVr(y),od=Math.floor(Math.min(p.a,q.a)/4)*4,doo=Math.ceil(Math.max(p.b,q.b)/4)*4,h=(doo-od)/4,korak=[1,2,3,4,6,8,12].find(k=>h/k<=5)||12;
  const post=k=>((k-od)/(doo-od)*100).toFixed(2)+'%',sir=k=>(k/(doo-od)*100).toFixed(2)+'%';
  const red=(n,r,v,k)=>`<div class="tl-r"><span>${n}</span><div class="tl-t"><i class="${k}" style="left:${post(r.a)};width:${sir(r.b-r.a)}"></i><i class="tl-x" style="left:${post(a)};width:${sir(b-a)}"></i></div></div><p class="dim tl-v">${v.od} - ${v.do}</p>`;
  const redovi=[[n1,p,x],[n2,q,y]].sort((m,n)=>m[0].localeCompare(n[0],'hr')).map(([n,r,v],i)=>red(n,r,v,i?'tl-s':'tl-g')).join('');
  const osi=[];for(let k=0;k<=h;k+=korak)osi.push(`<span style="left:${post(od+k*4)}">${kvT(od+k*4)}</span>`);
  return`<div class="pre"><b>Vremena se preklapaju od ${kvT(a)} do ${kvT(b)} (${trajanje((b-a)*15)}).</b><div aria-hidden="true">${redovi}<div class="tl-o"><div>${osi.join('')}</div></div></div><p class="dim">Promijeni početak ili kraj, pa ponovno potvrdi.</p></div>`;
}
const vrOpis=v=>v?v.od+' - '+v.do+((r=>r.pauza?', pauza '+trajanje(r.pauza):'')(racunVr(v))):'';
const vrPauze=v=>v&&v.p.length?(v.p.length>1?'Pauze: ':'Pauza: ')+v.p.map(x=>x.min?trajanje(x.min):x.od+' - '+x.do).join(', '):'';
// Dan ima popis termina po vrsti: z.g_vr i z.s_vr. Stari upisi imaju samo sate, bez termina.
const popisT=v=>Array.isArray(v)?v:v?[v]:[];
const satiOpis=(z,k)=>br(z[k])+' h'+(popisT(z[k+'_vr']).length?' ('+popisT(z[k+'_vr']).map(vrOpis).join('; ')+')':'');
const vrKljuc=v=>popisT(v).map(t=>[t.gaza||'',t.od,t.do,...t.p.map(x=>x.min||x.od+'-'+x.do)].join()).join('|');
const terminiDana=z=>KAT.flatMap(([k,n])=>popisT(z[k+'_vr']).map((v,i)=>({k,n,i,v,r:racunVr(v)}))).sort((x,y)=>x.r.a-y.r.a);
// Novo stanje dana nakon što se termin i vrste k zamijeni (v), doda (i=-1) ili ukloni (v=null).
function sTerminom(z,k,i,v){
  const l=[...popisT(z[k+'_vr'])];if(i<0)l.push(v);else if(v)l[i]=v;else l.splice(i,1);
  l.sort((x,y)=>uKv(x.od)-uKv(y.od));
  return{[k]:l.reduce((a,t)=>a+racunVr(t).sati,0),[k+'_vr']:l.length?l:null};
}
// Vremenska crta cijelog dana; pauze od-do su praznine u traci.
function crtaHtml(z){
  const l=terminiDana(z);if(!l.length)return'';
  const od=Math.floor(l[0].r.a/4)*4,doo=Math.ceil(Math.max(...l.map(x=>x.r.b))/4)*4,h=(doo-od)/4,korak=[1,2,3,4,6,8,12].find(k=>h/k<=5)||12,p=q=>((q-od)/(doo-od)*100).toFixed(2)+'%',w=q=>(q/(doo-od)*100).toFixed(2)+'%';
  const trake=l.map(x=>{let o='',a=null;const s=new Set(x.r.slotovi);for(let q=x.r.a;q<=x.r.b;q++){if(s.has(q)&&a===null)a=q;if(!s.has(q)&&a!==null){o+=`<i class="tl-${x.k}" style="left:${p(a)};width:calc(${w(q-a)} - 1px)"></i>`;a=null}}return o}).join('');
  let osi='';for(let k=0;k<=h;k+=korak)osi+=`<span style="left:${p(od+k*4)}">${kvT(od+k*4)}</span>`;
  return`<div class="crta" role="img" aria-label="${l.map(x=>x.n+' od '+x.v.od+' do '+x.v.do).join(', ')}"><div class="tl-t">${trake}</div><div class="tl-o"><div>${osi}</div></div></div>`;
}
// Okviri sa zbrojem ujedno su gumbi za novi termin (skladište lijevo, gaža desno). Ispod su redovi termina. Gumbi nose oznaku radnje: vr_g_0 uredi, x_g_0 ukloni, x_g_s ukloni stare sate bez vremena.
function terminiHtml(z,uredivo){
  const bez=KAT.filter(([k])=>+z[k]&&!popisT(z[k+'_vr']).length);
  const gumb=(t,kl,sad,opis='')=>`<button type="${uredivo==='dlg'?'submit':'button'}" formnovalidate class="${kl}" value="${t}" data-t="${t}"${opis?` aria-label="${opis}"`:''}>${sad}</button>`;
  const red=(k,ime,opis,h,t)=>`<div class="ter"><i class="tl-${k}"></i>${uredivo&&!t.endsWith('_s')?gumb('vr_'+t,'ter-t',`<b>${ime}</b><small>${opis}</small>`):`<div class="ter-t"><b>${ime}</b><small>${opis}</small></div>`}<span class="ter-h">${br(h)} h</span>${uredivo?gumb('x_'+t,'ter-x','✕','Ukloni: '+ime+' '+opis):''}</div>`;
  const okviri=!uredivo?'':`<div class="zbrT">${[...KAT].reverse().map(([k,n])=>gumb('vr_'+k+'_-1','',`<span>${n}<i aria-hidden="true">+</i></span><b class="hs-${k}${+z[k]?'':' prazan'}"${uredivo==='dan'?` id="p-${k}"`:''}>${+z[k]?br(z[k])+' h':'--'}</b>`,`Dodaj termin: ${n}, ${+z[k]?'upisano '+br(z[k])+' h':'nije upisano'}`)).join('')}</div>`;
  return okviri+crtaHtml(z)+terminiDana(z).map(x=>red(x.k,x.n,(x.v.gaza?esc(nazivG(x.v.gaza))+'<br>':'')+x.v.od+' - '+x.v.do+(vrPauze(x.v)?'<br>'+vrPauze(x.v):''),x.r.sati,x.k+'_'+x.i)).join('')+bez.map(([k,n])=>red(k,n,'bez vremena',z[k],k+'_s')).join('');
}
// Izvrši radnju s popisa nad danom z. Vraća promjene ili undefined ako je korisnik odustao.
async function radnjaT(z,t,podnaslov,datum){
  const[a,k,x]=t.split('_'),n=KAT.find(([q])=>q===k)[1],i=+x;
  if(a==='x'){
    const u=x==='s'?null:popisT(z[k+'_vr'])[i];
    if(!await pitaj('Ukloniti termin?',`<p><b>${n}</b>${u?', '+u.od+' - '+u.do:', '+br(z[k])+' h'}</p>`,'Ukloni'))return;
  }
  if(a==='x')return x==='s'?{[k]:0,[k+'_vr']:null}:sTerminom(z,k,i,null);
  const novi=i<0,stari=novi&&+z[k]&&!popisT(z[k+'_vr']).length,l=terminiDana(z);
  if(novi&&popisT(z[k+'_vr']).length>=20){toast('Najviše 20 termina po vrsti.');return}
  if(stari&&!await pitaj('Zamijeniti stare sate?',`<p>${n} ima ${br(z[k])} h upisano bez vremena. Novi termin zamjenjuje te sate.</p>`,'Nastavi'))return;
  const kraj=l.length?Math.max(...l.map(q=>q.r.b)):0;
  const v=await urediVrijeme(n,podnaslov,k==='g'?datum||'':null,novi?null:popisT(z[k+'_vr'])[i],l.filter(q=>novi||q.k!==k||q.i!==i),novi&&kraj&&kraj<96?kvT(kraj):'');
  if(v===undefined)return;
  const p=sTerminom(z,k,i,v),nz={...z,...p};
  if(sati(nz)>24){toast('Dan ima najviše 24 sata.');return}
  return p;
}
/* ---------- kotačići za vrijeme ---------- */
// Ponuđene minute. Stari termin koji počinje u 15 ili 45 i dalje se prikaže i može urediti.
let MINUTE=['00','30'];
// Dva stupca koja se vrte ukrug i povezana su kao na satu: vrijeme je uvijek ono što piše, zaokruženo na najbližu ponuđenu minutu.
// Sati vuku minute (jedan sat je puni krug minuta), a minute vuku sate preko 00. promjena(tekst) se zove samo kad se vrijeme stvarno promijeni.
function kotacici(promjena){
  const V=40,dvo=n=>String(n).padStart(2,'0'),mod=(x,n)=>((x%n)+n)%n,tiho=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el=document.createElement('div');el.className='kot';
  let sad='',vodi=null,mjeri=0,slika=0; // vodi: stupac koji korisnik upravo vrti
  const nova=(sat,min)=>{const t=dvo(mod(sat,24))+':'+m.vr[min];if(t!==sad){sad=t;promjena(t)}};
  const stupac=(ime,naPomak)=>{
    const k=document.createElement('div');let puta=1,mjera=0,utipkano='',kad=0,cilj=null;
    const c={k,vr:[],n:1,sr:0,iz:0,dodir:false};
    k.className='kot-s';k.tabIndex=0;k.setAttribute('role','spinbutton');k.setAttribute('aria-label',ime);
    c.popuni=l=>{
      if(l.join()===c.vr.join())return;
      c.vr=l;c.n=l.length;puta=Math.ceil(168/c.n)|1;c.sr=Math.floor(puta/2)*c.n;
      k.setAttribute('aria-valuemin',+l[0]);k.setAttribute('aria-valuemax',+l[c.n-1]);
      k.innerHTML='<i></i>'+Array.from({length:c.n*puta},(_,j)=>`<span>${l[j%c.n]}</span>`).join('')+'<i></i>';
    };
    c.mjesto=()=>k.scrollTop/V;
    const red=()=>Math.max(0,Math.min(c.n*puta-1,Math.round(c.mjesto())));
    c.istakni=r=>{const b=k.querySelector('.je'),x=k.children[r+1];if(!x)return;if(b!==x){if(b)b.className='';x.className='je'}k.setAttribute('aria-valuenow',+c.vr[r%c.n]);k.setAttribute('aria-valuetext',c.vr[r%c.n])};
    c.stavi=j=>{cilj=null;c.iz=j;k.scrollTop=(c.sr+j)*V;c.istakni(c.sr+j)};
    // Novi zahvat: ako se vrti drugi stupac ili se vrijeme upravo smiruje, prvo se sve postavi na trenutačno vrijeme.
    const zahvat=()=>{if(slika||vodi&&vodi!==c)smiri()};
    const idi=r=>{cilj=Math.max(0,Math.min(c.n*puta-1,r));k.scrollTo({top:cilj*V,behavior:tiho?'auto':'smooth'})};
    k.onscroll=()=>{
      if(slika||vodi&&vodi!==c)return;
      if(!vodi){if(Math.abs(c.mjesto()-c.sr-c.iz)<.03)return;vodi=c;if(c===h)m.k.style.scrollSnapType='none'}
      naPomak(c.mjesto()-c.sr);cekaj();
    };
    k.addEventListener('touchstart',()=>{zahvat();c.dodir=true;cilj=null},{passive:true});for(const d of['touchend','touchcancel'])k.addEventListener(d,()=>{c.dodir=false;if(vodi)cekaj()},{passive:true});
    k.addEventListener('wheel',e=>{e.preventDefault();zahvat();mjera+=e.deltaMode?e.deltaY*40:e.deltaY;if(Math.abs(mjera)>=40){idi((cilj??red())+Math.sign(mjera));mjera=0}},{passive:false});
    k.onclick=e=>{if(e.target.tagName!=='SPAN')return;zahvat();idi([...k.children].indexOf(e.target)-1)};
    k.onkeydown=e=>{
      const p={ArrowDown:1,ArrowUp:-1}[e.key];
      if(p){e.preventDefault();zahvat();return idi((cilj??red())+p)}
      if(!/^\d$/.test(e.key))return;
      e.preventDefault();utipkano=Date.now()-kad<1200?(utipkano+e.key).slice(-2):e.key;kad=Date.now(); // utipkani broj, npr. 1 pa 7
      const j=c.vr.indexOf(utipkano.padStart(2,'0'));if(j<0)return;
      smiri();if(c===h)nova(j,m.iz);else nova(h.iz,j);smiri();
    };
    return c;
  };
  const h=stupac('Sat',x=>{ // x: položaj sati, npr. 13,5; minute se okreću za isti dio kruga
    const o=Math.floor(x),u=Math.round(x*m.n+m.iz),sat=Math.floor(u/m.n);
    m.k.scrollTop=(m.sr+m.iz+(x-o)*m.n)*V;m.istakni(Math.round(m.sr+m.iz+(x-o)*m.n));h.istakni(h.sr+sat);nova(sat,mod(u,m.n));
  });
  const m=stupac('Minute',x=>{ // sat se okreće dok minute prelaze sa zadnje na 00
    const o=Math.floor(x/m.n),r=Math.round(x),sat=h.iz+Math.floor(r/m.n);
    h.k.scrollTop=(h.sr+h.iz+o+Math.max(0,x-o*m.n-m.n+1))*V;h.istakni(h.sr+sat);m.istakni(m.sr+r);nova(sat,mod(r,m.n));
  });
  // Postavlja oba stupca točno na trenutačno vrijeme, u sredinu popisa, da se može vrtjeti bez kraja.
  const smiri=()=>{clearTimeout(mjeri);cancelAnimationFrame(slika);slika=0;vodi=null;h.stavi(+sad.slice(0,2));m.stavi(m.vr.indexOf(sad.slice(3)));m.k.style.scrollSnapType=''};
  const cekaj=()=>{clearTimeout(mjeri);mjeri=setTimeout(()=>{
    if(!el.isConnected)return;if(h.dodir||m.dodir)return cekaj();
    // Vrijeme se više ne mijenja, stupci samo mekano dođu na svoje mjesto.
    const cilj=c=>{const j=c===h?+sad.slice(0,2):m.vr.indexOf(sad.slice(3)),p=c.mjesto();return[c,p,p+mod(j-p+c.n/2,c.n)-c.n/2]},l=[cilj(h),cilj(m)];
    if(tiho||l.every(([,p,q])=>Math.abs(p-q)<.03))return smiri();
    const t0=performance.now();m.k.style.scrollSnapType='none';
    const korak=t=>{const d=Math.min(1,Math.max(0,(t-t0)/160)),e=1-(1-d)**3;for(const[c,p,q]of l)c.k.scrollTop=(p+(q-p)*e)*V;if(d<1)slika=requestAnimationFrame(korak);else smiri()};
    slika=requestAnimationFrame(korak);
  },110)};
  h.k.style.scrollSnapType='none';
  const dt=document.createElement('b');dt.textContent=':';el.append(h.k,dt,m.k);
  const sati24=Array.from({length:24},(_,i)=>dvo(i));
  return{el,pokazi(t){const x=t.slice(3);sad=t;h.popuni(sati24);m.popuni(MINUTE.includes(x)?MINUTE:['00','15','30','45']);smiri()}};
}
// Vraća termin, null (ukloni) ili undefined (odustani). ostali su svi drugi termini istog dana.
async function urediVrijeme(naziv,podnaslov,datumG,sad,ostali,odKad){
  const v=JSON.parse(JSON.stringify(sad||{od:odKad||'',do:'',p:[]}));
  const polje=(t,ime,a)=>`<button type="button" class="vp" ${a} aria-expanded="false"><small>${ime}</small><b>${t||'--:--'}</b></button>`;
  const c=pitaj(naziv,`<p class="dim">${esc(podnaslov)}</p><div class="dva" id="q-rad">${polje(v.od,'Početak','id="q-od"')}${polje(v.do,'Kraj','id="q-do"')}</div><p class="dim" id="q-sutra"></p>${datumG===null?'':gazaPolje(datumG,v.gaza)}<span class="lab">Pauze</span><div id="q-p"></div><div class="gumbi"><button type="button" id="q-p1">+ Dodaj pauzu</button></div><div class="zbr"><div class="gl tanko"><span>Od početka do kraja</span><span id="q-uk"></span></div><div class="gl tanko"><span>Pauze</span><span id="q-pa"></span></div><div class="gl veliko"><span>Radni sati</span><span id="q-ra" aria-live="polite"></span></div></div><p class="upoz" id="q-gr" role="alert"></p><div id="q-pre" role="alert"></div>${sad?'<button class="link" value="ukloni" formnovalidate>Ukloni ovaj termin</button>':''}`,'Potvrdi');
  const greska=()=>racunVr(v);
  const zbroj=pokazi=>{
    const r=greska(),ok=!r.e;$('q-uk').textContent=r.ukupno?br(r.ukupno)+' h':'';$('q-pa').textContent=ok?(r.pauza?trajanje(r.pauza):'nema'):'';$('q-ra').textContent=ok?br(r.sati)+' h':'';
    $('q-sutra').textContent=r.sutra?'Kraj je sljedeći dan. Svi sati vode se pod ovaj dan.':'';$('q-gr').textContent=pokazi?r.e||'':'';$('q-pre').innerHTML='';return ok;
  };
  const pauze=()=>{
    sakrij();$('q-p').innerHTML=v.p.map((x,i)=>`<div class="pz" data-i="${i}">${'min'in x?`<span class="stara-p">${trajanje(x.min)}</span>`:polje(x.od,'Pauza od','data-od')+polje(x.do,'Pauza do','data-do')}<button type="button" data-x aria-label="Ukloni pauzu">✕</button></div>`).join('')||'<p class="dim">Bez pauze</p>';
  };
  // Kotačići se otvaraju ispod polja koje je dodirnuto. Dok polje nije dodirnuto, u njemu su crtice i ništa se ne upisuje.
  let gumb=null,o=null,p='';
  const kot=kotacici(t=>{o[p]=t;gumb.lastElementChild.textContent=t;zbroj(!!v.od&&!!v.do&&v.p.every(x=>'min'in x||x.od&&x.do))});
  const sakrij=()=>{if(gumb)gumb.setAttribute('aria-expanded','false');gumb=null;kot.el.remove()};
  const otvori=(b,ob,pol,pocetno)=>{
    if(gumb===b)return sakrij();
    sakrij();gumb=b;o=ob;p=pol;b.setAttribute('aria-expanded','true');b.parentNode.after(kot.el);
    if(!o[p]){o[p]=pocetno;b.lastElementChild.textContent=pocetno;zbroj(!!v.od&&!!v.do&&v.p.every(x=>'min'in x||x.od&&x.do))}
    kot.pokazi(o[p]);kot.el.scrollIntoView({block:'nearest'});
  };
  pauze();zbroj(false);if(datumG!==null)gazaVezi(datumG,v);
  $('q-od').onclick=e=>otvori(e.currentTarget,v,'od',v.do?kvT(uKv(v.do)+92):'08:00');
  $('q-do').onclick=e=>otvori(e.currentTarget,v,'do',v.od?kvT(uKv(v.od)+4):'16:00');
  const pauzaOd=(r,x)=>{const q=racunVr({...v,p:[]});otvori(r.querySelector('[data-od]'),x,'od',q.e?'12:00':kvT(q.b-q.a<8?q.a+2:Math.round((q.a+q.b)/8)*4))};
  $('q-p').onclick=e=>{
    const r=e.target.closest('.pz');if(!r)return;const x=v.p[r.dataset.i];
    if(e.target.closest('[data-x]')){v.p.splice(r.dataset.i,1);pauze();zbroj(false)}
    else if(e.target.closest('[data-od]'))pauzaOd(r,x);
    else if(e.target.closest('[data-do]'))otvori(r.querySelector('[data-do]'),x,'do',x.od?kvT(uKv(x.od)+2):'12:30');
  };
  $('q-p1').onclick=()=>{
    if(racunVr({...v,p:[]}).e)return $('q-gr').textContent='Prvo odaberi početak i kraj rada.';
    if(v.p.length>9)return $('q-gr').textContent='Najviše 10 pauza po upisu.';
    const x={od:'',do:''};v.p.push(x);pauze();pauzaOd($('q-p').lastElementChild,x);
  };
  const prazno=()=>!v.od&&!v.do&&!v.p.length&&!v.gaza;
  $('dlg-f').querySelector('.da').onclick=e=>{
    if(prazno())return; // same crtice: ništa se ne upisuje
    if(!zbroj(true)){e.preventDefault();return $('q-gr').scrollIntoView({block:'nearest'})}
    const x=ostali.find(q=>preklop(v,q.v));if(!x)return;
    e.preventDefault();$('q-pre').innerHTML=preklopHtml(naziv,v,x.n,x.v,preklop(v,x.v));$('q-pre').scrollIntoView({block:'nearest'});
  };
  const f=await c;return f?(prazno()?(sad?null:undefined):v):$('dlg').returnValue==='ukloni'?null:undefined;
}

/* ---------- radnik: upis ---------- */
// Nacrt je upis koji još nije u bazi. salji=true znači da ga treba slati čim bude interneta.
const nacrti=()=>S.ja?(S.nacrti[S.ja.id]??={}):{};
const mjPod=k=>mojiMj[k.slice(0,7)]||{};
const uBazi=k=>(mjPod(k).unosi||[]).find(x=>x.datum===k);
const zahtjev=k=>(mjPod(k).zahtjevi||[]).filter(x=>x.datum===k).pop();
const kasni=k=>k<pomak(danas,-1);
let otkljucan=null; // zaključan dan za koji radnik upravo piše zahtjev; inače je samo za čitanje
// Stariji dan ili dan koji je već spremljen mijenja se samo uz odobrenje.
// Administrator neupisan dan upisuje izravno, bez obzira na rok, čim je poznato da u bazi još nema upisa.
const trazi=k=>!!uBazi(k)||kasni(k)&&!(jeAdmin()&&mojiMj[k.slice(0,7)]);
const forma=()=>!trazi(dan)||otkljucan===dan;
const isto=(a,b)=>!!a&&!!b&&['g','s','obroci'].every(k=>(+a[k]||0)===(+b[k]||0))&&['dt','dz'].every(k=>(a[k]||'')===(b[k]||''))&&['g_vr','s_vr'].every(k=>vrKljuc(a[k])===vrKljuc(b[k]))&&(a.napomena||'').trim()===(b.napomena||'').trim();
function zapis(k){
  const n=nacrti()[k];if(n)return n;
  const z=zahtjev(k),i=z&&z.status==='ceka'?z:uBazi(k)||{};
  return{g:+i.g||0,s:+i.s||0,g_vr:i.g_vr||null,s_vr:i.s_vr||null,dt:i.dt||'',dz:i.dz||'',obroci:+i.obroci||0,napomena:i.napomena||'',razlog:i.razlog||''};
}
async function ucitajMj(m){
  const id=S.ja.id;
  try{const j=await rpc('moji_sati',{p_od:m+'-01',p_do:zadnjiMj(m+'-01')});if(!S.ja||S.ja.id!==id)return;mojiMj[m]=j;S.sati=mojiMj;
    // Nacrt koji je već u bazi (npr. odgovor se izgubio) više nije potreban.
    for(const k of Object.keys(nacrti()))if(k.startsWith(m)&&!(nacrti()[k].razlog||'').trim()&&isto(nacrti()[k],uBazi(k)))delete nacrti()[k];
    zapamti()}
  catch(e){if(e instanceof Odjavljen)return greska(e);if(!mojiMj[m])toast(e.message);return}
  // Ne diraj polja dok radnik tipka.
  if(ekran==='dan'&&dan.startsWith(m)){if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)){stanjeDana();troskoviDana()}else crtajDan()}
  if(ekran==='mj'&&mj===m)crtajMj();
}
function mijenjaj(p){nacrti()[dan]={...zapis(dan),...p,salji:false};zapamti();stanjeDana()}
$('polja').innerHTML='<p class="dim" id="d-gaze" hidden></p><div id="termini"></div>';
$('termini').onclick=async e=>{
  const b=e.target.closest('[data-t]');if(!b)return;const d=dan,p=await radnjaT(zapis(d),b.dataset.t,DANI[izK(d).getDay()]+', '+dat(d),d);
  if(p&&d===dan){mijenjaj(p);polja()}
};
$('p-dt').innerHTML='<option value="">Bez dnevnice</option>'+Object.entries(TRAJ).map(([k,n])=>`<option value="${k}">${n}</option>`).join('');
$('p-dz').innerHTML=zemljeOpt();
$('p-ob').innerHTML=OBROCI.map((n,i)=>`<option value="${i}">${n}</option>`).join('');
$('p-dt').onchange=()=>{const dt=$('p-dt').value;mijenjaj({dt,dz:dt?zapis(dan).dz||'HR':'',...(dt?{}:{obroci:0})});polja()};
$('p-ob').onchange=()=>{mijenjaj({obroci:+$('p-ob').value});polja()};
$('p-dz').onchange=()=>{mijenjaj({dz:$('p-dz').value});polja()};
$('nap').oninput=()=>{mijenjaj({napomena:$('nap').value});crtajNap()};
const sklopi=()=>{for(const x of['nap-b','dn-b','d-troskovi'])$(x).open=false};
// Sklopljen red pokazuje početak napomene, a otvoreno polje raste u visinu s tekstom.
function crtajNap(){const n=$('nap');$('nap-k').textContent=n.value.trim().replace(/\s+/g,' ')||'dodaj';if($('nap-b').open){n.style.height='auto';n.style.height=n.scrollHeight+2+'px'}}
$('nap-b').ontoggle=crtajNap;
$('nap-b').querySelector('summary').onclick=()=>{if(!$('nap-b').open)setTimeout(()=>$('nap').focus(),50)};
$('razlog').oninput=()=>mijenjaj({razlog:$('razlog').value});
function polja(){
  const z=zapis(dan);
  $('termini').innerHTML=terminiHtml(z,'dan');
  $('p-dt').value=z.dt;$('zemlja').hidden=$('obroci').hidden=!z.dt;$('p-ob').value=z.obroci||0;if(z.dz)$('p-dz').value=z.dz;
  $('dn-k').textContent=z.dt?`${zemlja(z.dz)}, ${z.dt==='puna'?'više od 12 h':'8 do 12 h'}${z.obroci?', '+(z.obroci>1?'2 obroka':'1 obrok'):''}`:'nema';
}
function stanjeDana(){
  const n=nacrti()[dan],z=zahtjev(dan),u=uBazi(dan),k=trazi(dan),f=forma();let t;
  if(n&&n.salji)t='Čeka internet. Poslat će se samo dok je aplikacija otvorena.';
  else if(n)t=!k?'Nije spremljeno.':f?'Nije poslano. Navedi razlog i pošalji na odobrenje.':'Za ovaj dan imaš započet zahtjev koji nije poslan.';
  else if(z&&z.status==='ceka')t='Poslano, čeka odobrenje administratora: '+opis(z)+'.';
  else if(z&&z.status==='odbijen'&&k)t='Administrator je odbio zahtjev.';
  else if(u)t='Dan je spremljen i zaključan.';
  else t=mojiMj[dan.slice(0,7)]?'Za ovaj dan nisu upisani sati.':'Raniji upisi još nisu učitani.';
  if(n&&!mojiMj[dan.slice(0,7)])t+=' Raniji upisi nisu učitani, a novi upis zamjenjuje cijeli dan.';
  $('stanje').textContent=t;$('stanje').classList.toggle('upoz',!!n);
  $('spremi').disabled=!n||n.salji;
  $('otkljucaj').textContent=n?'Nastavi zahtjev':z&&z.status==='ceka'?'Promijeni zahtjev':u?'Zatraži izmjenu':'Zatraži naknadni upis';
  if(jeAdmin())$('otkljucaj').textContent='Uredi dan';
}
const ST={ceka:'čeka odobrenje',odobren:'odobreno',odbijen:'odbijeno'};
function troskoviDana(){
  const l=(mjPod(dan).troskovi||[]).filter(t=>t.datum===dan),f=jeAdmin()||!kasni(dan)||forma();
  $('resetiraj').hidden=!((uBazi(dan)||l.length)&&smijeReset(S.ja));$('d-troskovi').hidden=!f&&!l.length;$('dodaj-t').hidden=!f;
  const vr=l.filter(t=>t.status!=='odbijen'),ce=vr.some(t=>t.status==='ceka');$('tr-k').textContent=vr.length?eur(cent(vr))+(ce?', čeka odobrenje':''):l.length?'odbijeno':'dodaj trošak';
  $('t-lista').innerHTML=l.map(t=>`<div class="kart"><div class="gl"><span>${esc(t.opis)}</span><span>${eur(t.iznos)}</span></div><p class="dim${t.status==='odbijen'?' upoz':''}">${ST[t.status]}</p>${f&&t.status==='ceka'?`<button class="link" data-povuci="${t.id}">Povuci</button>`:''}</div>`).join('');
}
function crtajDan(){
  const d=izK(dan),j=pomak(danas,-1),bl=dan===danas?'Danas':dan===j?'Jučer':'';
  $('d-naziv').textContent=bl||DANI[d.getDay()];$('d-datum').textContent=(bl?DANI[d.getDay()]+', ':'')+dat(dan);
  $('d-poslije').disabled=dan>=danas;$('d-kal').toggleAttribute('data-on',!bl);$('d-kal').textContent=bl?'Kalendar':d.getDate()+'. '+(d.getMonth()+1)+'.';
  $('d-danas').toggleAttribute('data-on',dan===danas);$('d-jucer').toggleAttribute('data-on',dan===j);
  const f=forma(),z=zapis(dan),u=uBazi(dan);
  $('d-forma').hidden=$('spremi').hidden=$('d-kraj').hidden=!f;$('d-pregled').hidden=$('otkljucaj').hidden=f;
  polja();$('nap').value=z.napomena;crtajNap();$('razlog').value=z.razlog||'';
  $('kasni').hidden=!trazi(dan);$('kasni-opis').textContent=u?'Dan je već spremljen. Izmjena vrijedi tek kad je administrator odobri.':'Rok za ovaj dan je prošao. Sati se upisuju kad ih administrator odobri.';
  $('spremi').textContent=trazi(dan)?'Pošalji na odobrenje':'Spremi';
  $('d-pregled').innerHTML=u?`<div class="kart">${KAT.map(([k,n])=>`<p class="gl"><span>${n}</span><span>${br(u[k])} h</span></p>`).join('')}${terminiHtml(u)}${u.napomena?`<p class="dim">${esc(u.napomena)}</p>`:''}<p class="gl"><span>Dnevnica</span><span>${u.dt?esc(zemlja(u.dz)):'nema'}</span></p>${u.dt?`<p class="dim">Izbivanje: ${TRAJ[u.dt].toLowerCase()}, osigurani obroci: ${u.obroci||0}</p>`:''}</div>`:'';
  stanjeDana();troskoviDana();crtajDanGaze();
}
const naDan=k=>{const m=dan.slice(0,7);if(k!==dan){otkljucan=null;sklopi()}dan=k;crtajDan();if(k.slice(0,7)!==m||!mojiMj[k.slice(0,7)])ucitajMj(k.slice(0,7))};
$('d-prije').onclick=()=>naDan(pomak(dan,-1));
$('d-poslije').onclick=()=>{if(dan<danas)naDan(pomak(dan,1))};
$('d-danas').onclick=()=>naDan(danas);$('d-jucer').onclick=()=>naDan(pomak(danas,-1));
// Kalendar mjeseca: upisani dani su istaknuti. Vraća odabrani dan ili null.
async function kalendar(k){
  let m=k.slice(0,7),izbor=null,ucitano={};
  const c=pitaj('Odaberi dan','<div class="nav kal-n"><button type="button" id="q-kp" aria-label="Prethodni mjesec">‹</button><div><strong id="q-km" aria-live="polite"></strong></div><button type="button" id="q-ks" aria-label="Sljedeći mjesec">›</button></div><div class="kal" id="q-kal"></div><p class="kal-l"><span><i class="ima"></i>upisano</span><span><i class="ceka"></i>čeka odobrenje</span><span><i class="tr"></i>trošak</span></p><p class="dim" id="q-kg" role="status"></p>');
  const d=$('dlg'),f=$('dlg-f');f.querySelector('.da').remove();
  const crtaj=()=>{
    $('q-km').textContent=nazivMj(m);$('q-kp').disabled=m<='2020-01';$('q-ks').disabled=m>=danas.slice(0,7);
    const p=mojiMj[m],prvi=(izK(m+'-01').getDay()+6)%7,n=+zadnjiMj(m+'-01').slice(8);
    let h=['po','ut','sr','če','pe','su','ne'].map(x=>`<span aria-hidden="true">${x}</span>`).join('')+'<span></span>'.repeat(prvi);
    for(let i=1;i<=n;i++){
      const x=m+'-'+String(i).padStart(2,'0'),ima=!!uBazi(x),z=zahtjev(x),ceka=!!z&&z.status==='ceka',tr=!!p&&(p.troskovi||[]).some(t=>t.datum===x);
      h+=`<button type="button" data-k="${x}" class="${[ima&&'ima',ceka&&'ceka',tr&&'tr',x===danas&&'danas'].filter(Boolean).join(' ')}"${x===k?' aria-current="date"':''}${x>danas?' disabled':''} aria-label="${[dat(x),ima&&'upisano',ceka&&'čeka odobrenje',tr&&'trošak'].filter(Boolean).join(', ')}">${i}</button>`;
    }
    $('q-kal').innerHTML=h;
    $('q-kg').textContent=ucitano[m]===undefined&&!p?'Učitavam upise...':ucitano[m]===false?(p?'Nema veze. Prikazano je zadnje učitano stanje.':'Upisi za ovaj mjesec nisu učitani.'):'';
  };
  const ucitaj=async()=>{const x=m,prije=mojiMj[x];crtaj();await ucitajMj(x);ucitano[x]=mojiMj[x]!==prije;if(!S.sesija)return d.open&&$('q-kal')&&d.close('');if(d.open&&$('q-kal')&&m===x)crtaj()};
  const mj=n=>{const[g,q]=m.split('-').map(Number);m=kljuc(new Date(g,q-1+n,1)).slice(0,7);ucitaj()};
  $('q-kp').onclick=()=>mj(-1);$('q-ks').onclick=()=>mj(1);
  $('q-kal').onclick=e=>{const b=e.target.closest('[data-k]');if(b){izbor=b.dataset.k;d.close('')}};
  ucitaj();await c;return izbor;
}
$('d-kal').onclick=async()=>{const k=await kalendar(dan);if(k)naDan(k)};
$('otkljucaj').onclick=()=>{if(jeAdmin()){const k=dan;return radi($('otkljucaj'),async()=>{if(await urediDan(S.ja.id,k,mjPod(k).unosi||[]))await ucitajMj(k.slice(0,7))})}otkljucan=dan;crtajDan()};
$('resetiraj').onclick=()=>{const k=dan;radi($('resetiraj'),async()=>{if(await resetirajDan(S.ja,k))await ucitajMj(k.slice(0,7))})};
$('spremi').onclick=async()=>{
  const k=dan,n=nacrti()[k];if(!n)return;
  if(trazi(k)){if(!(n.razlog||'').trim()){toast('Navedi razlog.');return $('razlog').focus()}}
  else{
    if(!sati(n)&&!n.dt&&!n.napomena.trim())return toast('Upiši sate, dnevnicu ili napomenu.');
    if(!await pitaj('Je li dan gotov?',`<p>${esc(opis(n))}</p><p>${jeAdmin()?'Poslije ga mijenjaš preko „Uredi dan”.':'Poslije ga ne možeš mijenjati bez odobrenja administratora.'}</p>`,'Da, spremi'))return;
    if(nacrti()[k]!==n)return;
  }
  n.salji=true;zapamti();stanjeDana();posalji(true);
};
$('dodaj-t').onclick=()=>radi($('dodaj-t'),async()=>{
  const k=dan,id=noviId();let f={i:'',o:'',r:zapis(k).razlog||''};
  for(;;){ // kod greške se dijalog vraća s već upisanim podacima
    f=await pitaj('Ostalo: trošak, '+dat(k),`<label class="lab" for="q-i">Iznos u eurima</label><input class="txt" id="q-i" name="i" inputmode="decimal" autocomplete="off" value="${esc(f.i)}" required><label class="lab" for="q-o">Opis</label><textarea class="txt" id="q-o" name="o" rows="3" maxlength="300" placeholder="Npr. cestarina Zagreb - Split, platio sam" required>${esc(f.o)}</textarea>${kasni(k)&&!jeAdmin()?`<label class="lab" for="q-r">Razlog kašnjenja</label><textarea class="txt" id="q-r" name="r" rows="2" maxlength="300" required>${esc(f.r)}</textarea>`:''}<p class="dim">Trošak mora odobriti administrator.</p>`,'Pošalji');
    if(!f)return;const v=novac(f.i);
    if(!(v>0)){toast('Upiši iznos, npr. 12,50.');continue}
    try{if(kasni(k)&&jeAdmin())await rpc('admin_trosak',{p_id:id,p_radnik:S.ja.id,p_datum:k,p_iznos:v,p_opis:f.o,p_status:'ceka'});else await rpc('dodaj_trosak',{p_id:id,p_datum:k,p_iznos:v,p_opis:f.o,p_razlog:f.r||''});break}
    catch(e){if(e instanceof Odjavljen)throw e;toast(e.message)}
  }
  toast('Trošak je poslan na odobrenje.');await ucitajMj(k.slice(0,7));
});
$('t-lista').onclick=e=>{
  const b=e.target.closest('[data-povuci]');if(!b)return;const k=dan;
  radi(b,async()=>{if(!await pitaj('Povući trošak?','<p>Trošak se briše i administrator ga više neće vidjeti.</p>','Povuci'))return;try{await rpc('povuci_trosak',{p_id:b.dataset.povuci})}finally{if(S.sesija)await ucitajMj(k.slice(0,7))}});
};
let saljem=false;
async function posalji(javi){
  if(saljem||!S.ja||!S.sesija)return;saljem=true;
  const moji=nacrti(),mjeseci=new Set();
  try{
    for(const k of Object.keys(moji)){
      const n=moji[k];if(!n.salji)continue;
      const a={p_datum:k,p_g:n.g,p_s:n.s,p_g_vr:n.g_vr||null,p_s_vr:n.s_vr||null,p_dt:n.dt,p_dz:n.dz,p_napomena:n.napomena,p_obroci:n.obroci||0};
      try{
        const naOdobrenje=trazi(k);
        if(naOdobrenje){
          if(!(n.razlog||'').trim()){n.salji=false;toast((kasni(k)?'Rok za '+dat(k)+' je prošao prije slanja.':dat(k)+' je već spremljen.')+' Navedi razlog i pošalji na odobrenje.');continue}
          await rpc('zatrazi_unos',{...a,p_razlog:n.razlog});
        }else if(kasni(k)){ // samo administrator; svjež podatak iz baze čuva upis koji je u međuvremenu spremljen
          const u=(await rpc('moji_sati',{p_od:k,p_do:k})).unosi[0];
          if(u&&!isto(n,u))throw new Error(dat(k)+' je u međuvremenu već spremljen. Promijeni ga preko „Uredi dan”.');
          if(!u)await rpc('admin_uredi_dan',{...a,p_radnik:S.ja.id});
        }else{
          await rpc('spremi_unos',a);const l=(S.ja.upisano||[]).filter(x=>x!==k);
          if(sati(n)||n.dt||n.napomena.trim())l.push(k);S.ja.upisano=l;javiMobitelu();
        }
        if(moji[k]===n){delete moji[k];if(otkljucan===k)otkljucan=null}
        mjeseci.add(k.slice(0,7));if(javi)toast(naOdobrenje?'Poslano administratoru.':'Spremljeno.');
      }catch(e){
        if(e instanceof NemaMreze){if(javi)toast('Nema interneta. Upis je na mobitelu i poslat će se kasnije.');break}
        if(e instanceof Odjavljen){greska(e);break}
        n.salji=false;toast(e.message);mjeseci.add(k.slice(0,7));
      }
    }
  }finally{saljem=false;zapamti()}
  if(ekran==='dan')stanjeDana();
  for(const m of mjeseci)await ucitajMj(m);
}

/* ---------- radnik: zadnji dani ---------- */
let dani=null,daniBr=0;
$('b-dana').value=S.brDana||10;
$('b-dana').onchange=()=>{
  let v=Math.round(+$('b-dana').value)||10;
  if(v<10){v=10;toast('Najmanje 10 dana.')}if(v>366){v=366;toast('Najviše 366 dana.')}
  $('b-dana').value=S.brDana=v;zapamti();ucitajDane();
};
async function ucitajDane(){
  const n=+$('b-dana').value,b=++daniBr,od=pomak(danas,1-n);
  if(!dani)$('dani-lista').innerHTML='<p class="prazno">Učitavam...</p>';
  try{const j=await rpc('moji_sati',{p_od:od,p_do:danas});if(b!==daniBr)return;dani=j}
  catch(e){if(b===daniBr&&!dani)$('dani-lista').innerHTML='<p class="prazno">Dani nisu učitani.</p>';return greska(e)}
  let h='';
  for(let k=danas;k>=od;k=pomak(k,-1)){
    const u=dani.unosi.find(x=>x.datum===k),z=dani.zahtjevi.find(x=>x.datum===k&&x.status==='ceka'),t=dani.troskovi.filter(x=>x.datum===k);
    h+=`<button class="dan" data-d="${k}"><b>${DANI[izK(k).getDay()].slice(0,3)} ${izK(k).getDate()}. ${izK(k).getMonth()+1}.</b><span${u?'':' class="dim"'}>${u?opis(u):'nije upisano'}${z?`<small class="upoz">zahtjev čeka odobrenje</small>`:''}${t.map(x=>`<small>${esc(x.opis)}, ${eur(x.iznos)} (${ST[x.status]})</small>`).join('')}${u&&u.napomena?`<small>${esc(u.napomena)}</small>`:''}</span></button>`;
  }
  $('dani-lista').innerHTML=h;
}

/* ---------- radnik: mjesec ---------- */
const nazivMj=m=>MJ[+m.slice(5)-1]+' '+m.slice(0,4)+'.';
const zbroji=(l,t=[])=>{const u={g:0,s:0,puna:0,pola:0,t:0};for(const x of l){u.g+=+x.g;u.s+=+x.s;if(x.dt)u[x.dt]++}u.t=cent(t);return u};
const dnevnice=u=>[u.puna&&'pune: '+u.puna,u.pola&&'pola: '+u.pola].filter(Boolean).join(', ')||'0';
const opisU=u=>[u.g&&'gaža '+br(u.g)+' h',u.s&&'skladište '+br(u.s)+' h',(u.puna||u.pola)&&'dnevnice ('+dnevnice(u)+')'].filter(Boolean).join(', ')||'bez sati';
const zbrojHtml=u=>`<div><span>Gaža</span><b>${br(u.g)} h</b></div><div><span>Skladište</span><b>${br(u.s)} h</b></div><div class="cijeli"><span>Dnevnice</span><b>${dnevnice(u)}</b></div><div class="cijeli"><span>Ostalo (odobreni troškovi)</span><b>${eur(u.t)}</b></div><div class="all"><span>Ukupno sati</span><span>${br(sati(u))} h</span></div>`;
function crtajMj(){
  $('m-naziv').textContent=nazivMj(mj);$('m-poslije').disabled=mj>=danas.slice(0,7);
  const p=mojiMj[mj],e=$('mj-sadrzaj');if(!p){e.innerHTML='<p class="prazno">Učitavam...</p>';return}
  const cek=p.zahtjevi.filter(z=>z.status==='ceka'),tr=p.troskovi||[];
  const red=(k,t,x)=>`<button class="dan" data-d="${k}"><b>${datDan(k).split('.')[0]}.</b><span>${t}<small>${esc(x)}</small></span></button>`;
  e.innerHTML=`<div class="sum">${zbrojHtml(zbroji(p.unosi,tr.filter(t=>t.status==='odobren')))}</div>`+(cek.length?`<h2>Čeka odobrenje</h2>${cek.map(z=>red(z.datum,opis(z),'Razlog: '+z.razlog)).join('')}`:'')
    +(tr.length?'<h2>Ostalo</h2>'+[...tr].reverse().map(t=>red(t.datum,eur(t.iznos)+', '+ST[t.status],t.opis)).join(''):'')
    +(p.unosi.length?'<h2>Upisani dani</h2>'+[...p.unosi].reverse().map(z=>red(z.datum,opis(z),[gazeDana(z),z.napomena].filter(Boolean).join(', '))).join(''):'<p class="prazno">U ovom mjesecu nema upisanih dana.</p>');
}
$('mj-sadrzaj').onclick=$('dani-lista').onclick=e=>{const b=e.target.closest('[data-d]');if(b){dan=b.dataset.d;otkljucan=null;pokazi('dan')}};
$('moj-mj').onclick=()=>{mj=dan.slice(0,7);pokazi('mj')};
$('moji-dani').onclick=()=>pokazi('dani');
for(const b of document.querySelectorAll('[data-natrag]'))b.onclick=()=>pokazi('dan');
const pomakMj=n=>{const d=izK(mj+'-01');d.setMonth(d.getMonth()+n);mj=kljuc(d).slice(0,7);crtajMj();ucitajMj(mj)};
$('m-prije').onclick=()=>pomakMj(-1);$('m-poslije').onclick=()=>pomakMj(1);

/* ---------- slike i avatari ---------- */
let slike={};
const inicijali=i=>String(i||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const avSadrzaj=(id,ime)=>slike[id]?`<img src="${esc(slike[id])}" alt="">`:esc(inicijali(ime));
const av=(id,ime)=>`<span class="av" data-av="${id}" data-ime="${esc(ime)}" aria-hidden="true">${avSadrzaj(id,ime)}</span>`;
// Ime s avatarom; administratoru dodir otvara profil.
const stanjeOsobe=p=>p.obrisan?'obrisan':!p.aktivan?'neaktivan':p.uloga==='admin'?'administrator':'radnik';
// Dodatak uz ime na popisima; podatak o brisanju dolazi s novostima.
const dodatak=p=>p.aktivan?'':(nov?nov.ljudi:[]).some(x=>x.id===p.id&&x.obrisan)?' (obrisan)':' (neaktivan)';
const osobaHtml=(id,ime)=>`<button class="osoba" data-profil="${id}">${av(id,ime)}<span>${esc(ime)}</span></button>`;
async function ucitajSlike(){
  try{slike=await rpc('slike')}catch(e){return}
  for(const e of document.querySelectorAll('[data-av]'))e.innerHTML=avSadrzaj(e.dataset.av,e.dataset.ime);
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-profil]');if(b)otvoriProfil(b.dataset.profil)});
/* ---------- profil ---------- */
let profilId=null,prosli=null,prof=null;
function otvoriProfil(id){if(ekran==='razgovor'&&prosliRazg==='profil')return natrag();if(ekran!=='profil')prosli=ekran;profilId=id;pokazi('profil')}
const dijelovi=x=>[+x.g&&['gaža '+satiOpis(x,'g'),x.iznos_g],+x.s&&['skladište '+satiOpis(x,'s'),x.iznos_s],x.dt&&[dnevnicaOpis(x),x.iznos_d]].filter(Boolean);
const danHtml=x=>`<div class="dan-r"><div class="gl"><span>${datDan(x.datum)}</span><span>${eur(x.iznos)}</span></div>${dijelovi(x).map(([t,i])=>`<div class="gl tanko"><span>${esc(t)}</span><span>${eur(i)}</span></div>`).join('')}${gazeHtml(x)}${x.bez_cijene?'<p class="upoz">Za dio upisa nema cijene.</p>':''}${x.napomena?`<p class="dim">${esc(x.napomena)}</p>`:''}</div>`;
const trosakHtml=x=>`<div class="dan-r"><div class="gl"><span>${datDan(x.datum)}</span><span>${eur(x.iznos)}</span></div><p class="dim">Ostalo: ${esc(x.opis)}</p></div>`;
const redIzn=(n,i)=>`<div class="gl tanko"><span>${n}</span><span>${eur(i)}</span></div>`;
async function ucitajProfil(){
  const id=profilId,e=$('pr-sadrzaj');e.innerHTML='<p class="prazno">Učitavam...</p>';let p;
  try{p=await rpc('profil',{p_id:id})}catch(x){if(id===profilId)e.innerHTML='<p class="prazno">Profil nije učitan.</p>';return greska(x)}
  if(id!==profilId||ekran!=='profil')return;
  const o=p.osoba,ja=o.id===S.ja.id,m=danas.slice(0,7),d=p.obracun.dani,t=p.obracun.troskovi,um=l=>l.filter(x=>x.datum.startsWith(m));
  const rad=cent(d),tr=cent(t),ispl=cent(p.isplate),dug=(Math.round(rad*100)+Math.round(tr*100)-Math.round(ispl*100))/100;
  setTimeout(crtajObav);
  const blok=(n,a,b)=>`<h2>${n}</h2><div class="sum">${zbrojHtml(zbroji(a,b))}<div class="all"><span>Zarađeno</span><span>${eur(cent([...a,...b]))}</span></div></div>`;
  e.innerHTML=`<div class="pr-glava">${av(o.id,o.ime)}<div><h2>${esc(o.ime)}</h2><p class="dim">${o.email?esc(o.email)+'<br>':''}${stanjeOsobe(o)}</p></div></div>
    <div class="gumbi">${jeAdmin()?`<button data-ime-uredi>Uredi ime</button>${o.obrisan?'':`<button data-slika>${slike[o.id]?'Promijeni sliku':'Dodaj sliku'}</button>`}${slike[o.id]?'<button data-bez-slike>Ukloni sliku</button>':''}<button data-dan-uredi="">Uredi dan</button><button data-tr-uredi="">Dodaj trošak</button>${ja||!o.aktivan?'':'<button data-pisi>Pošalji poruku</button>'}${ja||o.obrisan?'':'<button class="opasno" data-obrisi>Obriši korisnika</button>'}`:''}${ja?'<button data-lozinka>Promijeni lozinku</button><button data-odjava>Odjavi se</button>':''}</div>${ja?'<h2>Obavijesti</h2><div class="kart" id="pr-obav"></div>':''}
    <h2>Stanje</h2><div class="kart">${redIzn('Sati i dnevnice',rad)}${redIzn('Odobreni troškovi',tr)}${redIzn('Isplaćeno',ispl)}<div class="gl veliko"><span>${dug<0?'Preplaćeno':'Za isplatu'}</span><span>${eur(Math.abs(dug))}</span></div>${d.some(x=>x.bez_cijene)?'<p class="upoz">Za dio upisa nema cijene, pa stanje nije potpuno.</p>':''}</div>`
    +(p.zahtjevi.length||p.troskovi.length?`<h2>Čeka odobrenje</h2><div class="kart">${p.zahtjevi.map(z=>`<p>${datDan(z.datum)}: ${opis(z)}<br><span class="dim">Razlog: ${esc(z.razlog)}</span></p>`).join('')}${p.troskovi.map(trosakHtml).join('')}</div>`:'')
    +blok('Ovaj mjesec',um(d),um(t))+blok('Ukupno',d,t)
    +`<h2>Zadnji upisi</h2>${d.length?`<div class="kart">${d.slice(-10).reverse().map(x=>danHtml(x)+(jeAdmin()?`<div class="dva-l"><button class="link" data-dan-uredi="${x.datum}">Uredi</button>${smijeReset(o)?`<button class="link upoz" data-reset="${x.datum}">Resetiraj</button>`:''}</div>`:'')).join('')}</div>`:'<p class="prazno">Još nema upisa.</p>'}`
    +(p.svi_troskovi&&p.svi_troskovi.length?`<h2>Troškovi</h2><div class="kart">${p.svi_troskovi.map(t=>`<div class="gl tanko"><span>${dat(t.datum)}<br><span class="dim">${esc(t.opis)}, ${ST[t.status]}</span></span><span>${eur(t.iznos)}</span></div><div class="dva-l"><button class="link" data-tr-uredi="${t.id}">Uredi</button>${smijeReset(o)&&!d.some(x=>x.datum===t.datum)?`<button class="link upoz" data-reset="${t.datum}">Resetiraj dan</button>`:''}</div>`).join('')}</div>`:'')
    +(p.isplate.length?`<h2>Isplate</h2><div class="kart">${p.isplate.map(i=>`<div class="gl tanko"><span>${dat(i.datum)}${i.napomena?`<br><span class="dim">${esc(i.napomena)}</span>`:''}</span><span>${eur(i.iznos)}</span></div>`).join('')}</div>`:'')
    +(p.cijene?`<h2>Cijene</h2><div class="kart">${p.cijene.length?p.cijene.map(c=>`<div class="gl tanko"><span>${c.kategorija==='g'?'Gaža':c.kategorija==='s'?'Skladište':'Dnevnica, '+esc(zemlja(c.zemlja))}<br><span class="dim">${c.radnik?'posebna':'opća'}, od ${dat(c.od)}</span></span><span>${eur(c.iznos)}</span></div>`).join(''):'<p class="dim">Nema upisanih cijena.</p>'}</div>`:'')
    +(p.izmjene&&p.izmjene.length?`<h2>Izmjene administratora</h2><div class="kart">${p.izmjene.map(i=>`<p>${esc(i.opis)}<br><span class="dim">${esc(i.ime||'')}, ${vrijeme(i.vrijeme)}</span></p>`).join('')}</div>`:'');
  prof=p;
}
$('pr-natrag').onclick=()=>natrag();
$('pr-sadrzaj').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;const id=profilId;
  if('slika'in b.dataset)$('pr-datoteka').click();
  if('odjava'in b.dataset)odjava();
  if('lozinka'in b.dataset)radi(b,()=>promijeniLozinku(prof.osoba.email));
  const s=b.dataset;
  if('pisi'in s)otvoriRazgovor(id);
  if('obrisi'in s)radi(b,async()=>{if(await obrisiOsobu(id,prof.osoba.ime)&&ekran==='profil')pokazi('ekipa')});
  if('danUredi'in s)radi(b,async()=>{if(await urediDan(id,s.danUredi||danas,prof.obracun.dani))await ucitajProfil()});
  if('reset'in s)radi(b,async()=>{if(await resetirajDan(prof.osoba,s.reset))await ucitajProfil()});
  if('trUredi'in s)radi(b,async()=>{if(await urediTrosak(id,prof.svi_troskovi.find(t=>t.id===s.trUredi)))await ucitajProfil()});
  if('imeUredi'in s)radi(b,async()=>{
    const f=await pitaj('Uredi ime',`<label class="lab" for="q-im">Ime i prezime</label><input class="txt" id="q-im" name="i" maxlength="60" value="${esc(prof.osoba.ime)}" required>`);if(!f)return;
    await rpc('admin_uredi_ime',{p_id:id,p_ime:f.i});if(id===S.ja.id){S.ja.ime=f.i.trim();zapamti();pokazi('profil')}else await ucitajProfil();
  });
  if('bezSlike'in b.dataset)radi(b,async()=>{if(!await pitaj('Ukloniti sliku?','','Ukloni'))return;await rpc('postavi_sliku',{p_id:id,p_podaci:null});await ucitajSlike();await ucitajProfil()});
};
$('pr-datoteka').onchange=()=>{
  const f=$('pr-datoteka').files[0],id=profilId;$('pr-datoteka').value='';if(!f)return;
  radi(null,async()=>{const sl=await izreziSliku(f);if(!sl)return;toast('Šaljem sliku...');await rpc('postavi_sliku',{p_id:id,p_podaci:sl});await ucitajSlike();toast('Slika je spremljena.');if(ekran==='profil'&&profilId===id)await ucitajProfil()});
};

/* ---------- administrator uređuje dan i trošak ---------- */
// Dijalog se kod greške vraća s već upisanim podacima. Vraća true ako je nešto spremljeno.
async function urediDan(id,k,dani){
  const iz=k=>{const u=dani.find(x=>x.datum===k)||{};return{d:k,g:+u.g||0,s:+u.s||0,g_vr:u.g_vr||null,s_vr:u.s_vr||null,dt:u.dt||'',dz:u.dz||'HR',ob:String(u.obroci||0),n:u.napomena||''}};
  let v=iz(k);
  for(;;){
    // Gumbi za vrijeme zatvore ovaj prozor, otvore odabir vremena i vrate se ovamo s istim podacima.
    const c=pitaj('Uredi dan',`<label class="lab" for="q-d">Datum</label><input class="txt" id="q-d" name="d" type="date" max="${danas}" required><div id="q-ter"></div><label class="lab" for="q-n">Napomena</label><textarea class="txt" id="q-n" name="n" rows="2" maxlength="300"></textarea><label class="lab" for="q-dt">Dnevnica</label><select class="txt" id="q-dt" name="dt">${$('p-dt').innerHTML}</select><div id="q-dn"><label class="lab" for="q-dz">Zemlja</label><select class="txt" id="q-dz" name="dz">${zemljeOpt()}</select><label class="lab" for="q-ob">Osigurani obroci</label><select class="txt" id="q-ob" name="ob">${$('p-ob').innerHTML}</select></div><p class="dim">Ako sve ostaviš prazno, upis za taj dan se briše.</p>`);
    const stavi=()=>{for(const x of['d','dt','dz','ob','n'])$('q-'+x).value=v[x];$('q-dn').hidden=!v.dt;$('q-ter').innerHTML=terminiHtml(v,'dlg')};
    stavi();$('q-dt').onchange=()=>$('q-dn').hidden=!$('q-dt').value;
    $('q-d').onchange=()=>{const k=$('q-d').value;if(k>='2020-01-01'){v=iz(k);stavi()}};
    const f=await c,ak=$('dlg').returnValue;if(!f&&!/^(vr|x)_/.test(ak))return false;
    for(const x of['d','dt','dz','ob','n'])v[x]=f?f[x]:$('q-'+x).value;
    if(!f){
      Object.assign(v,await radnjaT(v,ak,v.d?DANI[izK(v.d).getDay()]+', '+dat(v.d):'',v.d)||{});
      continue;
    }
    try{await rpc('admin_uredi_dan',{p_radnik:id,p_datum:v.d,p_g:v.g,p_s:v.s,p_g_vr:v.g_vr,p_s_vr:v.s_vr,p_dt:v.dt,p_dz:v.dt?v.dz:'',p_obroci:v.dt?+v.ob:0,p_napomena:v.n});toast('Dan je spremljen.');return true}
    catch(e){if(e instanceof Odjavljen)throw e;toast(e.message)}
  }
}
// Reset briše upis dana. Baza provjerava isto pravilo: drugom administratoru dan se ne može resetirati.
const smijeReset=o=>jeAdmin()&&S.ja.verzija>=12&&!!o&&(o.id===S.ja.id||!!S.ja.glavni||o.uloga!=='admin'||!!o.obrisan);
async function resetirajDan(o,k){
  // Svježi podaci, da se u potvrdi vidi baš sve što se briše (i troškovi koji čekaju ili su odbijeni).
  const p=await rpc('profil',{p_id:o.id}),ja=o.id===S.ja.id,u=p.obracun.dani.find(x=>x.datum===k),t=p.svi_troskovi.filter(x=>x.datum===k);
  if(!u&&!t.length){toast('Za taj dan nema upisa.');return true}
  if(!await pitaj('Resetirati dan?',`<p><b>${esc(o.ime)}</b>, ${datDan(k)}</p><p>Briše se sve za taj dan:</p>${u?`<p>${esc(opis(u))}${u.napomena?'<br>Opis: '+esc(u.napomena):''}</p>`:''}${t.map(x=>`<p>Trošak: ${esc(x.opis)}, ${eur(x.iznos)} (${ST[x.status]})</p>`).join('')}${p.zahtjevi.some(z=>z.datum===k)?'<p>Zahtjev koji čeka odobrenje se odbija.</p>':''}<p class="upoz">Ovo se ne može poništiti.</p><p>${ja?'Dan zatim možeš upisati ponovno.':o.uloga==='admin'?'Ta osoba zatim može ponovno upisati taj dan.':kasni(k)?'Radnik taj dan može ponovno upisati samo uz odobrenje, jer je rok prošao.':'Radnik zatim može ponovno upisati taj dan.'}</p>`,'Resetiraj sve'))return false;
  await rpc('admin_resetiraj_dan',{p_radnik:o.id,p_datum:k});
  if(ja){delete nacrti()[k];if(S.ja.upisano)S.ja.upisano=S.ja.upisano.filter(x=>x!==k);zapamti();javiMobitelu()}
  toast('Dan je resetiran.');return true;
}
async function urediTrosak(id,t){
  const tid=t?t.id:noviId();let v=t?{d:t.datum,i:br(t.iznos),o:t.opis,st:t.status}:{d:danas,i:'',o:'',st:'odobren'};
  for(;;){
    const f=await pitaj(t?'Uredi trošak':'Novi trošak',`<label class="lab" for="q-d">Datum</label><input class="txt" id="q-d" name="d" type="date" max="${danas}" value="${esc(v.d)}" required><label class="lab" for="q-i">Iznos u eurima</label><input class="txt" id="q-i" name="i" inputmode="decimal" autocomplete="off" value="${esc(v.i)}" required><label class="lab" for="q-o">Opis</label><textarea class="txt" id="q-o" name="o" rows="2" maxlength="300" required>${esc(v.o)}</textarea><label class="lab" for="q-st">Status</label><select class="txt" id="q-st" name="st">${Object.entries(ST).map(([k,n])=>`<option value="${k}"${k===v.st?' selected':''}>${n}</option>`).join('')}</select>`);
    if(!f)return false;v=f;const i=novac(f.i);if(!(i>0)){toast('Upiši iznos, npr. 12,50.');continue}
    try{await rpc('admin_trosak',{p_id:tid,p_radnik:id,p_datum:f.d,p_iznos:i,p_opis:f.o,p_status:f.st});toast('Trošak je spremljen.');return true}
    catch(e){if(e instanceof Odjavljen)throw e;toast(e.message)}
  }
}

/* ---------- poruke ---------- */
// Administrator: popis razgovora i skupne poruke. Radnik ide ravno u svoj razgovor.
async function ucitajPoruke(tiho){
  let l,sve;
  try{[l,sve]=await Promise.all([rpc('admin_razgovori'),rpc('admin_poruke')])}catch(e){if(!tiho||e instanceof Odjavljen)greska(e);return}
  if(ekran!=='poruke'||!S.ja)return;
  const skupne=sve.filter(m=>(m.primatelji||[]).length>1);
  $('po-sadrzaj').innerHTML='<h2>Razgovori</h2>'+(l.length?l.map(r=>`<button class="kart razg${r.neprocitano?' nova':''}" data-razgovor="${r.id}">${av(r.id,r.ime)}<span><b>${esc(r.ime)}${r.id===S.ja.id?' (ja)':''}${dodatak(r)}</b><small>${r.tekst?(r.od_osobe?'':'Poslano: ')+esc(r.tekst):'Nema poruka'}</small></span><span class="kraj">${r.vrijeme?`<small>${vrijeme(r.vrijeme)}</small>`:''}${r.neprocitano?`<span class="znak">${r.neprocitano}</span>`:''}</span></button>`).join(''):'<p class="prazno">Još nema drugih korisnika.</p>')
    +(skupne.length?'<h2>Poslano više osoba</h2>'+skupne.map(m=>{const da=m.primatelji.filter(x=>x.procitano),ne=m.primatelji.filter(x=>!x.procitano),im=a=>a.map(x=>esc(x.ime)).join(', ');return`<div class="kart"><p class="tekst">${esc(m.tekst)}</p><p class="dim">${esc(m.od||'')}, ${vrijeme(m.vrijeme)}</p>${da.length?`<p class="dim">Pročitali: ${im(da)}</p>`:''}${ne.length?`<p class="dim">Nisu pročitali: ${im(ne)}</p>`:''}</div>`}).join(''):'');
}
$('po-sadrzaj').onclick=e=>{const b=e.target.closest('[data-razgovor]');if(b)otvoriRazgovor(b.dataset.razgovor)};
$('po-nova').onclick=()=>radi($('po-nova'),async()=>{
  const id=noviId();let t='',odab=[];
  if(!nov)await ucitajNovosti(true);
  for(;;){
    const c=pitaj('Nova poruka',`<fieldset class="izbor"><legend class="lab">Primatelji</legend><label><input type="checkbox" id="q-svi">Svi</label>${(nov?nov.ljudi:[]).filter(p=>p.aktivan&&p.id!==S.ja.id).map(p=>`<label><input type="checkbox" name="p" value="${p.id}"${odab.includes(p.id)?' checked':''}>${esc(p.ime)}</label>`).join('')}</fieldset><label class="lab" for="q-t">Poruka</label><textarea class="txt" id="q-t" name="t" rows="4" maxlength="1000" required>${esc(t)}</textarea><p class="dim">Svatko odgovara u svom razgovoru. Odgovore vide samo administratori.</p>`,'Pošalji');
    const kucice=()=>[...document.querySelectorAll('#dlg [name=p]')],svi=()=>{const k=kucice();$('q-svi').checked=k.length>0&&k.every(x=>x.checked)};
    svi();$('q-svi').onchange=()=>kucice().forEach(x=>x.checked=$('q-svi').checked);kucice().forEach(x=>x.onchange=svi);
    const f=await c;if(!f)return;t=f.t;odab=f.fd.getAll('p');
    if(!odab.length){toast('Odaberi barem jednu osobu.');continue}
    try{await rpc('admin_posalji_poruku',{p_id:id,p_primatelji:odab,p_tekst:t});break}catch(e){if(e instanceof Odjavljen)throw e;toast(e.message)}
  }
  toast('Poruka je poslana.');await ucitajPoruke();
});

let razgId=null,razgBr=0,razgZadnja=null,nacrtPoruke={};
function otvoriRazgovor(id){if(ekran!=='razgovor')prosliRazg=ekran==='profil'?'profil':null;razgId=id;pokazi('razgovor')}
let prosliRazg=null;
function crtajRazgovor(){
  const moj=razgId===S.ja.id;
  $('rz-natrag').hidden=!jeAdmin();$('rz-naslov').textContent=moj?'Poruke administratoru':'';$('rz-lista').innerHTML='<p class="prazno">Učitavam...</p>';
  $('rz-t').value=(nacrtPoruke[razgId]||{}).t||'';$('rz-t').placeholder=moj?'Napiši poruku administratoru':'Napiši poruku';razgZadnja=null;ucitajRazgovor();
}
async function ucitajRazgovor(tiho){
  const id=razgId,b=++razgBr;let r;
  try{r=await rpc('razgovor',{p_radnik:id})}catch(e){if(!tiho&&b===razgBr)$('rz-lista').innerHTML='<p class="prazno">Poruke nisu učitane.</p>';if(!tiho||e instanceof Odjavljen)greska(e);return}
  if(b!==razgBr||id!==razgId||ekran!=='razgovor'||!S.ja)return;
  const moj=id===S.ja.id,l=r.poruke,zadnja=l.length?l[l.length-1].id:'';
  if(!moj)$('rz-naslov').innerHTML=osobaHtml(r.osoba.id,r.osoba.ime);
  $('rz-pisi').hidden=!r.osoba.aktivan;
  $('rz-lista').innerHTML=l.length?l.map(m=>{const ja=moj?m.od_osobe:!m.od_osobe;return`<div class="obl${ja?' ja':''}${m.nova?' nova':''}"><p class="tekst">${esc(m.tekst)}</p><p class="dim">${ja&&moj?'':esc(m.od||'administrator')+', '}${vrijeme(m.vrijeme)}${m.nova?', novo':ja?(m.procitano?', pročitano':', poslano'):''}</p></div>`}).join(''):'<p class="prazno">Još nema poruka.</p>';
  if(zadnja!==razgZadnja){razgZadnja=zadnja;scrollTo(0,document.body.scrollHeight)}
  const nove=l.filter(m=>m.nova).map(m=>m.id);
  if(nove.length)try{await rpc('procitaj_poruke',{p_ids:nove});if(S.ja){S.ja.neprocitano=Math.max(0,(S.ja.neprocitano||0)-nove.length);zapamti();tabovi()}}catch(e){}
}
// Nacrt pamti i oznaku poruke, pa ponovno slanje nakon prekida ne šalje dvaput.
$('rz-t').oninput=()=>{const n=nacrtPoruke[razgId]||{id:noviId()};n.t=$('rz-t').value;nacrtPoruke[razgId]=n};
$('rz-pisi').onsubmit=e=>{
  e.preventDefault();const id=razgId,n=nacrtPoruke[id];if(!n||!n.t.trim())return toast('Upiši poruku.');
  const poslano=n.t;
  radi($('rz-salji'),async()=>{
    await rpc('posalji_u_razgovor',{p_id:n.id,p_radnik:id,p_tekst:poslano});
    $('toast').hidden=true;
    if(n.t===poslano)delete nacrtPoruke[id];else n.id=noviId();
    if(razgId===id&&ekran==='razgovor'){$('rz-t').value=(nacrtPoruke[id]||{}).t||'';await ucitajRazgovor(true)}
  });
};
$('rz-natrag').onclick=()=>natrag();
// Otvoren razgovor osvježava se češće od ostatka aplikacije.
setInterval(()=>{if(ekran==='razgovor'&&!document.hidden&&S.ja&&S.sesija)ucitajRazgovor(true)},10000);

/* ---------- admin: novosti ---------- */
let nov=null,novBr=0;const otvNov=new Map();
const vrijeme=t=>{const d=new Date(t);return d.getDate()+'. '+(d.getMonth()+1)+'. u '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
function novRaspon(){
  const v=$('f-raz').value,k=$('f-dan').value||danas;if(!v)return[null,null];
  if(v==='dan')return[k,k];if(v==='mjesec')return[prviMj(k),zadnjiMj(k)];
  const p=pomak(k,-((izK(k).getDay()+6)%7));return[p,pomak(p,6)];
}
async function ucitajNovosti(tiho){
  const b=++novBr,[od,doo]=novRaspon();let r;
  try{r=await rpc('admin_novosti',{p_od:od,p_do:doo,p_radnik:$('f-kor').value||null,p_kat:$('f-kat').value||null})}
  catch(e){if(!tiho||e instanceof Odjavljen)greska(e);return}
  if(b!==novBr||!jeAdmin())return;nov=r;
  naCekanju=nov.zahtjevi.length+nov.novi.length+nov.troskovi.length;tabovi();
  const kor=$('f-kor').value;
  if(document.activeElement!==$('f-kor')){$('f-kor').innerHTML='<option value="">Svi</option>'+nov.ljudi.map(p=>`<option value="${p.id}">${esc(p.ime)}</option>`).join('');$('f-kor').value=kor}
  if(ekran!=='novosti')return;
  $('f-dan-b').hidden=!od;$('f-opis').textContent=!od?'':od===doo?datDan(od):dat(od)+' - '+dat(doo);
  $('n-poruke').innerHTML='Poruke'+(S.ja.neprocitano?`<span class="znak">${S.ja.neprocitano}</span>`:'');
  const glava=(x,d)=>`<div class="gl">${osobaHtml(x.radnik||x.id,x.ime)}<span>${d}</span></div>`;
  $('n-gore').innerHTML=(nov.novi.length?'<h2>Novi računi</h2>'+nov.novi.map(p=>`<div class="kart"><div class="gl">${esc(p.ime)}</div><p class="dim">${esc(p.email)}</p><div class="gumbi"><button class="da" data-novi="${p.id}">Odobri račun</button><button data-neovaj="${p.id}">Odbij</button></div></div>`).join(''):'')
    +(nov.zahtjevi.length?'<h2>Zahtjevi za upis ili izmjenu</h2>'+nov.zahtjevi.map((z,i)=>`<div class="kart">${glava(z,datDan(z.datum))}<p>${opis(z)}</p>${gazeHtml(z)}${z.staro?`<p class="dim">Zamjenjuje: ${opis(z.staro)}${gazeDana(z.staro)?', gaža: '+esc(gazeDana(z.staro)):''}</p>`:''}${z.napomena?`<p class="dim">${esc(z.napomena)}</p>`:''}<p>Razlog: ${esc(z.razlog)}</p><div class="gumbi"><button class="da" data-z="${i}" data-ok="1">Odobri</button><button data-z="${i}">Odbij</button></div></div>`).join(''):'')
    +(nov.troskovi.length?'<h2>Troškovi za odobrenje</h2>'+nov.troskovi.map(t=>`<div class="kart">${glava(t,eur(t.iznos))}<p>${esc(t.opis)}</p><p class="dim">${datDan(t.datum)}</p>${t.razlog?`<p>Razlog kašnjenja: ${esc(t.razlog)}</p>`:''}<div class="gumbi"><button class="da" data-tr="${t.id}" data-ok="1">Odobri</button><button data-tr="${t.id}">Odbij</button></div></div>`).join(''):'')
    +(nov.kasne.length?`<h2>Bez upisa za jučer</h2><div class="kart"><p class="dim">Rok istječe danas u ponoć.</p>${nov.kasne.map(p=>`<div class="gl sred">${osobaHtml(p.id,p.ime)}<button class="link" data-podsjeti="${p.id}">${p.podsjecen?'Podsjeti opet':'Podsjeti'}</button></div>`).join('')}${nov.kasne.length>1?'<div class="gumbi"><button data-podsjeti="svi">Podsjeti sve</button></div>':''}</div>`:'');
  const VR={upis:'upisano',izmjena:'izmijenjeno',brisanje:'obrisano'};
  const kartica=v=>v.tip==='trosak'
    ?`<div class="kart">${glava(v,datDan(v.datum))}<p>ostalo, ${eur(v.iznos)}: ${esc(v.opis)}</p><p class="dim">poslano ${vrijeme(v.kada)}, ${ST[v.status]}${v.odobrio_ime?' ('+esc(v.odobrio_ime)+')':''}</p></div>`
    :`<div class="kart">${glava(v,datDan(v.datum))}${v.vrsta==='brisanje'?'':`<p>${opis(v)}</p>${gazeHtml(v)}`}${v.napomena?`<p class="dim">${esc(v.napomena)}</p>`:''}<p class="dim">${VR[v.vrsta]} ${vrijeme(v.kada)}${v.odobrio_ime?(v.admin_uredio?', uredio/la ':', odobrio/la ')+esc(v.odobrio_ime):''}</p></div>`;
  // Po danu kad je upis stigao: današnji su otvoreni, a raniji sklopljeni. Kad je odabran jedan dan, sve je otvoreno.
  const po=new Map(),filtar=$('f-raz').value||$('f-kor').value||$('f-kat').value,j=pomak(danas,-1);
  for(const v of nov.upisi.slice(0,200)){const k=kljuc(new Date(v.kada));if(!po.has(k))po.set(k,[]);po.get(k).push(v)}
  $('n-dolje').innerHTML=(!po.size?`<p class="prazno">${filtar?'Nema upisa za odabrani filtar.':'Još nema upisa.'}</p>`:(po.has(danas)||filtar?'':'<p class="prazno">Danas još nema novih upisa.</p>')
    +[...po].map(([k,l])=>`<details class="clan skup" data-nd="${k}"${otvNov.get(k)??(k===danas||$('f-raz').value==='dan')?' open':''}><summary><b>${k===danas?'Danas':k===j?'Jučer':datDan(k)}</b><span class="dim">${l.length}</span></summary>${l.map(kartica).join('')}</details>`).join(''))
    +(nov.upisi.length>200?'<p class="prazno">Prikazano je zadnjih 200. Suzi filtar za starije upise.</p>':'');
}
// Pamti se samo ono što je korisnik sam otvorio ili zatvorio, do sljedećeg otvaranja kartice.
$('n-dolje').addEventListener('click',e=>{const s=e.target.closest('summary');if(s){const d=s.parentElement;otvNov.set(d.dataset.nd,!d.open)}});
$('f-dan').onchange=()=>{if($('f-dan').value>='2020-01-01')ucitajNovosti()};
$('f-raz').onchange=()=>{otvNov.clear();if(!$('f-dan').value)$('f-dan').value=danas;ucitajNovosti()};
$('f-kor').onchange=$('f-kat').onchange=()=>ucitajNovosti();
$('n-poruke').onclick=()=>pokazi('poruke');$('po-natrag').onclick=()=>natrag();
$('n-gore').onclick=e=>{
  const b=e.target.closest('button');if(!b||b.dataset.profil)return;const s=b.dataset;
  radi(b,async()=>{
    try{
      if(s.novi)await rpc('admin_uredi_osobu',{p_id:s.novi,p_aktivan:true,p_uloga:'radnik'});
      if(s.neovaj)await rpc('admin_uredi_osobu',{p_id:s.neovaj,p_aktivan:false,p_uloga:'radnik'});
      if(s.tr){await rpc('rijesi_trosak',{p_id:s.tr,p_odobri:!!s.ok});toast(s.ok?'Trošak je odobren.':'Trošak je odbijen.')}
      if(s.z){const z=nov.zahtjevi[s.z];await rpc('rijesi_zahtjev',{p_id:z.id,p_odobri:!!s.ok,p_poslano:z.poslano});toast(s.ok?'Odobreno i upisano.':'Odbijeno.')}
      if(s.podsjeti){
        const j=pomak(danas,-1),d=izK(j);
        await rpc('admin_posalji_poruku',{p_id:noviId(),p_primatelji:s.podsjeti==='svi'?nov.kasne.map(p=>p.id):[s.podsjeti],p_za:j,p_tekst:`Još nema tvog upisa sati za ${ZA[d.getDay()]}, ${dat(j)} Rok je danas do ponoći.`});
        toast('Podsjetnik je poslan.');
      }
    }finally{if(S.sesija)await ucitajNovosti(true)}
  });
};
const ZA=['nedjelju','ponedjeljak','utorak','srijedu','četvrtak','petak','subotu'];

/* ---------- admin: izvještaj ---------- */
let izv=null,izvR=null,izvBr=0,odabrani=new Set();
function razdoblje(k){$('i-od').value=prviMj(k);$('i-do').value=zadnjiMj(k);ucitajIzv()}
$('i-ovaj').onclick=()=>razdoblje(danas);$('i-prosli').onclick=()=>razdoblje(pomak(prviMj(danas),-1));
$('i-sve').onclick=()=>{$('i-od').value='2020-01-01';$('i-do').value=danas;ucitajIzv()};
$('i-od').onchange=$('i-do').onchange=()=>ucitajIzv();
function crtajIzbor(){
  const l=nov?nov.ljudi:[];
  $('i-ljudi').innerHTML=`<label><input type="checkbox" value="svi"${l.length&&l.every(p=>odabrani.has(p.id))?' checked':''}>Svi</label>`+l.map(p=>`<label><input type="checkbox" value="${p.id}"${odabrani.has(p.id)?' checked':''}>${esc(p.ime)}${dodatak(p)}</label>`).join('');
}
$('i-ljudi').onchange=e=>{
  const v=e.target.value,on=e.target.checked;
  if(v==='svi')odabrani=new Set(on?nov.ljudi.map(p=>p.id):[]);else on?odabrani.add(v):odabrani.delete(v);
  const sve=nov.ljudi.every(p=>odabrani.has(p.id));
  for(const c of $('i-ljudi').querySelectorAll('input'))c.checked=c.value==='svi'?sve:odabrani.has(c.value);
  izvR?crtajIzv():ucitajIzv();
};
async function ucitajIzv(){
  if(!nov)await ucitajNovosti();crtajIzbor();
  const od=$('i-od').value,doo=$('i-do').value,b=++izvBr;izvR=null;
  if(!izvLjudi().length)return crtajIzv();if(od<'2000-01-01'||!doo)return;
  $('i-sadrzaj').innerHTML='<p class="prazno">Učitavam...</p>';
  ucitajGaze(false);
  try{const r=await rpc('admin_izvjestaj',{p_od:od,p_do:doo});if(b!==izvBr)return;izvR=r}
  catch(e){if(b===izvBr)$('i-sadrzaj').innerHTML='<p class="prazno">Izvještaj nije učitan.</p>';return greska(e)}
  crtajIzv();
}
// Izvještaj po gažama uvijek uključuje sve ljude, inače trošak gaže ne bi bio potpun.
let izvNacin='ljudi';
function nacinIzv(n){izvNacin=n;for(const b of $('i-nacin').children)b.setAttribute('aria-pressed',b.dataset.nacin===n);$('i-izbor').hidden=n==='gaze'}
$('i-nacin').onclick=e=>{const b=e.target.closest('[data-nacin]');if(!b||b.dataset.nacin===izvNacin)return;nacinIzv(b.dataset.nacin);izvR?crtajIzv():ucitajIzv()};
const izvLjudi=()=>izvNacin==='gaze'?nov.ljudi:nov.ljudi.filter(p=>odabrani.has(p.id));
const poKat=p=>['g','s','d'].map(k=>p.dani.reduce((a,x)=>a+Math.round(x['iznos_'+k]*100),0)/100);
function crtajIzv(){
  if(!izvLjudi().length){izv=null;$('i-sadrzaj').innerHTML='<p class="prazno">Odaberi jednog ili više korisnika za prikaz izvještaja.</p>';return}
  const ljudi=izvLjudi().map(p=>{
    const dani=izvR.dani.filter(x=>x.radnik===p.id),tr=izvR.troskovi.filter(x=>x.radnik===p.id),u=zbroji(dani,tr);
    return{id:p.id,ime:p.ime,dani,tr,u,iznos:cent([...dani,...tr]),fali:dani.some(x=>x.bez_cijene)};
  }),d=ljudi.flatMap(p=>p.dani),t=ljudi.flatMap(p=>p.tr);
  const izn=(p,x)=>{const[g,s,n]=poKat(p);return redIzn('Gaža',g)+redIzn('Skladište',s)+redIzn('Dnevnice',n)+redIzn('Ostalo (troškovi)',x)};
  izv={od:$('i-od').value,do:$('i-do').value,ukupno:cent(ljudi),ljudi};
  if(izvNacin==='gaze')return $('i-sadrzaj').innerHTML=izvGazaHtml();
  $('i-sadrzaj').innerHTML=(ljudi.length>1?`<h2>Ukupno odabrani (${ljudi.length})</h2><div class="sum">${zbrojHtml(zbroji(d,t))}</div><div class="kart">${izn({dani:d},cent(t))}<div class="gl veliko"><span>Ukupno</span><span>${eur(izv.ukupno)}</span></div></div>`:'')
    +'<button class="main" id="i-salji">Podijeli izvještaj</button><button class="main sek" id="i-excel" style="margin-top:0">Preuzmi Excel</button>'
    +ljudi.map(p=>`<div class="kart"><div class="gl">${osobaHtml(p.id,p.ime)}<span>${eur(p.iznos)}</span></div>${p.dani.length||p.tr.length?`<p>${opisU(p.u)}</p>${izn(p,p.u.t)}${p.fali?'<p class="upoz">Za dio upisa nema cijene, pa iznos nije potpun.</p>':''}`:'<p class="dim">Nema upisa u ovom razdoblju.</p>'}</div>`).join('')
    +'<h2>Po danima</h2>'+redoviDana();
}
const skrati=t=>{const z=[...t.trim().replace(/\s+/g,' ')];return z.length>18?z.slice(0,18).join('').trimEnd()+'...':z.join('')};
// Do dva mjeseca prikazuju se i dani bez upisa, a za duža razdoblja samo upisani.
function redoviDana(){
  const po=new Map(),dodaj=(k,v,x)=>{if(!po.has(x.datum))po.set(x.datum,{dani:[],tr:[],ljudi:new Set()});po.get(x.datum)[k].push(x);po.get(x.datum).ljudi.add(v)};
  for(const p of izv.ljudi){for(const x of p.dani)dodaj('dani',p.id,x);for(const x of p.tr)dodaj('tr',p.id,x)}
  const kraj=izv.do<danas?izv.do:danas,jedan=izv.ljudi.length===1;let dani=[...po.keys()];
  if(izv.od>=pomak(kraj,-61)){dani=[];for(let k=izv.od;k<=kraj;k=pomak(k,1))dani.push(k)}
  dani.sort().reverse();
  return dani.length?dani.map(k=>{
    const d=po.get(k),ime=`<b>${DANI[izK(k).getDay()].slice(0,3)} ${izK(k).getDate()}. ${izK(k).getMonth()+1}.</b>`;
    if(!d)return`<div class="dan prazan">${ime}<span class="dim">nije upisano</span></div>`;
    const t=jedan&&d.dani.length?opis(d.dani[0]):d.dani.length?opisU(zbroji(d.dani)):'samo troškovi';
    return`<button class="dan" data-izvdan="${k}">${ime}<span>${esc(t)}${d.dani.length===1&&d.dani[0].napomena?`<small>Opis: ${esc(skrati(d.dani[0].napomena))}</small>`:''}${d.tr.length?`<small>troškovi ${eur(cent(d.tr))}</small>`:''}${jedan?'':`<small>${d.ljudi.size===1?'1 osoba':d.ljudi.size+' od '+izv.ljudi.length+' osoba'}</small>`}${d.dani.some(x=>x.bez_cijene)?'<small class="upoz">nedostaje cijena</small>':''}</span><strong>${eur(cent([...d.dani,...d.tr]))}</strong></button>`;
  }).join(''):'<p class="prazno">Nema upisanih dana.</p>';
}
let izvDan=null,izvScroll=0;
function crtajIzvDan(){
  if(!izv||!izvDan)return pokazi('izv');
  const k=izvDan,l=izv.ljudi.map(p=>({...p,dani:p.dani.filter(x=>x.datum===k),tr:p.tr.filter(x=>x.datum===k)})),svi=l.flatMap(p=>[...p.dani,...p.tr]);
  $('iz-dan-sadrzaj').innerHTML=`<h2 class="vd">${DANI[izK(k).getDay()]}, ${dat(k)}</h2>`+(l.length>1?`<div class="sum"><div class="all prvi"><span>Ukupno za dan</span><span>${eur(cent(svi))}</span></div></div>`:'')
    +l.map(p=>{const x=p.dani[0];return`<div class="kart"><div class="gl">${osobaHtml(p.id,p.ime)}<span>${x||p.tr.length?eur(cent([...p.dani,...p.tr])):''}</span></div>${x?dijelovi(x).map(([t,i])=>redIzn(esc(t),i)).join('')+(popisT(x.g_vr).length||popisT(x.s_vr).length?terminiHtml(x):'')||'<p>bez sati</p>':'<p class="dim">Sati nisu upisani.</p>'}${p.tr.map(t=>redIzn('ostalo: '+esc(t.opis),t.iznos)).join('')}${x&&x.bez_cijene?'<p class="upoz">Za dio upisa nema cijene.</p>':''}${x&&x.napomena?`<p class="dim">Opis: ${esc(x.napomena)}</p>`:''}${(x||p.tr.length)&&smijeReset((nov?nov.ljudi:[]).find(q=>q.id===p.id))?`<button class="link upoz" data-reset="${p.id}">Resetiraj dan</button>`:''}</div>`}).join('');
}
$('iz-dan-sadrzaj').onclick=e=>{
  const b=e.target.closest('[data-reset]');if(!b||!izv)return;
  const o=nov.ljudi.find(q=>q.id===b.dataset.reset),k=izvDan;
  radi(b,async()=>{if(!await resetirajDan(o,k))return;await ucitajIzv();if(ekran==='izvdan')crtajIzvDan()});
};
$('iz-natrag').onclick=()=>natrag();
$('i-sadrzaj').onclick=async e=>{
  const b=e.target.closest('[data-izvdan]');if(b){izvDan=b.dataset.izvdan;izvScroll=scrollY;return pokazi('izvdan')}
  if(e.target.id==='i-excel'&&izv)return radi(e.target,izvNacin==='gaze'?excelGaza:excelIzvjestaja);
  const gs=e.target.closest('[data-gzsalji]');if(izv&&(gs||e.target.id==='i-salji'&&izvNacin==='gaze'))return podijeli('Gaže '+dat(izv.od)+' - '+dat(izv.do),tekstGaza(gs&&gs.dataset.gzsalji));
  if(e.target.id!=='i-salji'||!izv)return;
  const t=['RADNI SATI',dat(izv.od)+' - '+dat(izv.do),''];
  for(const p of izv.ljudi){
    t.push(p.ime.toUpperCase()+': '+eur(p.iznos)+(p.fali?' (nepotpuno, nedostaje cijena)':''));
    for(const x of p.dani)t.push(datDan(x.datum)+': '+(dijelovi(x).map(([a,i])=>a+' = '+eur(i)).join('; ')||'bez sati')+(dijelovi(x).length>1?'; ukupno '+eur(x.iznos):''));
    for(const x of p.tr)t.push(datDan(x.datum)+': ostalo, '+x.opis.replace(/\s+/g,' ')+' = '+eur(x.iznos));
    t.push('Ukupno: '+opisU(p.u)+(p.u.t?', troškovi '+eur(p.u.t):''),'');
  }
  if(izv.ljudi.length>1)t.push('SVEUKUPNO: '+eur(izv.ukupno));
  podijeli('Radni sati '+dat(izv.od)+' - '+dat(izv.do),t.join('\n').trim());
};
async function podijeli(naslov,t){
  if(window.Native)Native.share(naslov,t);
  else try{await navigator.clipboard.writeText(t);toast('Izvještaj je kopiran.')}catch(x){toast('Kopiranje nije uspjelo.')}
}

/* ---------- admin: ekipa i cijene ---------- */
let ek=null;
// Cijene jedne vrste (k: 'g', 's' ili 'd'; z: zemlja za dnevnicu), najnovija prva. r=null su opće cijene.
const cijeneOd=(r,k,z='')=>ek.cijene.filter(c=>c.radnik===r&&c.kategorija===k&&c.zemlja===z).sort((a,b)=>a.od<b.od?1:-1);
const trenutna=l=>l.find(c=>c.od<=danas);
const zemljeOd=r=>[...new Set(ek.cijene.filter(c=>c.radnik===r&&c.kategorija==='d').map(c=>c.zemlja))].sort((a,b)=>zemlja(a).localeCompare(zemlja(b),'hr'));
const vrste=zz=>[['g','','Gaža','sat'],['s','','Skladište','sat'],...zz.map(z=>['d',z,'Dnevnica, '+zemlja(z),'puna dnevnica'])];
const cijeneHtml=r=>vrste(r||zemljeOd(null).length?zemljeOd(r):['HR']).map(([k,z,n,j])=>{
  const l=cijeneOd(r,k,z),t=trenutna(l),bud=l.filter(c=>c.od>danas),stare=l.filter(c=>c.od<=danas&&c!==t);
  if(!l.length)return r?'':`<p><b>${esc(n)}</b>: <span class="upoz">nije upisana</span></p>`;
  const redak=c=>`<div class="gl tanko"><span>${eur(c.iznos)}, od ${dat(c.od)}</span><button class="link" data-brisi="${c.id}">Obriši</button></div>`;
  return`<div class="cij"><div class="gl"><span>${esc(n)}</span><span>${t?eur(t.iznos)+' / '+j:'<span class="upoz">još ne vrijedi</span>'}</span></div>${t?`<div class="gl tanko"><span class="dim">vrijedi od ${dat(t.od)}</span><button class="link" data-brisi="${t.id}">Obriši</button></div>`:''}${bud.length?`<p class="dim">Buduće cijene</p>${bud.map(redak).join('')}`:''}${stare.length?`<details><summary>Ranije cijene (${stare.length})</summary>${stare.map(redak).join('')}</details>`:''}</div>`;
}).join('');
// Sve cijene odjednom. Sprema se samo promijenjeno. Vraća true ako je nešto spremljeno.
async function urediCijene(r,ime){
  const kljucevi=new Set([...(r?zemljeOd(r):[]),...zemljeOd(null),'HR']),polje=(k,z)=>'c_'+k+z;
  // Polja prikazuju cijene koje vrijede na odabrani datum. Ako opća tada još nije postojala, nudi se prva kasnija.
  const naDan=(k,z,d)=>cijeneOd(r,k,z).find(c=>c.od<=d),prije={};
  const upisi=d=>{for(const[k,z]of vrste([...kljucevi])){const t=naDan(k,z,d)||!r&&cijeneOd(r,k,z).filter(c=>c.od<=danas).pop();prije[polje(k,z)]=t?(+t.iznos).toFixed(2).replace('.',','):''}};
  const od0=ek.cijene.some(c=>c.radnik===r)?danas:prviMj(danas);upisi(od0);let v={...prije,od:od0},spremljeno=false;
  const redak=([k,z,n,j])=>{const o=r&&trenutna(cijeneOd(null,k,z));return`<div class="unos"><label for="q-${polje(k,z)}">${esc(n)}<small>${j==='sat'?'po satu':'puna dnevnica'}${r?', opća: '+(o?eur(o.iznos):'nije upisana'):''}</small></label><input class="txt" id="q-${polje(k,z)}" name="${polje(k,z)}" inputmode="decimal" autocomplete="off" placeholder="${r?'opća':'nema'}" value="${esc(v[polje(k,z)]||'')}"></div>`};
  for(;;){
    const cekam=pitaj(r?'Posebne cijene: '+ime:'Opće cijene',`<div id="q-cij">${vrste([...kljucevi]).map(redak).join('')}</div><label class="lab" for="q-nz">Dodaj zemlju za dnevnicu</label><select class="txt" id="q-nz"></select><label class="lab" for="q-od">Nove cijene vrijede od</label><input class="txt" id="q-od" name="od" type="date" value="${esc(v.od)}" required><p class="dim">Iznosi su u eurima. Datum može biti i u prošlosti: dani od tog datuma ponovno se obračunaju, a raniji ostaju kao dosad. Za izbivanje od 8 do 12 sati računa se pola dnevnice.${r?' Prazno polje znači da vrijedi opća cijena.':''}</p>`,'Spremi sve');
    const popis=()=>{$('q-nz').innerHTML='<option value="">Odaberi zemlju</option>'+zemljeOpt();for(const o of[...$('q-nz').options])if(kljucevi.has(o.value))o.remove()};popis();
    $('q-nz').onchange=()=>{const z=$('q-nz').value;if(!z)return;kljucevi.add(z);prije[polje('d',z)]='';$('q-cij').insertAdjacentHTML('beforeend',redak(vrste([z])[2]));popis();$('q-'+polje('d',z)).focus()};
    $('q-od').onchange=()=>{ // iznosi koje nisi mijenjao prate datum
      const d=$('q-od').value,stari={...prije};if(d<'2000-01-01')return;upisi(d);
      for(const k in prije){const e=$('q-'+k);if(e&&e.value.trim()===stari[k])e.value=prije[k]}
    };
    const f=await cekam;if(!f)return spremljeno;v=f;
    if(f.od<'2000-01-01'){toast('Datum nije ispravan.');continue}
    const novo=[],brisi=[];let gr='';
    for(const[k,z,n]of vrste([...kljucevi])){
      const t=(f[polje(k,z)]||'').trim(),p=prije[polje(k,z)];
      if(!t){if(p){if(r)brisi.push([n,cijeneOd(r,k,z)]);else gr=n+': opća cijena ne može biti prazna. Za brisanje koristi „Obriši” na popisu.'}continue}
      const i=novac(t);if(isNaN(i)){gr=n+': upiši iznos, npr. 12,50.';break}
      const sad=naDan(k,z,f.od);if(sad&&+sad.iznos===i)continue;
      const l=cijeneOd(r,k,z).filter(c=>c.od>f.od).reverse(),isto=[];while(l.length&&+l[0].iznos===i)isto.push(l.shift());
      const nova=!p||i!==novac(p);novo.push({k,z,n,i,isto,ima:!!(sad||isto.length||l.length),stare:nova?l.filter(c=>c.od<=danas):[],buduca:nova&&l.find(c=>c.od>danas)});
    }
    if(!gr&&!novo.length&&!brisi.length)gr='Ništa nije promijenjeno.';
    if(gr){toast(gr);continue}
    // Promjena unatrag mijenja već obračunatu zaradu, pa se uvijek potvrđuje. Kasnije cijene se zamjenjuju samo ako se to odabere.
    const unatrag=f.od<danas&&novo.some(x=>x.ima),stare=novo.some(x=>x.stare.length);let zamijeni=false;
    if(unatrag||brisi.length||novo.some(x=>x.buduca)){
      const q=await pitaj('Provjeri prije spremanja',brisi.map(([n])=>`<p><b>${esc(n)}</b>: posebna cijena se briše. Svi dani, i raniji, računaju se po općoj cijeni.</p>`).join('')
        +novo.map(x=>`<p><b>${esc(x.n)}</b>: ${eur(x.i)} od ${dat(f.od)}${x.stare.length?`<br><span class="dim">Sada vrijedi: ${x.stare.map(c=>eur(c.iznos)+' od '+dat(c.od)).join(', ')}</span>`:''}${x.buduca?`<br><span class="dim">Od ${dat(x.buduca.od)} ostaje već upisana cijena ${eur(x.buduca.iznos)}.</span>`:''}</p>`).join('')
        +(stare?'<label class="lab" for="q-ras">Dokle vrijede novi iznosi?</label><select class="txt" id="q-ras" name="ras"><option value="sve">Do danas i dalje</option><option value="dio">Samo do sljedeće upisane cijene</option></select><p class="dim">„Do danas i dalje” briše kasnije cijene navedene iznad.</p>':'')
        +(unatrag?`<p class="upoz">Zarada od ${dat(f.od)} ponovno će se obračunati${r?'':' svima koji nemaju posebnu cijenu'}. Upisane isplate se ne mijenjaju, ali iznos za isplatu hoće.</p>`:''),'Spremi');
      if(!q)continue;zamijeni=q.ras==='sve';
    }
    try{
      for(const x of novo){await rpc('admin_cijena',{p_radnik:r,p_kategorija:x.k,p_zemlja:x.z,p_od:f.od,p_iznos:x.i});spremljeno=true;for(const c of[...x.isto,...(zamijeni?x.stare:[])])await rpc('admin_obrisi_cijenu',{p_id:c.id})}
      for(const[,l]of brisi)for(const c of l){await rpc('admin_obrisi_cijenu',{p_id:c.id});spremljeno=true}
      toast('Cijene su spremljene.');return true;
    }catch(e){ // ponovno spremanje istih iznosa ne radi štetu
      if(e instanceof Odjavljen)throw e;toast(e.message);
      try{ek=await rpc('admin_ekipa');upisi(f.od)}catch(x){if(x instanceof Odjavljen)throw x}
    }
  }
}
async function ucitajEkipu(){
  try{ek=await rpc('admin_ekipa')}catch(e){return greska(e)}if(ekran!=='ekipa')return;
  const fali=!trenutna(cijeneOd(null,'g'))||!trenutna(cijeneOd(null,'s'))||!zemljeOd(null).some(z=>trenutna(cijeneOd(null,'d',z)));
  $('e-sadrzaj').innerHTML=`<details class="kart clan" data-clan="opce"${otvoreni.has('opce')?' open':''}><summary><b>Opće cijene</b>${fali?'<span class="upoz">nisu potpune</span>':''}</summary>${cijeneHtml(null)}<div class="gumbi"><button class="da" data-cijena="">Promijeni cijene</button></div></details><h2>Ljudi</h2>`
    +ek.ljudi.filter(p=>!p.obrisan).sort((a,b)=>red(a)-red(b)||a.ime.localeCompare(b.ime,'hr')).map(p=>{
      const ja=p.id===S.ja.id,pos=cijeneHtml(p.id);
      return`<details class="kart clan" data-clan="${p.id}"${otvoreni.has(p.id)?' open':''}><summary>${av(p.id,p.ime)}<b>${esc(p.ime)}</b><span class="dim">${stanjeOsobe(p)}</span></summary>${p.email?`<p class="dim">${esc(p.email)}</p>`:''}${pos?`<p class="dim">Posebne cijene</p>${pos}`:'<p class="dim">Vrijede opće cijene.</p>'}<div class="gumbi"><button data-profil="${p.id}">Profil</button><button data-izvosoba="${p.id}">Izvještaj</button>${p.obrisan?'':`<button data-cijena="${p.id}">Posebne cijene</button>`+(ja?'':`<button data-akt="${p.id}">${p.aktivan?'Isključi':'Uključi'}</button>`+(p.aktivan?`<button data-uloga="${p.id}">${p.uloga==='admin'?'Vrati u radnika':'Učini administratorom'}</button>`:'')+`<button data-loz="${p.id}">Nova lozinka</button>`+`<button class="opasno" data-obrisi="${p.id}">Obriši korisnika</button>`)}</div></details>`}).join('');
}
const red=p=>p.aktivan?0:1;
// Otvoreni redovi ostaju otvoreni i nakon osvježavanja popisa.
const otvoreni=new Set();
$('e-sadrzaj').addEventListener('toggle',e=>{const id=e.target.dataset.clan;if(id)e.target.open?otvoreni.add(id):otvoreni.delete(id)},true);
// Vraća true ako je osoba obrisana.
async function obrisiOsobu(id,ime){
  const p=(await rpc('admin_stanje')).ljudi.find(x=>x.id===id),st=p?+p.stanje:0;let v='';
  for(;;){
    const f=await pitaj('Obriši korisnika',`${st>0?`<p class="upoz"><b>Još mu/joj duguješ ${eur(st)}.</b></p>`:st<0?`<p class="upoz"><b>Preplaćeno je ${eur(-st)}.</b></p>`:''}${p&&p.bez_cijene?'<p class="upoz">Za dio upisa nema cijene, pa iznos nije potpun.</p>':''}<p>Zauvijek se brišu prijava, e-mail, slika, poruke i zahtjevi za upis koji čekaju. Ovo se ne može poništiti.</p><p>Ime, sati, troškovi i isplate ostaju u izvještajima. Tko nema nijedan takav zapis, nestaje potpuno.</p><label class="lab" for="q-br">Za potvrdu upiši: <b>${esc(ime)}</b></label><input class="txt" id="q-br" name="i" autocomplete="off" value="${esc(v)}" required>`,'Obriši zauvijek');
    if(!f)return false;v=f.i;
    if(v.trim().toLowerCase()!==ime.trim().toLowerCase()){toast('Upisano ime ne odgovara.');continue}
    const r=await rpc('admin_obrisi_osobu',{p_id:id,p_ime:v});
    delete slike[id];otvoreni.delete(id);odabrani.delete(id);delete nacrtPoruke[id];
    toast(r==='potpuno'?'Korisnik je potpuno obrisan.':'Korisnik je obrisan. Sati i isplate ostaju u izvještajima.');
    await ucitajNovosti(true);return true;
  }
}
$('e-sadrzaj').onclick=e=>{
  const b=e.target.closest('button');if(!b||b.dataset.profil)return;
  if(b.dataset.izvosoba)return radi(b,async()=>{const id=b.dataset.izvosoba;if(!nov||!nov.ljudi.some(p=>p.id===id))await ucitajNovosti(true);if(ekran!=='ekipa')return;odabrani=new Set([id]);nacinIzv('ljudi');pokazi('izv')});
  const s=b.dataset,o=ek.ljudi.find(p=>p.id===(s.cijena||s.akt||s.uloga||s.loz||s.obrisi));
  radi(b,async()=>{
    if(s.obrisi){if(await obrisiOsobu(o.id,o.ime))await ucitajEkipu();return}
    if('cijena'in s){
      if(!await urediCijene(s.cijena||null,o?o.ime:''))return;
    }else if(s.brisi){
      if(!await pitaj('Obrisati cijenu?','<p>Zarada za to razdoblje preračunat će se po preostalim cijenama.</p>','Obriši'))return;
      await rpc('admin_obrisi_cijenu',{p_id:+s.brisi});
    }else if(s.akt){
      if(o.aktivan&&!await pitaj('Isključiti: '+o.ime+'?','<p>Osoba više ne može upisivati sate. Dosadašnji sati ostaju u izvještajima.</p>','Isključi'))return;
      await rpc('admin_uredi_osobu',{p_id:o.id,p_aktivan:!o.aktivan,p_uloga:o.uloga});
    }else if(s.uloga){
      const a=o.uloga!=='admin';
      if(!await pitaj((a?'Novi administrator: ':'Vratiti u radnika: ')+o.ime,a?'<p>Vidjet će sate, cijene i zaradu svih te odobravati zahtjeve.</p>':'<p>Više neće vidjeti tuđe sate ni cijene.</p>','Potvrdi'))return;
      await rpc('admin_uredi_osobu',{p_id:o.id,p_aktivan:true,p_uloga:a?'admin':'radnik'});
    }else if(s.loz){
      const f=await pitaj('Nova lozinka: '+o.ime,'<label class="lab" for="q-l">Lozinka, barem 8 znakova</label><input class="txt" id="q-l" name="l" autocomplete="off" minlength="8" maxlength="72" required>');
      if(!f)return;await rpc('admin_nova_lozinka',{p_id:o.id,p_lozinka:f.l});toast('Lozinka je promijenjena. Javi je osobi.');
    }
    await ucitajEkipu();
  });
};

/* ---------- admin: isplate i stanje ---------- */
let sta=null;const otvIsplate=new Set();
async function ucitajStanje(){
  try{sta=await rpc('admin_stanje')}catch(e){return greska(e)}if(ekran!=='isplate')return;
  const dug=sta.ljudi.reduce((a,p)=>a+Math.max(0,Math.round(p.stanje*100)),0)/100;
  $('s-sadrzaj').innerHTML=`<div class="sum" style="margin-top:16px"><div class="all" style="border:0;margin:0;padding:0"><span>Ukupno za isplatu</span><span>${eur(dug)}</span></div></div>${sta.ljudi.some(p=>p.bez_cijene)?'<p class="upoz">Za neke upise nema cijene, pa iznosi nisu potpuni.</p>':''}`
    +sta.ljudi.map(p=>{const l=sta.isplate.filter(i=>i.radnik===p.id);return`<details class="kart clan" data-isp="${p.id}"${otvIsplate.has(p.id)?' open':''}><summary>${av(p.id,p.ime)}<b>${esc(p.ime+dodatak(p))}</b><span class="stanje${p.bez_cijene?' upoz':''}">${p.stanje<0?'preplaćeno '+eur(-p.stanje):eur(p.stanje)}</span></summary><p class="dim">Zarađeno ${eur(p.zaradeno)}, troškovi ${eur(p.troskovi)}, isplaćeno ${eur(p.isplaceno)}</p>${p.bez_cijene?'<p class="upoz">Za dio upisa nema cijene, pa stanje nije potpuno.</p>':''}<div class="gumbi"><button class="da" data-isplata="${p.id}">Upiši isplatu</button><button data-profil="${p.id}">Profil</button></div>`
      +(l.length?`<p class="lab">Isplate (${l.length})</p>${l.map(i=>`<div class="gl" style="font-weight:400;align-items:center"><span>${i.stornirano?`<s>${eur(i.iznos)}</s>`:eur(i.iznos)}, ${dat(i.datum)}<br><span class="dim">${i.napomena?esc(i.napomena)+', ':''}${i.stornirano?'stornirao/la '+esc(i.stornirao_ime):'upisao/la '+esc(i.upisao_ime)}</span></span>${i.stornirano?'':`<button class="link" data-storno="${i.id}">Storniraj</button>`}</div>`).join('')}`:'')+'</details>'}).join('');
}
$('s-sadrzaj').addEventListener('toggle',e=>{const id=e.target.dataset.isp;if(id)e.target.open?otvIsplate.add(id):otvIsplate.delete(id)},true);
const noviId=()=>{const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return h.replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-')};
$('s-sadrzaj').onclick=e=>{
  const b=e.target.closest('button');if(!b||b.dataset.profil)return;const s=b.dataset;
  radi(b,async()=>{
    if(s.isplata){
      const o=sta.ljudi.find(p=>p.id===s.isplata);
      const f=await pitaj('Isplata: '+o.ime,`<p class="dim">Ovo samo bilježi isplatu. Aplikacija ne šalje novac.</p><label class="lab" for="q-i">Iznos u eurima</label><input class="txt" id="q-i" name="i" inputmode="decimal" autocomplete="off" value="${o.stanje>0?(+o.stanje).toFixed(2).replace('.',','):''}" required><label class="lab" for="q-d">Datum isplate</label><input class="txt" id="q-d" name="d" type="date" value="${danas}" max="${danas}" required><label class="lab" for="q-n">Napomena</label><input class="txt" id="q-n" name="n" maxlength="200" autocomplete="off">`,'Upiši isplatu');
      if(!f)return;const v=novac(f.i);if(!(v>0))throw new Error('Upiši iznos, npr. 250 ili 1.250,50.');
      const a={p_id:noviId(),p_radnik:o.id,p_datum:f.d,p_iznos:v,p_napomena:f.n};
      try{try{await rpc('admin_isplata',a)}catch(x){if(!(x instanceof NemaMreze))throw x;await rpc('admin_isplata',a)}}
      catch(x){if(x instanceof NemaMreze)x.message='Veza je prekinuta. Prije ponovnog upisa provjeri je li isplata već na popisu.';throw x}
      toast('Upisana isplata '+eur(v)+': '+o.ime+'.');
    }else if(s.storno){
      const i=sta.isplate.find(x=>x.id===s.storno);
      if(!await pitaj('Stornirati isplatu?',`<p>${eur(i.iznos)}, ${dat(i.datum)} Iznos se vraća u stanje osobe, a zapis ostaje vidljiv.</p>`,'Storniraj'))return;
      await rpc('admin_storniraj_isplatu',{p_id:i.id});
    }else return;
    await ucitajStanje();
  });
};

/* ---------- osvježavanje ---------- */
let osv=false;
async function osvjezi(){
  if(document.hidden||osv||!S.sesija||!S.ja||ekran==='prijava')return;osv=true;
  try{
    const j=await rpc('ja');if(!j)return;
    const promjena=j.uloga!==S.ja.uloga||j.aktivan!==S.ja.aktivan,noviDan=j.danas!==danas,novoIme=j.ime!==S.ja.ime,novih=(j.neprocitano||0)-(S.ja.neprocitano||0);
    S.ja=j;danas=j.danas;zapamti();javiMobitelu();provjeriVerziju(j);prijaviUredaj();if(novoIme)zaglavlje();if(novih>0&&!['poruke','razgovor'].includes(ekran))toast('Imaš novu poruku.');if(novih)tabovi();
    if(promjena)return pokazi(!j.aktivan?'ceka':jeAdmin()?'novosti':'dan');
    if(!j.aktivan)return;
    if(noviDan&&ekran==='dan')crtajDan();
    await posalji();
    if(ekran==='poruke')await ucitajPoruke(true);
    if(jeAdmin())await ucitajNovosti(true);
    if(ekran==='dan')await ucitajMj(dan.slice(0,7));
  }catch(e){if(e instanceof Odjavljen)greska(e)}finally{osv=false}
}
setInterval(osvjezi,30000);
document.addEventListener('visibilitychange',osvjezi);
window.addEventListener('online',osvjezi);
// Tipka Natrag na mobitelu; true znači da je obrađeno u aplikaciji.
window.natrag=()=>{
  if($('dlg').open){$('dlg').close('');return true}
  if(ekran==='profil'&&prosli&&prosli!=='profil'){pokazi(prosli);return true}
  if(ekran==='izvdan'||ekran==='gaze'){pokazi('izv');return true}
  if(ekran==='razgovor'&&jeAdmin()){pokazi(prosliRazg||'poruke');return true}
  const p=jeAdmin()&&!['mj','dani'].includes(ekran)?'novosti':'dan';
  if(['prijava','ceka',p].includes(ekran))return false;pokazi(p);return true;
};
