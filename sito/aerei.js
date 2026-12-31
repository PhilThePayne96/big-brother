'use strict';
/* Aerei: si leggono dal nostro passaggio (la fonte non risponde ai browser), entro 500 km dal centro e solo da vicino.
   Tra una lettura e l'altra ogni aereo avanza con la sua velocità e la sua rotta. Il passaggio toglie chi ha chiesto di non comparire */
const PASSAGGIO = location.hostname === '127.0.0.1' ? location.origin + '/passaggio' : 'https://big-brother-aerei.philthepayne96.workers.dev'; // vuoto: il livello non compare
const AEREI_ZOOM = 6, AEREI_OGNI = 20e3, AEREI_VECCHI = 90; // secondi oltre i quali una posizione non si mostra più
const QUOTE = [['A terra', '#9fb3cc'], ['Fino a 3.000 m', '#7ee081'], ['3.000-9.000 m', '#ffd23f'], ['Oltre 9.000 m', '#ff9f5a']];
const inMetri = piedi => piedi * .3048, fascia = a => a.terra ? 0 : a.quota == null || inMetri(a.quota) < 3000 ? 1 : inMetri(a.quota) < 9000 ? 2 : 3;
let voli, aerei = [], aereiAlle = 0, aereiCella = '', aereiFermi = 0, aereoScelto = '', giroScia = 0, ultimoPasso = 0;

const rad = g => g * Math.PI / 180;
const distanza = (a, b, c, d) => 12742 * Math.asin(Math.sqrt(Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2)); // km
const verso = (a, b, c, d) => (Math.atan2(Math.sin(rad(d - b)) * Math.cos(rad(c)), Math.cos(rad(a)) * Math.sin(rad(c)) - Math.sin(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(d - b))) * 180 / Math.PI + 360) % 360;
const avanza = (a, s) => { if (a.terra || !(a.nodi > 0) || a.rotta == null || Math.abs(a.lat) > 88) return [a.lon, a.lat]; const m = a.nodi * .514444 * s, lat = a.lat + m * Math.cos(rad(a.rotta)) / 111320; return [a.lon + m * Math.sin(rad(a.rotta)) / (111320 * Math.cos(rad(a.lat))), lat]; };
const paeseAereo = hex => { const v = /^[0-9a-f]{6}$/i.test(hex) ? parseInt(hex, 16) : -1; let m; for (const b of voli?.blocchi || []) { if (b[0] > v) break; if (v <= b[1] && (!m || b[1] - b[0] < m[1] - m[0])) m = b; } return m ? [m[2]] : []; };
const compagnia = volo => /^[A-Z]{3}\d/.test(volo || '') ? voli?.compagnie[volo.slice(0, 3)] : '';

/* La rotta è quella che questo volo fa di solito: si mostra solo se torna con dove si trova e dove punta adesso */
function rottaTorna(p, da, a) {
 const manca = distanza(p.lat, p.lon, a[4], a[5]), punta = p.rotta == null || p.terra || Math.abs((verso(p.lat, p.lon, a[4], a[5]) - p.rotta + 540) % 360 - 180) < 70;
 if (!da) return punta || manca < 120;
 const fatta = distanza(p.lat, p.lon, da[4], da[5]); return fatta + manca < distanza(da[4], da[5], a[4], a[5]) * 1.15 + 80 && (punta || manca < 120 || fatta < 80);
}
function direttaA(p) {
 const luogo = x => `<b>${esc(x[2] || x[1])}${ISO.includes(x[3]) ? ', ' + inIt.of(x[3]) : ''}</b><br><small>${esc(x[1])}${x[0] ? ` (${esc(x[0])})` : ''}</small><br>`, a = voli?.dati[p.a], da = voli?.dati[p.da], no = t => `Dove va: non lo sappiamo<br><small>${t}</small><br>`;
 if (!voli) return no('Elenco degli aeroporti non disponibile'); if (!p.a || !a || (p.da && !da)) return no('La fonte non conosce una rotta abituale per questo volo');
 const volte = p.volte ? `, vist${p.volte == 1 ? 'a una volta' : `a ${num(p.volte)} volte`}` : '';
 if (p.da === p.a) return `Di solito parte e torna a: ${luogo(a)}`;
 if (!rottaTorna(p, da, a)) return no('La rotta che fa di solito non torna con dove si trova adesso');
 return `Diretta a: ${luogo(a)}${da ? `Partita da: ${luogo(da)}` : ''}<small>Rotta più frequente di questo volo negli ultimi 7 giorni${volte}. Quella di oggi può essere diversa</small><br>`;
}

function disegnaAerei() {
 const s = map.getSource('aerei'); if (!s) return; ultimoPasso = Date.now(); const dopo = (Date.now() - aereiAlle) / 1000, vicino = map.getZoom() >= AEREI_ZOOM;
 const f = !vicino || !stato.aerei.on ? [] : aerei.filter(a => (a.eta || 0) + dopo <= AEREI_VECCHI).map(a => pt(...avanza(a, (a.eta || 0) + dopo), {...a, fascia: fascia(a), eli: a.cat === 'A7', prua: a.rotta ?? -1, g: a.cat === 'A5' ? 1.3 : a.cat === 'A1' ? .75 : 1}));
 s.setData(fc(f)); if (aereoScelto && riquadro?.voce === 'aerei') { const x = f.find(x => x.properties.hex === aereoScelto); if (x) riquadro.setLngLat(x.geometry.coordinates); }
}
const zonaAerei = () => { const c = map.getCenter().wrap(); return map.getZoom() < AEREI_ZOOM ? '' : `lat=${Math.round(c.lat)}&lon=${Math.round(c.lng)}`; };
async function montaAerei() {
 try { voli ??= await file('voli'); } catch (e) { console.info('fonte', 'voli', String(e)); } // se manca si riprova alla lettura dopo
 if (!map.getSource('aerei')) {
  const im = n => ['match', ['get', 'fascia'], ...[0, 1, 2].flatMap(i => [i, ic(n, QUOTE[i][1])]), ic(n, QUOTE[3][1])], scelta = ['case', ['<', ['get', 'prua'], 0], im('fermo'), ['get', 'eli'], im('elicottero'), im('aereo')], grande = k => ['*', k, ['get', 'g']]; registraIcone(map);
  map.addSource('aerei', {type: 'geojson', data: fc([]), attribution: '<a href="https://flyitalyadsb.com">Flight data: FlyItalyADSB (flyitalyadsb.com), CC BY-SA 4.0</a>'});
  map.addLayer({id: 'aerei', type: 'symbol', source: 'aerei', minzoom: AEREI_ZOOM, layout: {'icon-image': scelta, 'icon-size': perZoom(6, grande(.42), 9, grande(.75), 13, grande(1.1)), 'icon-rotate': ['max', ['get', 'prua'], 0], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true}});
 }
 const c = aereiCella = zonaAerei(); if (!c) { aerei = []; disegnaAerei(); return 'avvicinati'; }
 if (Date.now() < aereiFermi) throw Error('in pausa');
 const r = await fetch(`${PASSAGGIO}/aerei?${c}`, {signal: AbortSignal.timeout(15000)}); if (!r.ok) { aereiFermi = Date.now() + 1000 * Math.min(3600, Math.max(30, +r.headers.get('retry-after') || 60)); throw Error('HTTP ' + r.status); }
 const d = await r.json(); aerei = d.dati; aereiAlle = Date.now() - (d.passati || 0); disegnaAerei(); return `${num(aerei.length)} entro ${d.km} km`;
}
const VOCE_AEREI = {k: 'aerei', g: 'Cielo', n: 'Aerei', c: '#ff9f5a', on: 1, i: 'aereo', tipi: QUOTE.map(([n, c]) => [n, c, 'aereo']), monta: montaAerei, t: p => compagnia(p.volo) ? `${compagnia(p.volo)} ${p.volo}` : p.volo || p.targa || 'Aereo senza nome', s: p => [paeseAereo(p.hex), 'non indicata', 'Bandiera: '],
 h: p => {
  const mio = ++giroScia, id = 'aereo' + mio; aereoScelto = p.hex; map.getSource('sciaaerei')?.setData(fc([]));
  if (/^[0-9a-f]{6}$/.test(p.hex)) sciaAereo(p.hex, mio, id); const m = p.quota != null && Math.round(inMetri(p.quota) / 10) * 10, codice = {7700: 'Sta dichiarando un\'emergenza', 7600: 'Segnala la radio guasta', 7500: 'Segnala un dirottamento'}[p.codice];
  return `<b>${esc(VOCE_AEREI.t(p))}</b><br>${esc(voli?.modelli[p.tipo] || p.tipo || 'Modello non indicato')}${p.targa ? ` · ${esc(p.targa)}` : ''}${p.mil ? '<br>Aereo militare' : ''}${codice ? `<br><b>${codice}</b>` : ''}<br>${p.terra ? 'A terra' : m !== false ? `Quota ${num(m)} m${p.sale > 300 ? ', sale' : p.sale < -300 ? ', scende' : ''}` : 'Quota non indicata'}${p.nodi != null ? ` · ${num(Math.round(p.nodi * 1.852))} km/h` : ''}<br>${direttaA(p)}<span id="${id}">${/^[0-9a-f]{6}$/.test(p.hex) ? 'Cerco il percorso…' : 'Percorso non disponibile'}</span><br><small>${link('https://flyitalyadsb.com', 'Flight data: FlyItalyADSB')} CC BY-SA 4.0</small>`; }};
async function sciaAereo(hex, mio, id) {
 let t = 'Percorso non disponibile'; try { const u = `${PASSAGGIO}/scia?hex=${hex}`; // la fonte a volte dà un errore momentaneo sul percorso: si riprova una volta
  const c = (await json(u).catch(async e => { if (!/HTTP 50[0-4]/.test(e) || mio !== giroScia) throw e; await new Promise(r => setTimeout(r, 1500)); return json(u); })).dati; if (mio !== giroScia) return;
  if (c.length > 1) { let giro = 0; const u = c.map(([x, y], i) => { if (i && Math.abs(x - c[i - 1][0]) > 180) giro += x < c[i - 1][0] ? 360 : -360; return [x + giro, y]; }), d = {type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: u}};
   if (map.getSource('sciaaerei')) map.getSource('sciaaerei').setData(d); else { map.addSource('sciaaerei', {type: 'geojson', data: d}); map.addLayer({id: 'sciaaerei', type: 'line', source: 'sciaaerei', paint: {'line-color': '#ffd9b8', 'line-width': 2, 'line-dasharray': [2, 1]}}, 'aerei'); } t = `Percorso di oggi, ${num(c.length)} punti`; }
 } catch (e) { console.info('percorso', String(e)); } const e = document.getElementById(id); if (mio === giroScia && e) e.textContent = t;
}
function togliSciaAerei() { giroScia++; aereoScelto = ''; map.getSource('sciaaerei')?.setData(fc([])); }
// ogni quanti ms un aereo a 900 km/h si sposta di un pixel e mezzo: muoverli più spesso consuma batteria e non si vede
const passoAerei = () => Math.min(1e4, Math.max(1e3, 1.5 * 78271 * Math.cos(rad(map.getCenter().lat)) / 2 ** map.getZoom() / 250 * 1e3));
// un passo solo quando si vede; lettura nuova ogni 20 secondi, o subito se ci si sposta in un'altra zona
function giraAerei() {
 let pausa; map.on('moveend', () => { clearTimeout(pausa); pausa = setTimeout(() => stato.aerei.on && zonaAerei() !== aereiCella && accendi(VOCE_AEREI), 600); });
 setInterval(() => { if (document.hidden || !stato.aerei.on || !map.getSource('aerei')) return; if (zonaAerei() !== aereiCella && !map.isMoving()) return accendi(VOCE_AEREI); /* spostati mentre era spento */ if (!zonaAerei()) return; if (aerei.length && Date.now() - ultimoPasso >= passoAerei() - 50) disegnaAerei(); if (Date.now() - Math.max(stato.aerei.letto || 0, stato.aerei.prova || 0) > AEREI_OGNI && Date.now() >= aereiFermi) accendi(VOCE_AEREI); }, 1000);
}
