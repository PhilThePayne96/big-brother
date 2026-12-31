"""Scarica le fonti che il browser non può leggere e le riduce in sito/dati/*.json.
Uso: python raccogli.py [nomi]   (senza nomi: tutte le fonti a cadenza; "relitti", "porti" e "voli" solo se chiesti o se manca il file)
Con MAPPA_ONLINE=indirizzo del sito, prima riprende i file già pubblicati.
Se una fonte non risponde o dà un risultato anomalo resta il file di prima, con la sua data. Solo libreria standard."""
import csv, io, json, math, os, re, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
DATI = Path(os.environ.get('MAPPA_DATI') or Path(__file__).resolve().parent.parent / 'sito' / 'dati')
adesso = lambda: datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def leggi(url, attesa=60, tipo='*/*'):
    for giro in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'world-map-reader/1.0', 'Accept': tipo}), timeout=attesa) as r: return r.read()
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

def semplice(p, tol=.02):
    """Douglas-Peucker: toglie i punti che spostano la linea meno di tol gradi."""
    if len(p) < 3: return p
    tieni, pila = {0, len(p) - 1}, [(0, len(p) - 1)]
    while pila:
        a, b = pila.pop(); (x0, y0), (x1, y1) = p[a], p[b]; dx, dy = x1 - x0, y1 - y0; q = dx * dx + dy * dy; m, k = tol, None
        for i in range(a + 1, b):
            x, y = p[i]; t = max(0, min(1, ((x - x0) * dx + (y - y0) * dy) / q)) if q else 0
            d = ((x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2) ** .5
            if d > m: m, k = d, i
        if k: tieni.add(k); pila += [(a, k), (k, b)]
    return [p[i] for i in sorted(tieni)]

def punto(q, cifre):
    """Come coord, ma un'area a cavallo del meridiano 180 può proseguire oltre: la mappa lo capisce."""
    lon, lat = round(float(q[0]), cifre), round(float(q[1]), cifre)
    if not (-360 <= lon <= 360 and -90 <= lat <= 90): raise ValueError(f'coordinate impossibili: {lon} {lat}')
    return lon, lat

def area(testo):
    """[classe, 'P' o 'L', coordinate]. Cicloni: le tre fasce di vento e la rotta, senza le sagome ora per ora."""
    out = []
    for f in json.loads(testo)['features']:
        g, p = f['geometry'], f['properties']; c = p.get('Class') or ''; vento = 'km/h' in (p.get('polygonlabel') or '')
        if g['type'] == 'LineString' and c.startswith('Line_'): out.append(['rotta', 'L', semplice([punto(q, 2) for q in g['coordinates']])]); continue
        if g['type'] not in ('Polygon', 'MultiPolygon') or not (c in ('Poly_Affected', 'Poly_area') or (vento and c in ('Poly_Green', 'Poly_Orange', 'Poly_Red'))): continue
        for poli in g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]:
            # precisione secondo la grandezza: con 2 km fissi sparivano le alluvioni di pochi isolati
            largo = max(max(q[i] for q in poli[0]) - min(q[i] for q in poli[0]) for i in (0, 1)); tol = min(.02, largo / 80)
            anelli = [semplice([punto(q, 2 if largo > 2 else 4) for q in a], tol) for a in poli]
            if anelli and len(anelli[0]) > 3: out.append([c.removeprefix('Poly_'), 'P', [a for a in anelli if len(a) > 3]])
    return sorted(out, key=lambda x: ['Affected', 'area', 'Green', 'Orange', 'Red', 'rotta'].index(x[0]))

def ciclone(testo):
    """Raggio in km dei venti oltre 60 km/h all'ultima posizione e vento massimo indicato. GDACS mette la fascia del momento con la data, non con 'km/h'."""
    f = json.loads(testo)['features']; c = next(x for x in f if x['properties'].get('Class') == 'Point_Centroid'); (lon, lat), p = c['geometry']['coordinates'][:2], c['properties']; out = {}
    vento = p.get('severitydata') or {}
    if vento.get('severityunit') == 'km/h' and 0 < float(vento.get('severity') or 0) < 500: out['vento'] = round(float(vento['severity']))
    for x in f:
        q = x['properties']
        if q.get('Class') == 'Poly_Green' and 'km/h' not in (q.get('polygonlabel') or '') and q.get('polygondate') == p.get('todate') and x['geometry']['type'] == 'Polygon':
            d = [math.hypot(((a - lon + 180) % 360 - 180) * math.cos(math.radians(lat)), b - lat) * 111.2 for a, b in x['geometry']['coordinates'][0]]; r = round(sum(d) / len(d))
            if r >= 10: out['raggio'] = r
    return out

def metti_area(v):
    """Un'area che non si legge non blocca il resto: la mappa scrive che non è disponibile."""
    try:
        t = leggi(f"https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype={v['tipo']}&eventid={v['id'][0]}&episodeid={v['id'][1]}", 20); v['area'] = area(t)
        if v['tipo'] == 'TC': v.update(ciclone(t))
    except Exception as e: print(f"area non letta {v['tipo']} {v['id']}: {type(e).__name__} {e}"[:150])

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
                    'dal': data(v, 'fromdate'), 'al': data(v, 'todate'), 'url': (v.findtext('link') or '').replace('http://', 'https://'), 'id': [v.findtext(g + 'eventid'), v.findtext(g + 'episodeid')]})
    if not testo:
        with ThreadPoolExecutor(4) as p: list(p.map(metti_area, out))
    for v in out: del v['id']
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

def eruzioni(testo=None):
    """Vulcani segnalati in attività negli ultimi 60 giorni. Il browser potrebbe leggerli da sé, ma a volte la NASA non risponde per ore."""
    out = []
    for e in json.loads(testo or leggi('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=volcanoes&days=60', 90))['events']:
        p = [g for g in e['geometry'] if g['type'] == 'Point']
        if not p: continue
        lon, lat = coord(*p[-1]['coordinates'][:2]); out.append({'lon': lon, 'lat': lat, 'nome': e['title'], 't': p[-1]['date'], 'url': next((s['url'] for s in e.get('sources') or []), '')})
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

def porti(testo=None):
    """Codici UN/LOCODE dei luoghi, come ITGOA, col nome: serve a leggere le destinazioni scritte dalle navi.
    Dati Wikidata (CC0) dal servizio QLever, perché quello ufficiale va fuori tempo. Più voci per codice (città, porto, stazione): vince il nome più corto, mai un aeroporto."""
    q = '''PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
 SELECT ?c ?i ?e WHERE{?s wdt:P1937 ?c. OPTIONAL{?s rdfs:label ?i FILTER(LANG(?i)="it")} OPTIONAL{?s rdfs:label ?e FILTER(LANG(?e)="en")}}'''
    out = {}
    for r in json.loads(testo or leggi('https://qlever.cs.uni-freiburg.de/api/wikidata?query=' + urllib.parse.quote(q), 50, 'application/sparql-results+json'))['results']['bindings']:
        c = r['c']['value'].replace(' ', ''); n = next((r[k]['value'] for k in 'ie' if k in r), '')
        if re.search(r'aeroport|airport|airfield|air base|stazion|station|terminal|heliport|eliport', n, re.I): continue
        n = re.sub(r'^(porto d(i|el|ella|ello|ei|elle) |porto dell\'|port of (the )?)', '', n, flags=re.I); n = n[:1].upper() + n[1:]
        if re.fullmatch(r'[A-Z]{2}[A-Z2-9]{3}', c) and n and (c not in out or (len(n), n) < (len(out[c]), out[c])): out[c] = n
    out.setdefault('CNSHA', 'Shanghai')  # Wikidata lo dà solo all'aeroporto
    return {'dati': dict(sorted(out.items()))}

def voli(testi=None):
    """Tabelle per leggere gli aerei: aeroporti, compagnie, modelli, paese dal codice dell'aereo.
    Aeroporti da OurAirports (pubblico dominio); compagnie, modelli e codici da standing-data (CC0); città servita in italiano da Wikidata (CC0), perché Malpensa sta a Ferno ma serve Milano."""
    if not testi:
        sd = 'https://raw.githubusercontent.com/vradarserver/standing-data/main/'; q = '''SELECT ?c ?i WHERE{?a wdt:P239 ?c; wdt:P931 ?s. ?s rdfs:label ?i FILTER(LANG(?i)="it")}'''
        with ThreadPoolExecutor(4) as p: modelli = list(p.map(lambda l: leggi(f'{sd}model-type/schema-01/{l}.csv').decode('utf-8-sig'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'))
        testi = {'aeroporti': leggi('https://davidmegginson.github.io/ourairports-data/airports.csv').decode(), 'compagnie': leggi(sd + 'airlines/schema-01/airlines.csv').decode('utf-8-sig'), 'blocchi': leggi(sd + 'code-blocks/schema-01/code-blocks.csv').decode('utf-8-sig'),
                 'modelli': modelli, 'citta': leggi('https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(q), 90).decode()}
    righe = lambda s: csv.DictReader(io.StringIO(s)); citta = {}
    for r in json.loads(testi['citta'])['results']['bindings']:
        k, n = r['c']['value'], r['i']['value']; citta.setdefault(k, set()).add(n)
    aeroporti = {}
    for r in righe(testi['aeroporti']):
        k = r['icao_code']
        if not re.fullmatch('[A-Z]{4}', k) or r['type'] in ('closed', 'heliport'): continue
        lon, lat = coord(r['longitude_deg'], r['latitude_deg'], 2); c = citta.get(k, ()); paese = r['iso_country']
        # più città servite: quella che compare nel nome dell'aeroporto (Milan Malpensa, Milano), se no il comune della fonte senza la provincia
        nel_nome = [x for x in c if len(x) > 3 and x[:5].lower() in r['name'].lower()]; scelta = next(iter(c)) if len(c) == 1 else nel_nome[0] if len(nel_nome) == 1 else re.sub(r' \([A-Z]{2}\)$', '', r['municipality'])
        aeroporti[k] = [r['iata_code'], r['name'], scelta, paese, lat, lon]
    modelli = {}
    for s in testi['modelli']:
        for r in righe(s):
            if r['IsActive'] == '1': modelli.setdefault(r['ICAO'], f"{r['Manufacturer']} {r['Model']}".strip())
    compagnie = {r['ICAO']: r['Name'] for r in righe(testi['compagnie']) if re.fullmatch('[A-Z]{3}', r['ICAO'] or '')}
    blocchi = sorted([int(r['Start'], 16), int(r['Finish'], 16), r['CountryISO2']] for r in righe(testi['blocchi']) if r['CountryISO2'] != 'ZZ')
    if len(modelli) < 1500 or len(compagnie) < 3000 or len(blocchi) < 150: raise ValueError(f'tabelle troppo corte: {len(modelli)} {len(compagnie)} {len(blocchi)}')
    return {'modelli': modelli, 'compagnie': compagnie, 'blocchi': blocchi, 'dati': aeroporti}

# nome: (funzione, minimo di voci sotto il quale il risultato è anomalo)
FONTI = {'incendi': (incendi, 5000), 'disastri': (disastri, 1), 'maremoti': (maremoti, 1), 'iceberg': (iceberg, 5), 'eruzioni': (eruzioni, 1), 'relitti': (relitti, 25000), 'porti': (porti, 30000), 'voli': (voli, 7000)}
UNA_VOLTA = ('relitti', 'porti', 'voli')  # solo se chiesti o se manca il file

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
    nomi = sys.argv[1:] or [n for n in FONTI if n not in UNA_VOLTA or not (DATI / f'{n}.json').exists()]
    if set(nomi) - set(FONTI): sys.exit(f'Fonti: {", ".join(FONTI)}')
    with ThreadPoolExecutor(5) as p:
        if os.environ.get('MAPPA_ONLINE'): list(p.map(lambda n: riprendi(os.environ['MAPPA_ONLINE'], n), nomi))
        esiti = list(p.map(aggiorna, nomi))
    sys.exit(0 if any(esiti) else 1)
