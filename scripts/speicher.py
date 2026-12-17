"""SQLite-Brücke für Node 20. Ein exklusiver Dienst schreibt in Reihenfolge."""
import json
import os
import sqlite3
import sys
import time

os.umask(0o077)
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("CREATE TABLE IF NOT EXISTS eintrag (typ TEXT, id TEXT, wert TEXT, bis INTEGER, PRIMARY KEY(typ,id))")
    if len(sys.argv) == 2:
        db.execute("DELETE FROM eintrag WHERE bis > 0 AND bis <= ?", (int(time.time()*1000),))
        print(json.dumps([[t,k,json.loads(v)] for t,k,v in db.execute("SELECT typ,id,wert FROM eintrag ORDER BY rowid")]))
    else:
        for typ, key, value, expiry in json.loads(sys.stdin.buffer.read()):
            db.execute("INSERT OR REPLACE INTO eintrag VALUES(?,?,?,?)", (typ,key,json.dumps(value),expiry))
