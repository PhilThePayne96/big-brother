'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const link = (u, t) => /^https?:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>` : '';
const num = n => Number(n).toLocaleString('it-IT');
const ora = d => { const x = new Date(d); return isNaN(x) ? 'data non indicata' : x.toLocaleString('it-IT', {dateStyle: 'short', timeStyle: 'short'}); };
const giorno = d => { const x = new Date(d); return isNaN(x) ? 'data non indicata' : x.toLocaleDateString('it-IT'); };
const json = async u => { const r = await fetch(u, {signal: AbortSignal.timeout(45000)}); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); };
const fc = f => ({type: 'FeatureCollection', features: f});
const pt = (lon, lat, p) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [lon, lat]}, properties: p});
const eta = d => { const h = (Date.now() - new Date(d)) / 36e5; return h < 48 ? `${Math.round(h)} h fa` : `${Math.round(h / 24)} giorni fa`; };
// file preparati dai nostri script: "vecchio" oltre le ore indicate
const file = async (n, ore) => { const d = await json(`dati/${n}.json`); d.vecchio = ore && Date.now() - new Date(d.aggiornato) > ore * 36e5 ? eta(d.aggiornato) : ''; return d; };

const SFUMA = 250; // ms di comparsa delle etichette
const map = new maplibregl.Map({fadeDuration: SFUMA, container: 'mappa', style: 'https://tiles.openfreemap.org/styles/dark', center: [12.5, 42], zoom: innerWidth < 700 ? 3.6 : 4.3, attributionControl: {compact: true, customAttribution: '<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>'}});
// Etichette e misura del globo di MapLibre possono tenersi sveglie a vicenda: la mappa ferma si ridisegna senza fine e consuma batteria. Dipende da quanti fotogrammi dura un giro, quindi nessun valore di fadeDuration basta sempre, e 0 dimezza la fluidità in movimento
// Se da ferma si ridisegna da 1,5 s di fila, per pochi fotogrammi le etichette compaiono senza sfumare: l'aggancio si rompe. _fadeDuration è interno a MapLibre 5.24.2: se cambia versione, rilanciare la prova "riposo"
{
 let inizio = 0, prima = 0, corti = 0; const daCapo = t => { inizio = t; corti = 0; map._fadeDuration = SFUMA; };
 map.on('render', () => { const t = performance.now(); if (map.isMoving() || t - prima > 200) daCapo(t); prima = t; if (t - inizio < 1500) return; if (++corti > 12) daCapo(t); else map._fadeDuration = 0; });
 map.on('idle', () => daCapo(performance.now()));
}
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.on('style.load', () => map.setProjection({type: 'globe'}));

const NAVI = [['Cargo', '#38d6ff', 70, 79, 'cargo'], ['Petroliere', '#9b6bff', 80, 89, 'petroliera'], ['Passeggeri', '#ffe066', 60, 69, 'passeggeri'], ['Pesca', '#7ee081', 30, 30, 'pesca'], ['Vela e diporto', '#ffc2f0', 36, 37, 'vela']], ALTRE = '#9fb3cc';
const LUNGA = 460; // la nave più lunga mai costruita era di 458 m: oltre è un errore di chi trasmette
// prua vera se trasmessa; la rotta vale solo se la nave si muove, da ferma è un numero a caso. -1 = ignota
const PRUA = ['case', ['has', 'heading'], ['get', 'heading'], ['all', ['has', 'hdg'], ['>', ['coalesce', ['get', 'sog'], 0], 1]], ['get', 'hdg'], -1], pruaDi = p => p.heading ?? (p.sog > 1 ? p.hdg ?? -1 : -1);
const tipoNave = t => NAVI.find(([, , a, b]) => t >= a && t <= b)?.[0] || 'Altro o non indicato';
const DISASTRI = {FL: 'Alluvione', TC: 'Ciclone', DR: 'Siccità', VO: 'Vulcano'}, FIGURE = {FL: 'alluvione', TC: 'ciclone', DR: 'siccita', VO: 'vulcano'}, COL_ALLERTA = {Green: '#4f8cff', Orange: '#ff9f1c', Red: '#ff3b3b'}, ALLERTA = {Green: 'bassa', Orange: 'media', Red: 'alta'};
const FAMIGLIE = {'Drifting Buoy': 'Boa alla deriva', 'Profiling Float': 'Galleggiante che si immerge', 'Ship Weather Station': 'Stazione meteo su nave', 'Moored Buoy': 'Boa ormeggiata', 'Fixed Platform': 'Piattaforma fissa', 'Glider': 'Drone sottomarino', 'Ice Buoy': 'Boa sul ghiaccio'};
const INAT = 'https://api.inaturalist.org/v2/observations?photos=true&per_page=200&order_by=observed_on&quality_grade=research&taxon_id=1&locale=it&photo_license=cc0,cc-by,cc-by-nc,cc-by-sa,cc-by-nc-sa&fields=(uri:!t,observed_on:!t,geojson:!t,obscured:!t,taxon:(name:!t,preferred_common_name:!t,ancestor_ids:!t),photos:(url:!t,attribution:!t,license_code:!t),description:!t,tags:!t,annotations:(controlled_attribute_id:!t,controlled_value_id:!t,vote_score:!t))';
// orsi, cani selvatici, felini, elefanti, primati, cetacei, foche, squali, cervi, coccodrilli, canguri, rapaci notturni, pinguini: tra le foto più recenti, quasi tutte di uccelli e insetti, non si vedrebbero
const GRANDI = '&taxon_id=41636,42043,41944,43692,43367,152871,41687,41736,551307,42158,26039,42864,19350,67564';
const APERTE = /^(cc0|cc-by|cc-by-nc|cc-by-sa|cc-by-nc-sa)$/;
const diretta = async liv => { const f = (await file('dirette')).dati.filter(d => d.livello === liv); return {f: f.map(d => pt(d.lon, d.lat, d)), n: f.length}; };
const vediDiretta = p => `<b>${esc(p.nome)}</b><br><small>Posizione indicativa</small><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.id)}" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(p.nome)}"></iframe>${link('https://www.youtube.com/watch?v=' + p.id, 'Apri su YouTube')}`;

// colore dei terremoti: profondità in km. Animali: vedi animali.js
const PROFONDITA = [['Fino a 70 km', '#ffb020', -99], ['70-300 km', '#ff6fae', 70], ['Oltre 300 km', '#8f8bff', 300]];
const passi = (v, a) => ['interpolate', ['linear'], v, ...a], perZoom = (...a) => passi(['zoom'], a);
const idArea = p => `terremoti-area-${String(p.url || '').split('/').pop()}-${p.agg}`;
const STATI_USA = /^(Alaska|California|CA|Hawaii|Washington|Oregon)$/;
const perNome = (p, g) => { const c = daNome(p.paese); return [c.length ? c : daPosizione(g), p.paese]; };

/* Ogni voce: k chiave, g gruppo, n nome, c colore, on accesa all'avvio, min minuti tra due letture,
   carica() -> {f punti, n conteggio, vecchio}, oppure monta() per riquadri già pronti; h(p) testo del riquadro.
   i icona, im icona scelta punto per punto, d grandezza, da: sotto questo zoom restano pallini di raggio r (livelli fittissimi),
   t(p) titolo dell'etichetta, s(p, posizione) -> [codici dei paesi, testo di riserva, premessa], dopo(punti) aree e animazioni.
   Gli strati di una voce si chiamano come la voce o "voce-qualcosa" */
const VOCI = [
 {k: 'terremoti', g: 'Eventi naturali', n: 'Terremoti, 24 ore', c: '#ffb020', on: 1, min: 5, i: 'terremoto', im: ['step', ['get', 'km'], ic('terremoto', PROFONDITA[0][1]), 70, ic('terremoto', PROFONDITA[1][1]), 300, ic('terremoto', PROFONDITA[2][1])], d: passi(['get', 'mag'], [2.5, .5, 7, 1.7]), tipi: PROFONDITA.map(([n, c]) => [n, c, 'terremoto']), scala: 1, dopo: scosse,
  t: p => `Magnitudo ${num(p.mag)}`, s: (p, g) => { const c = daPosizione(g), n = String(p.luogo || '').split(', ').at(-1); return c.length ? [c] : [STATI_USA.test(n) ? ['US'] : daNome(n), '', 'In mare, vicino a ']; },
  carica: async () => { const f = (await json('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson')).features; return {f: f.map(x => pt(...x.geometry.coordinates.slice(0, 2), {mag: x.properties.mag, luogo: x.properties.place, t: x.properties.time, url: x.properties.url, km: x.geometry.coordinates[2], mmi: x.properties.mmi, scossa: /,shakemap,/.test(x.properties.types), dettaglio: x.properties.detail, agg: x.properties.updated})), n: f.length}; },
  h: p => `<b>Magnitudo ${num(p.mag)}</b><br>${esc(p.luogo)}<br>Profondità ${Math.round(p.km)} km<br>${p.scossa ? `Intensità massima stimata ${p.mmi != null ? num(Math.round(p.mmi * 10) / 10) : 'non indicata'} su 12. ${map.getLayer(idArea(p)) ? "Area colorata dove supera 2, fin dove arriva il calcolo dell'USGS" : 'Area non disegnata: scossa troppo lieve, oltre le 12 più forti o non ancora letta'}` : 'Area della scossa non calcolata dalla fonte'}<br><small>${ora(p.t)} · USGS</small><br>${link(p.url, 'Scheda')}`},
 {k: 'incendi', g: 'Eventi naturali', n: 'Punti caldi e incendi, 24 ore', c: '#ff5a36', on: 1, min: 30, i: 'fiamma', da: 5.5, calore: 1, d: perZoom(5.5, passi(['get', 'mw'], [0, .28, 200, .8]), 10, passi(['get', 'mw'], [0, .6, 200, 1.5])), t: p => `Punto caldo, ${num(p.mw)} MW`, s: (p, g) => [daPosizione(g)],
  carica: async () => { const d = await file('incendi', 6), b = +new Date(d.base); return {f: d.dati.map(([x, y, mw, m]) => pt(x, y, {mw, t: b + m * 6e4})), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>Punto caldo dal satellite</b><br>Potenza ${num(p.mw)} MW<br>Di solito è un incendio, può essere anche un vulcano o un impianto<br><small>${ora(p.t)} · NASA FIRMS, satellite NOAA-20</small>`},
 {k: 'eruzioni', g: 'Eventi naturali', n: 'Vulcani in attività', c: '#ff2e63', on: 1, min: 60, i: 'vulcano', d: 1, t: p => p.nome, s: (p, g) => [daPosizione(g)], dopo: f => Effetti.luoghi('eruzioni', {vulcani: f.map(x => ({lon: x.geometry.coordinates[0], lat: x.geometry.coordinates[1]}))}),
  carica: async () => { const d = await file('eruzioni', 24); return {f: d.dati.map(x => pt(x.lon, x.lat, x)), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>${esc(p.nome)}</b><br><small>Ultima segnalazione ${giorno(p.t)} · NASA EONET, elenco parziale. Fumo e lapilli sono una rappresentazione: la fonte dice solo che è in attività, non quanto fumo fa né quanto sale</small><br>${link(p.url, 'Fonte')}`},
 {k: 'disastri', g: 'Eventi naturali', n: 'Alluvioni, cicloni, siccità', c: '#4f8cff', on: 1, min: 30, i: 'alluvione', d: .9, dopo: areeDisastri, tipi: [['Allerta bassa', COL_ALLERTA.Green, 'fermo'], ['Media', COL_ALLERTA.Orange, 'fermo'], ['Alta', COL_ALLERTA.Red, 'fermo']],
  im: ['match', ['get', 'tipo'], ...Object.entries(FIGURE).flatMap(([t, f]) => [t, ['match', ['get', 'livello'], ...['Red', 'Orange'].flatMap(l => [l, ic(f, COL_ALLERTA[l])]), ic(f, COL_ALLERTA.Green)]]), ic('fermo', COL_ALLERTA.Green)],
  t: p => `${DISASTRI[p.tipo] || p.tipo}${p.nome ? ' ' + p.nome : ''}`, s: perNome,
  carica: async () => { const d = await file('disastri', 6); return {f: d.dati.map(({area, ...x}) => ({...pt(x.lon, x.lat, {...x, conArea: !!area?.length}), area})), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>${esc(DISASTRI[p.tipo] || p.tipo)}${p.nome ? ' ' + esc(p.nome) : ''}</b><br>Allerta ${esc(ALLERTA[p.livello] || p.livello)}<br>${p.conArea ? (p.tipo === 'TC' ? 'Sulla mappa: rotta e fasce di vento oltre 60, 90 e 120 km/h' : 'Area colpita disegnata sulla mappa') : 'Area colpita non disponibile'}${p.tipo === 'TC' ? `${p.vento ? `<br>Vento massimo indicato: ${num(p.vento)} km/h` : ''}<br><small>La spirale di nubi è una rappresentazione. ${p.raggio ? `È larga 2,2 volte la zona con venti oltre 60 km/h (raggio ${num(p.raggio)} km)` : 'La larghezza è indicativa, la fonte non la dà'}; da molto lontano è ingrandita. Il verso in cui gira è quello vero</small>` : p.tipo === 'VO' ? '<br><small>Fumo e lapilli sono una rappresentazione</small>' : ''}<br><small>Dal ${giorno(p.dal)} al ${giorno(p.al)} · GDACS, dato indicativo</small><br>${link(p.url, 'Scheda')}`},
 {k: 'maremoti', g: 'Eventi naturali', n: 'Bollettini maremoto', c: '#00e5c0', on: 1, min: 15, i: 'maremoto', im: ['case', ['get', 'attivo'], ic('maremoto', '#ff3b3b'), ic('maremoto', '#00e5c0')], d: ['case', ['get', 'attivo'], 1.4, .85], t: p => p.attivo ? 'Allerta maremoto' : 'Bollettino maremoto', s: (p, g) => [daPosizione(g)],
  carica: async () => { const d = await file('maremoti', 6), f = d.dati.map(x => ({...x, attivo: x.categoria !== 'Information' && Date.now() - new Date(x.data) < 864e5})), a = f.filter(x => x.attivo).length; return {f: f.map(x => pt(x.lon, x.lat, x)), n: a ? `${a} in allerta` : 'nessuna allerta', vecchio: d.vecchio}; },
  h: p => `<b>${p.attivo ? 'Allerta maremoto' : p.categoria === 'Information' ? 'Bollettino informativo, nessuna allerta' : 'Allerta di oltre 24 ore fa'}</b><br>${esc(p.luogo)}${p.magnitudo ? '<br>Magnitudo ' + num(p.magnitudo) : ''}<br><small>${ora(p.data)} · NOAA. Per la sicurezza valgono solo gli avvisi ufficiali</small><br>${link(p.url, 'Bollettino')}`},
 {k: 'vulcani', g: 'Eventi naturali', n: 'Tutti i vulcani', c: '#e0a07d', i: 'vulcano', da: 3.5, r: 2, d: perZoom(3.5, .4, 8, .9), t: p => p.nome, s: perNome,
  carica: async () => { const d = await json('https://volcanoes.usgs.gov/vsc/api/volcanoApi/volcanoesGVP'); return {f: d.map(v => pt(v.longitude, v.latitude, {nome: v.vName, paese: v.country, m: v.elevation_m, url: String(v.webpage || '').replace('http://', 'https://')})), n: d.length}; },
  h: p => `<b>${esc(p.nome)}</b><br>${num(p.m)} m di altezza<br><small>Global Volcanism Program, Smithsonian Institution. L'elenco non dice se è attivo</small><br>${link(p.url, 'Scheda')}`},
 {k: 'meteo', g: 'Eventi naturali', n: 'Pioggia e neve', c: '#6fb4ff', on: 1, min: 10, i: 'neve', tipi: [['Pioggia debole', '#82beff', 'pioggia'], ['Forte', '#9146eb', 'pioggia'], ['Neve', '#eaf4ff', 'neve']], monta: montaPiogge},
 {k: 'pioggia', g: 'Eventi naturali', n: 'Pioggia dal radar', c: '#6f8cff', min: 10, i: 'pioggia',
  monta: async () => { const d = await json('https://api.rainviewer.com/public/weather-maps.json'), p = d.radar.past.at(-1), t = [`${d.host}${p.path}/256/{z}/{x}/{y}/2/1_1.png`];
   if (map.getSource('pioggia')) map.getSource('pioggia').setTiles(t); else { map.addSource('pioggia', {type: 'raster', tileSize: 256, maxzoom: 6, tiles: t, attribution: '<a href="https://www.rainviewer.com/">Weather data by RainViewer</a>'}); map.addLayer({id: 'pioggia', type: 'raster', source: 'pioggia', paint: {'raster-opacity': .7}}, etichette); }
   return 'ore ' + new Date(p.time * 1000).toLocaleTimeString('it-IT', {timeStyle: 'short'}); }},
 {k: 'dirEventi', g: 'Eventi naturali', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, i: 'video', s: perNome, carica: () => diretta('Eventi naturali'), h: vediDiretta},

 ...(PASSAGGIO ? [VOCE_AEREI] : []),

 {k: 'navi', g: 'Mare', n: 'Navi', c: '#38d6ff', on: 1, i: 'cargo', tipi: [...NAVI.map(t => [t[0], t[1], t[4]]), ['Altro', ALTRE, 'nave'], ['Direzione ignota', ALTRE, 'fermo']],
  t: p => p.name || 'Nave senza nome', s: p => [p.flag ? [p.flag] : [], 'non indicata', 'Bandiera: '],
  monta: async () => { if (!map.getSource('navi')) { await json('https://ais.openwaters.io/v1/vessels/tiles.json');
    map.addSource('navi', {type: 'vector', url: 'https://ais.openwaters.io/v1/vessels/tiles.json', attribution: '<a href="https://openwaters.io/ais/faq/license/">Open Waters AIS</a> · <a href="https://www.aishub.net">Data: AISHub contributors</a>'});
    const t = ['coalesce', ['get', 'type'], 0];
    const scelta = (f, altra) => ['case', ...NAVI.flatMap(([, c, a, b, i]) => [['all', ['>=', t, a], ['<=', t, b]], ic(f || i, c)]), ic(altra, ALTRE)], in3d = m => ['all', ['>=', PRUA, 0], ['>=', ['coalesce', ['get', 'length'], 0], m], ['<=', ['get', 'length'], LUNGA]];
    const im = ['case', ['>=', PRUA, 0], scelta('', 'nave'), scelta('fermo', 'fermo')]; registraIcone(map);
    map.addLayer({id: 'navi', type: 'symbol', source: 'navi', 'source-layer': 'vessels', filter: ['==', ['get', 'kind'], 'vessel'], layout: {'icon-image': im, 'icon-size': perZoom(1, .22, 5, .4, 9, .7, 13, 1), 'icon-rotate': ['max', PRUA, 0], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true},
     // da vicino l'icona lascia il posto allo scafo 3D, con le stesse soglie di navi3d()
     paint: {'icon-opacity': ['step', ['zoom'], .95, 13, ['case', in3d(80), 0, .95], 15, ['case', in3d(12), 0, .95]]}});
    map.addSource('navi3d', {type: 'geojson', data: fc([])}); map.addLayer({id: 'navi-3d', type: 'fill-extrusion', source: 'navi3d', minzoom: 13, paint: {'fill-extrusion-color': ['get', 'colore'], 'fill-extrusion-height': ['get', 'alto'], 'fill-extrusion-base': ['get', 'basso'], 'fill-extrusion-opacity': .95}}); }
   return 'dal vivo'; }, h: p => nave(p)},
 {k: 'mare', g: 'Mare', n: 'Mare mosso', c: '#4fc3e8', min: 15, i: 'onda', tipi: FRECCE.map(([h, c], i) => [h ? `${num(h)} m` : 'Calmo', c, 'freccia']), monta: montaOnde, t: p => `Onde di ${uno(p.h)} m`, h: p => schedaMare(p)},
 {k: 'iceberg', g: 'Mare', n: 'Grandi iceberg', c: '#e8f7ff', on: 1, min: 360, i: 'iceberg', d: passi(['sqrt', ['get', 'km2']], [5, .6, 60, 1.6]), t: p => `Iceberg ${p.nome}`,
  carica: async () => { const d = await file('iceberg', 48); return {f: d.dati.map(x => pt(x.lon, x.lat, x)), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>Iceberg ${esc(p.nome)}</b><br>${num(p.km2)} km²<br><small>Posizione del ${giorno(p.data)} · US National Ice Center</small>`},
 {k: 'strumenti', g: 'Mare', n: 'Boe e strumenti', c: '#ffd23f', i: 'boa', da: 4, r: 1.6, d: perZoom(4, .38, 8, .8), t: p => FAMIGLIE[p.fam] || p.fam || 'Strumento',
  carica: async () => { const q = encodeURIComponent, d = (await json(`https://www.ocean-ops.org/api/1/data/platform?exp=${q('["ptfStatus.name=\'OPERATIONAL\'"]')}&include=${q('["ref","latestObs.lat","latestObs.lon","latestObs.obsDate","ptfModel.name","ptfModel.ptfType.ptfFamily.name"]')}`)).data.filter(x => x.latestObs?.lat != null && x.latestObs.lon != null);
   return {f: d.map(x => pt(x.latestObs.lon, x.latestObs.lat, {ref: x.ref, t: x.latestObs.obsDate + 'Z', m: x.ptfModel?.name, fam: x.ptfModel?.ptfType?.ptfFamily?.name})), n: d.length}; },
  h: p => `<b>${esc(FAMIGLIE[p.fam] || p.fam || 'Strumento')}</b><br>Codice ${esc(p.ref)}${p.m ? '<br>Modello ' + esc(p.m) : ''}<br><small>Ultima posizione ${ora(p.t)} · OceanOPS</small>`},
 {k: 'mareografi', g: 'Mare', n: 'Mareografi', c: '#36e0a0', i: 'mareografo', im: ['case', ['get', 'vivo'], ic('mareografo', '#36e0a0'), ic('mareografo', '#7d8da1')], da: 3.5, r: 2, colore: ['case', ['get', 'vivo'], '#36e0a0', '#7d8da1'], d: perZoom(3.5, .38, 8, .8), t: p => p.nome, s: (p, g) => { const c = daPosizione(g); return [c.length ? c : IOC[p.paese] ? [IOC[p.paese]] : [], p.paese]; },
  carica: async () => { const m = {}; for (const s of await json('https://www.ioc-sealevelmonitoring.org/service.php?query=stationlist')) if (s.Lat != null && s.Lon != null && (!m[s.Code] || (s.lasttime || '') > (m[s.Code].lasttime || ''))) m[s.Code] = s;
   const v = Object.values(m); return {f: v.map(s => { const t = s.lasttime ? s.lasttime.slice(0, 19).replace(' ', 'T') + 'Z' : ''; return pt(s.Lon, s.Lat, {cod: s.Code, nome: s.Location, paese: s.country, t, vivo: Date.now() - new Date(t) < 1728e5}); }), n: v.length}; },
  h: p => `<b>${esc(p.nome)}</b><br>${p.vivo ? 'Trasmette' : 'Fermo da oltre 2 giorni'}<br><small>Ultimo dato ${ora(p.t)} · IOC UNESCO</small><br>${link('https://www.ioc-sealevelmonitoring.org/station.php?code=' + encodeURIComponent(p.cod), 'Livello del mare')}`},
 {k: 'relitti', g: 'Mare', n: 'Relitti', c: '#b58cff', i: 'relitto', da: 5.5, r: perZoom(1, 1.1, 5, 2), bordo: 0, d: perZoom(5.5, .38, 10, .9), t: p => p.nome || 'Relitto senza nome', s: (p, g) => [daPosizione(g)],
  carica: async () => { const d = await file('relitti'); return {f: d.dati.map(([x, y, nome, q]) => pt(x, y, {nome, q})), n: d.dati.length}; },
  h: p => `<b>${esc(p.nome || 'Relitto senza nome')}</b><br><small>Wikidata</small><br>${link('https://www.wikidata.org/wiki/' + p.q, 'Scheda')}`},
 {k: 'dirMare', g: 'Mare', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, i: 'video', s: perNome, carica: () => diretta('Mare'), h: vediDiretta},

 {k: 'foto', g: 'Animali', n: 'Animali fotografati', c: '#6ee07a', on: 1, min: 15, i: 'zampa', tipi: [['Animale', '#6ee07a', 'zampa'], ['Solo escrementi', '#c98f52', 'escremento'], ['Altre tracce', '#c98f52', 'zampa']], im: ['case', ['==', ['slice', ['coalesce', ['get', 'traccia'], ''], 0, 10], 'escrementi'], ic('escremento', '#c98f52'), ['has', 'traccia'], ic('zampa', '#c98f52'), ['match', ['get', 'gruppo'], ...[...new Set(Object.values(FAMIGLIE_ANIMALI))].flatMap(f => [f, ic(f, '#6ee07a')]), ic('fermo', '#6ee07a')]], d: .85, t: p => p.nome + (p.traccia ? ` (${p.forse ? 'forse ' : ''}solo ${p.traccia})` : p.morto ? ' (animale morto)' : ''), s: (p, g) => [daPosizione(g)],
  carica: async () => { let z = ''; const vicino = map.getZoom() >= 5; if (vicino) { const b = map.getBounds(), l = x => ((x + 180) % 360 + 360) % 360 - 180; z = `&nelat=${b.getNorth().toFixed(3)}&swlat=${b.getSouth().toFixed(3)}&nelng=${l(b.getEast()).toFixed(3)}&swlng=${l(b.getWest()).toFixed(3)}`; }
   const [tutti, grandi] = await Promise.all([json(INAT + z), json(INAT.replace('&taxon_id=1&', GRANDI + '&').replace('per_page=200', 'per_page=100') + z).catch(e => (console.info('animali grandi non letti', String(e)), {results: []}))]);
   const f = [...new Map([...tutti.results, ...grandi.results].map(o => [o.uri, o])).values()].map(o => [o, o.photos?.find(x => APERTE.test(x.license_code))]).filter(([o, x]) => o.geojson && x);
   return {f: f.map(([o, x]) => pt(...o.geojson.coordinates, {nome: o.taxon?.preferred_common_name || o.taxon?.name, sci: o.taxon?.name, gruppo: animale(o.taxon?.ancestor_ids), img: x.url.replace('square', 'medium'), url: o.uri, t: o.observed_on, chi: x.attribution, sfocata: !!o.obscured, ...nellaFoto(o)})), n: `${f.length} ${vicino ? 'qui' : 'recenti'}`}; },
  h: p => `<b>${esc(p.nome)}</b>${p.sci !== p.nome ? `<br><i>${esc(p.sci)}</i>` : ''}<img src="${esc(p.img)}" alt="${esc(p.nome)}">${p.traccia ? `<b>${p.forse ? 'Forse nella' : 'Nella'} foto: ${esc(p.traccia)}, non l'animale</b><br>${p.forse ? "<small>Lo fa pensare il testo di chi l'ha caricata</small><br>" : ''}` : p.morto ? '<b>Nella foto: animale morto</b><br>' : p.ignoto ? "<small>Chi l'ha caricata non ha indicato se si vede l'animale o una sua traccia</small><br>" : ''}<small>Foto vera, scattata ${p.sfocata ? 'in questa zona (punto spostato apposta per proteggere l\'animale)' : 'qui'} il ${giorno(p.t)}. Non è in diretta<br>${esc(p.chi)}</small><br>${link(p.url, 'iNaturalist')}`},
 {k: 'idrofoni', g: 'Animali', n: 'Idrofoni delle orche', c: '#2ee6d6', on: 1, i: 'microfono', d: .8, t: p => p.nome,
  carica: async () => { const f = (await json('https://live.orcasound.net/api/json/feeds')).data.map(x => x.attributes).filter(a => a.visible && a.lat_lng); return {f: f.map(a => pt(a.lat_lng.lng, a.lat_lng.lat, {nome: a.name, slug: a.slug})), n: f.length}; },
  h: p => `<b>${esc(p.nome)}</b><br>Microfono sott'acqua per sentire le orche. Può essere spento<br><small>Orcasound, CC BY-NC-SA 4.0</small><br>${link('https://live.orcasound.net/listen/' + encodeURIComponent(p.slug), 'Ascolta')}`},
 {k: 'dirAnimali', g: 'Animali', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, i: 'video', s: perNome, carica: () => diretta('Animali'), h: vediDiretta}];

const CREDITI = [['https://earthquake.usgs.gov/', 'Terremoti e aree di scossa (ShakeMap): U.S. Geological Survey'], ['https://volcano.si.edu/', 'Tutti i vulcani: Global Volcanism Program, Smithsonian Institution, dal servizio USGS, uso non commerciale'], ['https://firms.modaps.eosdis.nasa.gov/', 'Punti caldi: NASA FIRMS'], ['https://eonet.gsfc.nasa.gov/', 'Vulcani in attività: NASA EONET'], ['https://www.gdacs.org/', 'Disastri: GDACS'], ['https://www.tsunami.gov/', 'Maremoti: NOAA'], ['https://open-meteo.com/', 'Pioggia, neve e onde: Weather data by Open-Meteo.com, CC BY 4.0, rielaborati in colori ed effetti'], ['https://www.nco.ncep.noaa.gov/pmb/products/gfs/', 'Modello della pioggia e della neve: NOAA NCEP GFS'], ['https://www.ecmwf.int/en/forecasts/datasets/open-data', 'Modello delle onde: ECMWF WAM, CC BY 4.0'], ['https://github.com/open-meteo/typescript-omfiles', 'Lettore dei file di Open-Meteo: @openmeteo/file-reader, GPL 2.0'], ['https://www.rainviewer.com/', 'Weather data by RainViewer'],
 ['https://openwaters.io/ais/faq/license/', 'Navi: Open Waters AIS'], ['https://www.aishub.net', 'Data: AISHub contributors'], ['https://www.barentswatch.no/', 'Data delivered by BarentsWatch, NLOD 2.0'], ['https://www.digitraffic.fi/', 'Source: Fintraffic / digitraffic.fi, CC BY 4.0'], ['https://usicecenter.gov/', 'Iceberg: US National Ice Center'], ['https://www.ocean-ops.org/', 'Boe e strumenti: OceanOPS, uso non commerciale'], ['https://www.ioc-sealevelmonitoring.org/', 'Mareografi: IOC UNESCO e VLIZ, uso non commerciale'], ['https://www.wikidata.org/', 'Relitti e nomi dei porti: Wikidata, CC0'],
 ...(PASSAGGIO ? [['https://flyitalyadsb.com/', 'Aerei: Flight data: FlyItalyADSB (flyitalyadsb.com), CC BY-SA 4.0'], ['https://ourairports.com/data/', 'Aeroporti: OurAirports, pubblico dominio'], ['https://github.com/vradarserver/standing-data', 'Compagnie, modelli e paesi degli aerei: Virtual Radar Server, CC0']] : []),
 ['https://www.inaturalist.org/', 'Animali: iNaturalist, licenza scritta sotto ogni foto'], ['https://www.orcasound.net/', 'Idrofoni: Orcasound, CC BY-NC-SA 4.0'], ['https://cloudless.eox.at/', 'Satellite: EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020), CC BY-NC-SA 4.0'], ['https://openfreemap.org/', 'Mappa: OpenFreeMap, © OpenMapTiles, dati OpenStreetMap'], ['https://www.naturalearthdata.com/', 'Confini: Natural Earth'], ['https://flagcdn.com/', 'Bandiere: Flagpedia'], ['https://game-icons.net/', 'Icone di animali: Lorc, Delapouite e altri di game-icons.net, CC BY 3.0, ricolorate'], ['https://pictogrammers.com/library/mdi/', 'Icone di animali: Material Design Icons, Apache 2.0'], ['https://phosphoricons.com/', 'Icona degli insetti: Phosphor, MIT'], ['https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Rilievo: Mapzen Terrain Tiles, con dati USGS (3DEP, SRTM, GMTED2010), NOAA ETOPO1, EU-DEM Copernicus, ArcticDEM (DigitalGlobe, NSF), © Commonwealth of Australia (Geoscience Australia) 2017, © offene Daten Österreichs, Open Government Licence Canada, INEGI 2016, Land Information New Zealand 2011, © Kartverket, © Environment Agency 2015']];
$('#crediti').innerHTML = CREDITI.map(([u, t]) => `<li>${link(u, t)}</li>`).join('');

let etichette, pronta = false; const stato = {};
const scrivi = (v, t, guasto) => { const b = $('#n-' + v.k); b.textContent = t; b.classList.toggle('guasto', !!guasto); };
const strati = v => map.getLayersOrder().filter(k => k === v.k || k.startsWith(v.k + '-'));
const mostra = (v, si) => { strati(v).forEach(k => map.setLayoutProperty(k, 'visibility', si ? 'visible' : 'none')); (segni[v.k] || []).forEach(m => { m.getElement().style.display = si ? '' : 'none'; }); };
const segni = {}; // anelli che pulsano, animati dal browser senza ridisegnare la mappa
function disegnaVoce(v, d) {
 map.addSource(v.k, {type: 'geojson', data: d});
 if (v.calore) map.addLayer({id: v.k + '-calore', type: 'heatmap', source: v.k, maxzoom: v.da, paint: {'heatmap-weight': passi(['get', 'mw'], [0, .25, 200, 1]), 'heatmap-intensity': perZoom(0, .1, 3, .2, 5.5, .8), 'heatmap-radius': perZoom(0, 2.5, 5.5, 10), 'heatmap-opacity': .85, 'heatmap-color': passi(['heatmap-density'], [0, 'rgba(120,10,0,0)', .04, 'rgba(200,35,10,.55)', .4, '#ff5a36', .7, '#ffb020', 1, '#fff3b0'])}});
 else if (v.da) map.addLayer({id: v.k + '-punti', type: 'circle', source: v.k, maxzoom: v.da, paint: {'circle-color': v.colore || v.c, 'circle-radius': v.r, 'circle-opacity': .85, 'circle-stroke-color': '#04070f', 'circle-stroke-width': v.bordo ?? .5}});
 const im = v.im || ic(v.i, v.c); registraIcone(map);
 map.addLayer({id: v.k, type: 'symbol', source: v.k, minzoom: v.da || 0, layout: {'icon-image': im, 'icon-size': v.d || .8, 'icon-allow-overlap': true, 'icon-ignore-placement': true}});
}

async function accendi(v) {
 const s = stato[v.k]; if (!pronta || !s.on) return; if (s.corre) { s.ancora = true; return; } s.corre = true; if (!s.letto) scrivi(v, '…'); const lenta = setTimeout(() => s.letto || scrivi(v, 'fonte lenta, arriva…'), 8000);
 try {
  if (v.monta) { const x = await v.monta(); scrivi(v, x.n ?? x, x.guasto); }
  else {
   const {f, n, vecchio} = await v.carica(), d = fc(f);
   if (map.getSource(v.k)) map.getSource(v.k).setData(d);
   else disegnaVoce(v, d);
   v.dopo?.(f, v);
   scrivi(v, (typeof n === 'number' ? num(n) : n) + (vecchio ? `, di ${vecchio}` : ''), vecchio);
  }
  s.letto = Date.now(); ordina();
 } catch (e) { console.info('fonte', v.k, String(e)); s.prova = Date.now(); scrivi(v, s.letto ? `fermo alle ${new Date(s.letto).toLocaleTimeString('it-IT', {timeStyle: 'short'})}` : 'non risponde', true); }
 clearTimeout(lenta); s.corre = false; mostra(v, s.on); if (s.ancora) { s.ancora = false; accendi(v); }
}
// i punti fitti sotto, quelli rari sopra e cliccabili
const ORDINE = ['meteo', 'mare', 'relitti', 'navi', 'incendi', 'vulcani', 'strumenti', 'mareografi', 'foto', 'aerei', 'terremoti', 'disastri', 'iceberg', 'eruzioni', 'maremoti', 'idrofoni', 'dirEventi', 'dirMare', 'dirAnimali'];
const SFONDI = ['meteo-area', 'mare-area']; // colori del tempo e del mare: sotto i nomi
function ordina() { const s = ORDINE.map(k => strati({k})), area = k => /-area/.test(k); s.flat().filter(k => area(k) && !SFONDI.includes(k)).forEach(k => map.moveLayer(k)); s.forEach(g => g.filter(k => !area(k)).forEach(k => map.moveLayer(k))); }

let gruppo;
VOCI.forEach(v => {
 if (v.g !== gruppo) { gruppo = v.g; $('#livelli').insertAdjacentHTML('beforeend', `<h2>${esc(v.g)}</h2>`); }
 stato[v.k] = {on: !!v.on}; const l = document.createElement('label');
 l.innerHTML = `<input type="checkbox" id="v-${v.k}" ${v.on ? 'checked' : ''}>${figura(v.i || 'fermo', v.c)}<span>${esc(v.n)}</span><b id="n-${v.k}"></b>`; $('#livelli').append(l);
 if (v.tipi) $('#livelli').insertAdjacentHTML('beforeend', `<div class="tipi">${v.tipi.map(([n, c, i]) => `<span>${figura(i, c)}${esc(n)}</span>`).join('')}${v.scala ? '<div class="scala"></div><div><span>Scossa lieve</span><span>estrema</span></div>' : ''}</div>`);
 l.querySelector('input').onchange = e => { const s = stato[v.k]; s.on = e.target.checked; mostra(v, s.on); Effetti.nuoviDati(); if (v.k === 'navi' && !s.on) togliScia(); if (v.k === 'aerei' && !s.on) togliSciaAerei(); if (!s.on && riquadro?.voce === v.k) riquadro.remove(); if (s.on && (!s.letto || scaduta(v))) accendi(v); };
});
const scaduta = v => v.min && Date.now() - Math.max(stato[v.k].letto || 0, stato[v.k].prova || 0) > v.min * 6e4;
setInterval(() => { if (!document.hidden) VOCI.forEach(v => stato[v.k].on && scaduta(v) && accendi(v)); }, 6e4);

/* Navi: dettaglio e scia si chiedono solo al clic e non si salvano */
let ultimaNave = 0;
function togliScia() { ultimaNave++; map.getSource('scia')?.setData(fc([])); }
/* La destinazione la scrive a mano l'equipaggio: spesso è la sigla del porto (ITGOA), o due con la freccia (partenza>arrivo). Le sigle note si scrivono per esteso */
let porti; const luogoDi = s => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''), n = c.length === 5 && ISO.includes(c.slice(0, 2)) && porti?.[c]; return n ? `${n}, ${inIt.of(c.slice(0, 2))}` : ''; };
async function destinazione(d) {
 d = String(d || '').trim(); if (!/[a-z0-9]/i.test(d)) return "Dove va: l'equipaggio non l'ha scritto<br>"; try { porti ??= (await file('porti')).dati; } catch (e) { console.info('fonte', 'porti', String(e)); }
 const p = d.split(/\s*(?:<?[>=-]+>|>+|=>)\s*/).filter(Boolean), nomi = p.map(luogoDi), noti = nomi.some(Boolean), detto = i => esc(nomi[i] || p[i]);
 if (/^for orders?$/i.test(d)) return `Dove va: aspetta istruzioni<br><small>L'equipaggio ha scritto "${esc(d)}"</small><br>`;
 return `Diretta a: <b>${detto(p.length - 1)}</b>${p.length === 2 ? `<br>Partita da: ${detto(0)}` : ''}<br><small>${noti ? `L'equipaggio ha scritto "${esc(d)}"` : "Scritto a mano dall'equipaggio, non è una sigla di porto che conosciamo"}</small><br>`;
}
// mese-giorno ora, senza anno. Se è già passata lo si dice: molti si dimenticano di aggiornarla
function arrivo(t) { const m = /^(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(t || ''); if (!m || +m[1] < 1 || m[1] > 12 || +m[2] < 1 || m[2] > 31 || m[3] > 23 || m[4] > 59) return ''; // 00-00 24:60 vuol dire "non lo so"
  const a = new Date(), v = [-1, 0, 1].map(k => Date.UTC(a.getUTCFullYear() + k, m[1] - 1, +m[2], +m[3], +m[4])).sort((x, y) => Math.abs(x - a) - Math.abs(y - a))[0]; return `Arrivo previsto: ${ora(v)}${v < a - 36e5 ? ' (già passato, forse non aggiornato)' : ''}<br>`; }
function nave(p) {
 const mio = ++ultimaNave, id = 'nave' + mio;
 (async () => {
  const base = 'https://ais.openwaters.io/v1/vessels/' + Number(p.mmsi), [d, t] = await Promise.allSettled([json(base), json(base + '/track')]);
  if (mio !== ultimaNave) return; const e = document.getElementById(id); let testo = '';
  if (d.status === 'fulfilled') { const x = d.value.properties; testo += `${await destinazione(x.destination)}${arrivo(x.eta)}Posizione delle ${ora(x.position_at)}<br>`; if (mio !== ultimaNave) return; }
  const c = t.status === 'fulfilled' && t.value.geometry?.type === 'LineString' && t.value.geometry.coordinates; // con un punto solo arriva un Point
  if (c?.length > 1) { let giro = 0; const u = c.map(([x, y], i) => { if (i && Math.abs(x - c[i - 1][0]) > 180) giro += x < c[i - 1][0] ? 360 : -360; return [x + giro, y]; }), tagli = [0, ...(t.value.properties.breaks || []), u.length];
   const pezzi = tagli.slice(1).map((b, i) => u.slice(tagli[i], b)).filter(s => s.length > 1), dati = {type: 'Feature', properties: {}, geometry: {type: 'MultiLineString', coordinates: pezzi}};
   if (map.getSource('scia')) map.getSource('scia').setData(dati); else { map.addSource('scia', {type: 'geojson', data: dati}); map.addLayer({id: 'scia', type: 'line', source: 'scia', paint: {'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 1]}}, 'navi'); }
   testo += `Scia delle ultime 24 ore, ${c.length} punti`; }
  else testo += 'Scia non disponibile';
  if (e) e.innerHTML = testo;
 })().catch(e => console.info('fonte', 'scia', String(e)));
 map.getSource('scia')?.setData(fc([]));
 return `<b>${esc(p.name || 'Nave senza nome')}</b><br>${esc(tipoNave(p.type))}${p.length ? ` · ${num(p.length)}${p.beam ? ' × ' + num(p.beam) : ''} m` : ''}<br>${p.sog != null ? num(p.sog) + ' nodi' : 'Velocità non indicata'}${p.cog != null ? ', direzione ' + Math.round(p.cog) + '°' : ''}<br><span id="${id}">Cerco scia e destinazione…</span><br><small>MMSI ${esc(p.mmsi)} · Open Waters AIS · Data: AISHub contributors</small>`;
}

const voceDi = f => VOCI.find(v => v.k === f.layer.id.split('-')[0]), cliccabili = () => VOCI.filter(v => v.h).flatMap(strati).filter(k => !/-(area|calore)/.test(k));
const posto = f => { let g = f.geometry.coordinates; while (Array.isArray(g[0])) g = g[0]; return g; };
function paesiDi(f) { const [c, riserva, premessa = ''] = voceDi(f).s?.(f.properties, posto(f)) || [[]], b = conBandiera(c); return b || riserva ? esc(b ? premessa : premessa.startsWith('Bandiera') ? premessa : '') + (b || esc(riserva)) : ''; }
const scheda = f => { const s = paesiDi(f); return (s ? `<div class="testa"><div>${s}</div></div>` : '') + voceDi(f).h(f.properties); };
const etichetta = new maplibregl.Popup({closeButton: false, closeOnClick: false, className: 'etichetta', maxWidth: '260px', offset: 14});

/* Un solo gestore dei clic: prima il punto in cima, poi il paese */
let riquadro;
map.on('click', e => {
 ruota(false); const strati = cliccabili(), m = matchMedia('(pointer:coarse)').matches ? 11 : 5;
 const f = strati.length && map.queryRenderedFeatures([[e.point.x - m, e.point.y - m], [e.point.x + m, e.point.y + m]], {layers: strati})[0]; riquadro?.remove();
 if (f) { const nuovo = riquadro = new maplibregl.Popup({maxWidth: '280px'}).setLngLat(e.lngLat).setHTML(scheda(f)).addTo(map); nuovo.voce = voceDi(f).k; etichetta.remove(); if (nuovo.voce === 'navi') nuovo.on('close', () => { if (riquadro === nuovo) togliScia(); }); if (nuovo.voce === 'aerei') nuovo.on('close', () => { if (riquadro === nuovo) togliSciaAerei(); }); return; }
 const qui = meteoQui(e.lngLat); if (qui) { riquadro = new maplibregl.Popup({maxWidth: '280px'}).setLngLat(e.lngLat).setHTML(qui).addTo(map); riquadro.voce = stato.meteo.on ? 'meteo' : 'mare'; }
 const p = map.getLayer('c-fondo') && map.queryRenderedFeatures(e.point, {layers: ['c-fondo']})[0]; if (p) paese(p.properties);
});
let muove, sotto = ''; map.on('mousemove', e => { if (muove) return; muove = requestAnimationFrame(() => { muove = 0; const s = cliccabili(), f = s.length && !map.isMoving() && map.queryRenderedFeatures(e.point, {layers: s})[0]; map.getCanvas().style.cursor = f ? 'pointer' : '';
 const v = f && voceDi(f), chi = f ? f.layer.id + JSON.stringify(f.properties) : ''; if (chi === sotto) { if (f) etichetta.setLngLat(e.lngLat); return; } sotto = chi;
 if (!f || !matchMedia('(hover:hover)').matches) return etichetta.remove(); const p = paesiDi(f); etichetta.setLngLat(e.lngLat).setHTML(`<b>${esc(v.t?.(f.properties) || f.properties.nome || v.n)}</b>${p ? '<br>' + p : ''}`).addTo(map); }); });
map.getCanvasContainer().addEventListener('mouseleave', () => { cancelAnimationFrame(muove); muove = 0; sotto = ''; etichetta.remove(); });

const CONT = {Europe: 'Europa', Africa: 'Africa', Asia: 'Asia', 'North America': 'Nord America', 'South America': 'Sud America', Oceania: 'Oceania', Antarctica: 'Antartide'}; let paesi;
async function paese(p) {
 map.setFilter('c-scelto', ['==', ['get', 'c'], p.c]); let c; try { paesi ??= (await file('paesi')).dati; c = paesi[p.c]; } catch { c = {errore: 1}; }
 $('#corpo').innerHTML = `<h2>${ISO.includes(p.a2) ? bandiera(p.a2) : ''}${esc(p.nome)}</h2><div class="tenue">${esc(CONT[p.cont] || p.cont)} · ${num(p.ab)} abitanti (stima Natural Earth)</div>` + (c?.errore ? '<p>Elenco delle fonti non disponibile</p>' : !c ? '<p>Nessuna fonte su eventi, mare e animali solo per questo paese</p>' :
  `<p><b>${c.n}</b> fonti su eventi, mare e animali</p>${c.livelli.map(([l, n]) => `<span class="tag">${esc(l)} ${n}</span>`).join('')}<h2 style="font-size:13px;margin-top:10px">Le più insolite</h2><ul>${c.fonti.map(([t, u, k]) => `<li>${link(u, t)} <span class="tenue">(${esc(k)})</span></li>`).join('')}</ul>`);
 $('#scheda').hidden = false; $('#scheda').scrollTop = 0; menu(false);
}
$('#chiudi').onclick = () => { $('#scheda').hidden = true; map.setFilter('c-scelto', ['==', ['get', 'c'], '']); };
const menu = si => { $('#lato').classList.toggle('aperto', si); $('#apri').setAttribute('aria-expanded', si); }; $('#apri').onclick = () => menu(!$('#lato').classList.contains('aperto'));

[['Mondo', 12, 30, 2.1], ['Europa', 12, 50, 3.6], ['Africa', 18, 3, 2.9], ['Asia', 95, 35, 2.6], ['Nord America', -98, 42, 2.8], ['Sud America', -60, -20, 2.8], ['Oceania', 140, -28, 3], ['Antartide', 0, -82, 2.4], ['Italia', 12.5, 42.3, 5.2]].forEach(([n, x, y, z]) => {
 const b = document.createElement('button'); b.textContent = n; b.onclick = () => { ruota(false); menu(false); map.flyTo({center: [x, y], zoom: innerWidth < 700 ? z - .8 : z, duration: 2200}); }; $('#vai').append(b); });

let gira = false;
function ruota(si) { const prima = gira; gira = si; $('#gira').setAttribute('aria-pressed', si); if (si && map.getZoom() > 3) map.flyTo({center: map.getCenter(), zoom: 1.8, duration: 1500}); else if (si) passo(); else if (prima) map.stop(); }
function passo() { if (!gira || map.getZoom() > 3) return; const c = map.getCenter(); c.lng += 4; map.easeTo({center: c, duration: 1000, easing: t => t}); }
map.on('moveend', passo); $('#gira').setAttribute('aria-pressed', gira); $('#gira').onclick = () => ruota(!gira);
['mousedown', 'wheel', 'touchstart'].forEach(t => map.getCanvasContainer().addEventListener(t, () => gira && ruota(false), {passive: true}));
$('#sat').onclick = e => { const si = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', si); ['sat-base', 'sat', 'poli'].forEach(k => map.getLayer(k) && map.setLayoutProperty(k, 'visibility', si ? 'visible' : 'none')); };

// foto della zona: solo da vicino, dopo una pausa, e di nuovo quelle del mondo quando si torna lontano
let pausa, eraVicino = false; map.on('moveend', () => { clearTimeout(pausa); const vicino = map.getZoom() >= 5; if (!vicino && !eraVicino) return; pausa = setTimeout(() => { eraVicino = vicino; accendi(VOCI.find(v => v.k === 'foto')); }, 900); });

/* Area della scossa: griglia ShakeMap dell'USGS, colorata cella per cella dove l'intensità stimata supera 2 */
const MMI = [[2, 191, 204, 255], [3, 160, 230, 255], [4, 128, 255, 255], [5, 122, 255, 147], [6, 255, 255, 0], [7, 255, 200, 0], [8, 255, 145, 0], [9, 255, 0, 0], [10, 200, 0, 0]], AREE_MAX = 12;
const merc = y => Math.log(Math.tan(Math.PI / 4 + y * Math.PI / 360)), latDa = m => (Math.atan(Math.exp(m)) - Math.PI / 4) * 360 / Math.PI;
function tingi(c) {
 const {x, y} = c.domain.axes, v = c.ranges.MMI.values, sud = Math.min(y.start, y.stop), nord = Math.max(y.start, y.stop), t = document.createElement('canvas'); t.width = x.num; t.height = y.num; const k = t.getContext('2d'), im = k.createImageData(x.num, y.num); let piene = 0;
 for (let r = 0; r < y.num; r++) { const lat = latDa(merc(nord) + (merc(sud) - merc(nord)) * (r + .5) / y.num), j = Math.min(y.num - 1, Math.max(0, Math.round((lat - y.start) / (y.stop - y.start) * (y.num - 1))));
  for (let i = 0; i < x.num; i++) { const m = v[j * x.num + (x.stop > x.start ? i : x.num - 1 - i)]; if (m == null || m < 2) continue; const a = Math.min(MMI.length - 1, Math.floor(m) - 2), b = MMI[Math.min(a + 1, MMI.length - 1)], q = Math.min(1, m - MMI[a][0]); im.data.set([1, 2, 3].map(n => MMI[a][n] + (b[n] - MMI[a][n]) * q).concat(Math.min(210, 60 + (m - 2) * 32)), (r * x.num + i) * 4); piene++; } }
 k.putImageData(im, 0, 0); const o = Math.min(x.start, x.stop), e = Math.max(x.start, x.stop); return {url: t.toDataURL(), piene, coordinates: [[o, nord], [e, nord], [e, sud], [o, sud]]};
}
let giroScosse = 0; const senzaArea = new Set();
async function scosse(f, v) {
 const mio = ++giroScosse;
 (segni.terremoti || []).forEach(m => m.remove());
 segni.terremoti = f.filter(x => x.properties.mag >= 4.5).map(x => { const e = document.createElement('div'), l = 24 + (x.properties.mag - 4.5) * 34; e.className = 'pulsa'; e.style.cssText = `width:${l}px;height:${l}px;--c:${PROFONDITA.findLast(p => x.properties.km >= p[2])?.[1] || PROFONDITA[0][1]}`; e.append(document.createElement('i')); return new maplibregl.Marker({element: e, opacityWhenCovered: '0'}).setLngLat(x.geometry.coordinates).addTo(map); });
 const vuole = new Map(f.filter(x => x.properties.scossa).sort((a, b) => b.properties.mag - a.properties.mag).slice(0, AREE_MAX).map(x => [idArea(x.properties), x.properties]));
 strati(v).filter(k => k.includes('-area-') && !vuole.has(k)).forEach(k => { map.removeLayer(k); map.removeSource(k); });
 await Promise.all([...vuole].map(async ([k, p]) => { try {
  if (map.getSource(k) || senzaArea.has(k)) return; const d = await json(p.dettaglio), u = d.properties.products.shakemap?.[0]?.contents['download/coverage_mmi_low_res.covjson']?.url; if (!u) return senzaArea.add(k);
  const a = tingi(await json(u)); if (!a.piene) return senzaArea.add(k); if (mio !== giroScosse || map.getSource(k)) return; map.addSource(k, {type: 'image', url: a.url, coordinates: a.coordinates}); map.addLayer({id: k, type: 'raster', source: k, paint: {'raster-opacity': .75, 'raster-fade-duration': 0}}); mostra(v, stato[v.k].on); ordina();
 } catch (e) { console.info('area non letta', k, String(e)); } }));
}
/* Aree dei disastri: [classe, 'P' poligono o 'L' rotta, coordinate], ridotte da raccogli.py */
function areeDisastri(f, v) {
 const luogo = x => ({lon: x.properties.lon, lat: x.properties.lat, raggio: x.properties.raggio, vento: x.properties.vento}), di = t => f.filter(x => x.properties.tipo === t).map(luogo); Effetti.luoghi('disastri', {uragani: di('TC'), vulcani: di('VO')});
 const d = fc(f.flatMap(x => (x.area || []).map(([classe, tipo, c]) => ({type: 'Feature', properties: {colore: COL_ALLERTA[classe] || (x.properties.tipo === 'DR' ? '#e0a040' : COL_ALLERTA[x.properties.livello] || COL_ALLERTA.Green)}, geometry: {type: tipo === 'L' ? 'LineString' : 'Polygon', coordinates: c}}))));
 if (map.getSource('disastri-area')) return map.getSource('disastri-area').setData(d); map.addSource('disastri-area', {type: 'geojson', data: d});
 map.addLayer({id: 'disastri-area', type: 'fill', source: 'disastri-area', filter: ['==', ['geometry-type'], 'Polygon'], paint: {'fill-color': ['get', 'colore'], 'fill-opacity': .22}});
 map.addLayer({id: 'disastri-area-bordo', type: 'line', source: 'disastri-area', paint: {'line-color': ['get', 'colore'], 'line-width': 1.6}});
}

/* Navi da vicino: scafo con le misure e la prua trasmesse. L'altezza non viene trasmessa: è indicativa */
let ultime3d = '';
function navi3d() {
 const s = map.getSource('navi3d'); if (!s) return; const z = map.getZoom(), minimo = z >= 15 ? 12 : 80, viste = new Map();
 if (z >= 13 && stato.navi.on) for (const f of map.queryRenderedFeatures({layers: ['navi']})) if (f.properties.length >= minimo && f.properties.length <= LUNGA && pruaDi(f.properties) >= 0) viste.set(f.properties.mmsi, f);
 const out = [...viste.values()].flatMap(f => { const p = f.properties, [lon, lat] = f.geometry.coordinates, L = p.length, W = p.beam > 0 && p.beam < L ? p.beam : L / 7, nota = p.to_bow > 0 || p.to_port > 0, prua = nota && p.to_bow + p.to_stern > 0 ? p.to_bow : L / 2, destra = nota && p.to_port + p.to_starboard > 0 ? p.to_starboard : W / 2, a = pruaDi(p) * Math.PI / 180, kx = 111320 * Math.cos(lat * Math.PI / 180);
  const giro = q => { const c = q.map(([x, y]) => { const e = destra - W / 2 + x * W, n = prua - y * L; return [lon + (e * Math.cos(a) + n * Math.sin(a)) / kx, lat + (n * Math.cos(a) - e * Math.sin(a)) / 111320]; }); return [[...c, c[0]]]; };
  const tipo = tipoNave(p.type), colore = NAVI.find(n => n[0] === tipo)?.[1] || ALTRE, ponte = Math.min(12, Math.max(1.5, L * .04)), su = ponte + Math.min(28, Math.max(2, L * .09)), casa = tipo === 'Passeggeri' ? [.15, .92] : tipo === 'Pesca' ? [.22, .45] : [.78, .93];
  const pezzo = (q, basso, alto, colore) => ({type: 'Feature', properties: {...p, basso, alto, colore}, geometry: {type: 'Polygon', coordinates: giro(q)}});
  return [pezzo([[0, 0], [.32, .06], [.5, .18], [.5, 1], [-.5, 1], [-.5, .18], [-.32, .06]], 0, ponte, colore), pezzo([[.38, casa[0]], [.38, casa[1]], [-.38, casa[1]], [-.38, casa[0]]], ponte, su, '#eef3f8')]; });
 const j = JSON.stringify(out.map(f => [f.properties.mmsi, f.geometry.coordinates])); if (j !== ultime3d) { ultime3d = j; s.setData(fc(out)); Effetti.scafi(out); }
}
map.on('idle', navi3d);

/* Rilievo: quote Terrarium. Sotto zero diventa zero, se no le navi finirebbero sul fondo del mare */
maplibregl.addProtocol('quote', async (r, stop) => {
 const q = await fetch(r.url.replace('quote://', 'https://'), {signal: stop.signal}); if (!q.ok) throw Error('HTTP ' + q.status);
 const b = await createImageBitmap(await q.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}), t = new OffscreenCanvas(b.width, b.height), k = t.getContext('2d', {willReadFrequently: true}); k.drawImage(b, 0, 0); const d = k.getImageData(0, 0, b.width, b.height);
 for (let i = 0; i < d.data.length; i += 4) if (d.data[i] < 128) { d.data[i] = 128; d.data[i + 1] = d.data[i + 2] = 0; } k.putImageData(d, 0, 0); return {data: await (await t.convertToBlob({type: 'image/png'})).arrayBuffer()};
});
function rilievo(si) {
 if (!pronta) return; ruota(false); $('#tre').setAttribute('aria-pressed', si); $('#nota').textContent = si ? 'Avvicinati a monti e porti. Per inclinare: tasto destro, o due dita' : 'Clicca un punto o un paese';
 if (si && !map.getSource('quote')) map.addSource('quote', {type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13, tiles: ['quote://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png']});
 map.setTerrain(si ? {source: 'quote', exaggeration: 1.4} : null); map.easeTo({pitch: si ? 60 : 0, duration: 1200});
}
$('#tre').onclick = e => rilievo(e.target.getAttribute('aria-pressed') !== 'true');

// i confini come linee, senza i lati finti che chiudono le aree sul meridiano 180 e al Polo Sud
function bordi(c) { const finto = (a, b) => Math.abs(a[0]) === 180 && Math.abs(b[0]) === 180 || a[1] < -85 && b[1] < -85;
 return fc(c.features.map(f => { const L = []; for (const poli of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) for (const r of poli) { let l = [r[0]]; for (let i = 1; i < r.length; i++) { if (finto(r[i - 1], r[i])) { if (l.length > 1) L.push(l); l = []; } l.push(r[i]); } if (l.length > 1) L.push(l); } return {type: 'Feature', properties: f.properties, geometry: {type: 'MultiLineString', coordinates: L}}; })); }
// oltre l'ultima terra a nord (Groenlandia, 83,6) il satellite finisce a 85 gradi e da lì al polo la mappa stira l'ultima riga: sopra, anelli sovrapposti che sfumano in un colore solo
function calotte() { const anelli = []; for (const [s, c] of [[1, '#13233d'], [-1, '#fefefe']]) for (let i = 0; i < 24; i++) { const a = s * (83.75 + i * .055), b = s * 85.06; anelli.push({type: 'Feature', properties: {c, o: i < 23 ? .25 : 1}, geometry: {type: 'Polygon', coordinates: [[[-180, a], [180, a], [180, b], [-180, b], [-180, a]]]}}); }
 map.addSource('poli', {type: 'geojson', data: fc(anelli)}); map.addLayer({id: 'poli', type: 'fill', source: 'poli', layout: {visibility: $('#sat').getAttribute('aria-pressed') === 'true' ? 'visible' : 'none'}, paint: {'fill-color': ['get', 'c'], 'fill-opacity': ['get', 'o'], 'fill-antialias': false}}, etichette); }

map.on('load', async () => {
 const scritte = map.getStyle().layers.filter(l => l.type === 'symbol'); etichette = scritte[0]?.id;
 for (const l of scritte) if (JSON.stringify(l.layout?.['text-field'] || '').includes('name')) { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:it'], ['get', 'name:latin'], ['get', 'name']]); map.setPaintProperty(l.id, 'text-color', '#dbe7f5'); map.setPaintProperty(l.id, 'text-halo-color', 'rgba(4,7,15,.85)'); map.setPaintProperty(l.id, 'text-halo-width', 1.2); }
 // 21 riquadri del mondo intero sempre pronti: allontanandosi in fretta, dove il satellite deve ancora arrivare si vede questo e non un buco scuro
 map.addSource('sat-base', {type: 'raster', tileSize: 256, maxzoom: 2, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg']});
 map.addSource('sat', {type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)'});
 for (const k of ['sat-base', 'sat']) map.addLayer({id: k, type: 'raster', source: k, ...(k === 'sat-base' ? {maxzoom: 10} : {}), layout: {visibility: $('#sat').getAttribute('aria-pressed') === 'true' ? 'visible' : 'none'}}, etichette);
 try { const c = await json('dati/confini.json'); preparaPaesi(c); map.addSource('c', {type: 'geojson', data: c}); map.addSource('c-bordi', {type: 'geojson', data: bordi(c)});
  map.addLayer({id: 'c-fondo', type: 'fill', source: 'c', paint: {'fill-color': '#4ea1ff', 'fill-opacity': ['case', ['all', ['==', ['get', 'f'], 1], ['!=', ['get', 'c'], 'ATA']], .07, 0]}}, etichette); // l'Antartide colorata lasciava uno spicchio diverso attorno al polo
  map.addLayer({id: 'c-linea', type: 'line', source: 'c-bordi', paint: {'line-color': '#4a6b99', 'line-width': .6}}, etichette);
  map.addLayer({id: 'c-scelto', type: 'line', source: 'c-bordi', filter: ['==', ['get', 'c'], ''], paint: {'line-color': '#7cc4ff', 'line-width': 2.5}}); } catch (e) { console.info('fonte', 'confini', String(e)); }
 calotte();
 Effetti.prepara(); pronta = true; passo(); if (PASSAGGIO) giraAerei(); await Promise.all(VOCI.map(accendi)); document.body.dataset.pronta = 1;
});
