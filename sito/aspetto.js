'use strict';
/* Icone disegnate qui, bandiere e nomi dei paesi.
   Icona su un quadrato di 24: f parti piene, l linee del colore, d dettagli scuri. I mezzi guardano a nord e la mappa li gira */
const tondo = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SCAFO = 'M12 1C15 4 16.2 7 16.2 10V21Q16.2 23 14.2 23H9.8Q7.8 23 7.8 21V10C7.8 7 9 4 12 1Z', ONDE = 'M2 21Q4.5 19 7 21T12 21T17 21T22 21';
const DISEGNI = {
 cargo: {f: SCAFO, d: 'M9.6 9H14.4M9.6 12H14.4M9.6 15H14.4M9.6 19.5H14.4'},
 petroliera: {f: SCAFO, d: `M12 6V17M9.6 11H14.4${tondo(12, 14.5, 1.3)}M9.6 20H14.4`},
 passeggeri: {f: SCAFO, d: 'M10 9Q12 6 14 9V20H10ZM10 13H14M10 16.5H14'},
 pesca: {f: 'M12 3C15.5 6 17 9 17 13V19Q17 21 15 21H9Q7 21 7 19V13C7 9 8.5 6 12 3Z', d: 'M10 9H14V12.5H10ZM9.3 15.5L14.7 19M14.7 15.5L9.3 19'},
 vela: {f: 'M12 1.5C15.5 7 16 13 14.6 22H9.4C8 13 8.5 7 12 1.5Z', d: 'M12 7V19Q15 14 12 7'},
 nave: {f: SCAFO, d: 'M10 14H14V19.5H10Z'},
 fermo: {f: tondo(12, 12, 5), d: tondo(12, 12, 1.5)},
 aereo: {f: 'M12 1.5C13 1.5 13.6 3 13.6 5V9L22 14.5V16.5L13.6 14V19L16.5 21.2V22.5L12 21.3L7.5 22.5V21.2L10.4 19V14L2 16.5V14.5L10.4 9V5C10.4 3 11 1.5 12 1.5Z', d: 'M11 4.7H13'},
 elicottero: {f: 'M12 5C15 5 15.5 8 15 11L13 15V20H15V21.5H9V20H11V15L9 11C8.5 8 9 5 12 5Z', l: 'M4 2L20 16M20 2L4 16', d: 'M10.5 7.5H13.5'},
 auto: {f: 'M2.5 13L5 7.5Q5.6 6 7.2 6H16.8Q18.4 6 19 7.5L21.5 13V18.5H19V20.5H16V18.5H8V20.5H5V18.5H2.5Z', d: 'M5.5 12L7 8.3H17L18.5 12ZM5.5 15.3H7.5M16.5 15.3H18.5'},
 treno: {f: 'M8 2H16Q19 2 19 5V15Q19 18 16 18H8Q5 18 5 15V5Q5 2 8 2Z', l: 'M8 18L5.5 22M16 18L18.5 22M7 20.5H17', d: `M7.5 6H16.5V11H7.5Z${tondo(8.5, 14.5, .6)}${tondo(15.5, 14.5, .6)}`},
 satellite: {f: 'M9 8.5H15V15.5H9ZM1.5 9.5H7.5V14.5H1.5ZM16.5 9.5H22.5V14.5H16.5Z', l: 'M7 12H17M12 15V19M9 20Q12 17.5 15 20', d: 'M4.5 9.5V14.5M19.5 9.5V14.5'},
 societa: {f: 'M4 22V4L13 2V22ZM14.5 9H20.5V22H14.5Z', d: 'M6.7 7.5H10.3M6.7 11H10.3M6.7 14.5H10.3M8.5 22V18.5M16.5 12.5H18.5M16.5 16H18.5'},
 proprieta: {f: 'M12 2.5L22 11.5H19V21.5H5V11.5H2Z', d: 'M10 21.5V15H14V21.5M8 11.5H8.6M15.4 11.5H16'},
 terremoto: {l: 'M1.5 12H5.5L8 6.5L11 19.5L14 3.5L17 15.5L18.5 12H22.5'},
 fiamma: {f: 'M12.5 1.5C13 6 18.5 8.5 18.5 15A6.5 7 0 0 1 5.5 15C5.5 11 8 9.5 8.3 6.5C10 7.7 10.6 9.4 10.5 11C12.3 9 13 5 12.5 1.5Z', d: 'M12 21C9.5 20.5 9.5 17 12 14.5C14.5 17 14.5 20.5 12 21'},
 vulcano: {f: 'M8.5 10L2 21.5H22L15.5 10L13.5 12L12 10.5L10.5 12Z', l: 'M12 7.5V2.5M8.5 7L6.5 3.5M15.5 7L17.5 3.5', d: 'M12 13V17M9 15L8 18'},
 alluvione: {f: 'M12 2L4 8.5H6.5V14H17.5V8.5H20Z', l: 'M2 17.3Q4.5 15.3 7 17.3T12 17.3T17 17.3T22 17.3' + ONDE, d: 'M10.5 14V10.5H13.5V14'},
 ciclone: {f: tondo(12, 12, 4.6), l: 'M7.5 12C7 6 12 2.5 19 3.5M16.5 12C17 18 12 21.5 5 20.5', d: tondo(12, 12, 1.2)},
 siccita: {f: `${tondo(12, 7, 2.7)}M1.5 14H22.5V22.5H1.5Z`, l: 'M12 .6V1.8M5.2 7H6.6M17.4 7H18.8M7.2 2.2L8.2 3.2M16.8 2.2L15.8 3.2', d: 'M6.5 14L9 17L6.5 19.5L7.5 22.5M9 17L14 18.5L17 14M14 18.5L15.5 22.5M14 18.5L19.5 19.5'},
 maremoto: {f: 'M1.5 21C1.5 10 7 3 15 4C20 4.7 21.5 8.5 19.5 11.5C18 9 14.5 9 14 12.5C13.6 16 17 18.5 22.5 18.5V21Z', d: 'M5.5 18C6 12 9 8.5 12.5 7.5'},
 pioggia: {f: 'M7 13.5A4.3 4.3 0 0 1 7 5A5.5 5.5 0 0 1 17.3 6A3.8 3.8 0 0 1 17.5 13.5Z', l: 'M8 16.5L6.5 20.5M12.5 16.5L11 20.5M17 16.5L15.5 20.5'},
 neve: {f: 'M7 13.5A4.3 4.3 0 0 1 7 5A5.5 5.5 0 0 1 17.3 6A3.8 3.8 0 0 1 17.5 13.5Z', l: 'M6 18.5H9M7.5 17V20M14.5 18.5H17.5M16 17V20M10.5 21H13.5M12 19.5V22.5'},
 freccia: {f: 'M12 1.5L19 11H14.5V22.5H9.5V11H5Z'},
 onda: {f: 'M1.5 19C3.5 10 8 5 14 6C18.5 6.8 19.5 10.5 17.5 13C16 10.8 13 11.5 13 14C13 17 17 18.5 22.5 18V21.5H1.5Z', d: 'M5 18C6 13.5 8.5 10.5 11.5 9.8'},
 iceberg: {f: 'M3.5 9.5L8 4L11 6.5L14.5 1.5L20 9.5ZM3 14.5H21L18 18.5L13.5 22.5L9.5 20L6 18.5Z', l: 'M1.5 12H22.5', d: 'M14.5 4.5L13 9.5M10 16.5L13 20'},
 boa: {f: `${tondo(12, 3.5, 1.8)}M10.6 6H13.4L15.5 14H8.5ZM4.5 14.5H19.5L17.5 18.5H6.5Z`, l: ONDE, d: 'M10.3 10H13.7'},
 mareografo: {f: 'M8.5 1.5H15.5V18H8.5Z', l: 'M1.5 14Q4 12 6.5 14M17.5 14Q20 12 22.5 14' + ONDE, d: 'M8.5 5H11.5M8.5 8H13M8.5 11H11.5M8.5 14H13'},
 relitto: {f: 'M2.5 8L20.5 14.5L16 19.5L7.5 17Z', l: 'M10.5 11L14 2.5M12.6 6L18 8.5' + ONDE.replaceAll('21', '22').replaceAll('19', '20.4'), d: `${tondo(8.5, 13, .7)}${tondo(12.5, 14.6, .7)}`},
 video: {f: 'M2.5 6.5H15.5V17.5H2.5ZM17 10.8L22 7.5V16.5L17 13.2Z', d: 'M7.5 9.5V14.5L11.5 12Z'},
 microfono: {f: 'M8.5 5A3.5 3.5 0 0 1 15.5 5V11A3.5 3.5 0 0 1 8.5 11Z', l: 'M5 11A7 7 0 0 0 19 11M12 18V22M8 22H16', d: 'M10.5 6H13.5M10.5 9H13.5'},
 escremento: {f: 'M12.6 2C11.6 5 8.2 5.6 8.2 9C6 9.4 5 11 5.6 13.2C3 13.8 2 15.8 2.4 18C2.8 20.6 4.6 21.5 7 21.5H17C19.4 21.5 21.2 20.6 21.6 18C22 15.8 21 13.8 18.4 13.2C19 11 18 9.4 15.8 9C15.8 6 14.6 4 12.6 2Z', d: 'M8.4 9.6Q12 11 15.4 9.4M6 14Q12 16 18 13.8'},
 uccello: {f: 'M1.5 4C7 4 10.5 7 12 10.5L16 9.5C16.8 7.4 20 7 20.8 9.3L23 10.5L20.7 11.5C20 16 15.5 18.5 11 17.7L3.5 21L6 15.5C3.5 13 2 9 1.5 4Z', d: `M12 10.5C12.5 13 11 15 8.5 15.5${tondo(18.6, 9.6, .4)}`},
 zampa: {f: `M12 11.5C15 11.5 18 15 17.5 18C17 21 14 20 12 20S7 21 6.5 18C6 15 9 11.5 12 11.5Z${tondo(4.7, 11, 2.1)}${tondo(9, 6, 2.3)}${tondo(15, 6, 2.3)}${tondo(19.3, 11, 2.1)}`},
 farfalla: {f: 'M11.4 11.5C9 5 2.5 3.5 2.5 8C2.5 12 6 13 8 13C4.5 14.5 5 19.5 8 19.5C10 19.5 11.2 17 11.4 14ZM12.6 11.5C15 5 21.5 3.5 21.5 8C21.5 12 18 13 16 13C19.5 14.5 19 19.5 16 19.5C14 19.5 12.8 17 12.6 14Z', l: 'M12 9V18.5M12 9L9.8 4M12 9L14.2 4'},
 pesce: {f: 'M1.5 12C6 5.5 13 5.5 17 10.8L22.5 6.5V17.5L17 13.2C13 18.5 6 18.5 1.5 12Z', d: tondo(6.5, 11, .6)},
 serpente: {f: 'M14 3.5C19 2.5 22 5 21 7S16 9 14 8Z', l: 'M15 6C7 5 6 11 11 13S15 20 3 19.5', d: tondo(18, 5.4, .4)},
 rana: {f: `M3 14C3 9.5 8 8.5 12 8.5S21 9.5 21 14C21 18.5 16 20.5 12 20.5S3 18.5 3 14Z${tondo(7, 7.3, 3)}${tondo(17, 7.3, 3)}`, d: `M6.5 14.5Q12 18.5 17.5 14.5${tondo(7, 7.3, .7)}${tondo(17, 7.3, .7)}`},
 ragno: {f: tondo(12, 14.5, 4.2) + tondo(12, 8, 2.6), l: 'M10 11L4 7L3 2.5M9 13L2 12.5M9 16L4 18L3 22M14 11L20 7L21 2.5M15 13L22 12.5M15 16L20 18L21 22'},
 conchiglia: {f: 'M12 21.5L2.5 11C3 2 21 2 21.5 11Z', d: 'M12 20V6M10.5 18L6.5 7.5M13.5 18L17.5 7.5'}};

/* Quattro stili a confronto (Mock-up/icone-giro1). Si provano sulla mappa con ?stile=pieno, gettone, linea, rilievo */
const STILI = {
 pieno(x, g, c) { this.sotto(x, g, 3.4); x.fillStyle = x.strokeStyle = c; x.fill(g.f); this.riga(x, g.l, 2.1); x.strokeStyle = '#04070f'; this.riga(x, g.d, 1.4); },
 gettone(x, g, c) { const t = new Path2D(tondo(12, 12, 11.2)); x.fillStyle = '#0b1628'; x.fill(t); x.strokeStyle = c; this.riga(x, t, 1.5); x.translate(12, 12); x.scale(.62, .62); x.translate(-12, -12); x.fillStyle = x.strokeStyle = c; x.fill(g.f); this.riga(x, g.l, 2.4); x.strokeStyle = '#0b1628'; this.riga(x, g.d, 1.7); },
 linea(x, g, c) { this.sotto(x, g, 4); x.fillStyle = '#04070f'; x.globalAlpha = .65; x.fill(g.f); x.globalAlpha = 1; x.strokeStyle = c; this.riga(x, g.f, 1.5); this.riga(x, g.l, 1.7); this.riga(x, g.d, 1.1); },
 rilievo(x, g, c) { this.sotto(x, g, 3.2); const s = x.createLinearGradient(0, 0, 24, 24); s.addColorStop(0, mescola(c, 255, .55)); s.addColorStop(.45, c); s.addColorStop(1, mescola(c, 0, .45)); x.fillStyle = x.strokeStyle = s; x.fill(g.f); this.riga(x, g.l, 2.2); x.strokeStyle = 'rgba(4,7,15,.8)'; this.riga(x, g.d, 1.4); x.strokeStyle = 'rgba(255,255,255,.55)'; this.riga(x, g.f, .5); },
 riga(x, p, w) { x.lineWidth = w; x.stroke(p); },
 sotto(x, g, w) { x.strokeStyle = '#04070f'; this.riga(x, g.f, w); this.riga(x, g.l, w + 1.6); }};
const mescola = (c, a, q) => `rgb(${[1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - q) + a * q))})`;
const chiesto = new URLSearchParams(location.search).get('stile'), STILE = ['pieno', 'gettone', 'linea', 'rilievo'].includes(chiesto) ? chiesto : 'rilievo';
function disegna(nome, colore, lato = 64, stile = STILE) {
 const t = document.createElement('canvas'); t.width = t.height = lato; const x = t.getContext('2d', {willReadFrequently: true}), D = DISEGNI[nome], g = {f: new Path2D(), l: new Path2D(D.l || ''), d: new Path2D(D.d || '')};
 g.f.addPath(new Path2D(D.f || ''), new DOMMatrix().scale(24 / (D.q || 24)));
 x.scale(lato / 28, lato / 28); x.translate(2, 2); x.lineCap = x.lineJoin = 'round'; STILI[stile](x, g, colore); return t;
}
// ic() dà il nome dell'immagine e la prenota: la mappa le registra tutte prima di disegnare
const ICONE = new Map(), ic = (nome, colore) => { const k = nome + colore; ICONE.set(k, [nome, colore]); return k; };
const registraIcone = m => ICONE.forEach(([n, c], k) => { if (!m.hasImage(k)) m.addImage(k, disegna(n, c, 128).getContext('2d').getImageData(0, 0, 128, 128), {pixelRatio: 4}); });
const figura = (nome, colore) => `<img class="fig" alt="" src="${disegna(nome, colore, 40).toDataURL()}">`;

/* Paesi: dal nome scritto dalla fonte, dal codice, oppure dalla posizione */
const ISO = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
const inIt = new Intl.DisplayNames('it', {type: 'region'}), inEn = new Intl.DisplayNames('en', {type: 'region'}), piana = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^the /i, '').toLowerCase().trim();
const PER_NOME = {}; for (const c of ISO) { PER_NOME[piana(inEn.of(c))] = [c]; PER_NOME[piana(inIt.of(c))] = [c]; }
Object.assign(PER_NOME, {'burma (myanmar)': ['MM'], myanmar: ['MM'], 'dr congo': ['CD'], 'democratic republic of congo': ['CD'], 'democratic republic of the congo': ['CD'], congo: ['CG'], turkey: ['TR'], turkiye: ['TR'], 'cape verde': ['CV'], 'viet nam': ['VN'], 'russian federation': ['RU'], 'syrian arab republic': ['SY'], 'czech republic': ['CZ'], czechia: ['CZ'], 'republic of korea': ['KR'], "cote d'ivoire": ['CI'], 'ivory coast': ['CI'], swaziland: ['SZ'], 'east timor': ['TL'], 'timor leste': ['TL'], 'hong kong': ['HK'], palestine: ['PS'], 'saint kitts and nevis': ['KN'], 'saint lucia': ['LC'], 'saint vincent and the grenadines': ['VC'], 'japan - administered by russia': ['JP', 'RU']});
// un nome solo, oppure più paesi separati da trattino o virgola: o si riconoscono tutti o nessuno
function daNome(n) { n = piana(n); if (PER_NOME[n]) return PER_NOME[n]; const p = n.split(/\s*[,;-]\s*/).map(x => PER_NOME[x]); return n && p.every(Boolean) ? [...new Set(p.flat())] : []; }
// sigle dei mareografi IOC, decise dalla posizione delle stazioni: PRC è Porto Rico, DOM è Dominica
const IOC = Object.fromEntries('ABR AG,AGL AI,ANT AQ,ARG AR,AUS AU,BAH BS,BAR BB,BEL BE,BER BM,BLZ BZ,BRA BR,BSH BD,BVI VG,CAI KY,CAN CA,CBV CV,CHL CL,CHN CN,CKI CK,COL CO,CRC CR,CUW CW,CYP CY,DEU DE,DMK DK,DOM DM,ECU EC,EGY EG,EIR IE,ESP ES,FIJ FJ,FIL PH,FRA FR,GHA GH,GRB GB,GRD GD,GRL GL,GUA GT,GUM GU,HAI HT,HAW US,HEL GR,HKG HK,HRV HR,IDN ID,IND IN,ISL IS,ITA IT,JAM JM,JAP JP,JOR JO,KEN KE,KIR KI,KRS KR,KUW KW,LBN LB,MAD MG,MAI MP,MDV MV,MEX MX,MIC FM,MLS MY,MNC MC,MSI MH,MSR MS,MTQ MQ,MTS MU,NAU NR,NED NL,NFI NF,NIC NI,NIP JP,NIU NU,NOR NO,NWZ NZ,OMA OM,PAI PW,PAN PA,PCI PN,PER PE,PNG PG,POF PF,POR PT,PRC PR,RDO DO,ROM RO,RUS RU,SAF ZA,SAM AS,SEN SN,SEY SC,SLU LC,SOI SB,SRL LK,STH SH,SVD SV,SVE SE,SVG VC,TCI TC,THA TH,TON TO,TRT TT,TUR TR,TVI TV,TWN TW,USA US,VAN VU,VNM VN,WSA WS'.split(',').map(x => x.split(' ')));
let sagome = [];
const preparaPaesi = c => { sagome = c.features.filter(f => f.properties.a2).flatMap(f => f.geometry.coordinates.map(p => { let a = 180, b = 90, d = -180, e = -90; for (const [x, y] of p[0]) { a = Math.min(a, x); d = Math.max(d, x); b = Math.min(b, y); e = Math.max(e, y); } return {c: f.properties.a2, p, q: [a, b, d, e]}; })); };
const dentro = (x, y, a) => { let si = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) si = !si; return si; };
function daPosizione([x, y]) { x = ((x + 180) % 360 + 360) % 360 - 180; const s = sagome.find(({p, q}) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3] && dentro(x, y, p[0]) && !p.slice(1).some(b => dentro(x, y, b))); return s ? [s.c] : []; }
const bandiera = c => `<img class="bandiera" alt="" src="https://flagcdn.com/${c.toLowerCase()}.svg">`;
const conBandiera = c => c.filter(x => ISO.includes(x)).map(x => `<span class="stato">${bandiera(x)}${inIt.of(x)}</span>`).join(' ');
document.addEventListener('error', e => e.target.classList?.contains('bandiera') && e.target.remove(), true); // bandiera assente: resta il nome
