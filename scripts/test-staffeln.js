const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Readable}=require('node:stream');
const {speicher,worker}=require('./staffeln');
const p=require('./puffer');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'serie-db-'));
  const db=speicher(dir);
  const d={staffel:{folgen:[1,2].map(n=>({nummer:n,hoster:['a','b'].map(title=>({title,href:title+n}))}))}};
  db.set('katalog','test',d);
  let aktiv=0;
  const abfolge=[];
  const w=worker(db,async link=>{
    abfolge.push(link);
    assert.equal(++aktiv,1);
    await pause(20);
    aktiv--;
    if (link==='a2') return {status:502};
    return {status:200,inhalt:{bis:Date.now()+60000}};
  },()=>true);
  w.status(d,true);
  w.status(d,true);
  await pause(200);
  assert.deepEqual(abfolge,['a1','a2','b2']);
  assert.equal(w.status(d,true).filter(x=>x.phase==='bereit').length,2);
  assert.equal(abfolge.length,3);
  for(let i=0;i<30 && speicher(dir).jobs.get('b2')?.phase!=='bereit';i++) await pause(100);
  const neu=speicher(dir);
  assert.equal(neu.jobs.get('b2').phase,'bereit');
  assert.deepEqual(neu.katalog.get('test'),d);
  fs.rmSync(dir,{recursive:true});
  assert.ok(p.werbung('https://ads.example/video'));
  assert.ok(p.werbung('video',500000));
  assert.ok(p.kurz('#EXTINF:20,\n#EXT-X-ENDLIST'));
  p.merken([1,2,3,4].map(n=>'#EXTINF:300,\nmedien?s='+n+'&u='+n).join('\n')+'\n#EXT-X-ENDLIST');
  let count=0;
  const holen=async url=>{
    count++;
    return {antwort:Object.assign(Readable.from([Buffer.from(url)]),{headers:{},statusCode:200})};
  };
  p.segment('1',holen);
  await pause(20);
  assert.equal(count,2);
  assert.equal(p.segment('2',holen).body.toString(),'2');
  assert.equal(p.stand().treffer,1);
  console.log('OK: SQLite, Reihenfolge, Doppelklick, Werbefilter, 600 Sekunden HLS');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
