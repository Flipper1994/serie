# FlipperFlix

Skill „serien-katalog“ für Claude: liest per Headless-Browser (Playwright) die
Staffelübersicht einer Serie auf burningseries.ac aus – Titel, Beschreibung,
Besetzung, Sprachen, Staffeln und je Folge Nummer, Titel und Anbieter-Links.
Die Weboberfläche FlipperFlix bietet eine dunkle Streaming-Ansicht mit
„Weiterschauen“, „Meine Serien“ und „Meine Liste“. Gesehene Folgen lassen sich
abhaken; Serien können auch vor der ersten gesehenen Folge vorgemerkt werden.
Die Karten und Serienansichten zeigen das vorhandene Cover aus dem Katalog.
Die Adresse wird beim regulären Serienabruf als `serie.bild` mitgelesen und
beim Besuch im Register gespeichert, ohne weitere Suche oder API-Schlüssel.
Bilder laden erst bei Bedarf direkt von ihrer HTTPS-Quelle. Fehlende oder
nicht erreichbare Cover lassen die bisherige Titelkarte stehen. Bereits
gespeicherte Serien erhalten ihr Cover beim nächsten Öffnen. Für einen einmaligen
Nachtrag aller fehlenden Cover gibt es `scripts/cover-nachladen.js`; dabei bleiben
Verlauf, Gesehen-Stand und Zeitstempel erhalten. Pro Seitenaufruf läuft kein
zusätzlicher Massenabruf. Bilder bleiben von der Erreichbarkeit der Quelle abhängig.

    API_TOKEN=… TEST_BASIS=https://flippercapital.duckdns.org/serie/ node scripts/cover-nachladen.js
    API_TOKEN=… TEST_BASIS=https://flippercapital.duckdns.org/serie/ node scripts/test-cover-live.js

Der Live-Test lädt die echte öffentliche Oberfläche bei 1440 und 390 Pixeln,
prüft sichtbare Coverpixel, horizontale Überbreite und JavaScript-Fehler.

## Als Skill installieren

`SKILL.md` und den Ordner `scripts/` zusammen in Claude als Skill speichern.
Danach reicht in jeder Sitzung eine Eingabe wie „Breaking Bad Staffel 2“.

## Direkt aufrufen

    node scripts/katalog.js "<Serienname>" <Staffel> [Folge] [--ausgabe <Ordner>]

Staffel `0` steht für „Specials“. Ausgabe ist JSON, dazu `ergebnis.json` und
`ergebnis.png` im Ausgabeordner. Braucht Node und Playwright mit Chromium.

## Als HTTP-Dienst auf einem Server

`scripts/server.js` ruft `katalog.js` auf und gibt dessen Ausgabe als JSON
zurück. `ausgabe=original` (Standard) liefert sie unverändert – Anfrage,
Seriendaten, Staffel mit Folgen, Folge und Browser-Diagnose; `ausgabe=kurz`
eine flache Fassung (Serientitel, Folgen mit Nummer und Titel, Staffeln,
Sprachen, Beschreibung, Infos) ohne Anbieter-Links.

    curl -H "Authorization: Bearer <Token>" \
      "http://127.0.0.1:8080/katalog?serie=furious&staffel=1&folge=6"

`staffel` ist optional (Standard 1), `folge` ebenfalls. `GET /health` antwortet
ohne Token. Es läuft immer nur ein Browser gleichzeitig; Ergebnisse bleiben
in SQLite unter `daten/serie.sqlite` erhalten. Der Dienst braucht Python 3 mit sqlite3.
Nach 24 Stunden werden Katalogdaten im Hintergrund erneuert. Einträge bleiben
bei vorübergehenden Fehlern bis zu sieben Tage verfügbar.

„Alles vorbereiten“ stellt pro Folge einen Auftrag in die Warteschlange.
Der Worker prüft die Anbieter in Reihenfolge und stoppt beim ersten Erfolg.
Ein erneuter Klick überspringt gültige Ergebnisse. Die Anbieterfreigabe gilt
bis zu sechs Stunden, die direkte Quelle standardmäßig 30 Minuten. Sitzungsdaten
bleiben im RAM. Unterbrochene Aufträge lassen sich manuell erneut starten.
`GET /vorbereiten?serie=…&staffel=1` liefert den Stand, POST startet die Arbeit.

`GET /diagnose` liefert mit Token die gezählten Captcha-Aufträge, gemeldete
Kosten erfolgreicher Freigaben und Laufzeitwerte des Puffers. Die letzte
Übertragungsrate ist in Mbit/s angegeben. Abbrüche können auch durch Springen
oder Schließen des Players entstehen. HLS mit einzelnen VOD-Segmenten lädt
bis zu 600 Sekunden voraus. MP4 puffert bis zu 192 MiB pro großer Anfrage.
Das gemeinsame Budget beträgt 512 MiB. Es entstehen keine Videodateien.

Optional akzeptiert der Dienst einen zweiten Zugang über `ZWEIT_TOKEN_HASH`
(SHA-256 in Hex, nur in der geschützten Serverumgebung). Für öffentlich
erreichbare Installationen lange zufällige Tokens verwenden.

### Oberfläche und Gesehen-Register

`GET /` liefert die Oberfläche (`public/index.html`): Suche nach einer Serie,
Staffel-Leiste, Folgenliste mit Anbietern, Sprachen und „Über die Serie“. Jede
Folge hat einen Haken für „gesehen“, dazu gibt es „Ganze Staffel gesehen“ und
einen Zähler. Die Startseite zeigt „Weiterschauen“, „Letzte Suchen“ und vorgemerkte Serien.
„Meine Serien“ öffnet die gesamte Sammlung. Ein Klick auf eine begonnene Serie
öffnet die Staffel und markiert die nächste Folge hinter dem letzten Start. Der Fortschritt
beruht auf den Haken, es werden keine Wiedergabeminuten erfasst.

Jeder erfolgreiche Serienaufruf speichert den kanonischen Titel, die Staffel und
die tatsächlichen Folgennummern auf dem Server, auch ohne Vormerken oder Haken.
Die letzten 20 gesuchten Serien sind geräteübergreifend sichtbar. Beim Anbieter-Klick
und beim Öffnen des übergebenen Videos wird die zugehörige Folge automatisch als
gesehen markiert. Manuelles Entfernen eines Hakens setzt den Fortsetzpunkt auf diese
Folge zurück. Ein Einstieg mitten in einer Staffel geht mit der nächsten vorhandenen
Folgennummer weiter; am Ende wird die nächste vorhandene Staffel angeboten.
Der Serienkontext bleibt in der Videoadresse erhalten. Ein anderer eingefügter Link
erbt ihn nicht. Änderungen werden beim Tab-Wechsel und alle 15 Sekunden im sichtbaren
Katalog abgeglichen. Alte Gesehen-Daten bleiben lesbar.

„+ Meine Liste“ merkt eine Serie ohne gesehene Folgen vor. Das Entfernen aus
der Liste erhält vorhandene Haken. Liste und Gesehen-Stand gelten auf allen
Geräten. Es gibt einen gemeinsamen Bestand ohne Benutzerkonten; der bisherige
Token-Zugang bleibt bestehen. Katalog und Player nutzen `public/flipperflix.css`.

Die Oberfläche fragt beim ersten Aufruf das Token ab und merkt es sich im
Browser; ein Link mit `#token=<Token>` setzt es direkt, „Zugangslink kopieren“
in der Fußzeile erzeugt ihn für ein weiteres Gerät. Die Adresse enthält die
Abfrage (`?serie=furious&staffel=1`).

Das Register liegt auf dem Server in `daten/gesehen.json` (Ordner änderbar mit
`DATEN_ORDNER`) und gilt damit auf allen Geräten. Die Datei gehört nicht zum
Repo; für eine Sicherung reicht es, sie zu kopieren.

    GET  /gesehen     alle gesuchten, vorgemerkten oder begonnenen Serien
    POST /gesehen     { "serie": "Furious", "besucht": { "staffel": 1,
                        "folge": null, "folgen": [1, 2, 3] }, "staffeln": ["1"] }
    POST /gesehen     { "serie": "Furious", "merken": true }
    POST /gesehen     { "serie": "Furious", "staffel": 1, "folgen": [1, 2],
                        "gesehen": true, "anzahlFolgen": 8, "staffeln": ["1"] }
    POST /gesehen     { "serie": "Furious", "entfernen": true }

`node scripts/test-flipperflix.js` prüft mit isoliertem Register die Liste,
geräteübergreifendes Laden, den Erhalt der Haken und vier Bildschirmbreiten.
Mit `TEST_BROWSER=webkit` läuft derselbe Test in WebKit.

Die vollständige Regression startet unter Linux mit:

    node scripts/test-suite.js
    TEST_BROWSER=webkit node scripts/test-suite.js

Voraussetzung sind Python 3, Playwright und die Browser-/Medienabhängigkeiten.
`test-serien-e2e.js` prüft 15 Szenarien mit echtem HTTP-Dienst, echter JSON-Persistenz,
zwei unabhängigen Browserkontexten und Dienst-Neustart: Verlauf, automatische Haken,
manuelles Entfernen, Fortsetzen, Staffelwechsel, Altbestand, gleichzeitige Änderungen
und Schreibfehler. Katalog-/Hosterprozesse werden kontrolliert ersetzt; die Wiedergabe
nutzt echte öffentliche MP4-Daten über den Medien-Proxy. Die Suite startet keine
kostenpflichtigen Captcha-Aufträge und verändert keine Produktionsdaten.

### Stream-Resolver (direkte Video-URLs)

`GET /stream?url=<hoster-url>` löst die direkte MP4-URL aus einer Hoster-Seite
via `yt-dlp` auf. Token wie bei `/katalog`. Antwort:

    { "ok": true, "mp4": "https://...mp4", "cached": false }

Eigener Cache (30 min), eigene Queue (max. 3 parallel). Blockiert lokale
Adressen (SSRF-Schutz). Ergebnisse landen 30 Minuten im Cache.

Neue Umgebungsvariablen: `YT_DLP_PATH` (Pfad zum Binary, sonst `yt-dlp`),
`STREAM_CACHE_MINUTEN` (30), `STREAM_MAX_PARALLEL` (3), `STREAM_MAX_WARTEND`
(5), `STREAM_TIMEOUT_MS` (30000).

`deploy/install.sh` installiert `yt-dlp` automatisch via `pip3`, falls
vorhanden. Update später mit `yt-dlp -U`.

In der Oberfläche hat jede Folge Anbieter-Knöpfe (VOE, Vidmoly, Filemoon).
Der Weg zur Videoseite ist unten beschrieben.

### Vom Anbieter zur Videoseite

Ein Anbieter-Klick öffnet `/video?url=…` in einem neuen Tab. Der Server gibt
den Anbieter-Link mit Camoufox und 2Captcha frei und reicht ihn
an den bestehenden Video-Resolver weiter. Keine Erweiterung und kein Kopieren.
Bei hinterlegtem Schlüssel wird pro neuer Freigabe genau ein kostenpflichtiger
Lösungsauftrag erstellt; nur dessen Ergebnis wird alle fünf Sekunden abgefragt.
Es gibt keine automatische Wiederholung bei Fehlern, unklaren Netzwerkantworten
oder Zeitüberschreitung. Das API-Zeitlimit beträgt 180 Sekunden. Erfolgreiche
Hoster-Links bleiben sechs Stunden in
`daten/anbieter.json`. Eine Freigabe läuft gleichzeitig, gleiche Anfragen
teilen sich die Aufgabe. `/stream` antwortet währenddessen mit 202; die
Videoseite fragt den Stand erneut ab, ohne lange Proxy-Verbindungen.

Die Videoseite zeigt den tatsächlichen Schritt, Gesamt- und Schrittzeit,
Warteschlangenposition, Versuch und Bildrunde. Das Zeitlimit je Versuch wird
als solches angezeigt; es gibt keine erfundene Restdauer oder Prozentanzeige.
Ein Verlauf macht die abgeschlossenen Schritte nachvollziehbar. Auch das
Laden der Videodaten, die Bereitschaft zum Abspielen und späteres Puffern
haben eigene Statusmeldungen.

Gespeicherte Freigaben werden direkt vor der Warteschlange gelesen und
überspringen den Browser samt Captcha-Dienst. Nach einer neuen Freigabe wird
der Platz für die nächste Sicherheitsprüfung sofort frei, während die
vorherige Videoquelle bereits ermittelt wird.

Einrichtung als Dienstbenutzer (Python 3, Git, curl und Xvfb vorausgesetzt):

    sudo -u serie bash deploy/install-anbieter.sh

Der 2Captcha-Schlüssel liegt ausschließlich in `.2captcha-key` im Projektordner,
mit Dateirechten `600` und Besitzer `serie`. Diese Datei ist von Git ausgeschlossen.
Bei vorhandener Schlüsseldatei ist 2Captcha automatisch aktiv; `TWOCAPTCHA_KEY_FILE`
kann einen anderen Pfad festlegen. `ANBIETER_CAPTCHA=lokal` wählt ausdrücklich
den bisherigen lokalen Solver. Ohne Schlüsseldatei bleibt dieser der Standard.
Es wird keine neue SDK-Abhängigkeit benötigt. Guthaben- und Zugangsfehler erscheinen
im Player; es gibt keinen automatischen Wechsel zu einem weiteren Lösungsauftrag.

Alles liegt isoliert unter `.anbieter/` und im Browser-Cache des Dienstbenutzers.
Das Skript ändert keine Systemkonfiguration. Camoufox hält die Anbieter-Sitzung;
`scripts/captcha_api.py` nutzt die offizielle 2Captcha-v2-API. Sitzungscookies
und CSRF-Token bleiben beim Anbieter. Der optionale lokale Weg verwendet:
[Camoufox](https://github.com/daijro/camoufox),
[recaptcha_ia_solver](https://github.com/cateyelow/recaptcha_ia_solver) und
[cf-solver](https://github.com/VeyraAgent/cf-solver), mit festgelegten Git-Ständen.
`deploy/patch-anbieter.py` korrigiert die RGB/BGR-Übergabe an Ultralytics und
verhindert das erneute Abwählen statischer Bilder. Ein Google-QR-Zwang oder
eine Netzsperre wird als Fehler angezeigt; eine automatische Freigabe ist
daher nicht bei jeder Sicherheitsabfrage garantiert.

Die Quelle bestimmt das Format: MP4 bleibt MP4, HLS wird mit dem lokal
ausgelieferten [hls.js 1.6.15](https://github.com/video-dev/hls.js/tree/v1.6.15)
im normalen Videoelement abgespielt. Safari verwendet seine native HLS-Unterstützung.
Ein physischer Chromecast benötigt eine gesonderte Abnahme im eigenen WLAN;
Apple-Browser bieten nicht dieselbe Cast-Unterstützung wie Desktop-Chrome.

Beide Seiten bieten ein responsives dunkles Layout, Safe-Area-Abstände,
Tastaturbedienung und Touch-Flächen von mindestens 44 px für die Anbieter-Knöpfe.

Gezielte Prüfung ohne echte Captcha-Freigabe:

    python scripts/test-captcha-api.py

Diese API-Tests verwenden ausschließlich nachgebildete Antworten und prüfen
Einmal-Aufträge, Fehler, Zeitlimits und Cache-Treffer ohne Kosten.

    node scripts/test-anbieter.js
    TEST_BROWSER=webkit node scripts/test-anbieter.js
    node scripts/test-fortschritt.js
    node scripts/test-suche.js

Benötigt Playwright und den jeweiligen Browser. Prüft den neuen Tab, 202-Polling,
automatische Player-Übergabe und mobile Bedienung bei 320–1440 px in Hell/Dunkel.
Die Antworten sind in diesem Oberflächentest nachgebildet.

Echter vollständiger Browser-Test mit Katalog, Anbieter-Freigabe und Videoframes:

    API_TOKEN=… TEST_BASIS=https://flippercapital.duckdns.org/serie/ node scripts/test-video-e2e.js

Optional: `TEST_ANBIETER=Vidmoly`, `TEST_FOLGEN_INDEX=1`, `TEST_SERIE=Furious`.
Der Test gibt weder Token noch signierte Medienadressen aus.

Echte Auflösung eines öffentlichen Testvideos und Range-Abruf über den Proxy:

    API_TOKEN=… TEST_BASIS=https://flippercapital.duckdns.org/serie/ node scripts/test-medien.js

Der Test gibt weder Token noch signierte Medienadressen aus.
Mit `TEST_BROWSER_VIDEO=1` prüft er zusätzlich, dass das Video im echten
Chromium-Player der Videoseite geladen wird.

### Video-Link abspielen und auf den Fernseher streamen

`GET /video` liefert eine zweite Seite (`public/video.html`): einen Video-Link
einfügen, „Video öffnen“, und das Video läuft im Browser. „Auf Fernseher
streamen“ schickt es an einen Chromecast im selben WLAN (Chrome am Handy oder
Rechner); danach dient die Seite als Fernbedienung (Pause, ±30 s, Position).
Ein Aufruf mit `video?url=<Link>` öffnet das Video sofort. Die Seite nutzt
dasselbe Token wie der Katalog und merkt sich die zuletzt geöffneten Links im
Browser.

`/stream` liefert dafür zusätzlich `titel`, `art` (`datei` oder `hls`) und
`medien`: eine signierte, sechs Stunden gültige Adresse (`MEDIEN_GUELTIG_STUNDEN`),
unter der der Dienst das Video durchleitet (`GET /medien?…`, ohne Token, mit
Vorspulen; HLS-Wiedergabelisten werden auf die Durchleitung umgeschrieben).
Nötig ist das, weil viele Anbieter das Video nur an die Adresse herausgeben,
die den Link aufgelöst hat, und ein Chromecast kein Token mitschicken kann.
Der Datenverkehr des Videos läuft damit über den Server.

Kennt `yt-dlp` den Anbieter nicht (z. B. VOE), öffnet `scripts/video-link.js`
die Seite im Headless-Browser, startet den Player und liest mit, welche
Videoadresse er lädt. Das dauert einige Sekunden länger.

Playmogo hat einen eigenen Browser-Resolver: `/d/<ID>` wird unter `/e/<ID>`
geöffnet, Play-Schaltflächen werden auch in Iframes bedient. Die Antwort enthält
weiterhin `mp4`, `art` und `medien`. Sitzungscookies bleiben ausschließlich im
Serverprozess; der Medien-Proxy verwendet die passende Browserkennung und sendet
Cookies nur an passende Domains/Pfade, auch nach Weiterleitungen. Die signierte
Sitzungs-ID wird in HLS-Listen an Segmente und Schlüssel weitergegeben. Andere
Hoster behalten ihren bisherigen yt-dlp-/Browserablauf und ihre Medienadressen.

Optional kann ein gemeinsamer [Byparr-Browser](https://github.com/ThePhaseless/Byparr)
mehrere Hoster auflösen. Er übernimmt Schutzseite, eingebettete Player-Prüfung und
Videoextraktion in derselben Browsersitzung. Das vermeidet einen erneuten
Seitenabruf mit anderer Browserkennung. Playmogo verwendet den Dienst direkt;
andere Hoster verwenden ihn nach einem erfolglosen bisherigen Browserlauf.
Ohne `VIDEO_SOLVER_URL` bleibt der bisherige Ablauf erhalten.

Einrichtung auf dem vServer:

    sudo bash deploy/install-video-solver.sh

Das Skript startet einen eigenen Container `serie-video-browser`, ausschließlich
unter `127.0.0.1:18194`, mit 1,5 GiB RAM-Limit und dem getesteten, per SHA256
festgelegten Byparr-Image. Es ergänzt `VIDEO_SOLVER_URL` in der bestehenden
Dienstkonfiguration und startet nur `serien-katalog` neu. Die vorherige
Konfiguration bleibt als `.vor-video-solver` erhalten. Nach Änderungen an
`deploy/byparr-video.py` das Einrichtungsskript erneut ausführen. Der HTTP-Client
prüft die Antwort; Cookies und Browserkennung bleiben im Serverprozess.
Bei aktiviertem Fallback gelten längere Antwortzeitlimits (Worker 210 s,
Videoseite 240 s); ein vorgeschalteter Reverse-Proxy muss entsprechend lange
Anfragen zulassen. Eine erfolgreiche Auflösung bedeutet keine allgemeine
Garantie für alle Hoster: die konkrete Quelle wird mit dem folgenden E2E geprüft.

**Live-E2E auf dem vServer**, nach dem Update und Neustart des Dienstes:

    cd /opt/serie
    sudo bash deploy/test-playmogo.sh https://playmogo.com/d/onlyy2irbz99

Das Skript liest das bestehende Token aus `/etc/serien-katalog.env` und startet
Chromium als Dienstbenutzer. Es öffnet die echte `/video`-Seite und prüft die
Auflösung, einen MP4-Teilabruf ohne Token (HTTP 206, MP4-Dateikopf), echte Frames,
laufende Wiedergabe und Vorspulen. Fehler ergeben Exitcode 1. Keine nachgebildeten
Antworten, keine kostenpflichtigen Captcha-Aufträge. `TEST_BASIS` kann alternativ
die öffentliche Adresse einschließlich `/serie/` enthalten. Beispiel:

    sudo env TEST_BASIS=https://flippercapital.duckdns.org/serie/ bash deploy/test-playmogo.sh

Für einen Anbieter mit HLS statt MP4: `TEST_ERWARTE_MP4=0` setzen. Direkter Aufruf:
`API_TOKEN=… TEST_BASIS=http://127.0.0.1:8080/ node scripts/test-link-e2e.js <URL>`.
Optional schreibt `TEST_SCREENSHOT=/tmp/playmogo-e2e.png` bei Fehlern einen Screenshot.
Token, Cookies und signierte Medienadressen werden nicht ausgegeben.

**Cloudflare:** Ein HTTP-403-/„Just a moment“-Ergebnis ist keine erfolgreiche
Videoauflösung. Bleibt die Prüfung bestehen, meldet der Resolver dies ausdrücklich.
Es gibt keine Garantie für eine automatische Freigabe auf einer vServer-IP.
Optional lässt sich eine regulär im Browser bestätigte Sitzung verwenden:

    # Auf demselben vServer, als Benutzer serie, mit grafischer Sitzung / X11:
    node scripts/playmogo.js https://playmogo.com/d/onlyy2irbz99 /pfad/playmogo-sitzung.json

Die Prüfung abschließen, Video starten und im Terminal Enter drücken. Dann
`PLAYMOGO_SITZUNG_DATEI=/pfad/playmogo-sitzung.json` in die Dienstkonfiguration
eintragen und `sudo systemctl restart serien-katalog` ausführen. Die Datei muss
für `serie` lesbar bleiben (Modus 600). Cloudflare kann Sitzungen an IP und
Browser binden oder ablaufen lassen; eine auf einem anderen Rechner erzeugte
Datei ist deshalb kein verlässlicher Ersatz. Nach einem Dienstneustart sind
bereits offene Videos mit Sitzung neu zu öffnen.

Kontrollierte Regressionstests (ohne Freigabe beim echten Hoster):

    node scripts/test-playmogo.js
    node scripts/test-video-proxy.js

Sie prüfen MP4/HLS, Iframe-Play, Cloudflare-Diagnose, Cookie-Grenzen,
Weiterleitungen, Range, Cache, Signaturen und den bisherigen Hosterpfad.

Einrichten (Debian/Ubuntu, als root, Node ab Version 18 vorausgesetzt):

    useradd --system --create-home serie
    git clone https://github.com/flipper1994/serie.git /opt/serie
    chown -R serie: /opt/serie
    cd /opt/serie
    sudo -u serie npm install playwright
    npx playwright install-deps chromium
    sudo -u serie npx playwright install chromium
    echo "API_TOKEN=$(openssl rand -hex 32)" > /etc/serien-katalog.env
    chmod 600 /etc/serien-katalog.env
    cp deploy/serien-katalog.service /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --now serien-katalog

Der Dienst lauscht nur auf `127.0.0.1:8080`. Für Zugriff von außen einen
Reverse-Proxy mit TLS davorsetzen oder in `/etc/serien-katalog.env`
`HOST=0.0.0.0` setzen (dann geht das Token unverschlüsselt über die Leitung).
Weitere Einstellungen: `PORT`, `CACHE_MINUTEN`, `DATEN_ORDNER`.

Läuft der Reverse-Proxy selbst in Docker, kommt er nicht an `127.0.0.1` des
Servers. Dann den Dienst auf das Gateway des Docker-Netzes legen, z. B.
`bash deploy/install.sh --host 172.18.0.1 --port 8090`, und im Proxy
`proxy_pass http://172.18.0.1:8090/;` unter einem eigenen Pfad wie `/serie/`.

## Testen

    node scripts/test.js

17 Fälle gegen die echte Seite, etwa drei Minuten. Die Suche akzeptiert
Teilnamen, alternative Titel und Eingaben wie „Greys anatomy“ ohne deutschen
Zusatz oder Apostroph. Eindeutige Treffer werden geöffnet, mehrdeutige Treffer
als anklickbare Auswahl angezeigt. Bei Tippfehlern gibt es passende Vorschläge.
