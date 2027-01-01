'use strict';
/* Pioggia, neve e onde: campi mondiali interi dai file aperti di Open-Meteo su Amazon S3 (CC BY 4.0).
   L'API a punti conta ogni punto come una richiesta (10.000 al giorno): un reticolo del mondo le finirebbe subito. I file no, e i valori sono gli stessi */
const OM = 'https://openmeteo.s3.amazonaws.com/data_spatial/', campi = {}, TELEFONO = innerWidth < 700 || matchMedia('(pointer:coarse)').matches;
// il lettore dei file chiede tanti pezzi piccoli in fila: qui diventano pochi blocchi grandi (passo 0 = tutto il file)
class Blocchi {
 constructor(url, passo) { this.fine = Date.now() + 9e4; /* un minuto e mezzo per tutto il file, non per ogni pezzo: se la fonte è lentissima si dice che non risponde */ this.url = url; this.passo = passo; this.pezzi = new Map(); }
 async chiedi(opzioni) { const r = await fetch(this.url, {...opzioni, signal: AbortSignal.timeout(Math.min(45000, Math.max(1, this.fine - Date.now())))}); if (!r.ok) throw Error('HTTP ' + r.status); return r; }
 async count() { return this.n ??= this.passo ? +(await this.chiedi({method: 'HEAD'})).headers.get('content-length') : (await this.blocco(0)).length; }
 blocco(i) { if (!this.pezzi.has(i)) this.pezzi.set(i, this.chiedi(this.passo ? {headers: {Range: `bytes=${i * this.passo}-${(i + 1) * this.passo - 1}`}} : {}).then(async r => { if (this.passo && r.status !== 206) throw Error('lettura a pezzi rifiutata'); return new Uint8Array(await r.arrayBuffer()); })); return this.pezzi.get(i); }
 async getBytes(da, quanti) {
  if (!this.passo) return (await this.blocco(0)).slice(da, da + quanti);
  const out = new Uint8Array(quanti), a = Math.floor(da / this.passo), b = Math.floor((da + quanti - 1) / this.passo);
  await Promise.all(Array.from({length: b - a + 1}, async (_, i) => { const inizio = (a + i) * this.passo, p = await this.blocco(a + i), s = Math.max(0, da - inizio); out.set(p.subarray(s, Math.min(p.length, da + quanti - inizio)), inizio + s - da); }));
  return out;
 }
 async close() { this.pezzi.clear(); }
}
/* Legge le variabili di un modello per l'ora scelta. Se il file è quello già letto non riscarica niente */
async function campo(modello, variabili, passo, scegli) {
 const l = await json(OM + modello + '/latest.json'), t = scegli(l.valid_times.map(x => +new Date(x))); if (!(t >= 0)) throw Error('ora non coperta');
 const c = l.reference_time, url = `${OM}${modello}/${c.slice(0, 10).replaceAll('-', '/')}/${c.slice(11, 16).replace(':', '')}Z/${l.valid_times[t].slice(0, 16).replace(':', '')}.om`;
 if (campi[modello]?.url === url) return campi[modello];
 const {OmFileReader, OmDataType} = await import('@openmeteo/file-reader'), f = await OmFileReader.create(new Blocchi(url, passo)), out = {url, ora: +new Date(l.valid_times[t]), corsa: +new Date(c), v: {}};
 try { for (const n of variabili) { const v = await f.getChildByName(n); if (!v) throw Error('manca ' + n); const d = v.getDimensions(); try { out.v[n] = await v.read({type: OmDataType.FloatArray, ranges: d.map(x => ({start: 0, end: x}))}); } finally { v.dispose?.(); } [out.h, out.w] = d.map(Number); } } finally { f.dispose?.(); }
 return out;
}
const vecchioCampo = c => Date.now() - c.corsa > 30 * 36e5 ? eta(c.corsa) : '', giroLon = x => ((x + 180) % 360 + 360) % 360 - 180;

/* Pioggia e neve: modello GFS della NOAA, celle di circa 13 km. Il valore è la somma dell'ora che finisce a "ora" */
const PIOGGIA_MIN = .2; // mm in un'ora: sotto, il modello segna pioviggine quasi ovunque
let piogge, onde;
async function leggiPiogge() {
 const c = await campo('ncep_gfs013', ['precipitation', 'snowfall_water_equivalent'], 524288, t => t.findIndex(x => x >= Date.now())); if (c === campi.ncep_gfs013) return false;
 const n = c.w * c.h, mm = new Uint16Array(n), neve = new Uint16Array(n), P = c.v.precipitation, S = c.v.snowfall_water_equivalent; if (P.length !== n || S.length !== n) throw Error('griglia inattesa');
 for (let i = 0; i < n; i++) { mm[i] = Math.min(65535, P[i] * 100); neve[i] = Math.min(65535, S[i] * 100); }
 delete c.v; piogge = Object.assign(c, {mm, neve, sud: -89.912125}); campi.ncep_gfs013 = c; return true;
}
const cella = (c, lon, lat) => { const r = Math.round((lat - c.sud) / (-2 * c.sud) * (c.h - 1)), k = Math.round((giroLon(lon) + 180) / 360 * c.w) % c.w; return Math.max(0, Math.min(c.h - 1, r)) * c.w + k; };
// [mm in un'ora, vero se è neve]
function precipita(lon, lat) { if (!piogge) return [0, false]; const i = cella(piogge, lon, lat), mm = piogge.mm[i] / 100; return [mm, piogge.neve[i] * 2 > piogge.mm[i]]; }

/* Onde: modello WAM dell'ECMWF, un quarto di grado. La direzione è quella da cui arrivano */
async function leggiOnde() {
 const vicina = t => t.reduce((m, x, i) => Math.abs(x - Date.now()) < Math.abs(t[m] - Date.now()) ? i : m, 0), c = await campo('ecmwf_wam025', ['wave_height', 'wave_direction', 'wave_period'], 0, vicina); if (c === campi.ecmwf_wam025) return false;
 onde = Object.assign(c, {sud: -90, alt: c.v.wave_height, dir: c.v.wave_direction, per: c.v.wave_period}); delete c.v; campi.ecmwf_wam025 = c; return true;
}
function mareQui(lon, lat) { if (!onde) return null; const i = cella(onde, lon, lat), h = onde.alt[i]; return h >= 0 ? {h, dir: onde.dir[i], per: onde.per[i]} : null; }

/* Colori da lontano: un'immagine del mondo in proiezione di Mercatore */
const COL_PIOGGIA = [[.2, 130, 190, 255, 70], [1, 75, 145, 255, 150], [3, 60, 90, 245, 190], [8, 145, 70, 235, 210], [20, 235, 60, 180, 225], [50, 255, 70, 60, 235]], COL_NEVE = [[.2, 215, 235, 255, 95], [1, 232, 244, 255, 165], [4, 255, 255, 255, 215]];
const COL_ONDE = [[0, 30, 110, 150, 40], [1, 40, 150, 175, 110], [2.5, 70, 205, 170, 150], [4, 240, 220, 90, 170], [6, 255, 150, 50, 185], [9, 240, 60, 70, 200], [14, 215, 60, 220, 215]];
const rampa = (r, v, out, o) => { let i = 0; while (i < r.length - 2 && v >= r[i + 1][0]) i++; const a = r[i], b = r[i + 1], q = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0]))); for (let k = 1; k < 5; k++) out[o + k - 1] = a[k] + (b[k] - a[k]) * q; };
async function dipingi(k, colora) {
 const L = TELEFONO ? 1024 : 2048, t = document.createElement('canvas'); t.width = t.height = L; const x = t.getContext('2d'), im = x.createImageData(L, L);
 for (let r = 0; r < L; r++) { const lat = latDa(Math.PI * (1 - 2 * (r + .5) / L)); const q = Math.min(1, (85.05 - Math.abs(lat)) / 1.3); /* vicino ai poli sfuma: l'immagine finisce a 85 gradi e si vedeva il taglio */ for (let i = 0; i < L; i++) { const o = (r * L + i) * 4; colora((i + .5) / L * 360 - 180, lat, im.data, o); if (q < 1) im.data[o + 3] *= q; } }
 x.putImageData(im, 0, 0); const url = URL.createObjectURL(await new Promise(r => t.toBlob(r))), s = map.getSource(k), M = 85.051129, coordinates = [[-180, M], [180, M], [180, -M], [-180, -M]];
 if (s) s.updateImage({url, coordinates}); else map.addSource(k, {type: 'image', url, coordinates}); setTimeout(() => URL.revokeObjectURL(url), 6e4);
}
const alle = t => new Date(t).toLocaleTimeString('it-IT', {timeStyle: 'short'});
async function montaPiogge() {
 if (await leggiPiogge() || !map.getSource('meteo-area')) {
  await dipingi('meteo-area', (lon, lat, d, o) => { const [mm, neve] = precipita(lon, lat); if (mm >= PIOGGIA_MIN) rampa(neve ? COL_NEVE : COL_PIOGGIA, mm, d, o); });
  if (!map.getLayer('meteo-area')) map.addLayer({id: 'meteo-area', type: 'raster', source: 'meteo-area', paint: {'raster-opacity': perZoom(0, .8, 6, .6, 9, .3), 'raster-fade-duration': 0}}, etichette);
  Effetti.nuoviDati(); }
 const v = vecchioCampo(piogge); return {n: 'ore ' + alle(piogge.ora) + (v ? ', calcolo di ' + v : ''), guasto: v};
}
// frecce: una ogni 8, 4, 2 e 1 grado, più fitte avvicinandosi. Verso i poli si diradano perché i meridiani si stringono
function frecce() {
 const f = []; for (let y = -78; y <= 84; y++) { const passo = Math.max(1, Math.round(1 / Math.cos(y * Math.PI / 180))); for (let x = -180; x < 180; x += passo) { const m = mareQui(x, y), c = Math.round((x + 180) / passo), l = [8, 4, 2].findIndex(p => y % p === 0 && c % p === 0); if (m) f.push(pt(x, y, {h: Math.round(m.h * 10) / 10, dir: m.dir, per: Math.round(m.per * 10) / 10, liv: l < 0 ? 3 : l})); } } return f;
}
async function montaOnde() {
 if (await leggiOnde() || !map.getSource('mare-area')) {
  await dipingi('mare-area', (lon, lat, d, o) => { const m = mareQui(lon, lat); if (m) rampa(COL_ONDE, m.h, d, o); });
  if (!map.getLayer('mare-area')) map.addLayer({id: 'mare-area', type: 'raster', source: 'mare-area', paint: {'raster-opacity': perZoom(0, .85, 8, .7, 10, .25), 'raster-fade-duration': 0}}, etichette);
  const d = fc(frecce()); if (map.getSource('mare')) map.getSource('mare').setData(d); else { const im = ['step', ['get', 'h'], ...FRECCE.flatMap(([h, c]) => h ? [h, ic('freccia', c)] : [ic('freccia', c)])]; registraIcone(map); map.addSource('mare', {type: 'geojson', data: d});
   map.addLayer({id: 'mare', type: 'symbol', source: 'mare', filter: ['<=', ['get', 'liv'], ['step', ['zoom'], 0, 2, 1, 3, 2, 4, 3]], layout: {'icon-image': im, 'icon-size': passi(['get', 'h'], [0, .4, 3, .65, 9, 1.05]), 'icon-rotate': ['+', ['get', 'dir'], 180], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true}, paint: {'icon-opacity': .9}}); }
  Effetti.nuoviDati(); }
 const v = vecchioCampo(onde); return {n: 'ore ' + alle(onde.ora) + (v ? ', calcolo di ' + v : ''), guasto: v};
}
const FRECCE = [[0, '#8fd3e8'], [1, '#5fd6c0'], [2.5, '#f0dc5a'], [4, '#ff9632'], [6, '#f03c46'], [9, '#e070ff']];
const DOUGLAS = [[.1, 'Quasi calmo'], [.5, 'Poco mosso'], [1.25, 'Mosso'], [2.5, 'Molto mosso'], [4, 'Agitato'], [6, 'Molto agitato'], [9, 'Grosso'], [14, 'Molto grosso'], [99, 'Tempestoso']], VENTI = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];
const uno = x => num(Math.round(x * 10) / 10); // una cifra dopo la virgola
const creditoOM = modello => `${link('https://open-meteo.com/', 'Weather data by Open-Meteo.com')} <small>${esc(modello)}, CC BY 4.0</small>`;
const schedaMare = p => `<b>${DOUGLAS.find(([h]) => p.h < h)[1]}</b><br>Onde di ${uno(p.h)} m, una ogni ${uno(p.per)} secondi<br>Arrivano da ${VENTI[Math.round(p.dir / 45) % 8]} (${Math.round(p.dir)}°)<br><small>Calcolo del modello per le ${onde ? alle(onde.ora) : '?'}, mare aperto: vicino a costa e nei porti può essere diverso. La freccia mostra dove vanno. Le onde 3D sono una rappresentazione: altezza, direzione e ritmo vengono dai dati, ma sono ingrandite per vederle</small><br>${creditoOM('Onde: ECMWF WAM')}`;
const schedaPioggia = (mm, neve) => `<b>${neve ? 'Neve' : 'Pioggia'} ${mm < 1 ? 'debole' : mm < 4 ? 'moderata' : mm < 10 ? 'forte' : 'molto forte'}</b><br>${uno(mm)} mm ${neve ? "d'acqua " : ''}in un'ora<br><small>Calcolo del modello tra le ${alle(piogge.ora - 36e5)} e le ${alle(piogge.ora)}, celle di circa 13 km: non è una misura. Nubi, gocce e fiocchi sono una rappresentazione, più fitti dove il valore è più alto</small><br>${creditoOM('Precipitazioni: NOAA GFS')}`;
// clic dove non c'è un punto: dice che tempo o che mare c'è lì, se quel livello è acceso
function meteoQui({lng, lat}) {
 const out = [], [mm, neve] = stato.meteo.on ? precipita(lng, lat) : [0]; if (mm >= PIOGGIA_MIN) out.push(schedaPioggia(mm, neve));
 const m = stato.mare?.on && !daPosizione([lng, lat]).length && mareQui(lng, lat); if (m) out.push(schedaMare(m)); return out.join('<hr>');
}
