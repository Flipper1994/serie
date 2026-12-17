const { PassThrough, pipeline } = require('node:stream');
const MB = 1024*1024;
const listen = new Map(), daten = new Map();
let bytes=0, reserviert=0, fehler=0, treffer=0, mbps=0, abbrueche=0;
const stand = () => ({ bytes, reserviert, fehler, treffer, mbps, abbrueche });
function werbung(url,groesse) {
  return /(?:^|[/.=_-])(preroll|vast|adserver|ads|doubleclick|popads|exoclick)(?:[./?=_-]|$)/i.test(url)
    || (groesse > 0 && groesse < 8*MB);
}
function kurz(text) {
  const laufzeiten = [...text.matchAll(/^#EXTINF:([\d.]+)/gm)];
  return text.includes('#EXT-X-ENDLIST') && laufzeiten.length && laufzeiten.reduce((n,m)=>n+Number(m[1]),0)<90;
}
function merken(text) {
  if (!text.includes('#EXT-X-ENDLIST') || text.includes('#EXT-X-BYTERANGE')) return;
  const teile = [];
  let dauer;
  for (const z of text.split(/\r?\n/)) {
    if (z.startsWith('#EXTINF:')) dauer=parseFloat(z.slice(8));
    else if (dauer>0 && z.startsWith('medien?')) {
      const p=new URLSearchParams(z.slice(7));
      teile.push({key:p.get('s'),url:p.get('u'),dauer});
      dauer=0;
    }
  }
  if (teile.length>5000) return;
  const liste = {teile,pos:-1,aktiv:false,bis:Date.now()+3600000};
  teile.forEach(({key},i)=>listen.set(key,{liste,i}));
  while (listen.size>30000) listen.delete(listen.keys().next().value);
}
function entfernen(key) {
  bytes-=daten.get(key)?.body.length || 0;
  daten.delete(key);
}
setInterval(()=>{
  for (const [k,v] of daten) if (v.bis<Date.now()) entfernen(k);
  for (const [k,v] of listen) if (v.liste.bis<Date.now()) listen.delete(k);
},30000).unref();

async function voraus(liste,holen) {
  if (liste.aktiv) return;
  liste.aktiv=true;
  try {
    let pos=-1,sek=0;
    for (let i=0; ;i++) {
      if (pos!==liste.pos) { pos=liste.pos; i=pos+1; sek=0; }
      const teil=liste.teile[i];
      if (!teil || (sek+=teil.dauer)>600 || bytes+reserviert+32*MB>512*MB) break;
      const key=teil.key;
      if (daten.has(key)) continue;
      reserviert+=32*MB;
      try {
        const start=Date.now();
        const {antwort}=await holen(teil.url);
        if (antwort.statusCode!==200 || /html|javascript|xml|mpegurl/i.test(antwort.headers['content-type'])) {
          antwort.destroy(); break;
        }
        let n=0;
        const chunks=[];
        for await (const chunk of antwort) {
          if ((n+=chunk.length)>16*MB) return;
          chunks.push(chunk);
        }
        if (!n || i<=liste.pos || i>liste.pos+600) continue;
        mbps=Math.round(8*n/Math.max(1,Date.now()-start)/100)/10;
        entfernen(key);
        daten.set(key,{body:Buffer.concat(chunks),typ:antwort.headers['content-type'],bis:Date.now()+720000});
        bytes+=n;
      } finally { reserviert-=32*MB; }
    }
  } catch { fehler++; }
  finally { liste.aktiv=false; }
}
function segment(key,holen) {
  const eintrag=listen.get(key);
  if (!eintrag) return;
  const {liste,i}=eintrag;
  liste.pos=i;
  liste.bis=Date.now()+3600000;
  const hit=daten.get(key);
  if (hit) { treffer++; entfernen(key); }
  voraus(liste,holen);
  return hit;
}
function weiter(antwort,res) {
  const start=Date.now();
  let n=0;
  const limit=Math.min(192*MB,512*MB-reserviert-bytes,Number(antwort.headers['content-length'])||0);
  const kette=[antwort];
  if (limit>8*MB) {
    reserviert+=limit;
    kette.push(new PassThrough({readableHighWaterMark:limit,writableHighWaterMark:65536}));
  }
  antwort.on('data',chunk=>{n+=chunk.length;});
  pipeline(...kette,res,err=>{
    if (limit>8*MB) reserviert-=limit;
    if (err) abbrueche++;
    if (n>MB) mbps=Math.round(8*n/Math.max(1,Date.now()-start)/100)/10;
  });
}
module.exports={merken,segment,weiter,stand,werbung,kurz};
