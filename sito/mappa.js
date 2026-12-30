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

const map = new maplibregl.Map({container: 'mappa', style: 'https://tiles.openfreemap.org/styles/dark', center: [12.5, 42], zoom: innerWidth < 700 ? 3.6 : 4.3, attributionControl: {compact: true}});
map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.on('style.load', () => map.setProjection({type: 'globe'}));

const NAVI = [['Cargo', '#38d6ff', 70, 79], ['Petroliere', '#9b6bff', 80, 89], ['Passeggeri', '#ffe066', 60, 69], ['Pesca', '#7ee081', 30, 30], ['Vela e diporto', '#ffc2f0', 36, 37]], ALTRE = '#9fb3cc';
const tipoNave = t => NAVI.find(([, , a, b]) => t >= a && t <= b)?.[0] || 'Altro o non indicato';
const DISASTRI = {FL: 'Alluvione', TC: 'Ciclone', DR: 'Siccità', VO: 'Vulcano'}, ALLERTA = {Green: 'bassa', Orange: 'media', Red: 'alta'};
const FAMIGLIE = {'Drifting Buoy': 'Boa alla deriva', 'Profiling Float': 'Galleggiante che si immerge', 'Ship Weather Station': 'Stazione meteo su nave', 'Moored Buoy': 'Boa ormeggiata', 'Fixed Platform': 'Piattaforma fissa', 'Glider': 'Drone sottomarino', 'Ice Buoy': 'Boa sul ghiaccio'};
const INAT = 'https://api.inaturalist.org/v2/observations?photos=true&per_page=200&order_by=observed_on&quality_grade=research&taxon_id=1&locale=it&photo_license=cc0,cc-by,cc-by-nc,cc-by-sa,cc-by-nc-sa&fields=(uri:!t,observed_on:!t,geojson:!t,obscured:!t,taxon:(name:!t,preferred_common_name:!t),photos:(url:!t,attribution:!t,license_code:!t))';
const APERTE = /^(cc0|cc-by|cc-by-nc|cc-by-sa|cc-by-nc-sa)$/;
const diretta = async liv => { const f = (await file('dirette')).dati.filter(d => d.livello === liv); return {f: f.map(d => pt(d.lon, d.lat, d)), n: f.length}; };
const vediDiretta = p => `<b>${esc(p.nome)}</b><br><small>${esc(p.paese)} · posizione indicativa</small><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.id)}" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(p.nome)}"></iframe>${link('https://www.youtube.com/watch?v=' + p.id, 'Apri su YouTube')}`;

/* Ogni voce: k chiave, g gruppo, n nome, c colore, on accesa all'avvio, min minuti tra due letture,
   carica() -> {f punti, n conteggio, vecchio}, oppure monta() per riquadri già pronti; h(p) testo del riquadro */
const VOCI = [
 {k: 'terremoti', g: 'Eventi naturali', n: 'Terremoti, 24 ore', c: '#ffb020', on: 1, min: 5, r: ['interpolate', ['linear'], ['get', 'mag'], 2.5, 3, 7, 18],
  carica: async () => { const f = (await json('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson')).features; return {f: f.map(x => pt(...x.geometry.coordinates.slice(0, 2), {mag: x.properties.mag, luogo: x.properties.place, t: x.properties.time, url: x.properties.url, km: x.geometry.coordinates[2]})), n: f.length}; },
  h: p => `<b>Magnitudo ${num(p.mag)}</b><br>${esc(p.luogo)}<br>Profondità ${Math.round(p.km)} km<br><small>${ora(p.t)} · USGS</small><br>${link(p.url, 'Scheda')}`},
 {k: 'incendi', g: 'Eventi naturali', n: 'Punti caldi e incendi, 24 ore', c: '#ff5a36', on: 1, min: 30, r: ['interpolate', ['linear'], ['zoom'], 1, ['interpolate', ['linear'], ['get', 'mw'], 0, .8, 200, 2.6], 8, ['interpolate', ['linear'], ['get', 'mw'], 0, 3, 200, 10]], bordo: 0,
  carica: async () => { const d = await file('incendi', 6), b = +new Date(d.base); return {f: d.dati.map(([x, y, mw, m]) => pt(x, y, {mw, t: b + m * 6e4})), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>Punto caldo dal satellite</b><br>Potenza ${num(p.mw)} MW<br>Di solito è un incendio, può essere anche un vulcano o un impianto<br><small>${ora(p.t)} · NASA FIRMS, satellite NOAA-20</small>`},
 {k: 'eruzioni', g: 'Eventi naturali', n: 'Vulcani in attività', c: '#ff2e63', on: 1, min: 60, r: 7,
  carica: async () => { const e = (await json('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=volcanoes&days=60')).events; const f = e.map(x => [x, x.geometry.filter(g => g.type === 'Point').at(-1)]).filter(x => x[1]); return {f: f.map(([x, g]) => pt(...g.coordinates, {nome: x.title, t: g.date, url: x.sources[0]?.url})), n: f.length}; },
  h: p => `<b>${esc(p.nome)}</b><br><small>Ultima segnalazione ${giorno(p.t)} · NASA EONET, elenco parziale</small><br>${link(p.url, 'Fonte')}`},
 {k: 'disastri', g: 'Eventi naturali', n: 'Alluvioni, cicloni, siccità', c: '#4f8cff', on: 1, min: 30, r: 6, colore: ['match', ['get', 'livello'], 'Red', '#ff3b3b', 'Orange', '#ff9f1c', '#4f8cff'],
  carica: async () => { const d = await file('disastri', 6); return {f: d.dati.map(x => pt(x.lon, x.lat, x)), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>${esc(DISASTRI[p.tipo] || p.tipo)}${p.nome ? ' ' + esc(p.nome) : ''}</b><br>${esc(p.paese)}<br>Allerta ${esc(ALLERTA[p.livello] || p.livello)}<br><small>Dal ${giorno(p.dal)} al ${giorno(p.al)} · GDACS, dato indicativo</small><br>${link(p.url, 'Scheda')}`},
 {k: 'maremoti', g: 'Eventi naturali', n: 'Bollettini maremoto', c: '#00e5c0', on: 1, min: 15, r: 7, colore: ['case', ['get', 'attivo'], '#ff3b3b', '#00a58a'],
  carica: async () => { const d = await file('maremoti', 6), f = d.dati.map(x => ({...x, attivo: x.categoria !== 'Information' && Date.now() - new Date(x.data) < 864e5})), a = f.filter(x => x.attivo).length; return {f: f.map(x => pt(x.lon, x.lat, x)), n: a ? `${a} in allerta` : 'nessuna allerta', vecchio: d.vecchio}; },
  h: p => `<b>${p.attivo ? 'Allerta maremoto' : p.categoria === 'Information' ? 'Bollettino informativo, nessuna allerta' : 'Allerta di oltre 24 ore fa'}</b><br>${esc(p.luogo)}${p.magnitudo ? '<br>Magnitudo ' + num(p.magnitudo) : ''}<br><small>${ora(p.data)} · NOAA. Per la sicurezza valgono solo gli avvisi ufficiali</small><br>${link(p.url, 'Bollettino')}`},
 {k: 'vulcani', g: 'Eventi naturali', n: 'Tutti i vulcani', c: '#c98a6b', r: 3,
  carica: async () => { const d = await json('https://volcanoes.usgs.gov/vsc/api/volcanoApi/volcanoesGVP'); return {f: d.map(v => pt(v.longitude, v.latitude, {nome: v.vName, paese: v.country, m: v.elevation_m, url: String(v.webpage || '').replace('http://', 'https://')})), n: d.length}; },
  h: p => `<b>${esc(p.nome)}</b><br>${esc(p.paese)}<br>${num(p.m)} m di altezza<br><small>Global Volcanism Program, Smithsonian Institution. L'elenco non dice se è attivo</small><br>${link(p.url, 'Scheda')}`},
 {k: 'pioggia', g: 'Eventi naturali', n: 'Pioggia dal radar', c: '#6f8cff', min: 10,
  monta: async () => { const d = await json('https://api.rainviewer.com/public/weather-maps.json'), p = d.radar.past.at(-1), t = [`${d.host}${p.path}/256/{z}/{x}/{y}/2/1_1.png`];
   if (map.getSource('pioggia')) map.getSource('pioggia').setTiles(t); else { map.addSource('pioggia', {type: 'raster', tileSize: 256, maxzoom: 6, tiles: t, attribution: '<a href="https://www.rainviewer.com/">Weather data by RainViewer</a>'}); map.addLayer({id: 'pioggia', type: 'raster', source: 'pioggia', paint: {'raster-opacity': .7}}, etichette); }
   return 'ore ' + new Date(p.time * 1000).toLocaleTimeString('it-IT', {timeStyle: 'short'}); }},
 {k: 'dirEventi', g: 'Eventi naturali', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, carica: () => diretta('Eventi naturali'), h: vediDiretta},

 {k: 'navi', g: 'Mare', n: 'Navi', c: '#38d6ff', on: 1, tipi: [...NAVI.map(t => [t[0], t[1]]), ['Altro', ALTRE]],
  monta: async () => { if (!map.getSource('navi')) { await json('https://ais.openwaters.io/v1/vessels/tiles.json');
    map.addSource('navi', {type: 'vector', url: 'https://ais.openwaters.io/v1/vessels/tiles.json', attribution: '<a href="https://openwaters.io/ais/faq/license/">Open Waters AIS</a> · <a href="https://www.aishub.net">Data: AISHub contributors</a>'});
    const t = ['coalesce', ['get', 'type'], 0];
    map.addLayer({id: 'navi', type: 'circle', source: 'navi', 'source-layer': 'vessels', filter: ['==', ['get', 'kind'], 'vessel'], paint: {'circle-color': ['case', ...NAVI.flatMap(([, c, a, b]) => [['all', ['>=', t, a], ['<=', t, b]], c]), ALTRE], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 1.2, 8, 4, 12, 6], 'circle-opacity': .8}}); }
   return 'dal vivo'; }, h: p => nave(p)},
 {k: 'iceberg', g: 'Mare', n: 'Grandi iceberg', c: '#e8f7ff', on: 1, min: 360, r: ['interpolate', ['linear'], ['sqrt', ['get', 'km2']], 5, 4, 60, 13],
  carica: async () => { const d = await file('iceberg', 48); return {f: d.dati.map(x => pt(x.lon, x.lat, x)), n: d.dati.length, vecchio: d.vecchio}; },
  h: p => `<b>Iceberg ${esc(p.nome)}</b><br>${num(p.km2)} km²<br><small>Posizione del ${giorno(p.data)} · US National Ice Center</small>`},
 {k: 'strumenti', g: 'Mare', n: 'Boe e strumenti', c: '#ffd23f', r: 2.5,
  carica: async () => { const q = encodeURIComponent, d = (await json(`https://www.ocean-ops.org/api/1/data/platform?exp=${q('["ptfStatus.name=\'OPERATIONAL\'"]')}&include=${q('["ref","latestObs.lat","latestObs.lon","latestObs.obsDate","ptfModel.name","ptfModel.ptfType.ptfFamily.name"]')}`)).data.filter(x => x.latestObs?.lat != null && x.latestObs.lon != null);
   return {f: d.map(x => pt(x.latestObs.lon, x.latestObs.lat, {ref: x.ref, t: x.latestObs.obsDate + 'Z', m: x.ptfModel?.name, fam: x.ptfModel?.ptfType?.ptfFamily?.name})), n: d.length}; },
  h: p => `<b>${esc(FAMIGLIE[p.fam] || p.fam || 'Strumento')}</b><br>Codice ${esc(p.ref)}${p.m ? '<br>Modello ' + esc(p.m) : ''}<br><small>Ultima posizione ${ora(p.t)} · OceanOPS</small>`},
 {k: 'mareografi', g: 'Mare', n: 'Mareografi', c: '#36e0a0', r: 3, colore: ['case', ['get', 'vivo'], '#36e0a0', '#5b6b7f'],
  carica: async () => { const m = {}; for (const s of await json('https://www.ioc-sealevelmonitoring.org/service.php?query=stationlist')) if (s.Lat != null && s.Lon != null && (!m[s.Code] || (s.lasttime || '') > (m[s.Code].lasttime || ''))) m[s.Code] = s;
   const v = Object.values(m); return {f: v.map(s => { const t = s.lasttime ? s.lasttime.slice(0, 19).replace(' ', 'T') + 'Z' : ''; return pt(s.Lon, s.Lat, {cod: s.Code, nome: s.Location, paese: s.country, t, vivo: Date.now() - new Date(t) < 1728e5}); }), n: v.length}; },
  h: p => `<b>${esc(p.nome)}</b> ${esc(p.paese)}<br>${p.vivo ? 'Trasmette' : 'Fermo da oltre 2 giorni'}<br><small>Ultimo dato ${ora(p.t)} · IOC UNESCO</small><br>${link('https://www.ioc-sealevelmonitoring.org/station.php?code=' + encodeURIComponent(p.cod), 'Livello del mare')}`},
 {k: 'relitti', g: 'Mare', n: 'Relitti', c: '#b58cff', r: ['interpolate', ['linear'], ['zoom'], 1, 1.3, 8, 4], bordo: 0,
  carica: async () => { const d = await file('relitti'); return {f: d.dati.map(([x, y, nome, q]) => pt(x, y, {nome, q})), n: d.dati.length}; },
  h: p => `<b>${esc(p.nome || 'Relitto senza nome')}</b><br><small>Wikidata</small><br>${link('https://www.wikidata.org/wiki/' + p.q, 'Scheda')}`},
 {k: 'dirMare', g: 'Mare', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, carica: () => diretta('Mare'), h: vediDiretta},

 {k: 'foto', g: 'Animali', n: 'Animali fotografati', c: '#6ee07a', on: 1, min: 15, r: 5,
  carica: async () => { let z = ''; const vicino = map.getZoom() >= 5; if (vicino) { const b = map.getBounds(), l = x => ((x + 180) % 360 + 360) % 360 - 180; z = `&nelat=${b.getNorth().toFixed(3)}&swlat=${b.getSouth().toFixed(3)}&nelng=${l(b.getEast()).toFixed(3)}&swlng=${l(b.getWest()).toFixed(3)}`; }
   const f = (await json(INAT + z)).results.map(o => [o, o.photos?.find(x => APERTE.test(x.license_code))]).filter(([o, x]) => o.geojson && x);
   return {f: f.map(([o, x]) => pt(...o.geojson.coordinates, {nome: o.taxon?.preferred_common_name || o.taxon?.name, sci: o.taxon?.name, img: x.url.replace('square', 'medium'), url: o.uri, t: o.observed_on, chi: x.attribution, sfocata: !!o.obscured})), n: `${f.length} ${vicino ? 'qui' : 'recenti'}`}; },
  h: p => `<b>${esc(p.nome)}</b>${p.sci !== p.nome ? `<br><i>${esc(p.sci)}</i>` : ''}<img src="${esc(p.img)}" alt="${esc(p.nome)}"><small>${giorno(p.t)}${p.sfocata ? ' · posizione sfocata per proteggerlo' : ''}<br>${esc(p.chi)}</small><br>${link(p.url, 'iNaturalist')}`},
 {k: 'idrofoni', g: 'Animali', n: 'Idrofoni delle orche', c: '#2ee6d6', on: 1, r: 6,
  carica: async () => { const f = (await json('https://live.orcasound.net/api/json/feeds')).data.map(x => x.attributes).filter(a => a.visible && a.lat_lng); return {f: f.map(a => pt(a.lat_lng.lng, a.lat_lng.lat, {nome: a.name, slug: a.slug})), n: f.length}; },
  h: p => `<b>${esc(p.nome)}</b><br>Microfono sott'acqua per sentire le orche. Può essere spento<br><small>Orcasound, CC BY-NC-SA 4.0</small><br>${link('https://live.orcasound.net/listen/' + encodeURIComponent(p.slug), 'Ascolta')}`},
 {k: 'dirAnimali', g: 'Animali', n: 'Dirette video', c: '#ff4fa3', on: 1, r: 6, carica: () => diretta('Animali'), h: vediDiretta}];

const CREDITI = [['https://earthquake.usgs.gov/', 'Terremoti: U.S. Geological Survey'], ['https://volcano.si.edu/', 'Tutti i vulcani: Global Volcanism Program, Smithsonian Institution, dal servizio USGS, uso non commerciale'], ['https://firms.modaps.eosdis.nasa.gov/', 'Punti caldi: NASA FIRMS'], ['https://eonet.gsfc.nasa.gov/', 'Vulcani in attività: NASA EONET'], ['https://www.gdacs.org/', 'Disastri: GDACS'], ['https://www.tsunami.gov/', 'Maremoti: NOAA'], ['https://www.rainviewer.com/', 'Weather data by RainViewer'],
 ['https://openwaters.io/ais/faq/license/', 'Navi: Open Waters AIS'], ['https://www.aishub.net', 'Data: AISHub contributors'], ['https://www.barentswatch.no/', 'Data delivered by BarentsWatch, NLOD 2.0'], ['https://www.digitraffic.fi/', 'Source: Fintraffic / digitraffic.fi, CC BY 4.0'], ['https://usicecenter.gov/', 'Iceberg: US National Ice Center'], ['https://www.ocean-ops.org/', 'Boe e strumenti: OceanOPS, uso non commerciale'], ['https://www.ioc-sealevelmonitoring.org/', 'Mareografi: IOC UNESCO e VLIZ, uso non commerciale'], ['https://www.wikidata.org/', 'Relitti: Wikidata, CC0'],
 ['https://www.inaturalist.org/', 'Animali: iNaturalist, licenza scritta sotto ogni foto'], ['https://www.orcasound.net/', 'Idrofoni: Orcasound, CC BY-NC-SA 4.0'], ['https://cloudless.eox.at/', 'Satellite: EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020), CC BY-NC-SA 4.0'], ['https://openfreemap.org/', 'Mappa: OpenFreeMap, © OpenMapTiles, dati OpenStreetMap'], ['https://www.naturalearthdata.com/', 'Confini: Natural Earth']];
$('#crediti').innerHTML = CREDITI.map(([u, t]) => `<li>${link(u, t)}</li>`).join('');

let etichette, pronta = false; const stato = {};
const scrivi = (v, t, guasto) => { const b = $('#n-' + v.k); b.textContent = t; b.classList.toggle('guasto', !!guasto); };
const mostra = (v, si) => map.getLayer(v.k) && map.setLayoutProperty(v.k, 'visibility', si ? 'visible' : 'none');

async function accendi(v) {
 const s = stato[v.k]; if (!pronta || !s.on) return; if (s.corre) { s.ancora = true; return; } s.corre = true; if (!s.letto) scrivi(v, '…');
 try {
  if (v.monta) scrivi(v, await v.monta());
  else {
   const {f, n, vecchio} = await v.carica(), d = fc(f);
   if (map.getSource(v.k)) map.getSource(v.k).setData(d);
   else { map.addSource(v.k, {type: 'geojson', data: d}); map.addLayer({id: v.k, type: 'circle', source: v.k, paint: {'circle-color': v.colore || v.c, 'circle-radius': v.r, 'circle-opacity': .85, 'circle-stroke-color': '#04070f', 'circle-stroke-width': v.bordo ?? 1}}); }
   scrivi(v, (typeof n === 'number' ? num(n) : n) + (vecchio ? `, di ${vecchio}` : ''), vecchio);
  }
  s.letto = Date.now(); ordina();
 } catch (e) { console.info('fonte', v.k, String(e)); s.prova = Date.now(); scrivi(v, s.letto ? `fermo alle ${new Date(s.letto).toLocaleTimeString('it-IT', {timeStyle: 'short'})}` : 'non risponde', true); }
 s.corre = false; mostra(v, s.on); if (s.ancora) { s.ancora = false; accendi(v); }
}
// i punti fitti sotto, quelli rari sopra e cliccabili
const ORDINE = ['relitti', 'navi', 'incendi', 'vulcani', 'strumenti', 'mareografi', 'foto', 'terremoti', 'disastri', 'iceberg', 'eruzioni', 'maremoti', 'idrofoni', 'dirEventi', 'dirMare', 'dirAnimali'];
function ordina() { ORDINE.forEach(k => map.getLayer(k) && map.moveLayer(k)); }

let gruppo;
VOCI.forEach(v => {
 if (v.g !== gruppo) { gruppo = v.g; $('#livelli').insertAdjacentHTML('beforeend', `<h2>${esc(v.g)}</h2>`); }
 stato[v.k] = {on: !!v.on}; const l = document.createElement('label');
 l.innerHTML = `<input type="checkbox" id="v-${v.k}" ${v.on ? 'checked' : ''}><i style="background:${v.c}"></i><span>${esc(v.n)}</span><b id="n-${v.k}"></b>`; $('#livelli').append(l);
 if (v.tipi) $('#livelli').insertAdjacentHTML('beforeend', `<div class="tipi">${v.tipi.map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('')}</div>`);
 l.querySelector('input').onchange = e => { const s = stato[v.k]; s.on = e.target.checked; mostra(v, s.on); if (v.k === 'navi' && !s.on) togliScia(); if (s.on && (!s.letto || scaduta(v))) accendi(v); };
});
const scaduta = v => v.min && Date.now() - Math.max(stato[v.k].letto || 0, stato[v.k].prova || 0) > v.min * 6e4;
setInterval(() => { if (!document.hidden) VOCI.forEach(v => stato[v.k].on && scaduta(v) && accendi(v)); }, 6e4);

/* Navi: dettaglio e scia si chiedono solo al clic e non si salvano */
let ultimaNave = 0;
function togliScia() { ultimaNave++; map.getSource('scia')?.setData(fc([])); }
function nave(p) {
 const mio = ++ultimaNave, id = 'nave' + mio;
 (async () => {
  const base = 'https://ais.openwaters.io/v1/vessels/' + Number(p.mmsi), [d, t] = await Promise.allSettled([json(base), json(base + '/track')]);
  if (mio !== ultimaNave) return; const e = document.getElementById(id); let testo = '';
  if (d.status === 'fulfilled') { const x = d.value.properties; testo += `Destinazione dichiarata: ${esc(x.destination || 'nessuna')}${x.eta ? ', arrivo ' + esc(x.eta) + ' UTC (mese-giorno)' : ''}<br>Posizione delle ${ora(x.position_at)}<br>`; }
  const c = t.status === 'fulfilled' && t.value.geometry?.type === 'LineString' && t.value.geometry.coordinates; // con un punto solo arriva un Point
  if (c?.length > 1) { let giro = 0; const u = c.map(([x, y], i) => { if (i && Math.abs(x - c[i - 1][0]) > 180) giro += x < c[i - 1][0] ? 360 : -360; return [x + giro, y]; }), tagli = [0, ...(t.value.properties.breaks || []), u.length];
   const pezzi = tagli.slice(1).map((b, i) => u.slice(tagli[i], b)).filter(s => s.length > 1), dati = {type: 'Feature', properties: {}, geometry: {type: 'MultiLineString', coordinates: pezzi}};
   if (map.getSource('scia')) map.getSource('scia').setData(dati); else { map.addSource('scia', {type: 'geojson', data: dati}); map.addLayer({id: 'scia', type: 'line', source: 'scia', paint: {'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 1]}}, 'navi'); }
   testo += `Scia delle ultime 24 ore, ${c.length} punti`; }
  else testo += 'Scia non disponibile';
  if (e) e.innerHTML = testo;
 })().catch(e => console.info('fonte', 'scia', String(e)));
 map.getSource('scia')?.setData(fc([]));
 return `<b>${esc(p.name || 'Nave senza nome')}</b><br>${esc(tipoNave(p.type))} · bandiera ${esc(p.flag || 'non indicata')}<br>${p.sog != null ? num(p.sog) + ' nodi' : 'Velocità non indicata'}${p.cog != null ? ', direzione ' + Math.round(p.cog) + '°' : ''}<br><span id="${id}">Cerco scia e destinazione…</span><br><small>MMSI ${esc(p.mmsi)} · Open Waters AIS · Data: AISHub contributors</small>`;
}

/* Un solo gestore dei clic: prima il punto in cima, poi il paese */
let riquadro;
map.on('click', e => {
 ruota(false); const strati = VOCI.filter(v => v.h && map.getLayer(v.k)).map(v => v.k), m = matchMedia('(pointer:coarse)').matches ? 11 : 5;
 const f = strati.length && map.queryRenderedFeatures([[e.point.x - m, e.point.y - m], [e.point.x + m, e.point.y + m]], {layers: strati})[0]; riquadro?.remove();
 if (f) { const nuovo = riquadro = new maplibregl.Popup({maxWidth: '280px'}).setLngLat(e.lngLat).setHTML(VOCI.find(v => v.k === f.layer.id).h(f.properties)).addTo(map); if (f.layer.id === 'navi') nuovo.on('close', () => { if (riquadro === nuovo) togliScia(); }); return; }
 const p = map.getLayer('c-fondo') && map.queryRenderedFeatures(e.point, {layers: ['c-fondo']})[0]; if (p) paese(p.properties);
});
let muove; map.on('mousemove', e => { if (muove) return; muove = requestAnimationFrame(() => { muove = 0; const s = VOCI.filter(v => v.h && map.getLayer(v.k)).map(v => v.k); map.getCanvas().style.cursor = s.length && !map.isMoving() && map.queryRenderedFeatures(e.point, {layers: s}).length ? 'pointer' : ''; }); });

const CONT = {Europe: 'Europa', Africa: 'Africa', Asia: 'Asia', 'North America': 'Nord America', 'South America': 'Sud America', Oceania: 'Oceania', Antarctica: 'Antartide'}; let paesi;
async function paese(p) {
 map.setFilter('c-scelto', ['==', ['get', 'c'], p.c]); let c; try { paesi ??= (await file('paesi')).dati; c = paesi[p.c]; } catch { c = {errore: 1}; }
 $('#corpo').innerHTML = `<h2>${esc(p.nome)}</h2><div class="tenue">${esc(CONT[p.cont] || p.cont)} · ${num(p.ab)} abitanti (stima Natural Earth)</div>` + (c?.errore ? '<p>Elenco delle fonti non disponibile</p>' : !c ? '<p>Nessuna fonte su eventi, mare e animali solo per questo paese</p>' :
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
$('#sat').onclick = e => { const si = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', si); map.getLayer('sat') && map.setLayoutProperty('sat', 'visibility', si ? 'visible' : 'none'); };

// foto della zona: solo da vicino, dopo una pausa, e di nuovo quelle del mondo quando si torna lontano
let pausa, eraVicino = false; map.on('moveend', () => { clearTimeout(pausa); const vicino = map.getZoom() >= 5; if (!vicino && !eraVicino) return; pausa = setTimeout(() => { eraVicino = vicino; accendi(VOCI.find(v => v.k === 'foto')); }, 900); });

map.on('load', async () => {
 const scritte = map.getStyle().layers.filter(l => l.type === 'symbol'); etichette = scritte[0]?.id;
 for (const l of scritte) if (JSON.stringify(l.layout?.['text-field'] || '').includes('name')) { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:it'], ['get', 'name:latin'], ['get', 'name']]); map.setPaintProperty(l.id, 'text-color', '#dbe7f5'); map.setPaintProperty(l.id, 'text-halo-color', 'rgba(4,7,15,.85)'); map.setPaintProperty(l.id, 'text-halo-width', 1.2); }
 map.addSource('sat', {type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)'});
 map.addLayer({id: 'sat', type: 'raster', source: 'sat', layout: {visibility: $('#sat').getAttribute('aria-pressed') === 'true' ? 'visible' : 'none'}}, etichette);
 try { const c = await json('dati/confini.json'); map.addSource('c', {type: 'geojson', data: c});
  map.addLayer({id: 'c-fondo', type: 'fill', source: 'c', paint: {'fill-color': '#4ea1ff', 'fill-opacity': ['case', ['==', ['get', 'f'], 1], .07, 0]}}, etichette);
  map.addLayer({id: 'c-linea', type: 'line', source: 'c', paint: {'line-color': '#4a6b99', 'line-width': .6}}, etichette);
  map.addLayer({id: 'c-scelto', type: 'line', source: 'c', filter: ['==', ['get', 'c'], ''], paint: {'line-color': '#7cc4ff', 'line-width': 2.5}}); } catch (e) { console.info('fonte', 'confini', String(e)); }
 pronta = true; passo(); await Promise.all(VOCI.map(accendi)); document.body.dataset.pronta = 1;
});
