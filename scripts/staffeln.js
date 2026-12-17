const { spawnSync, execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

function speicher(ordner) {
  fs.mkdirSync(ordner, { recursive: true });
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const args = [path.join(__dirname, 'speicher.py'), path.join(ordner, 'serie.sqlite')];
  const start = spawnSync(python, args, { maxBuffer: 128 << 20, encoding: 'utf8' });
  if (start.status !== 0) throw Error(start.stderr || start.error);
  const tabellen = { katalog: new Map(), jobs: new Map(), links: new Map(), streams: new Map(), statistik: new Map() };
  for (const [t,k,v] of JSON.parse(start.stdout)) tabellen[t].set(k,v);
  let offen = [], schreibt = false;
  function schreiben() {
    if (schreibt || !offen.length) return;
    schreibt = true;
    const batch = offen.splice(0);
    const p = execFile(python, [...args,'write'], {timeout: 15000}, err => {
      schreibt = false;
      if (err) {
        console.error('SQLite-Schreibfehler', err.code);
        offen.unshift(...batch);
        setTimeout(schreiben, 5000);
      } else schreiben();
    });
    p.stdin.on('error', () => {});
    p.stdin.end(JSON.stringify(batch));
  }
  function set(t,k,v,bis=0) {
    tabellen[t].set(k,v);
    offen.push([t,k,v,bis]);
    schreiben();
  }
  return { ...tabellen, set };
}

function worker(db, holen, erlaubt) {
  let aktiv = false;
  function links(d) {
    return d.staffel.folgen.flatMap(f => (f.hoster || []).map((h,i) => ({
      folge:f.nummer, name:h.title || h.name, link:h.href, i
    }))).filter(x => x.link && erlaubt(x.link)).sort((a,b) => a.i-b.i);
  }
  async function arbeiten() {
    if (aktiv) return;
    aktiv = true;
    try {
      for (const [erster,job] of db.jobs) {
        if (job.phase !== 'wartet') continue;
        const kandidaten=[erster,...(job.rest||[])];
        while (kandidaten.length) {
          const link=kandidaten.shift();
          db.set('jobs',link,{phase:'aktiv'});
        try {
          let r;
          do {
            r = await holen(link);
            if (r.status === 202) await new Promise(resolve => setTimeout(resolve,1000));
          } while (r.status === 202);
          if (r.status !== 200) throw Error();
          db.set('jobs',link,{phase:'bereit',bis:r.inhalt.bis});
          break;
        } catch { db.set('jobs',link,{phase:'fehler'}); }
        }
      }
    } finally { aktiv = false; }
  }
  // Unterbrochene kostenpflichtige Aufträge nur auf ausdrücklichen Klick erneut starten.
  for (const [link,j] of db.jobs) if (j.phase === 'aktiv') db.set('jobs',link,{phase:'fehler'});
  function status(d,start) {
    const alle=links(d);
    if (start) {
      for (const f of d.staffel.folgen) {
        const kandidaten=alle.filter(x=>x.folge===f.nummer).map(x=>x.link);
        const jobs=kandidaten.map(k=>db.jobs.get(k));
        if (!kandidaten.length || jobs.some(j=>['aktiv','wartet'].includes(j?.phase) ||
           (j?.phase==='bereit' && j.bis>Date.now()))) continue;
        // Zuerst eine früher funktionierende Quelle auffrischen.
        const alt=kandidaten.findIndex(k=>db.jobs.get(k)?.phase==='bereit');
        if (alt>0) kandidaten.unshift(...kandidaten.splice(alt,1));
        const [link,...rest]=kandidaten;
        db.set('jobs',link,{phase:'wartet',rest});
      }
    }
    const liste = alle.map(({folge,name,link}) => {
      const job = db.jobs.get(link);
      let phase = job?.phase || 'offen';
      if (phase === 'bereit' && !(job.bis > Date.now())) phase = 'abgelaufen';

      return {folge,name,phase};
    });
    if (start) arbeiten();
    return liste;
  }
  return { status, arbeiten };
}
module.exports = { speicher, worker };
