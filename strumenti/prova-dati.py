"""Prove della raccolta con dati finti e rotti, in una cartella temporanea. Uso: python prova-dati.py"""
import json, os, sys, tempfile
from pathlib import Path
T = tempfile.TemporaryDirectory(); os.environ['MAPPA_DATI'] = T.name
sys.path.insert(0, str(Path(__file__).parent)); import raccogli as r
ko = 0
def ok(n, v):
    global ko; ko += not v; print('ok    ' if v else 'ERRORE', n)
def rompe(f, *a):
    try: f(*a); return False
    except Exception: return True
T0 = 'latitude,longitude,confidence,frp,acq_date,acq_time\n'
d = r.incendi(T0 + '1.00049,2,nominal,3.6,2026-12-31,2350\n1,2,low,9,2026-12-31,2350\n-5,-60,high,10,2027-01-01,0005\n-5,-60,high,12,2027-01-01,0005\n7,7,high,5,2026-12-30,2359\n')
ok('incendi: via bassa affidabilità, doppioni e oltre 24 ore', d['dati'] == [[2.0, 1.0, 4, 1425], [-60.0, -5.0, 12, 1440]] and d['base'] == '2026-12-31T00:05:00Z')
ok('incendi: file vuoto', rompe(r.incendi, T0)); ok('incendi: pagina di errore al posto del CSV', rompe(r.incendi, '<html>errore</html>\n<p>'))
ok('incendi: coordinata impossibile', rompe(r.incendi, T0 + '95,2,high,3,2026-12-31,1\n'))
g = lambda tipo, corr='true': f'''<item><link>http://www.gdacs.org/x</link><g:eventtype>{tipo}</g:eventtype><g:iscurrent>{corr}</g:iscurrent><g:alertlevel>Red</g:alertlevel><g:country>X</g:country><g:eventname/><g:fromdate>Wed, 30 Dec 2026 13:08:41 GMT</g:fromdate><g:todate>Wed, 30 Dec 2026 13:08:41 GMT</g:todate><p:Point><p:lat>-1.5</p:lat><p:long>30</p:long></p:Point></item>'''
x = lambda s: f'<rss xmlns:g="http://www.gdacs.org" xmlns:p="http://www.w3.org/2003/01/geo/wgs84_pos#"><channel>{s}</channel></rss>'
d = r.disastri(x(g('TC') + g('EQ') + g('WF') + g('FL', 'false')))['dati']
ok('disastri: solo quelli in corso, senza terremoti e incendi', [(v['tipo'], v['lon'], v['lat'], v['dal']) for v in d] == [('TC', 30.0, -1.5, '2026-12-30')])
ok('disastri: elenco vuoto', rompe(r.disastri, x('')))
q = lambda c, lab, t='Polygon', k=None: {'geometry': {'type': t, 'coordinates': k or [[[0, 0], [1, .001], [2, 0], [2, 2], [0, 2], [0, 0]]]}, 'properties': {'Class': c, 'polygonlabel': lab}}
d = r.area(json.dumps({'features': [q('Point_Centroid', 'Centroid', 'Point', [0, 0]), q('Poly_Red', '120 km/h'), q('Poly_Green', '60 km/h'), q('Poly_Green', '03/11 06:00'), q('Line_Line_0', 'HU', 'LineString', [[0, 0], [5, 5]]), q('Poly_Global', 'Global area'), q('Poly_Affected', 'Affected area')]}))
ok('aree: classi giuste, in ordine, linee semplificate', [(a, b) for a, b, _ in d] == [('Affected', 'P'), ('Green', 'P'), ('Red', 'P'), ('rotta', 'L')] and d[0][2] == [[(0, 0), (2, 0), (2, 2), (0, 2), (0, 0)]])
d = r.area(json.dumps({'features': [q('Poly_Affected', '', 'MultiPolygon', [[[[151.77, -32.92], [151.78, -32.92], [151.78, -32.93], [151.77, -32.92]]]])]})); ok('aree: anche quelle di pochi isolati', len(d) == 1 and len(d[0][2][0]) == 4)
d = r.area(json.dumps({'features': [q('Poly_Affected', '', 'Polygon', [[[179, 0], [181, 0], [181, 1], [179, 0]]])]})); ok('aree: a cavallo del meridiano 180', d[0][2][0][1] == (181, 0))
def tc(raggio, lon=0): return json.dumps({'features': [{'geometry': {'type': 'Point', 'coordinates': [lon, 0]}, 'properties': {'Class': 'Point_Centroid', 'todate': 'B', 'severitydata': {'severity': 157.4, 'severityunit': 'km/h'}}}] + [{'geometry': {'type': 'Polygon', 'coordinates': [[[lon + g, 0], [lon, g], [lon - g, 0], [lon, -g]]]}, 'properties': {'Class': 'Poly_Green', 'polygonlabel': e, 'polygondate': t}} for g, e, t in ((9, '60 km/h', 'B'), (raggio, 'oggi', 'B'), (5, 'domani', 'C'))]})
ok('ciclone: raggio del momento, non della rotta né della previsione', r.ciclone(tc(1)) == {'vento': 157, 'raggio': 111} and r.ciclone(tc(1, 179.5)) == {'vento': 157, 'raggio': 111}); ok('ciclone: raggio nullo non si inventa', r.ciclone(tc(0)) == {'vento': 157})
v = {'tipo': 'FL', 'id': ['1', '1']}; vero = r.leggi; r.leggi = lambda *a: b'<html>'; r.metti_area(v); r.leggi = vero; ok('area rotta: il disastro resta', 'area' not in v and v['tipo'] == 'FL')
m = lambda cat: f'''<feed xmlns="http://www.w3.org/2005/Atom" xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#"><entry><title> A </title><updated>2026-12-30T00:00:00Z</updated><geo:lat>1</geo:lat><geo:long>2</geo:long><summary><div><b>{cat}</b> Warning <b>Preliminary Magnitude: </b>8.1(Mwp)</div></summary><link title="Bulletin" href=" https://x "/></entry></feed>'''
d = r.maremoti([m('Category:')] * 2)['dati']; ok('maremoti: categoria e magnitudo, doppioni uniti', len(d) == 1 and d[0]['categoria'] == 'Warning' and d[0]['magnitudo'] == '8.1' and d[0]['url'] == 'https://x')
ok('maremoti: categoria assente', rompe(r.maremoti, [m('')]))
ok('iceberg: data americana', r.iceberg('Iceberg,Latitude,Longitude,Area (sqKM),Last Update\nA1,-60,-20,254.38,12/24/2026\n')['dati'][0] == {'lon': -20.0, 'lat': -60.0, 'nome': 'A1', 'km2': 254, 'data': '2026-12-24'})
e = lambda *g, s=1: {'title': 'V', 'sources': [{'url': 'https://v'}] * s, 'geometry': [{'type': t, 'date': d, 'coordinates': c} for t, d, c in g]}
d = r.eruzioni(json.dumps({'events': [e(('Point', 'A', [1, 2]), ('Point', 'B', [3, 4])), e(('Polygon', 'A', [[[0, 0]]])), e(('Point', 'C', [5, 6]), s=0)]}))['dati']
ok('eruzioni: ultima posizione, senza punto fuori, senza fonte resta', [(v['lon'], v['lat'], v['t'], v['url']) for v in d] == [(3.0, 4.0, 'B', 'https://v'), (5.0, 6.0, 'C', '')])
ok('eruzioni: pagina di errore', rompe(r.eruzioni, '<html>'))
T3 = {'aeroporti': 'icao_code,type,longitude_deg,latitude_deg,iso_country,iata_code,name,municipality\nLIMC,large_airport,8.72,45.63,IT,MXP,Milan Malpensa,Ferno (VA)\nLFSB,large_airport,7.5,47.6,FR,BSL,EuroAirport,Bale\nXXXX,closed,1,1,IT,,Chiuso,X\n12AB,small_airport,1,1,US,,Codice strano,X\n', 'citta': json.dumps({'results': {'bindings': [{'c': {'value': a}, 'i': {'value': i}} for a, i in (('LIMC', 'Milano'), ('LIMC', 'Varese'), ('LFSB', 'Mulhouse'), ('LFSB', 'Basilea'))]}}), 'compagnie': 'Code,Name,ICAO\n', 'blocchi': 'Start,Finish,CountryISO2\n', 'modelli': []}
ok('voli: tabelle troppo corte non passano', rompe(r.voli, T3)); lettere = [a + b + c for a in 'ABCDEFGHIJKLMNOPQRST' for b in 'ABCDEFGHIJKLMNOPQRST' for c in 'ABCDEFGHIJ']
T3.update(compagnie='Code,Name,ICAO\n' + ''.join(f'x,N,{k}\n' for k in lettere), blocchi='Start,Finish,CountryISO2\n000000,FFFFFF,ZZ\n' + '300000,33FFFF,IT\n' * 200, modelli=['ICAO,Manufacturer,Model,IsActive\n' + ''.join(f'{k},A,B,1\n' for k in lettere) + 'ZZZ,Vecchio,V,0\n']); d = r.voli(T3)
ok('voli: città servita nel nome, dubbio al comune, chiusi e codici strani fuori', {k: v[2] for k, v in d['dati'].items()} == {'LIMC': 'Milano', 'LFSB': 'Bale'} and 'ZZZ' not in d['modelli'] and d['blocchi'][0] == [0x300000, 0x33FFFF, 'IT'] and len(d['blocchi']) == 200)
w = lambda p: {'s': {'value': 'http://www.wikidata.org/entity/Q1'}, 'p': {'value': p}, 'e': {'value': 'N'}}
ok('relitti: posizione sconosciuta scartata', r.relitti(json.dumps({'results': {'bindings': [w('Point(1.5 2)'), w('http://genid/1')]}}))['dati'] == [[1.5, 2.0, 'N', 'Q1']])
b = lambda c, **n: {'c': {'value': c}, **{k: {'value': v} for k, v in n.items()}}
ok('porti: nome italiano, il più corto, codici strani fuori', r.porti(json.dumps({'results': {'bindings': [b('ITGOA', i='porto di Genova', e='Port of Genoa'), b('IT GOA', i='Genova', e='Genoa'), b('XX', e='N'), b('NLRTM', e='Rotterdam'), b('CNSHA', i='porto di Shanghai'), b('CNSHA', i='Aeroporto X'), b('FRXXX')]}}))['dati'] == {'ITGOA': 'Genova', 'NLRTM': 'Rotterdam', 'CNSHA': 'Shanghai'})
def rotta(): raise OSError('fonte giù')
f = Path(T.name) / 'iceberg.json'; r.salva('iceberg', {'aggiornato': 'prima', 'dati': [1]}); prima = f.read_bytes()
r.FONTI['iceberg'] = (rotta, 5); ok('fonte giù: resta il file di prima', not r.aggiorna('iceberg') and f.read_bytes() == prima)
r.FONTI['iceberg'] = (lambda: {'dati': [1]}, 5); ok('risultato troppo piccolo: resta il file di prima', not r.aggiorna('iceberg') and f.read_bytes() == prima)
online = json.dumps({'aggiornato': '2026-12-30T10:00:00Z', 'dati': [1] * 6}); r.leggi = lambda u, *a: online.encode(); r.riprendi('https://x/', 'iceberg')
ok('riprende il file online', json.loads(f.read_text('utf-8'))['aggiornato'] == '2026-12-30T10:00:00Z'); prima = f.read_bytes()
r.leggi = lambda u, *a: b'<html>404</html>'; r.riprendi('https://x', 'iceberg'); ok('file online rovinato: non lo prende', f.read_bytes() == prima)
ok('nessun file provvisorio rimasto', not list(Path(T.name).glob('*.tmp')))
print('TUTTO OK' if not ko else f'{ko} ERRORI'); sys.exit(bool(ko))
