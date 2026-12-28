/* ---------- gaže iz kalendara ---------- */
// S.gaze = {l:[{id,n,od,do,s?,x?}],v}: s = vodi se pod drugom gažom, x = ne nudi se za odabir. Popis je spremljen i za rad bez interneta.
const gazePopis=()=>S.gaze?S.gaze.l:[];
function gazaId(id){const g=gazePopis().find(q=>q.id===id);return g&&g.s||id}
const gaza=id=>gazePopis().find(q=>q.id===gazaId(id));
const rasponG=g=>{const a=izK(g.od),b=izK(g.do),d=x=>x.getDate()+'. '+(x.getMonth()+1)+'.';return g.od===g.do?d(a):d(a)+' - '+d(b)};
const nazivG=id=>{const g=gaza(id);return g?g.n:'Nepoznata gaža'};
// Gaže koje traju između dva dana, spojene pod jednu, bez onih koje nisu gaže.
function gazeZa(od,doo){
  const r=new Map();
  for(const g of gazePopis())if(g.od<=doo&&g.do>=od&&!g.x){const c=gaza(g.id);if(c&&!c.x)r.set(c.id,c)}
  return[...r.values()].sort((a,b)=>a.od<b.od?-1:a.od>b.od?1:a.n.localeCompare(b.n,'hr'));
}
// Nazivi gaža u jednom danu, za prikaz ispod sati.
const gazeDana=z=>[...new Set(popisT(z.g_vr).filter(t=>t.gaza).map(t=>nazivG(t.gaza)))].join(', ');
const gazeHtml=z=>{const t=gazeDana(z);return t?`<p class="dim">Gaža: ${esc(t)}</p>`:''};
let gazeRad=null,gazePromjena=()=>{};
// Baza po potrebi u pozadini provjeri kalendar, pa se popis nakon par sekundi pročita ponovno.
function ucitajGaze(odmah){
  return gazeRad??=(async()=>{
    try{
      for(const cekaj of[0,3000,5000]){
        if(cekaj)await new Promise(r=>setTimeout(r,cekaj));
        const id=S.ja&&S.ja.id,j=await rpc('gaze',{p_osvjezi:!!odmah&&!cekaj});if(!S.ja||S.ja.id!==id)return;
        const novo=JSON.stringify(j.gaze)!==JSON.stringify(gazePopis()),svjeze=j.uspjelo!==(S.gaze&&S.gaze.uspjelo);
        S.gaze={l:j.gaze,uspjelo:j.uspjelo,greska:j.greska};zapamti();
        if(novo||!cekaj||svjeze){gazePromjena();crtajDanGaze();if(novo&&ekran==='izv'&&izvR)crtajIzv();if(novo&&ekran==='dan'&&!$('dlg').open&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))crtajDan()}
        if(!j.trazim&&!cekaj||cekaj&&svjeze)break;
      }
    }catch(e){if(e instanceof Odjavljen||odmah)greska(e)}finally{gazeRad=null}
  })();
}
function crtajDanGaze(){
  const l=dan?gazeZa(dan,dan):[],e=$('d-gaze');e.hidden=!l.length;e.textContent=(l.length>1?'Gaže taj dan: ':'Gaža taj dan: ')+l.map(g=>g.n).join(', ');
}
// Odabir u prozoru za vrijeme. Prvo gaže tog dana, a ispod one do 3 dana prije i poslije (montaža i demontaža).
function gazaOpcije(k,sad){
  const o=g=>`<option value="${g.id}"${g.id===sad?' selected':''}>${esc(g.n)}, ${rasponG(g)}</option>`;sad=sad?gazaId(sad):'';
  const taj=k?gazeZa(k,k):[],oko=k?gazeZa(pomak(k,-3),pomak(k,3)).filter(g=>!taj.includes(g)):[],ima=[...taj,...oko].some(g=>g.id===sad),c=sad&&!ima&&gaza(sad);
  return`<option value="">-- nije odabrana</option>${sad&&!ima?`<optgroup label="Odabrano">${c?o(c):`<option value="${sad}" selected>Nepoznata gaža</option>`}</optgroup>`:''}${taj.length?`<optgroup label="Taj dan">${taj.map(o).join('')}</optgroup>`:''}${oko.length?`<optgroup label="Do 3 dana prije i poslije">${oko.map(o).join('')}</optgroup>`:''}`;
}
const gazaPolje=(k,sad)=>`<label class="lab" for="q-gz">Koja gaža?</label><select class="txt" id="q-gz">${gazaOpcije(k,sad)}</select><p class="dim gz-o"><span id="q-gzs"></span><button type="button" class="link" id="q-gzo">Osvježi popis</button></p>`;
function gazaVezi(k,v){
  const s=$('q-gz'),stanje=()=>{$('q-gzs').textContent=gazeRad?'Provjeravam kalendar...':gazeZa(k||danas,k||danas).length?'':'U kalendaru nema gaže za taj dan.'};
  s.onchange=()=>{if(s.value)v.gaza=s.value;else delete v.gaza};
  gazePromjena=()=>{if($('q-gz')!==s)return;s.innerHTML=gazaOpcije(k,v.gaza);stanje()};
  const osv=odmah=>{const p=ucitajGaze(odmah);stanje();p.then(()=>{if($('q-gz')===s)stanje()})};
  $('q-gzo').onclick=()=>osv(true);osv(false);
}

/* izvještaj po gažama */
// Iznos gaže u danu dijeli se po satima termina, a ostatak od zaokruživanja ide zadnjem, pa zbroj uvijek odgovara danu.
// Dnevnica se pripisuje gaži samo kad je taj dan odabrana točno jedna.
function poGazama(ljudi){
  const m=new Map(),red=(id,p)=>{if(!m.has(id))m.set(id,{id,ljudi:new Map()});const l=m.get(id).ljudi;if(!l.has(p.id))l.set(p.id,{id:p.id,ime:p.ime,h:0,g:0,d:0,dani:new Set()});return l.get(p.id)};
  for(const p of ljudi)for(const x of p.dani){
    const t=popisT(x.g_vr),c=v=>Math.round(v*100);let ost=c(x.iznos_g);
    if(+x.g&&!t.length){const r=red('',p);r.h+=+x.g;r.g+=ost;r.dani.add(x.datum)}
    t.forEach((v,i)=>{const h=racunVr(v).sati,z=i===t.length-1?ost:Math.round(c(x.iznos_g)*h/+x.g);ost-=z;const r=red(v.gaza?gazaId(v.gaza):'',p);r.h+=h;r.g+=z;r.dani.add(x.datum)});
    const g=[...new Set(t.map(v=>v.gaza?gazaId(v.gaza):''))];
    if(x.dt&&g.length===1&&g[0]){const r=red(g[0],p);r.d+=c(x.iznos_d)}
  }
  return[...m.values()].map(q=>{const l=[...q.ljudi.values()].map(r=>({...r,g:r.g/100,d:r.d/100,iznos:(r.g+r.d)/100}));return{id:q.id,g:q.id?gaza(q.id):null,ime:q.id?nazivG(q.id):'Bez odabrane gaže',ljudi:l,h:l.reduce((a,r)=>a+r.h,0),iznos:cent(l)}})
    .sort((a,b)=>!a.id-!b.id||((b.g?b.g.od:'')>(a.g?a.g.od:'')?1:-1));
}
const daniG=r=>[...r.dani].sort().map(k=>izK(k).getDate()+'. '+(izK(k).getMonth()+1)+'.').join(', ');
const brojLj=n=>n===1?'1 osoba':n+' ljudi';
// Dnevnice u danu s više gaža ne pripadaju nijednoj, pa se prikazuju zasebno da se ne izgube.
const dnevniceViseGaza=ljudi=>cent(ljudi.flatMap(p=>p.dani).filter(x=>x.dt&&new Set(popisT(x.g_vr).map(v=>v.gaza?gazaId(v.gaza):'')).size>1).map(x=>({iznos:x.iznos_d})));
function izvGazaHtml(){
  const l=poGazama(izv.ljudi);
  if(!l.length)return'<p class="prazno">U ovom razdoblju nema upisanih sati gaže.</p>';
  const n=l.filter(q=>q.id).length,bez=izv.ljudi.some(p=>p.dani.some(x=>x.bez_cijene&&+x.g)),dn=dnevniceViseGaza(izv.ljudi);
  return`<div class="sum" style="margin-top:14px"><div class="all prvi"><span>Trošak rada na gažama</span><span>${eur(cent(l))}</span></div></div><p class="dim">Broj gaža: ${n}, sati: ${br(l.reduce((a,q)=>a+q.h,0))}. Uključeni su svi ljudi, sati gaže i dnevnice. Skladište i troškovi pod „Ostalo” nisu uključeni.</p>${dn?`<p class="upoz">Još ${eur(dn)} dnevnica nije pribrojeno, jer je u tim danima bilo više gaža.</p>`:''}${bez?'<p class="upoz">Za dio upisa nema cijene, pa iznos nije potpun.</p>':''}`
    +'<button class="main" id="i-salji">Podijeli izvještaj</button><button class="main sek" id="i-excel" style="margin-top:0">Preuzmi Excel</button>'
    +l.map(q=>`<details class="kart clan" data-gz="${q.id}"><summary><b>${esc(q.ime)}<small class="dim">${q.g?rasponG(q.g)+', ':''}${brojLj(q.ljudi.length)}, ${br(q.h)} h</small></b><span class="stanje">${eur(q.iznos)}</span></summary>${q.id?'':'<p class="dim">Gažu dodaješ u danu te osobe: Ekipa, Uredi dan, pa dodirni termin.</p>'}${q.ljudi.map(r=>`<div class="gl tanko"><span>${esc(r.ime)}<br><span class="dim">${br(r.h)} h${r.d?', dnevnice '+eur(r.d):''}<br>${daniG(r)}</span></span><span>${eur(r.iznos)}</span></div>`).join('')}<div class="gumbi"><button data-gzsalji="${q.id||'-'}">Podijeli</button></div></details>`).join('');
}
function tekstGaza(id){
  const l=poGazama(izv.ljudi).filter(q=>!id||(q.id||'-')===id),t=['TROŠAK RADA PO GAŽAMA',dat(izv.od)+' - '+dat(izv.do),''];
  for(const q of l){
    t.push(q.ime.toUpperCase()+(q.g?' ('+rasponG(q.g)+')':'')+': '+eur(q.iznos));
    for(const r of q.ljudi)t.push(r.ime+': '+br(r.h)+' h = '+eur(r.g)+(r.d?', dnevnice '+eur(r.d):'')+' ('+daniG(r)+')');
    t.push('');
  }
  if(l.length>1)t.push('SVEUKUPNO: '+eur(cent(l)));
  return t.join('\n').trim();
}

/* popis za administratora */
function crtajGaze(){
  const svi=[...gazePopis()].filter(g=>!g.s&&g.od>=pomak(danas,-90)).sort((a,b)=>a.od<b.od?-1:a.od>b.od?1:0),l=svi.filter(g=>!g.nestala),nest=svi.filter(g=>g.nestala),sad=l.filter(g=>g.do>=danas),prije=l.filter(g=>g.do<danas).reverse();
  const red=g=>{const sp=gazePopis().filter(q=>q.s===g.id);return`<div class="kart gz${g.x?' nije':''}"><div class="gl"><span>${esc(g.n)}<br><span class="dim">${rasponG(g)}${g.nestala?', obrisana iz kalendara':g.x?', nije gaža':''}${g.rucna?', dodana ručno':''}${g.kal?', u kalendaru: '+esc(g.kal):''}</span></span></div>${sp.map(q=>`<p class="dim">+ ${esc(q.n)}, ${rasponG(q)} <button class="link" data-odvoji="${q.id}">Odvoji</button></p>`).join('')}<div class="dva-l"><button class="link" data-gzu="${g.id}">Uredi</button>${g.nestala?'':`<button class="link" data-gzp="${g.id}">${g.x?'Ipak je gaža':'Nije gaža'}</button>`}${g.x?'':`<button class="link" data-gzs="${g.id}">Spoji</button>`}</div></div>`};
  const v=S.gaze&&S.gaze.uspjelo;
  $('gz-stanje').textContent=(v?'Kalendar pročitan '+vrijeme(v)+'.':'Kalendar još nije pročitan.')+(S.gaze&&S.gaze.greska?' '+S.gaze.greska:'');
  $('gz-lista').innerHTML=(l.length?'':'<p class="prazno">Još nema gaža.</p>')+(sad.length?'<h2>Danas i dalje</h2>'+sad.map(red).join(''):'')+(prije.length?'<h2>Prošle</h2>'+prije.map(red).join(''):'')
    // Obrisane u kalendaru radnici ne vide; ostaju ovdje zbog već upisanih sati.
    +(nest.length?`<details class="clan skup" id="gz-nest"><summary><b>Obrisane iz kalendara (${nest.length})</b></summary><p class="dim">Radnici ih više ne mogu odabrati. Naziv ostaje uz sate koji su na njih već upisani.</p>${nest.map(red).join('')}</details>`:'');
}
function otvoriGaze(){pokazi('gaze');crtajGaze();gazePromjena=()=>{if(ekran==='gaze')crtajGaze()};ucitajGaze(false)}
$('i-gaze').onclick=otvoriGaze;$('gz-natrag').onclick=()=>pokazi('izv');
$('gz-osvjezi').onclick=()=>{gazePromjena=()=>{if(ekran==='gaze')crtajGaze()};radi($('gz-osvjezi'),async()=>{
  // Kaže što se promijenilo, da se vidi da je kalendar stvarno pročitan.
  if(gazeRad)await gazeRad;const m=()=>new Map(gazePopis().map(g=>[g.id,g])),a=m(),v=S.gaze&&S.gaze.uspjelo;await ucitajGaze(true);if(!S.gaze)return;
  if(S.gaze.uspjelo===v)return toast(S.gaze.greska||'Kalendar je upravo pročitan. Pokušaj ponovno za pola minute.');
  const b=m(),n=[...b.values()].filter(g=>!a.has(g.id)&&!g.nestala).length,o=[...b.values()].filter(g=>g.nestala&&a.has(g.id)&&!a.get(g.id).nestala).length,i=[...b.values()].filter(g=>{const p=a.get(g.id);return p&&!g.nestala&&(p.n!==g.n||p.od!==g.od||p.do!==g.do||p.nestala)}).length;
  toast('Kalendar je osvježen: '+([n&&'novo '+n,i&&'promijenjeno '+i,o&&'obrisano '+o].filter(Boolean).join(', ')||'nema promjena')+'.');
})};
async function urediGazu(g){
  const id=g?g.id:noviId(),kal=g&&!g.rucna;let v=g?{n:g.n,od:g.od,do:g.do}:{n:'',od:danas,do:danas};
  for(;;){
    const f=await pitaj(g?'Uredi gažu':'Nova gaža',`<label class="lab" for="q-n">Naziv</label><input class="txt" id="q-n" name="n" maxlength="120" value="${esc(v.n)}" ${kal?'':'required'} autocomplete="off">${kal?'<p class="dim">Ovdje mijenjaš samo naziv u aplikaciji. Ako ga obrišeš, vraća se naziv iz kalendara. Datume promijeni u kalendaru.</p>':`<div class="dva"><div><label class="lab" for="q-od">Od</label><input class="txt" id="q-od" name="od" type="date" value="${esc(v.od)}" required></div><div><label class="lab" for="q-do">Do</label><input class="txt" id="q-do" name="do" type="date" value="${esc(v.do)}" required></div></div>`}`);
    if(!f)return;v={...v,...f};
    try{await rpc('admin_gaza',{p_id:id,p_naziv:v.n,p_od:v.od,p_do:v.do});toast('Gaža je spremljena.');return ponovoGaze()}
    catch(e){if(e instanceof Odjavljen)throw e;toast(e.message)}
  }
}
async function ponovoGaze(){if(gazeRad)await gazeRad;const j=await rpc('gaze');S.gaze={l:j.gaze,uspjelo:j.uspjelo,greska:j.greska};zapamti();if(ekran==='gaze')crtajGaze()}
$('gz-nova').onclick=()=>radi($('gz-nova'),()=>urediGazu(null));
$('gz-lista').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;const s=b.dataset,g=gazePopis().find(q=>q.id===(s.gzu||s.gzp||s.gzs||s.odvoji));if(!g)return;
  radi(b,async()=>{
    if(s.gzu)return urediGazu(g);
    if(s.gzp)await rpc('admin_gaza_prikaz',{p_id:g.id,p_skrivena:!g.x});
    if(s.odvoji)await rpc('admin_spoji_gazu',{p_id:g.id,p_u:null});
    if(s.gzs){
      const l=gazePopis().filter(q=>!q.s&&!q.x&&q.id!==g.id&&q.od>=pomak(g.od,-60)&&q.od<=pomak(g.od,60)).sort((a,b)=>Math.abs(izK(a.od)-izK(g.od))-Math.abs(izK(b.od)-izK(g.od)));
      if(!l.length)return toast('U blizini nema druge gaže.');
      const f=await pitaj('Spoji gažu',`<p><b>${esc(g.n)}</b>, ${rasponG(g)}</p><label class="lab" for="q-u">Vodi se pod</label><select class="txt" id="q-u" name="u">${l.map(q=>`<option value="${q.id}">${esc(q.n)}, ${rasponG(q)}</option>`).join('')}</select><p class="dim">Sati obje gaže zbrajaju se u jednu. Kasnije ih možeš odvojiti.</p>`,'Spoji');
      if(!f)return;await rpc('admin_spoji_gazu',{p_id:g.id,p_u:f.u});
    }
    await ponovoGaze();
  });
};

/* ---------- izrez slike: povećavanje i pomicanje ---------- */
// Vraća sliku 256 x 256 ili null ako se odustane.
function izreziSliku(f){
  return new Promise((ok,ne)=>{
    const u=URL.createObjectURL(f),i=new Image();
    i.onerror=()=>{URL.revokeObjectURL(u);ne(new Error('Ova slika se ne može otvoriti. Odaberi JPG ili PNG.'))};
    i.onload=async()=>{
      const V=280,W=i.naturalWidth,H=i.naturalHeight,min=V/Math.min(W,H),p=window.devicePixelRatio||1;let m=min,x=(V-W*m)/2,y=(V-H*m)/2;
      const c=pitaj('Namjesti sliku',`<div class="izrez"><canvas id="q-sl" width="${V*p}" height="${V*p}" tabindex="0" role="img" aria-label="Pregled slike. Strelicama pomiči, plus i minus mijenjaju veličinu."></canvas></div><label class="lab" for="q-zu">Povećanje</label><input type="range" id="q-zu" min="1" max="5" step="0.01" value="1"><p class="dim">Povuci sliku prstom, a povećaj klizačem ili s dva prsta.</p>`,'Spremi sliku');
      const k=$('q-sl'),z=$('q-zu'),t=k.getContext('2d'),prsti=new Map();
      // Slika uvijek pokriva cijeli okvir, bez praznih rubova.
      const crtaj=()=>{x=Math.min(0,Math.max(V-W*m,x));y=Math.min(0,Math.max(V-H*m,y));t.setTransform(p,0,0,p,0,0);t.fillStyle='#fff';t.fillRect(0,0,V,V);t.drawImage(i,x,y,W*m,H*m)};
      const zum=(n,a=V/2,b=V/2)=>{n=Math.min(min*5,Math.max(min,n));x=a-(a-x)*n/m;y=b-(b-y)*n/m;m=n;z.value=m/min;crtaj()};
      const uOkviru=e=>{const r=k.getBoundingClientRect();return[(e.clientX-r.left)*V/r.width,(e.clientY-r.top)*V/r.height]};
      k.onpointerdown=e=>{e.preventDefault();k.setPointerCapture(e.pointerId);prsti.set(e.pointerId,uOkviru(e))};
      k.onpointermove=e=>{
        if(!prsti.has(e.pointerId))return;const pr=[...prsti.values()],s=prsti.get(e.pointerId),n=uOkviru(e);prsti.set(e.pointerId,n);
        if(pr.length===1){x+=n[0]-s[0];y+=n[1]-s[1];return crtaj()}
        if(pr.length>2)return;const no=[...prsti.values()],r=q=>Math.hypot(q[0][0]-q[1][0],q[0][1]-q[1][1])||1,sr=q=>[(q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2],a=sr(pr),b=sr(no);
        x+=b[0]-a[0];y+=b[1]-a[1];zum(m*r(no)/r(pr),b[0],b[1]);
      };
      k.onpointerup=k.onpointercancel=e=>prsti.delete(e.pointerId);
      k.onwheel=e=>{e.preventDefault();zum(m*Math.exp(-e.deltaY/400),...uOkviru(e))};
      k.onkeydown=e=>{const d={ArrowLeft:[10,0],ArrowRight:[-10,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.key];if(d){e.preventDefault();x+=d[0];y+=d[1];crtaj()}else if(e.key==='+'||e.key==='-')zum(m*(e.key==='+'?1.1:1/1.1))};
      z.oninput=()=>zum(min*z.value);crtaj();
      const da=await c;let r=null;
      if(da){const o=document.createElement('canvas');o.width=o.height=256;const q=o.getContext('2d'),s=256/V;q.fillStyle='#fff';q.fillRect(0,0,256,256);q.imageSmoothingQuality='high';q.drawImage(i,x*s,y*s,W*m*s,H*m*s);r=o.toDataURL('image/jpeg',.85)}
      URL.revokeObjectURL(u);ok(r);
    };i.src=u;
  });
}
