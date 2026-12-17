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
      for (const [link,job] of db.jobs) {
        if (job.phase !== 'wartet') continue;
        db.set('jobs',link,{phase:'aktiv'});
        try {
          let r;
          do {
            r = await holen(link);
            if (r.status === 202) await new Promise(resolve => setTimeout(resolve,1000));
          } while (r.status === 202);
          if (r.status !== 200) throw Error();
          db.set('jobs',link,{phase:'bereit',bis:r.inhalt.bis});
        } catch { db.set('jobs',link,{phase:'fehler'}); }
      }
    } finally { aktiv = false; }
  }
  // Unterbrochene kostenpflichtige Aufträge nur auf ausdrücklichen Klick erneut starten.
  for (const [link,j] of db.jobs) if (j.phase === 'aktiv') db.set('jobs',link,{phase:'fehler'});
  function status(d,start) {
    const liste = links(d).map(({folge,name,link}) => {
      const job = db.jobs.get(link);
      let phase = job?.phase || 'offen';
      if (phase === 'bereit' && !(job.bis > Date.now())) phase = 'abgelaufen';
      if (start && ['offen','fehler','abgelaufen'].includes(phase)) {
        phase = 'wartet';
        db.set('jobs',link,{phase});
      }
      return {folge,name,phase};
    });
    if (start) arbeiten();
    return liste;
  }
  return { status, arbeiten };
}
module.exports = { speicher, worker };
