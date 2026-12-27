/* Izvoz u Excel (.xlsx) bez vanjskih biblioteka: .xlsx je ZIP s nekoliko XML datoteka. */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function zip(datoteke){
  const e=new TextEncoder(),dijelovi=[],popis=[];let mjesto=0;
  for(const[ime,tekst]of datoteke){
    const n=e.encode(ime),b=e.encode(tekst);let c=0xFFFFFFFF;for(const x of b)c=CRC[(c^x)&255]^(c>>>8);c=(c^0xFFFFFFFF)>>>0;
    const zag=(duljina,potpis,pocetak)=>{const v=new DataView(new ArrayBuffer(duljina));v.setUint32(0,potpis,true);let p=pocetak;
      for(const x of[20,0x800,0,0,0x21]){v.setUint16(p,x,true);p+=2}
      v.setUint32(p,c,true);v.setUint32(p+4,b.length,true);v.setUint32(p+8,b.length,true);v.setUint16(p+12,n.length,true);return v};
    const l=zag(30,0x04034b50,4),s=zag(46,0x02014b50,6);s.setUint16(4,20,true);s.setUint32(42,mjesto,true);
    dijelovi.push(new Uint8Array(l.buffer),n,b);popis.push(new Uint8Array(s.buffer),n);mjesto+=30+n.length+b.length;
  }
  const k=new DataView(new ArrayBuffer(22)),v=popis.reduce((a,x)=>a+x.length,0);
  k.setUint32(0,0x06054b50,true);k.setUint16(8,datoteke.length,true);k.setUint16(10,datoteke.length,true);k.setUint32(12,v,true);k.setUint32(16,mjesto,true);
  const sve=[...dijelovi,...popis,new Uint8Array(k.buffer)],r=new Uint8Array(sve.reduce((a,x)=>a+x.length,0));let p=0;for(const x of sve){r.set(x,p);p+=x.length}return r;
}
const xml=t=>String(t??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const slovo=i=>(i>25?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26);
const danExcela=k=>Math.round((Date.UTC(...k.split('-').map((x,i)=>+x-(i===1?1:0)))-Date.UTC(1899,11,30))/864e5);
// listovi: [{ime, stupci:[[naslov, širina, vrsta]], redovi:[[...]], zbroj}]; vrsta: t tekst, d datum, h sati, e euro, i cijeli broj
function xlsx(listovi){
  const STIL={t:1,d:2,h:3,e:4,i:5},P='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',M='http://schemas.openxmlformats.org/',NS=M+'spreadsheetml/2006/main',RN=M+'officeDocument/2006/relationships';
  const list=l=>{
    const red=(n,c)=>`<row r="${n}">${c}</row>`,cel=(a,v,vr,s)=>v===null||v===undefined||v===''?`<c r="${a}" s="${s}"/>`:vr==='t'?`<c r="${a}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`:`<c r="${a}" s="${s}"><v>${vr==='d'?danExcela(v):+v}</v></c>`;
    const zadnji=l.redovi.length+1,x=slovo(l.stupci.length-1);
    let r=red(1,l.stupci.map((s,i)=>cel(slovo(i)+1,s[0],'t',6)).join(''))+l.redovi.map((d,j)=>red(j+2,d.map((v,i)=>cel(slovo(i)+(j+2),v,l.stupci[i][2],STIL[l.stupci[i][2]])).join(''))).join('');
    if(l.zbroj&&l.redovi.length)r+=red(zadnji+1,l.stupci.map((s,i)=>{const a=slovo(i),c=a+(zadnji+1);if(!i)return cel(c,'Ukupno','t',7);if(s[2]==='t'||s[2]==='d')return cel(c,'','t',7);
      return`<c r="${c}" s="${{h:8,e:9,i:10}[s[2]]}"><f>SUM(${a}2:${a}${zadnji})</f><v>${l.redovi.reduce((q,d)=>q+Math.round(+(d[i]||0)*100),0)/100}</v></c>`}).join(''));
    return P+`<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${l.stupci.map((s,i)=>`<col min="${i+1}" max="${i+1}" width="${s[1]}" customWidth="1"/>`).join('')}</cols><sheetData>${r}</sheetData><autoFilter ref="A1:${x}${zadnji}"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`.replace('<sheetViews>','<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews>');
  };
  const obrub='<border><left/><right/><top/><bottom/><diagonal/></border>',xf=(b,n,f,p,o='')=>`<xf numFmtId="${n}" fontId="${b}" fillId="${f}" borderId="${p}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${o}/></xf>`;
  const stilovi=P+`<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="d\\.\\ m\\.\\ yyyy\\."/><numFmt numFmtId="165" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC247"/></patternFill></fill></fills><borders count="2">${obrub}<border><left/><right/><top style="thin"><color auto="1"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0,0,0,0,' wrapText="1"')+xf(0,164,0,0,' horizontal="left"')+xf(0,2,0,0)+xf(0,165,0,0)+xf(0,1,0,0)+xf(1,0,2,0,' wrapText="1"')+xf(1,0,0,1)+xf(1,2,0,1)+xf(1,165,0,1)+xf(1,1,0,1)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zip([
    ['[Content_Types].xml',P+`<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${listovi.map((l,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',P+`<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',P+`<workbook xmlns="${NS}" xmlns:r="${RN}"><sheets>${listovi.map((l,i)=>`<sheet name="${xml(l.ime)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets><definedNames>${listovi.map((l,i)=>`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(l.ime)}'!$A$1:$${slovo(l.stupci.length-1)}$${l.redovi.length+1}</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels',P+`<Relationships xmlns="${M}package/2006/relationships">${listovi.map((l,i)=>`<Relationship Id="rId${i+1}" Type="${RN}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${listovi.length+1}" Type="${RN}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',stilovi],...listovi.map((l,i)=>[`xl/worksheets/sheet${i+1}.xml`,list(l)])]);
}
// U APK-u se otvara Androidov odabir mjesta za spremanje, a u pregledniku se datoteka preuzme. Vraća true kad je spremljeno.
const VRSTA_XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';let javiSpremanje=null;
window.spremljeno=ok=>{const f=javiSpremanje;javiSpremanje=null;if(f)f(ok)};
function spremiDatoteku(ime,b){
  if(window.Native){
    if(!Native.spremi)throw new Error('Za Excel instaliraj najnoviji APK ili otvori aplikaciju u pregledniku.');
    let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));
    return new Promise(ok=>{window.spremljeno(false);javiSpremanje=ok;Native.spremi(ime,VRSTA_XLSX,btoa(s))});
  }
  const a=document.createElement('a'),u=URL.createObjectURL(new Blob([b],{type:VRSTA_XLSX}));a.href=u;a.download=ime;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);return Promise.resolve(true);
}
const listDana=(dani,ime)=>({ime:'Po danima',stupci:[['Datum',14,'d'],['Dan',12,'t'],['Ime',22,'t'],['Gaža, vrijeme',30,'t'],['Koja gaža',28,'t'],['Gaža h',10,'h'],['Skladište, vrijeme',30,'t'],['Skladište h',12,'h'],['Dnevnica',18,'t'],['Zemlja',14,'t'],['Osigurani obroci',12,'i'],['Gaža €',12,'e'],['Skladište €',12,'e'],['Dnevnica €',12,'e'],['Ukupno €',13,'e'],['Opis',34,'t'],['Upozorenje',20,'t']],
  zbroj:true,redovi:[...dani].sort((a,b)=>a.datum<b.datum?-1:a.datum>b.datum?1:ime(a).localeCompare(ime(b),'hr')).map(x=>[x.datum,DANI[izK(x.datum).getDay()],ime(x),popisT(x.g_vr).map(vrOpis).join('; '),gazeDana(x),x.g,popisT(x.s_vr).map(vrOpis).join('; '),x.s,x.dt?TRAJ[x.dt]:'',x.dt?zemlja(x.dz):'',x.dt?x.obroci||0:'',x.iznos_g,x.iznos_s,x.iznos_d,x.iznos,x.napomena,x.bez_cijene?'nedostaje cijena':''])});
const listTroskova=(l,ime,status)=>({ime:'Troškovi',zbroj:!status,stupci:[['Datum',14,'d'],['Ime',22,'t'],['Opis',44,'t'],['Iznos €',13,'e'],...(status?[['Status',18,'t']]:[])],redovi:[...l].sort((a,b)=>a.datum<b.datum?-1:1).map(t=>[t.datum,ime(t),t.opis,t.iznos,...(status?[ST[t.status]]:[])])});
const STUPCI_ZBROJA=[['Ime',22,'t'],['Gaža h',11,'h'],['Skladište h',12,'h'],['Ukupno h',11,'h'],['Pune dnevnice',11,'i'],['Pola dnevnice',11,'i'],['Gaža €',13,'e'],['Skladište €',13,'e'],['Dnevnice €',13,'e'],['Odobreni troškovi €',13,'e'],['Zarađeno €',14,'e']];
function redZbroja(ime,dani,tr){const u=zbroji(dani,tr),[g,s,d]=poKat({dani});return[ime,u.g,u.s,sati(u),u.puna,u.pola,g,s,d,u.t,cent([...dani,...tr])]}
// Odabrani korisnici i razdoblje iz izvještaja.
const listGaza=ljudi=>({ime:'Po gažama',zbroj:true,stupci:[['Gaža',32,'t'],['Datum od',14,'d'],['Datum do',14,'d'],['Ime',22,'t'],['Sati',10,'h'],['Gaža €',13,'e'],['Dnevnice €',13,'e'],['Ukupno €',14,'e']],redovi:poGazama(ljudi).flatMap(q=>q.ljudi.map(r=>[q.ime,q.g?q.g.od:'',q.g?q.g.do:'',r.ime,r.h,r.g,r.d,r.iznos]))});
// Izvještaj po gažama: jedan red po gaži, a na drugom listu po osobama.
async function excelGaza(){
  const b=xlsx([{ime:'Gaže',zbroj:true,stupci:[['Gaža',32,'t'],['Datum od',14,'d'],['Datum do',14,'d'],['Ljudi',10,'i'],['Sati',10,'h'],['Gaža €',13,'e'],['Dnevnice €',13,'e'],['Ukupno €',14,'e']],
    redovi:poGazama(izv.ljudi).map(q=>[q.ime,q.g?q.g.od:'',q.g?q.g.do:'',q.ljudi.length,q.h,cent(q.ljudi.map(r=>({iznos:r.g}))),cent(q.ljudi.map(r=>({iznos:r.d}))),q.iznos])},{...listGaza(izv.ljudi),ime:'Po osobama'}]);
  if(await spremiDatoteku(`RMS gaže ${izv.od} do ${izv.do}.xlsx`,b))toast('Excel je spremljen.');
}
async function excelIzvjestaja(){
  const ime=x=>izv.ljudi.find(p=>p.id===x.radnik).ime;
  const b=xlsx([{ime:'Zbroj',stupci:STUPCI_ZBROJA,zbroj:true,redovi:izv.ljudi.map(p=>redZbroja(p.ime,p.dani,p.tr))},listGaza(izv.ljudi),listDana(izv.ljudi.flatMap(p=>p.dani),ime),listTroskova(izv.ljudi.flatMap(p=>p.tr),ime)]);
  if(await spremiDatoteku(`RMS radni sati ${izv.od} do ${izv.do}.xlsx`,b))toast('Excel je spremljen.');
}
// Svi podaci svih ljudi, bez lozinki i slika.
async function sigurnosnaKopija(){
  await ponovoGaze();
  const[iz,st,e]=[await rpc('admin_izvjestaj',{p_od:'2000-01-01',p_do:danas}),await rpc('admin_stanje'),await rpc('admin_ekipa')],tr=[],zah=[];
  for(const p of e.ljudi){const x=await rpc('profil',{p_id:p.id});tr.push(...x.svi_troskovi);zah.push(...x.zahtjevi)}
  const imena=new Map(e.ljudi.map(p=>[p.id,p.ime+(p.obrisan?' (obrisan)':'')])),ime=x=>imena.get(x.radnik)||'';
  const b=xlsx([
    {ime:'Zbroj',stupci:[...STUPCI_ZBROJA,['Isplaćeno €',14,'e'],['Stanje €',14,'e']],zbroj:true,redovi:e.ljudi.map(p=>{const s=st.ljudi.find(x=>x.id===p.id)||{isplaceno:0,stanje:0};return[...redZbroja(ime({radnik:p.id}),iz.dani.filter(x=>x.radnik===p.id),iz.troskovi.filter(x=>x.radnik===p.id)),s.isplaceno,s.stanje]})},
    listGaza(e.ljudi.map(p=>({id:p.id,ime:ime({radnik:p.id}),dani:iz.dani.filter(x=>x.radnik===p.id)}))),listDana(iz.dani,ime),listTroskova(tr,ime,true),
    {ime:'Isplate',stupci:[['Datum',14,'d'],['Ime',22,'t'],['Iznos €',13,'e'],['Napomena',36,'t'],['Upisao/la',22,'t'],['Stornirano',22,'t']],redovi:[...st.isplate].reverse().map(i=>[i.datum,ime(i),i.iznos,i.napomena,i.upisao_ime,i.stornirano?'da, '+(i.stornirao_ime||''):''])},
    {ime:'Zahtjevi koji čekaju',stupci:[['Datum',14,'d'],['Ime',22,'t'],['Upis',50,'t'],['Opis',34,'t'],['Razlog',40,'t']],redovi:zah.map(z=>[z.datum,ime(z),opis(z),z.napomena,z.razlog])},
    {ime:'Cijene',stupci:[['Za koga',22,'t'],['Vrsta',14,'t'],['Zemlja',16,'t'],['Vrijedi od',14,'d'],['Iznos €',13,'e']],redovi:e.cijene.map(c=>[c.radnik?ime(c):'Svi (opća)',c.kategorija==='g'?'Gaža':c.kategorija==='s'?'Skladište':'Dnevnica',c.zemlja?zemlja(c.zemlja):'',c.od,c.iznos])},
    {ime:'Ljudi',stupci:[['Ime',22,'t'],['E-mail',32,'t'],['Status',18,'t']],redovi:e.ljudi.map(p=>[p.ime,p.email,stanjeOsobe(p)])}]);
  if(!await spremiDatoteku(`RMS sigurnosna kopija ${danas}.xlsx`,b))return;
  S.kopija=danas;zapamti();crtajKopiju();toast('Sigurnosna kopija je spremljena.');
}
function crtajKopiju(){$('kopija-kad').textContent=S.kopija?'Zadnja kopija s ovog uređaja: '+dat(S.kopija):'S ovog uređaja još nije napravljena kopija.'}
$('kopija').onclick=()=>radi($('kopija'),sigurnosnaKopija);

/* ---------- pokretanje aplikacije ---------- */
if(CFG.kljuc==='JAVNI-KLJUC'){pokazi('prijava');toast('Aplikacija još nije povezana s bazom (config.js).')}
else if(S.sesija&&S.ja&&S.ja.aktivan){dan=danas;mj=danas.slice(0,7);pokazi(jeAdmin()?'novosti':'dan');ucitajSlike();osvjezi()}
else start();
pocetniCilj();
if(uApk)Native.radi(); // zadnji red: sve iznad se učitalo bez greške
