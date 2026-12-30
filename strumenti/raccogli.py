"""Scarica le fonti che il browser non può leggere e le riduce in sito/dati/*.json.
Uso: python raccogli.py [nomi]   (senza nomi: tutte le fonti a cadenza; "relitti" solo se chiesto o se manca il file)
Con MAPPA_ONLINE=indirizzo del sito, prima riprende i file già pubblicati.
Se una fonte non risponde o dà un risultato anomalo resta il file di prima, con la sua data. Solo libreria standard."""
import csv, io, json, os, re, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
DATI = Path(os.environ.get('MAPPA_DATI') or Path(__file__).resolve().parent.parent / 'sito' / 'dati')
adesso = lambda: datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def leggi(url, attesa=60):
    for giro in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'world-map-reader/1.0'}), timeout=attesa) as r: return r.read()
        except Exception:
            if giro: raise
            time.sleep(3)

def coord(lon, lat, cifre=3):
    lon, lat = round(float(lon), cifre), round(float(lat), cifre)
    if not (-180 <= lon <= 180 and -90 <= lat <= 90): raise ValueError(f'coordinate impossibili: {lon} {lat}')
    return lon, lat

def incendi(testo=None):
    """[lon, lat, potenza MW, minuti dalla base]. Fuori i punti a bassa affidabilità, i doppioni
    e quelli oltre 24 ore prima dell'ultimo: il file della NASA si chiama "24h" ma ne copre fino a 40."""
    testo = testo or leggi('https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv').decode()
    righe = [r for r in csv.DictReader(io.StringIO(testo)) if r['confidence'] in ('nominal', 'high')]
    t = [datetime.strptime(r['acq_date'] + r['acq_time'].zfill(4), '%Y-%m-%d%H%M').replace(tzinfo=timezone.utc) for r in righe]
    base = max(t) - timedelta(hours=24); punti = {}
    for r, x in zip(righe, t):
        if x < base: continue
        k = (*coord(r['longitude'], r['latitude']), int((x - base).total_seconds() // 60)); punti[k] = max(punti.get(k, 0), round(float(r['frp'])))
    return {'base': base.strftime('%Y-%m-%dT%H:%M:%SZ'), 'dati': [[lon, lat, mw, m] for (lon, lat, m), mw in punti.items()]}

def disastri(testo=None):
    """Alluvioni, cicloni, siccità, vulcani in corso. Terremoti e incendi hanno già il loro livello."""
    g = '{http://www.gdacs.org}'; geo = '{http://www.w3.org/2003/01/geo/wgs84_pos#}'; out = []
    voci = ET.fromstring(testo or leggi('https://www.gdacs.org/xml/rss.xml')).findall('./channel/item')
    if not voci: raise ValueError('elenco vuoto')
    data = lambda v, k: parsedate_to_datetime(v.findtext(g + k)).strftime('%Y-%m-%d')
    for v in voci:
        tipo = v.findtext(g + 'eventtype')
        if tipo in ('EQ', 'WF') or v.findtext(g + 'iscurrent') != 'true': continue
        lon, lat = coord(v.findtext(f'{geo}Point/{geo}long'), v.findtext(f'{geo}Point/{geo}lat'))
        out.append({'lon': lon, 'lat': lat, 'tipo': tipo, 'livello': v.findtext(g + 'alertlevel'), 'paese': v.findtext(g + 'country') or '', 'nome': v.findtext(g + 'eventname') or '',
                    'dal': data(v, 'fromdate'), 'al': data(v, 'todate'), 'url': (v.findtext('link') or '').replace('http://', 'https://')})
    return {'dati': out}

def maremoti(testi=None):
    """Ultimo bollettino dei due centri USA (Pacifico; Atlantico e Alaska)."""
    a = '{http://www.w3.org/2005/Atom}'; geo = '{http://www.w3.org/2003/01/geo/wgs84_pos#}'; out = {}
    for x in testi or [leggi(f'https://www.tsunami.gov/events/xml/{c}Atom.xml') for c in ('PHEB', 'PAAQ')]:
        for v in ET.fromstring(x).findall(a + 'entry'):
            s = ' '.join(v.find(a + 'summary').itertext()); cat = re.search(r'Category:\s*(\w+)', s); mag = re.search(r'Magnitude:\s*([\d.]+)', s)
            if not cat: raise ValueError('bollettino senza categoria')
            lon, lat = coord(v.findtext(geo + 'long'), v.findtext(geo + 'lat'))
            link = next((l.get('href').strip() for l in v.findall(a + 'link') if l.get('title') == 'Bulletin'), 'https://www.tsunami.gov/')
            out[(lon, lat, v.findtext(a + 'updated'))] = {'lon': lon, 'lat': lat, 'luogo': v.findtext(a + 'title').strip(), 'data': v.findtext(a + 'updated'), 'categoria': cat[1], 'magnitudo': mag[1] if mag else '', 'url': link}
    return {'dati': list(out.values())}

def iceberg(testo=None):
    testo = testo or leggi('https://usicecenter.gov/File/DownloadCurrent?pId=134').decode('utf-8-sig')
    out = []
    for r in csv.DictReader(io.StringIO(testo)):
        lon, lat = coord(r['Longitude'], r['Latitude'])
        out.append({'lon': lon, 'lat': lat, 'nome': r['Iceberg'], 'km2': round(float(r['Area (sqKM)'])), 'data': datetime.strptime(r['Last Update'], '%m/%d/%Y').strftime('%Y-%m-%d')})
    return {'dati': out}

def relitti(testo=None):
    """[lon, lat, nome, codice Wikidata]. Nome in italiano, poi inglese, poi una lingua qualsiasi."""
    q = '''SELECT ?s (SAMPLE(?c) AS ?p) (SAMPLE(?li) AS ?i) (SAMPLE(?le) AS ?e) (SAMPLE(?la) AS ?a) WHERE{?s wdt:P31 wd:Q852190;wdt:P625 ?c.
 OPTIONAL{?s rdfs:label ?li FILTER(LANG(?li)="it")} OPTIONAL{?s rdfs:label ?le FILTER(LANG(?le)="en")} OPTIONAL{?s rdfs:label ?la}} GROUP BY ?s'''
    out = []
    for r in json.loads(testo or leggi('https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(q), 90))['results']['bindings']:
        m = re.fullmatch(r'Point\((\S+) (\S+)\)', r['p']['value'])  # senza punto: posizione dichiarata sconosciuta
        if m: out.append([*coord(m[1], m[2]), next((r[k]['value'] for k in 'iea' if k in r), ''), r['s']['value'].rsplit('/', 1)[1]])
    return {'dati': out}

# nome: (funzione, minimo di voci sotto il quale il risultato è anomalo)
FONTI = {'incendi': (incendi, 5000), 'disastri': (disastri, 1), 'maremoti': (maremoti, 1), 'iceberg': (iceberg, 5), 'relitti': (relitti, 25000)}

def salva(nome, o):
    DATI.mkdir(parents=True, exist_ok=True); f = DATI / f'{nome}.json'; p = f.with_suffix('.tmp')
    p.write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')), 'utf-8'); os.replace(p, f)

def aggiorna(nome):
    f, minimo = FONTI[nome]
    try:
        o = f()
        if len(o['dati']) < minimo: raise ValueError(f"solo {len(o['dati'])} voci, minimo {minimo}")
        salva(nome, {'aggiornato': adesso(), **o}); print(f"ok      {nome}: {len(o['dati'])}"); return True
    except Exception as e:
        print(f"ERRORE  {nome}: {type(e).__name__} {e}"[:200], '- resta il file di prima' if (DATI / f'{nome}.json').exists() else '- nessun file'); return False

def riprendi(sito, nome):
    """Il file già online diventa quello di prima. Alla prima pubblicazione non c'è: si va avanti."""
    try:
        o = json.loads(leggi(f'{sito.rstrip("/")}/dati/{nome}.json'))
        if len(o['dati']) < FONTI[nome][1] or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', o['aggiornato']): raise ValueError('contenuto anomalo')
        salva(nome, o)
    except Exception as e: print(f'non ripreso {nome}: {type(e).__name__} {e}'[:150])

if __name__ == '__main__':
    nomi = sys.argv[1:] or [n for n in FONTI if n != 'relitti' or not (DATI / 'relitti.json').exists()]
    if set(nomi) - set(FONTI): sys.exit(f'Fonti: {", ".join(FONTI)}')
    with ThreadPoolExecutor(5) as p:
        if os.environ.get('MAPPA_ONLINE'): list(p.map(lambda n: riprendi(os.environ['MAPPA_ONLINE'], n), nomi))
        esiti = list(p.map(aggiorna, nomi))
    sys.exit(0 if any(esiti) else 1)
