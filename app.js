'use strict';
const $=id=>document.getElementById(id), txt=(id,s)=>$(id).textContent=s, msg=s=>txt('msg',s);
const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''), num=s=>norm(s).replace(/^([a-z]*)0+(?=\d)/,'$1');
const euro=v=>v==null?'Preis fehlt':v.toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const variants=['Unbestimmt','Normal','Holo','Reverse-Holo','Andere'], grades=Array.from($('grade').options,o=>o.value);
const positive=x=>Number.isFinite(x)&&x>0?Math.round(x*100)/100||null:null;
function market(p,s=''){
 const val=k=>p?.unit==='EUR'?positive(p[k+s]):null;
 const trend=val('trend'),avg=val('avg30');
 return {value:trend??avg,trend,avg,date:String(p?.updated||'').slice(0,10)}
}
function amount(c){
 const rows=(c.prints||[]).filter(x=>x.type===c.variant);
 if(c.print)return rows.find(x=>x.id===c.print)||{};
 if(rows.length===1&&positive(rows[0].value))return rows[0];
 if(c.variant==='Andere')return {};
 if(c.variant==='Unbestimmt'){
  const base=c.base?.value?c.base:positive(c.normal)||positive(c.holo)?{value:c.normal||c.holo,date:c.date}:c.prints.find(x=>x.type==='Normal'&&positive(x.value));
  return {...base,estimate:true}
 }
 const q=c.quotes?.[c.variant]||{value:c.variant==='Normal'?c.normal:c.variant==='Holo'?c.holo:null,date:c.date};
 return {...q,estimate:rows.length>1}
}
const price=c=>positive(amount(c).value);
const tier=p=>p>=50?3:p>=20?2:p>=5?1:0;
const display=c=>(price(c)&&amount(c).estimate?'≈ ':'')+euro(price(c));
function prices(d){
 const p=d.pricing?.cardmarket,v=d.variants||{},base=market(p),foil=market(p,'-holo');
 const prints=(d.variants_detailed||[]).filter(x=>x.variantId&&(!x.size||x.size==='Standard')).map((x,i)=>{
 const t=norm(x.type),type=t.includes('reverse')?'Reverse-Holo':t==='holo'?'Holo':t==='normal'?'Normal':'Andere';
 const label=[x.type,x.subtype,...(Array.isArray(x.stamp)?x.stamp:[])].filter(Boolean).join(' · ');
 return {type,id:x.variantId,label:label||'Druck '+(i+1),...market(x.pricing?.cardmarket)}
 });
 const quotes={Normal:v.normal?base:{},Holo:v.holo?(!v.normal?base:v.reverse?{}:foil):{},'Reverse-Holo':v.reverse&&!v.holo?foil:{}};
 return {prints,base,quotes,normal:quotes.Normal.value??null,holo:quotes.Holo.value??null,date:base.date}
}
const key=c=>JSON.stringify([c.id,c.variant,c.grade,c.print]);
let cards=[],db,limit=60,busy=false,editing=null,current,stream,worker,catalog,loading,queue=[];
const ready=new Promise((resolve,reject)=>{
 const r=indexedDB.open('pokescan-collection',1);
 r.onupgradeneeded=()=>r.result.createObjectStore('local');
 r.onerror=()=>reject(r.error);
 r.onsuccess=()=>{db=r.result;const q=db.transaction('local').objectStore('local').get('cards');
 q.onsuccess=()=>{cards=q.result||[];render();resolve()};q.onerror=()=>reject(q.error)}
});
ready.catch(()=>msg('Lokaler Speicher nicht verfügbar. Bitte Safari außerhalb der Privatansicht öffnen.'));
async function save(rows){
 await ready;
 const previous=cards;
 await new Promise((resolve,reject)=>{
 const tx=db.transaction('local','readwrite'),s=tx.objectStore('local'),r=s.get('cards');
 r.onsuccess=()=>{if(JSON.stringify(r.result||[])!==JSON.stringify(previous))tx.abort();else s.put(rows,'cards')};
 tx.oncomplete=resolve;tx.onabort=()=>reject(Error('Speicher voll oder in anderem Tab geändert. Bitte neu laden.'))
 });cards=rows;render();
}
function merge(rows,c){
 const same=rows.find(x=>key(x)===key(c)),qty=c.qty+(same?.qty||0);
 if(qty>999999)throw Error('Anzahl zu groß.');
 return [{...c,psa:c.psa===undefined?same?.psa:c.psa,qty},...rows.filter(x=>key(x)!==key(c))];
}
function row(parent,a,b,c,d,fn){
 const button=document.createElement('button');button.className='row';
 for(const [big,sub] of [[a,b],[c,d]]){
 const span=document.createElement('span'),sm=document.createElement('small');span.textContent=big;sm.textContent=sub;span.append(sm);button.append(span)}
 button.onclick=fn;$(parent).append(button)
}
function render(){
 let count=0,total=0,unknown=0,ids=new Map();
 for(const c of cards){count+=c.qty;ids.set(c.id,(ids.get(c.id)||0)+c.qty);if(price(c)==null)unknown+=c.qty;else total+=Math.round(price(c)*100)*c.qty}
 txt('count',count);txt('unique',ids.size);txt('total',unknown===count?'–':euro(total/100));txt('missing',unknown?unknown+' ohne Preis · Teilwert':'');
 const f=$('filter').selectedIndex,q=norm($('query').value);
 const rows=cards.filter(c=>norm([c.name,c.set,c.number,c.id,c.year,c.rarity].join(' ')).includes(q)&&(!f||(f===1?ids.get(c.id)>1:f===2?price(c)==null:c.variant===$('filter').value)));
 const sorter=[null,(a,b)=>a.name.localeCompare(b.name,'de'),(a,b)=>price(b)*b.qty-price(a)*a.qty,(a,b)=>b.qty-a.qty][$('sort').selectedIndex];
 if(sorter)rows.sort(sorter);
 txt('list',cards.length&&!rows.length?'Keine passenden Karten.':'');
 for(const c of rows.slice(0,limit))row('list',c.name,c.set+' · '+c.number+' · '+(c.prints.find(x=>x.id===c.print)?.label||c.variant),c.qty+' ×',display(c)+(c.qty>1?' / Stk.':'')+' · PSA 10 '+(positive(c.psa)?euro(c.psa):'–'),()=>show(c,true));
 $('more').hidden=rows.length<=limit
}
for(const id of ['query','filter','sort'])$(id).oninput=()=>{limit=60;render()};
$('more').onclick=()=>{limit+=60;render()};
async function api(path){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),30000);
 try{const res=await fetch('https://api.tcgdex.net/v2/de/'+path,{signal:ctrl.signal,credentials:'omit'});
 if(!res.ok)throw Error();return await res.json()}catch{throw Error('TCGdex nicht erreichbar. Internet prüfen und erneut versuchen.')}finally{clearTimeout(timer)}
}
const sets=new Map(),details=new Map();
async function setInfo(id){if(!sets.has(id))sets.set(id,await api('sets/'+encodeURIComponent(id)));return sets.get(id)}
async function getCard(id){
 if(details.has(id))return details.get(id);
 const d=await api('cards/'+encodeURIComponent(id)),v=d.variants||{};
 let year='';try{year=(await setInfo(d.set.id)).releaseDate?.slice(0,4)||''}catch{}
 const types=[v.normal&&'Normal',v.holo&&'Holo',v.reverse&&'Reverse-Holo'].filter(Boolean);
 const c={id:d.id,name:d.name,set:d.set.name,number:String(d.localId)+(d.set.cardCount?.official?'/'+d.set.cardCount.official:''),year,rarity:d.rarity||'',variant:types.length===1&&!v.firstEdition&&!v.wPromo?types[0]:variants[0],grade:'Neu',qty:1,print:"",...prices(d)};
 details.set(id,c);return c
}
function index(){
 if(catalog)return Promise.resolve(catalog);
 return loading??=Promise.all([api('cards'),api('sets')]).then(([all,list])=>{
 const map=new Map(list.map(s=>[s.id,s]));
 if(!all.length||!list.length)throw Error('Leerer Katalog.');
 return catalog=all.map(c=>{const s=map.get(c.id.slice(0,c.id.lastIndexOf('-')));
 return {...c,n:norm(c.name),no:num(c.localId),edition:s?.name||c.id,size:s?.cardCount?.official}})
 }).finally(()=>loading=null)
}
function rank(all,head,foot){
 const h=norm(head),numbers=Array.from(foot.replace(/(\d)\s*[/|]\s*(\d)/g,'$1/$2').replace(/([a-z]{2,})(?=\d{3}\/)/gi,'$1 ').matchAll(/([A-Za-z]{0,3}\d{1,4}[a-z]?)\s*[/|]\s*([a-z]{0,3}\d{1,4})/gi),m=>[num(m[1]),parseInt(m[2].replace(/\D/g,''))]);
 const found=[];
 for(const c of all){
 const name=c.n.length>=3&&h.includes(c.n),number=numbers.some(([n])=>n===c.no),both=numbers.some(([n,s])=>n===c.no&&s===Number(c.size));
 if(name||number)found.push({c,score:(name?4:0)+(both?6:number?2:0)})
 }
 found.sort((a,b)=>b.score-a.score||b.c.n.length-a.c.n.length);
 return {sure:found[0]?.score===10&&found[1]?.score!==10&&numbers.length===1,rows:found.filter(x=>x.score>=Math.min(6,found[0].score)).map(x=>x.c)}
}
let matches=[],max=30;
function results(){
 txt('results','');txt('info',matches.length?matches.length+' Treffer':'Kein Treffer. Name oder Nummer eingeben.');
 for(const c of matches.slice(0,max))row('results',c.name,c.edition,c.localId+(c.size?'/'+c.size:''),'DE',async()=>{
 if(busy)return;lock(true);
 try{txt('info','Lade Kartendaten …');const item=await getCard(c.id);$('picker').close();show(item,false)}catch(e){txt('info',e.message)}finally{lock(false)}
 });$('next').hidden=matches.length<=max
}
$('next').onclick=()=>{max+=30;results()};
function lookup(all,input){
 const parts=input.toLowerCase().replace(/\s*\/\s*/g,'/').trim().split(/\s+/).filter(Boolean);
 return parts.length?all.filter(c=>parts.every(word=>{
 const [a,b]=word.split('/'),q=norm(a);
 if(b||/^\d+$/.test(a))return c.no===num(a)&&(!b||Number(c.size)===Number(b));
 return (q.includes("energie")&&c.n.includes("energie")&&c.n.includes(q.replace(/basis|energie/g,"")))||c.n.includes(q)||norm(c.edition).includes(q)||c.no===num(a)||norm(c.id)===q
 })):[]
}
function search(){
 if(!catalog){txt('info',loading?'Katalog lädt …':'Katalog nicht verfügbar. Suche erneut öffnen.');return}
 matches=lookup(catalog,$('term').value);
 max=30;results()
}
$('term').oninput=search;
async function pick(reason='',rows=[]){
 $('term').value='';txt('reason',reason);txt('heading',reason?'Treffer prüfen':'Kartensuche');txt('results','');txt('info','Lade deutschen Katalog …');$('next').hidden=true;$('picker').showModal();
 try{await index();if($('term').value)return search();matches=rows;max=30;results();if(!reason)txt('info',catalog.length.toLocaleString('de-DE')+' Karten im deutschen Katalog')}catch(e){txt('info',e.message)}
}
$('manual').onclick=()=>{const rows=rig?.energyRows||[];if(rig)stop();pick(rows.length?'Energie · Bitte passende Edition auswählen.':'',rows)};
$('force').onclick=()=>{
 if(!rig||busy||!$('video').videoWidth)return;
 rig.reference=rig.capture();
 rig.held=true;rig.anchor=null;rig.emptyAt=null;
 signal('wait','Scanne …','Karte ruhig halten');scan($('video'),rig)
};
function show(c,existing){
 current=c;editing=existing?c:null;txt('name',c.name);txt('subtitle',c.set+' · '+c.number);txt('meta','Deutsch · '+(c.year||'Jahr unbekannt')+' · '+(c.rarity||'Seltenheit unbekannt'));
 for(const k of ['variant','grade','qty'])$(k).value=c[k];
 $('psa').value=positive(c.psa)??'';
 $('cm').href='https://www.cardmarket.com/de/Pokemon/Products/Search?searchString='+encodeURIComponent(c.name+' '+c.number.split('/')[0]);
 $('remove').hidden=!editing;printOptions(c.print);quote();$('details').showModal()
}
function printOptions(id){
 const sel=$('print');sel.replaceChildren(new Option('Nicht festgelegt',''));
 for(const x of current.prints)if(x.type===$('variant').value)sel.add(new Option(x.label,x.id));
 sel.value=id;sel.parentElement.hidden=sel.options.length<=1
}
function quote(){
 const c={...current,print:$('print').value,variant:$('variant').value},q=amount(c);
 txt('pricing','Ungegradet · '+display(c)+(price(c)?' pro Karte · '+euro(price(c)*Number($('qty').value))+' gesamt':'')+
 (q.estimate?' · Variante offen, Basiswert geschätzt':'')+'\nCardmarket · Trend '+euro(q.trend??(q.avg?null:price(c)))+' · Ø 30 Tage '+euro(positive(q.avg))+(q.date?' · '+q.date:''));
 $('sold').href='https://www.ebay.de/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw='+encodeURIComponent([c.name,c.number,'Deutsch PSA 10',c.variant==='Unbestimmt'?'':c.variant].join(' '))
}
$('variant').onchange=()=>{printOptions('');$('psa').value='';quote()};$('print').onchange=()=>{$('psa').value='';quote()};$('qty').oninput=quote;
async function add(c,old){
 await save(merge(cards.filter(x=>x!==old),c));if(!old&&price(c)>5)valuable();msg(c.name+' · '+c.number+' gespeichert · '+(c.variant==='Unbestimmt'?'Variante prüfen':c.variant)+' · '+display(c))
}
$('edit').onsubmit=async e=>{
 e.preventDefault();if(busy)return;lock(true);
 try{await add({...current,psa:positive(Number($('psa').value.replace(',','.'))),print:$('print').value,variant:$('variant').value,grade:$('grade').value,qty:Number($('qty').value)},editing);$('details').close()}catch(e){alert(e.message)}finally{lock(false);resume()}
};
$('remove').onclick=async()=>{if(!busy&&confirm('Diesen Eintrag mit allen '+editing.qty+' Exemplaren löschen?')){try{await save(cards.filter(x=>x!==editing));$('details').close();msg('Eintrag gelöscht.')}catch(e){alert(e.message)}}};
function lock(value){
 busy=value;for(const id of ['start','manual','photo','data','refresh','restore'])$(id).disabled=value;
 $('list').inert=value;
 $('force').disabled=value;if(rig){$('data').disabled=$('photo').disabled=true;$('list').inert=true}
}
function stop(){
 $('force').hidden=true;endRig();$('hands').disabled=false;lock(busy);
 stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;
 $('stop').hidden=$('frame').hidden=true;$('intro').hidden=false;txt('start','Kamera öffnen')
}
$('stop').onclick=stop;window.addEventListener('pagehide',stop);
$('start').onclick=async()=>{
 if(stream){if($('video').videoWidth)await scan($('video'));return}
 lock(true);
 try{
 $('hands').disabled=true;
 if($('sound').checked){try{audioCtx??=new AudioContext();audioCtx.resume().catch(()=>{})}catch{}}
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1920}},audio:false});
 $('video').srcObject=stream;$('stop').hidden=$('frame').hidden=false;$('intro').hidden=true;await $('video').play();txt('start','Auslösen');msg('Karte in den Rahmen legen.');index().catch(()=>{});ocr().catch(()=>{});if($('hands').checked){msg('');beginRig()}
 }catch{stop();msg('Kamera nicht verfügbar. Safari-Kamerazugriff erlauben oder Foto wählen.')}finally{lock(false)}
};
$('photo').onclick=()=>$('file').click();
$('file').onchange=e=>{queue=Array.from(e.target.files);e.target.value='';resume()};
async function resume(){
 if(!queue.length||busy||document.querySelector('dialog[open]'))return;
 const url=URL.createObjectURL(queue.shift()),img=new Image();img.src=url;lock(true);
 try{await img.decode();await scan(img)}catch{msg('Bild nicht lesbar. Bitte JPG oder PNG wählen.');lock(false);resume()}finally{URL.revokeObjectURL(url)}
}
document.querySelectorAll('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.onclose=()=>setTimeout(resume,50)});
function script(src){
 return new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>fail(Error('Bibliothek konnte nicht geladen werden.'));document.head.append(s)})
}
function ocr(){
 return worker??=(async()=>{
 if(!window.Tesseract)await script('https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js');
 return Tesseract.createWorker('deu',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/deu@1.0.0/4.0.0_best_int'})
 })().catch(e=>{worker=null;throw e})
}
function crop(img){
 const w=img.videoWidth||img.naturalWidth,h=img.videoHeight||img.naturalHeight,live=!!img.videoWidth;
 const cw=live?Math.min(w,h*63/88):w,ch=live?cw*88/63:h;
 const canvas=document.createElement('canvas');canvas.width=1300;canvas.height=Math.min(2400,Math.round(1300*ch/cw));
 const ctx=canvas.getContext('2d');ctx.drawImage(img,(w-cw)/2,(h-ch)/2,cw,ch,0,0,canvas.width,canvas.height);return canvas
}
function textLine(src,digits){
 const W=src.width,H=src.height,x=Math.round(W*(digits?.11:.14)),y=Math.round(H*(digits?.86:.01));
 const w=Math.round(W*(digits?.24:.54)),h=Math.round(H*(digits?.13:.12));
 const pix=src.getContext('2d').getImageData(x,y,w,h).data;
 const grey=new Float32Array(w*h),score=new Float32Array(h);
 for(let i=0;i<grey.length;i++)grey[i]=(pix[i*4]+2*pix[i*4+1]+pix[i*4+2])/4;
 // Prefer rows with several short dark strokes surrounded by lighter pixels.
 const d=digits?6:15;
 for(let j=0;j<h;j++)for(let i=digits?65:45;i<(digits?178:w*.68);i++){
  const k=j*w+i;
  if((grey[k-d]+grey[k+d])/2-grey[k]>32)score[j]++
 }
 const half=Math.round(H*(digits?.007:.014));
 let peak=0,best=0;
 for(let j=half;j<h-half;j++){
  let v=0;for(let i=j-half;i<=j+half;i++)v+=score[i];
  v*=1-.4*Math.abs(j/h-(digits?.48:.45));
  if(v>best){best=v;peak=j}
 }
 const top=Math.max(0,peak-Math.round(half*1.6)),bottom=Math.min(h,peak+Math.round(half*1.6));
 const band=document.createElement('canvas');band.width=w;band.height=bottom-top;
 const ctx=band.getContext('2d'),im=ctx.createImageData(w,band.height);
 for(let j=top;j<bottom;j++)for(let i=0;i<w;i++){
  const k=j*w+i;
  let bg=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)bg=Math.max(bg,grey[Math.min(h-1,Math.max(0,j+dy*half))*w+Math.min(w-1,Math.max(0,i+dx*d))]);
  const value=Math.max(0,Math.min(255,255-(bg-grey[k]-18)*5));
  const idx=((j-top)*w+i)*4;
  im.data[idx]=im.data[idx+1]=im.data[idx+2]=value;im.data[idx+3]=255
 }
 ctx.putImageData(im,0,0);
 const out=document.createElement('canvas'),scale=digits?3:1.5;
 out.width=Math.ceil(w*scale)+40;out.height=Math.ceil(band.height*scale)+40;
 const g=out.getContext('2d');g.fillStyle='white';g.fillRect(0,0,out.width,out.height);g.drawImage(band,20,20,w*scale,band.height*scale);
 return out
}
function outlineBand(gray,W,H,threshold){
 const seen=new Uint8Array(gray.length),queue=new Int32Array(gray.length);
 let best;
 for(let i=0;i<gray.length;i++){
  if(seen[i]||gray[i]<threshold)continue;
  let left=W,right=0,top=H,bottom=0,n=1;
  queue[0]=i;seen[i]=1;
  for(let j=0;j<n;j++){
   const k=queue[j],x=k%W,y=Math.floor(k/W);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   for(const z of [k-1,k+1,k-W,k+W]){
    if(!seen[z]&&gray[z]>=threshold){seen[z]=1;queue[n++]=z}
   }
  }
  const w=right-left+1,h=bottom-top+1;
  if(left===0||right===W-1||w<76||w>205||h<19||h>56||w/h<2.8||w/h>5.7||n<w*h*.19||best&&best.w>=w)continue;
  const lo=new Int32Array(w).fill(H),hi=new Int32Array(w);
  for(let j=0;j<n;j++){
   const x=queue[j]%W-left,y=Math.floor(queue[j]/W);
   lo[x]=Math.min(lo[x],y);hi[x]=Math.max(hi[x],y)
  }
  const pixels=new Uint8Array(w*h).fill(255);
  for(let x=0;x<w;x++)for(let y=lo[x];y<=hi[x];y++)
   pixels[(y-top)*w+x]=Math.max(0,Math.min(255,128+3*(gray[y*W+x+left]-threshold+14)));
  best={w,h,pixels}
 }
 return best
}
async function readOutline(worker,canvas,all,name){
 const rgba=canvas.getContext('2d').getImageData(104,Math.round(canvas.height*.85),390,Math.floor(canvas.height*.14)).data;
 const gray=new Uint8Array(rgba.length/4);
 for(let i=0;i<gray.length;i++)gray[i]=.21*rgba[i*4]+.72*rgba[i*4+1]+.07*rgba[i*4+2];
 for(const t of [115,135]){
  const band=outlineBand(gray,390,gray.length/390,t);
  if(!band)continue;
  const {w,h,pixels}=band,part=document.createElement('canvas');
  part.width=w+24;part.height=h+24;
  const ctx=part.getContext('2d'),im=ctx.createImageData(w,h);
  ctx.fillStyle='white';ctx.fillRect(0,0,w+24,h+24);
  for(let i=0;i<pixels.length;i++){
   im.data.fill(pixels[i],4*i,4*i+3);im.data[4*i+3]=255
  }
  ctx.putImageData(im,12,12);
  const out=document.createElement('canvas');out.width=part.width*2;out.height=part.height*2;
  out.getContext('2d').drawImage(part,0,0,out.width,out.height);
  const no=(await worker.recognize(out)).data.text.replace(/\s/g,'');
  if(!/^\d{2,4}\/\d{2,4}$/.test(no))continue;
  const result=rank(all,name,no);
  if(result.sure)return {name,no,result}
 }
}
async function focusRead(w,canvas,all){
 await w.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
 const name=(await w.recognize(textLine(canvas,false))).data.text.trim();
 let no='';
 try{
  await w.setParameters({tessedit_char_whitelist:'0123456789/'});
  no=(await w.recognize(textLine(canvas,true))).data.text.replace(/\s/g,'')
  if(canvas.height>=900&&norm(name).length>=3&&!rank(all,name,no).sure){
   const outlined=await readOutline(w,canvas,all,name);
   if(outlined)return outlined
  }
 }finally{await w.setParameters({tessedit_char_whitelist:''})}
 const result=rank(all,name,no);
 return {name,no,result}
}

function specialMatch(all,heads,feet){
 const names=heads.map(norm),pairs=new Set();
 for(const f of feet)for(const m of f.matchAll(/(?:^|[^\d])(\d{1,4})\s*[/|]\s*(\d{1,4})(?!\d)/g))pairs.add(num(m[1])+'/'+Number(m[2]));
 if(pairs.size!==1)return;
 const candidates=all.filter(c=>pairs.has(c.no+'/'+Number(c.size)));
 const hits=candidates.filter(c=>{
  if(c.n.endsWith('ex')&&c.n.length>=6){
   const base=c.n.slice(0,-2);
   return names.some(n=>n.includes(base))&&!candidates.some(x=>x.id!==c.id&&x.n.includes(base))
  }
  if(c.n.includes('energie')){
   const type=c.n.replace(/basis|energie/g,'');
   return type.length>=3&&names.some(n=>n.includes(type)&&n.includes('energie'))
  }
  return false
 });
 if(hits.length===1)return {sure:true,rows:hits}
}
async function foilRead(w,src){
 async function strip(top,height,inverted,mode){
  const part=document.createElement('canvas');
  part.width=src.width;part.height=Math.floor(src.height*height);
  const ctx=part.getContext('2d');ctx.drawImage(src,0,-Math.floor(src.height*top));
  const image=ctx.getImageData(0,0,part.width,part.height),pixels=image.data;
  for(let y=0;y<part.height;y+=64)for(let x=0;x<part.width;x+=96){
   const endX=Math.min(part.width,x+96),endY=Math.min(part.height,y+64);
   let lo=255,hi=0;
   for(let j=y;j<endY;j++)for(let i=x;i<endX;i++){
    const k=4*(j*part.width+i),v=Math.min(pixels[k],pixels[k+1],pixels[k+2]);
    lo=Math.min(lo,v);hi=Math.max(hi,v);pixels[k]=v
   }
   for(let j=y;j<endY;j++)for(let i=x;i<endX;i++){
    const k=4*(j*part.width+i);
    const v=(inverted?hi-pixels[k]:pixels[k]-lo)*255/Math.max(32,hi-lo);
    pixels[k]=pixels[k+1]=pixels[k+2]=hi-lo<20?255:v
   }
  }
  ctx.putImageData(image,0,0);
  await w.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:''});
  return (await w.recognize(part)).data.text
 }
 return [await strip(.015,.102,true,'7'),await strip(0,.19,false,'11'),await strip(.855,.145,true,'11')]
}
async function scan(img,session=null){
 if(session){
  session.attempts++;
  txt('attempt','Dauerscan · Versuch '+session.attempts+' · '+session.saved+' gespeichert');
 }
 lock(true);msg('Lade Texterkennung und Katalog …');let timer;
 try{
 const canvas=crop(img);
 const task=async()=>{
 const [w,all]=await Promise.all([ocr().catch(()=>{throw Error('Texterkennung konnte nicht geladen werden.')}),index()]);msg('Lese Name und Nummer …');
 const focus=await focusRead(w,canvas,all);
 if(focus.result.sure)return [focus.result,100,100];
 await w.setParameters({tessedit_pageseg_mode:'11'});
 const read=async(top,height)=>(await w.recognize(canvas,{rectangle:{left:0,top:Math.floor(canvas.height*top),width:canvas.width,height:Math.floor(canvas.height*height)}})).data;
 let head=await read(0,.23),foot=await read(.76,.24);
 const firstHead=head.text,firstFoot=foot.text;
 let r=rank(all,head.text,foot.text);
 if(!r.sure){
  const strip=async(x,y,width,height,mode)=>{
   const part=document.createElement('canvas');
   part.width=Math.round(width*canvas.width);part.height=Math.round(height*canvas.height);
   part.getContext('2d').drawImage(canvas,-Math.round(canvas.width*x),-Math.round(canvas.height*y));
   await w.setParameters({tessedit_pageseg_mode:mode});
   return (await w.recognize(part)).data
  };
  const title=await strip(.054,.026,.72,.105,'7');
  if(!/\d\s*[/|]\s*\w*\d/.test(foot.text)||foot.confidence<55){
   const bottom=await strip(.01,.86,.98,.14,'6');
   if(/\d\s*[/|]\s*\w*\d/.test(bottom.text))foot=bottom
  }
  const retry=rank(all,title.text,foot.text);
  r=rank(all,head.text,foot.text);
  if(retry.sure&&(!r.sure||title.confidence>head.confidence)||!r.sure&&retry.rows.length&&(!r.rows.length||retry.rows.length<r.rows.length)){
   head=title;r=retry
  }
 }
 if(!r.sure){
  await w.setParameters({tessedit_pageseg_mode:'6'});const band=await read(0,.14);
  const titleText=head.text+' '+band.text;
  const combined=rank(all,titleText,foot.text);
  if(combined.sure){r=combined;head={text:titleText,confidence:band.confidence}}
  else head={...head,text:titleText};
 }
 if(!r.sure){
  await w.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:'0123456789/'});
  try{
   const corner=(await w.recognize(canvas,{rectangle:{left:0,top:Math.floor(canvas.height*.855),width:620,height:Math.floor(canvas.height*.14)}})).data;
   const candidate=rank(all,head.text,corner.text);
   if(candidate.sure&&!/\d\s*\/\s*\d/.test(foot.text)){r=candidate;foot=corner}
  }finally{await w.setParameters({tessedit_char_whitelist:''})}
 }
 if(!r.sure){
  const names=[focus.name,head.text],numbers=[focus.no,foot.text];
  const found=new Map();
  for(const a of names)for(const b of numbers){const match=rank(all,a,b);if(match.sure)found.set(match.rows[0].id,match)}
  if(found.size===1)r=found.values().next().value;
  if(focus.name)head.text=focus.name;
  if(focus.no.includes('/'))foot.text=focus.no
 }
 if(!r.sure){
  const names=[firstHead,head.text,focus.name],feet=[firstFoot,foot.text,focus.no];
  const early=specialMatch(all,names,feet);
  if(early)r=early;
  else{
   const [light,dark,small]=await foilRead(w,canvas);
   names.push(light,dark);feet.push(small);
   const hits=new Map();
   for(const f of feet){
    const hit=rank(all,names.join(' | '),f);
    if(hit.sure)hits.set(hit.rows[0].id,hit)
   }
   if(hits.size===1)r=hits.values().next().value;
   else if(!hits.size)r=specialMatch(all,names,feet)||r;
  }
  const combined=names.join(' ');
  if(!r.sure&&/energie/i.test(combined)&&!feet.some(f=>/\d\s*\/\s*\d/.test(f))){
   const type=['pflanze','feuer','wasser','elektro','blitz','psycho','kampf','finsternis','metall','fee'].find(t=>norm(combined).includes(t));
   const energy=all.filter(c=>c.n.includes('energie')&&(!type||c.n.includes(type)));
   if(energy.length){r.rows=energy;if(session)session.energyRows=energy}
   r.note='Energie erkannt · Edition unklar. Im Katalog auswählen.';
   return [r,0,0]
  }
 }
 r.note='Gelesen · '+(head.text.trim().replace(/\s+/g,' ').slice(0,42)||'Name unklar')+' · '+(foot.text.match(/[a-z]*\d+[a-z]?\s*[/|]\s*[a-z]*\d+/i)?.[0]||'Nummer unklar');
 return [r,head.confidence,foot.confidence]
 };
 const [r,h,f]=await Promise.race([task(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Zeitüberschreitung bei der Erkennung.')),75000)})]);
 if(session&&rig!==session)return;
 if(r.sure&&($('series').checked||session)){
 if(session&&session.lastId===r.rows[0].id){
  session.success=true;msg('Gleiche Karte bereits gezählt.');
  signal('ok','Bereits gezählt','Für ein identisches Exemplar kurz den leeren Halter zeigen.');return
 }
 const item=await getCard(r.rows[0].id);
 if(session&&rig!==session)return;
 await add(item,null);
 if(session){session.energyRows=null;finishRig(session,item)}
 }
 else if(session&&session.reference?.edge<4.2&&session.reference?.contrast<19&&!r.rows.length){
  signal('ready','Karte einlegen','Automatische Wiederholung aktiv');msg('')
 }
 else if(session){msg('Unsicher · '+r.note);finishRig(session,null,r.note)}
 else{msg('');await pick(r.sure?'Bitte Karte bestätigen.':'Unsichere Erkennung. '+r.note,r.rows)}
 }catch(e){worker?.then(w=>w.terminate()).catch(()=>{});worker=null;if(session){msg(e.message);finishRig(session,null,e.message||'Texterkennung nicht geladen');return}msg('Scan nicht abgeschlossen.');await pick('Scan fehlgeschlagen. '+e.message+' Bitte manuell suchen.')}
 finally{if(session)session.due=performance.now()+2000;clearTimeout(timer);lock(false);resume()}
}
let rig=null,audioCtx;
function signal(state,title,hint){
 const box=$('signal');box.dataset.state=state;box.textContent=title;
 const desc=document.createElement('small');desc.textContent=hint;box.append(desc)
}
window.addEventListener('click',()=>{
 if($('sound').checked)try{audioCtx??=new AudioContext();if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{})}catch{}
},true);
function valuable(){
 if(!audioCtx||!$('sound').checked)return;
 try{for(const delay of [0,.16,.32]){
 const o=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime+delay;
 o.frequency.value=1350;g.gain.setValueAtTime(.14,t);g.gain.exponentialRampToValueAtTime(.0001,t+.14);
 o.connect(g);g.connect(audioCtx.destination);o.start(t);o.stop(t+.15)
 }}catch{}
}
function beep(ok){
 if(!audioCtx||!$('sound').checked)return;
 try{const o=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime;
 o.frequency.value=ok?980:310;g.gain.setValueAtTime(.09,t);g.gain.exponentialRampToValueAtTime(.0001,t+(ok?.18:.45));o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(t+.5)}catch{}
}
function sample(v,ctx){
 const w=v.videoWidth,h=v.videoHeight,cw=Math.min(w,h*63/88),ch=cw*88/63;
 ctx.drawImage(v,(w-cw*.87)/2,(h-ch*.88)/2,cw*.87,ch*.88,0,0,42,58);
 const p=ctx.getImageData(0,0,42,58).data,a=new Float32Array(42*58);
 let sum=0,sq=0,edge=0;
 for(let i=0;i<a.length;i++){
 const j=i*4,y=a[i]=.299*p[j]+.587*p[j+1]+.114*p[j+2];
 sum+=y;sq+=y*y;if(i%42)edge+=Math.abs(y-a[i-1]);if(i>=42)edge+=Math.abs(y-a[i-42])
 }
 return {a,mean:sum/a.length,contrast:Math.sqrt(Math.max(0,sq/a.length-(sum/a.length)**2)),edge:edge/(2*a.length)}
}
function diff(a,b){
 let d=0;for(let i=0;i<a.a.length;i++)d+=Math.abs(a.a[i]-b.a[i]);return d/a.a.length
}
function changed(a,b){
 if(!a)return true;
 let total=0,art=0,count=0;
 const delta=a.mean-b.mean;
 for(let i=0;i<a.a.length;i++){
 const v=Math.abs(a.a[i]-b.a[i]-delta);
 total+=v;
 if(i>=42*5&&i<42*26){art+=v;count++}
 }
 return total/a.a.length>16||art/count>19
}
function trigger(r,s,t){
 const event=detect(r,s,t);
 if(event==='scan'||t>=r.due){
  r.held=true;r.reference=s;r.pending=null;r.anchor=null;r.emptyAt=null;
  return 'scan'
 }
 return event
}
function detect(r,s,t){
 const empty=s.edge<4.2&&s.contrast<19;
 if(!r.started){r.started=true;if(empty)return 'ready'}
 const present=s.edge>=4.5&&s.contrast>=13;
 if(r.held){
  if(empty){
   r.pending=null;r.emptyAt??=t;
   if(t-r.emptyAt<190)return;
   r.held=false;if(r.wasCard)r.lastId=null;r.wasCard=false;r.reference=null;r.emptyAt=null;r.anchor=null;return 'ready'
  }
  r.emptyAt=null;
  if(!present||!changed(r.reference,s)){r.pending=null;return}
  if(!r.pending||diff(s,r.pending)>7){r.pending=s;r.since=t;return}
  if(t-r.since<480)return;
  r.reference=s;r.pending=null;return 'scan'
 }
 if(!present){const was=r.anchor;r.anchor=null;if(was||!r.ready){r.ready=true;return 'ready'}return}
 if(!r.anchor||diff(r.anchor,s)>7){r.anchor=s;r.since=t;return 'align'}
 if(t-r.since<480)return;
 r.reference=s;r.held=true;r.anchor=null;return 'scan'
}
async function awake(r){
 try{const token=await navigator.wakeLock?.request('screen');if(rig===r)r.wake=token;else token?.release()}catch{}
}
function beginRig(){
 const c=document.createElement('canvas');c.width=42;c.height=58;
 const ctx=c.getContext('2d',{willReadFrequently:true}),r=rig={saved:0,skipped:0,attempts:0,due:performance.now()+1400};
 $('attempt').hidden=false;txt('attempt','Dauerscan · Kamera startet …');$('force').hidden=false; $('scanner').classList.add('running');$('signal').hidden=false;
 $('start').hidden=$('photo').hidden=true;
 $('scanner').scrollIntoView({block:'start'});awake(r);
 signal('wait','Kamera aktiv','Karte ruhig im Rahmen halten');
 const v=$('video');r.capture=()=>sample(v,ctx);
 r.loop=setInterval(()=>{
 if(busy||document.hidden||v.readyState<2||!v.videoWidth||document.querySelector('dialog[open]'))return;
 const frame=sample(v,ctx),now=performance.now();
 if(frame.edge>=4.5&&frame.contrast>=13)r.wasCard=true;
 const event=trigger(r,frame,now);
 txt('attempt','Dauerscan · '+r.saved+' gespeichert · Versuch '+(r.attempts+1)+' in '+Math.max(0,Math.ceil((r.due-now)/1000))+' s');
 if(event==='ready'){r.success=false;r.warned=false;} if(event==='ready')signal('ready','Bereit · Karte einlegen',r.saved+' gespeichert · '+r.skipped+' unsicher');
 if(event==='align')signal('wait','Karte ruhig liegen lassen','Automatische Aufnahme …');
 if(event==='scan'){
 signal('wait','Scanne …','Karte bis zum Signal liegen lassen.');
 scan(v,r)
 }
 },100)
}
function finishRig(r,c,reason){
 if(rig!==r)return;
 r.success=!!c;if(c){r.warned=false;r.lastId=c.id;r.saved++;signal('ok','✓ '+c.name+' · '+c.number,(price(c)>5?'★ ':'')+display(c)+' · Neu · Nächste Karte')}
 else{if(!r.warned)r.skipped++;signal('skip','Neuer Versuch in 2 s',reason);if(r.warned)return;r.warned=true}
 if(!c||!(price(c)>5))beep(!!c)
}
function endRig(){
 if(!rig)return;
 const r=rig;$('attempt').hidden=true;rig=null;clearInterval(r.loop);r.wake?.release();
 $('scanner').classList.remove('running');$('signal').hidden=true;
 $('start').hidden=$('photo').hidden=false;
 msg(r.saved+' gespeichert · '+r.skipped+' zur Seite gelegt')
}
window.addEventListener('pageshow',()=>{if(rig)awake(rig)});
document.onvisibilitychange=()=>{if(rig&&!document.hidden){rig.anchor=null;rig.emptyAt=null;awake(rig)}};
function mode(){
 if($('hands').checked)$('series').checked=true;
 $('sound').disabled=false;
 txt('guide',$('hands').checked?'Dauerscan aktiv. Nach Grün die nächste Karte einlegen. Eindeutige Treffer werden als „Neu“ gespeichert.':$('series').checked?'Eindeutige Treffer direkt als „Neu“ speichern.':'Jede Karte vor dem Speichern prüfen.')
}
$('hands').onchange=mode;
$('series').onchange=()=>{if(!$('series').checked)$('hands').checked=false;mode()};

$('data').onclick=()=>$('help').showModal();
function download(blob,ext){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='PokeScan-'+new Date().toISOString().slice(0,10)+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('backup').onclick=()=>download(new Blob([JSON.stringify({pokescan:1,cards})],{type:'application/json'}),'.json');
function valid(c){
 return c&&(c.psa==null||positive(c.psa))&&typeof c.print==='string'&&Array.isArray(c.prints)&&c.prints.every(x=>x&&typeof x.id==='string'&&typeof x.label==='string'&&typeof x.date==='string'&&variants.includes(x.type)&&(x.value===null||Number.isFinite(x.value)&&x.value>0))&&['id','name','number','set','year','rarity','date'].every(k=>typeof c[k]==='string'&&c[k].length<300)&&/^[\w.-]+$/.test(c.id)&&c.name&&variants.includes(c.variant)&&grades.includes(c.grade)&&Number.isInteger(c.qty)&&c.qty>0&&c.qty<=999999&&[c.normal,c.holo].every(x=>x===null||Number.isFinite(x)&&x>0)
}
$('restore').onclick=()=>$('import').click();
$('import').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{const b=JSON.parse(await file.text());
 if(b.pokescan!==1||!Array.isArray(b.cards)||!b.cards.every(valid)||new Set(b.cards.map(key)).size!==b.cards.length)throw Error('Ungültige Sicherung.');
 if(confirm('Die aktuelle Sammlung durch '+b.cards.length+' gesicherte Einträge ersetzen?')){await save(b.cards);txt('progress','Sammlung wiederhergestellt.')}}
 catch(e){txt('progress','Import fehlgeschlagen. '+e.message)}
};
$('refresh').onclick=async()=>{
 lock(true);details.clear();let failed=0,i=0;const cache=new Map();
 try{for(const id of new Set(cards.map(c=>c.id))){
 if(!$('help').open)break;
 txt('progress','Aktualisiere Karte '+(++i)+' von '+new Set(cards.map(c=>c.id)).size+' … Schließen zum Stoppen.');
 try{cache.set(id,prices(await api('cards/'+encodeURIComponent(id))))}catch{failed++;if(failed>=3)break}
 await new Promise(r=>setTimeout(r,220))
 }
 await save(cards.map(c=>({...c,...cache.get(c.id)})));txt('progress',cache.size+' aktualisiert. '+failed+' Abrufe fehlgeschlagen. Übrige Werte unverändert.')}
 catch(e){alert(e.message)}finally{lock(false)}
};
$('excel').onclick=async()=>{
 try{if(!window.XLSX)await script('https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js');
 const rows=[['Name','Edition','Jahr','Nummer','Sprache','Seltenheit','Variante','Druck','Zustand','Anzahl','Ungegradet EUR/Stk.','Wert EUR','PSA 10 EUR (manuell)','Cardmarket Trend','CM Ø 30 Tage','Preisstand','Bewertung','TCGdex-ID'],...cards.map(c=>{
 const q=amount(c),p=price(c);
 return [c.name,c.set,c.year,c.number,'Deutsch',c.rarity,c.variant,c.prints.find(x=>x.id===c.print)?.label||'',c.grade,c.qty,p??'Fehlt',p==null?'':Math.round(p*100)*c.qty/100,positive(c.psa)??'Fehlt',positive(q.trend)??(q.avg?null:p)??'Fehlt',positive(q.avg)??'Fehlt',q.date||'',!p?'Preis fehlt':q.estimate?'Basiswert geschätzt':'Cardmarket',c.id]
 })];
 const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=[28,32,9,16,12,24,18,32,18,10,23,15,25,22,18,16,24,20].map(wch=>({wch}));ws['!autofilter']={ref:ws['!ref']};
 rows.forEach((row,r)=>row.forEach((v,col)=>{
 const cell=ws[XLSX.utils.encode_cell({r,c:col})];if(!cell)return;
 const rgb=r?['FFFFFF','C9F5DD','CFE4FF','FFDB82'][tier(row[10])]:'192E4C';
 cell.s={fill:{patternType:'solid',fgColor:{rgb}},font:{bold:!r||col===10,color:{rgb:r?'192E4C':'FFFFFF'}}};
 if(col>=10&&col<=14&&typeof v==='number')cell.z='0.00 "€"'
 }));
 XLSX.utils.book_append_sheet(wb,ws,'Sammlung');download(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'.xlsx')
 }catch(e){txt('progress','Excel-Export fehlgeschlagen. '+e.message)}
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});


