'use strict';
/* Effetti 3D: pioggia e neve, uragani, vulcani, onde. Dove e quanto forte viene dai dati, il movimento è una rappresentazione.
   MapLibre dà solo la prospettiva (CustomLayerInterface); si disegna su una tela trasparente sopra la mappa, così animare non
   costringe a ridisegnare la mappa intera e "mappa ferma" continua a scattare (serve alle navi 3D) */
const Effetti = (() => {
 const RIDOTTO = matchMedia('(prefers-reduced-motion:reduce)'), GIRO = 40075016.7, LIM = {semi: TELEFONO ? 26 : 64, celle: TELEFONO ? 700 : 2200, fumo: TELEFONO ? 34 : 80, lapilli: TELEFONO ? 18 : 46, griglia: TELEFONO ? 150 : 300, nubi: TELEFONO ? 1 : 2, fps: TELEFONO ? 24 : 30};
 let gl, tela, acceso = false, vista, giro = 0, ultimo = 0, pronto = false;

 const TESTA = `#version 300 es
precision highp float; precision highp int; const float PI=3.14159265359;`;
 // posizione: rel = distanza dall'origine uO in coordinate di Mercatore (0-1), h = metri dal suolo
 const VERT = TESTA + `
uniform mat4 uM,uF; uniform vec4 uClip; uniform vec2 uO,uSu,uPx; uniform float uGlobo,uMz,uLean,uMpp,uH,uS,uW0,uForza; out float vVis;
float mk(vec2 rel){return cosh(PI*(1.-2.*(uO.y+rel.y)))/${GIRO};}
vec4 proietta(vec2 rel,float h){ vVis=1.; if(uGlobo<.5)return uF*vec4(rel,h*uMz,1.);
 vec2 m=uO+rel; float a=m.x*2.*PI+PI,b=2.*atan(exp(PI-m.y*2.*PI))-PI*.5,c=cos(b); vec3 s=vec3(sin(a)*c,sin(b),cos(a)*c)*(1.+h/6371008.8);
 vVis=step(0.,dot(s,uClip.xyz)+uClip.w); return uM*vec4(s,1.); }
// vista dall'alto una colonna verticale sarebbe un punto: si piega verso l'alto dello schermo, con la base ferma al suo posto
vec4 alzata(vec2 rel,float h){return proietta(rel+uSu*h*uLean*mk(rel),h);}
float caso(float n){return fract(sin(n*91.3458)*47453.5453);}`;
 const FRAG = TESTA + `
uniform float uS; in float vVis; out vec4 o;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float rumore(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<${TELEFONO ? 3 : 5};i++){s+=a*rumore(p);p=p*2.03+7.1;a*=.5;}return s/${TELEFONO ? '.875' : '.97'};}`;

 const PROGRAMMI = {
  // una goccia o un fiocco per istanza. aD: fase, soglia, mm in un'ora, neve; aQ: quota del suolo
  gocce: [VERT + `in vec2 aP; in vec4 aD; in float aQ; uniform float uDens; out vec2 vC; out vec3 vK;
void main(){ float r=aD.z,forte=clamp(log2(1.+r)/4.,0.,1.),neve=aD.w; vC=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.; vVis=0.;
 if(aD.y>(.28+.72*forte)*uDens||uForza<=0.){gl_Position=vec4(2,2,2,1);return;}
 float v=neve>.5?.16+.10*forte:.9+1.1*forte+.3*aD.y,f=fract(uS*v+aD.x),h=uH*(1.-f); vec2 p=aP;
 if(neve>.5)p+=vec2(sin(uS*1.3+aD.x*40.),cos(uS*1.1+aD.x*70.))*uMpp*5.*mk(aP);
 vec4 a=alzata(p,aQ+h),b=alzata(p,aQ+h+uH*(neve>.5?0.:.11+.15*forte)); float vis=vVis,persp=clamp(uW0/a.w,.35,1.8);
 if(neve>.5){a.xy+=vC*(1.5+1.5*fract(aD.x*7.)+forte)*persp*uPx*a.w;gl_Position=a;}
 else{vec2 A=a.xy/a.w/uPx,B=b.xy/b.w/uPx,d=B-A; float l=max(length(d),.001); vec2 n=vec2(-d.y,d.x)/l*(.9+.9*forte)*persp; vec4 q=vC.y<0.?a:b; q.xy+=vC.x*n*uPx*q.w; gl_Position=q;}
 vVis=vis; vK=vec3(neve,forte,smoothstep(0.,.12,f)*uForza); }`,
   FRAG + `in vec2 vC; in vec3 vK; void main(){ float a=vK.x>.5?smoothstep(1.,.35,length(vC)):(1.-vC.x*vC.x)*mix(.95,.12,vC.y*.5+.5); a*=vK.z*vVis*(vK.x>.5?.95:.62+.36*vK.y); vec3 c=vK.x>.5?vec3(1):mix(vec3(.70,.86,1.),vec3(.86,.94,1.),vK.y); o=vec4(c*a,a); }`],
  // cerchietto dove la goccia tocca terra
  schizzi: [VERT + `in vec2 aP; in vec4 aD; in float aQ; uniform float uDens; out vec2 vC; out float vA;
void main(){ float r=aD.z,forte=clamp(log2(1.+r)/4.,0.,1.); vC=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.; vVis=0.; float v=.9+1.1*forte+.3*aD.y,f=fract(uS*v+aD.x)/.35;
 if(aD.w>.5||aD.y>(.28+.72*forte)*uDens||f>1.||uForza<=0.){gl_Position=vec4(2,2,2,1);return;}
 gl_Position=proietta(aP+vC*(1.5+5.*f)*uMpp*mk(aP),aQ); vA=(1.-f)*uForza; }`,
   FRAG + `in vec2 vC; in float vA; void main(){ float r=length(vC),a=smoothstep(.55,.8,r)*smoothstep(1.,.85,r)*vA*vVis*.75; o=vec4(vec3(.8,.92,1.)*a,a); }`],
  // batuffolo: nube sopra la pioggia (uTipo 0), fumo (1), lapillo (2). aD: seme, forza, neve o ceneri, grandezza
  sbuffi: [VERT + `in vec2 aP; in vec4 aD; in float aQ; uniform int uTipo; uniform vec3 uB; out vec2 vC; out vec4 vK; out float vSeme;
void main(){ vC=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.; float s=aD.x*97.; vSeme=aD.x*31.; vec4 c; float px; vVis=0.; vK=vec4(0);
 if(uForza<=0.){gl_Position=vec4(2,2,2,1);return;}
 if(uTipo==0){ float forte=clamp(log2(1.+aD.y)/4.,0.,1.); c=alzata(aP+vec2(sin(uS*.05+s),cos(uS*.04+s))*9.*uMpp*mk(aP),aQ+uH*(1.02+.22*caso(s))); px=aD.w*(.62+.4*caso(s+3.)); vK=vec4(aD.z,forte,.40+.28*forte,0); if(caso(s+9.)>.5+forte)vK.z=0.; }
 else if(uTipo==1){ float f=fract(uS/11.+aD.x),a=caso(s+1.)*6.283,su=pow(f,.72),largo=(.045+.34*f*f+.20*smoothstep(.7,1.,f))*uH*sqrt(caso(s+2.));
  c=alzata(uB.xy+vec2(cos(a+uS*.12),sin(a+uS*.12))*largo*mk(uB.xy),uB.z+uH*su*(1.-.10*caso(s+5.))); px=uH/uMpp*(.075+.23*f); vK=vec4(f,caso(s+7.),smoothstep(0.,.05,f)*(1.-smoothstep(.62,1.,f))*.78,1); }
 else { float gruppo=floor(aD.x*5.),t=uS/2.6+gruppo/5.,f=fract(t),n=floor(t),a=caso(s+n)*6.283,g=min(1.,f*1.15); float su=.20+.30*caso(s+n*1.7);
  c=alzata(uB.xy+vec2(cos(a),sin(a))*uH*.26*(.25+caso(s+n*2.3))*g*mk(uB.xy),uB.z+uH*su*4.*g*(1.-g)); px=2.2+3.*caso(s+4.); vK=vec4(f,0,step(f,.87)*(1.-.55*f),2); }
 float vis=vVis; c.xy+=vC*px*clamp(uW0/c.w,.35,1.8)*uPx*c.w; gl_Position=c; vVis=vis; vK.z*=uForza; }`,
   FRAG + `in vec2 vC; in vec4 vK; in float vSeme; void main(){ float r=length(vC),a; vec3 c; if(r>1.)discard;
 if(vK.w>1.5){ a=exp(-r*r*3.5)*vK.z*vVis; c=mix(vec3(1.,.93,.6),vec3(1.,.25,.05),clamp(vK.x*1.3+r*.4,0.,1.)); o=vec4(c*a,a*.25); return; }
 float n=fbm(vec3(vC*1.7,vSeme+uS*.10)),d=smoothstep(0.,.55,(1.-r)*1.25+(n-.5)*1.1-.25),luce=clamp(.55+.42*vC.y+.18*-vC.x+(n-.5)*1.0,0.,1.); a=d*vK.z*vVis;
 if(vK.w<.5)c=mix(mix(vec3(.45,.51,.62),vec3(.23,.27,.37),vK.y),mix(vec3(.95,.97,1.),vec3(.70,.75,.85),vK.y),luce)+vK.x*vec3(.10,.10,.09);
 else{ c=mix(vec3(.13,.11,.11),vec3(.60,.56,.54),luce*(.45+.55*vK.x)+.10*vK.y); c=mix(c,vec3(1.,.38,.08),(1.-smoothstep(0.,.17,vK.x))*.8*(1.-r*.6)); }
 o=vec4(c*a,a); }`],
  // coltre di nubi da lontano, su tutto il globo, dove il campo segna pioggia o neve
  coltre: [VERT + `in vec2 aP; out vec2 vM; out vec3 vN; void main(){ vec2 rel=aP-uO; vM=aP; float b=2.*atan(exp(PI-aP.y*2.*PI))-PI*.5,a=aP.x*2.*PI; vN=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b)); gl_Position=alzata(rel,uH*.35); }`,
   FRAG + `in vec2 vM; in vec3 vN; uniform sampler2D uPiog; uniform float uForza,uFreq; void main(){ vec3 N=normalize(vN); vec2 uv=vec2(vM.x,asin(N.y)/PI+.5); vec2 p=vec2(0); float w=0.;
 for(int i=0;i<5;i++){vec2 k=i==0?vec2(0):vec2(i<3?float(i*2-3):0.,i<3?0.:float(i*2-7))*vec2(.0016,.0032);float q=i==0?2.:1.;p+=texture(uPiog,uv+k).rg*q;w+=q;}p/=w;
 if(p.r<.012)discard; vec3 t=vec3(uS*.012,0,uS*.008); float n=fbm(N*uFreq+t),n2=fbm(N*uFreq+t+vec3(-.10,.14,.02)),d=smoothstep(.05,.5,sqrt(p.r)*1.15+(n-.5)*.95-.12);
 float luce=clamp(.62+(n-n2)*2.6,0.,1.); vec3 c=mix(mix(vec3(.40,.46,.60),vec3(.92,.95,1.),luce),mix(vec3(.20,.21,.36),vec3(.68,.70,.86),luce),smoothstep(.25,.7,p.r)); c=mix(c,vec3(.80,.86,.95)+.2*luce,smoothstep(.2,.6,p.g/max(p.r,.01))*.7);
 float a=d*uForza*vVis*.88; o=vec4(c*a,a); }`],
  // mare vicino: maglia che si alza e si abbassa. Ogni nodo del dato ha la sua onda (altezza, direzione, periodo), qui si mescolano le quattro attorno
  onde: [VERT + `in vec2 aP; uniform sampler2D uOnde; uniform vec2 uCentro; uniform float uEst,uPxM; out vec3 vG; out vec2 vR; out vec3 vQ;
vec3 onda(vec2 q,float H,float T,vec2 dir,float fase){ T=max(T,3.); float L=max(38.+6.*T,1.56*T*T/uMpp),A=H*.5*max(3.2,1./uMpp); vec3 s=vec3(0);
 for(int i=0;i<3;i++){ float g=i==0?0.:i==1?.42:-.55,l=i==0?1.:i==1?.61:.43,p=i==0?.72:i==1?.24:.16; vec2 d=mat2(cos(g),sin(g),-sin(g),cos(g))*dir; float k=6.28319/(L*l),f=dot(d,q)*k-6.28319/(T*sqrt(l))*uS+fase*float(i*3+1),e=exp(1.15*(sin(f)-1.)); s+=A*p*vec3(2.*e-.72,2.*e*1.15*cos(f)*k*d); } return s; }
void main(){ vec2 rel=uCentro+aP*uEst; vR=rel; vec2 m=uO+rel,q0=rel/uPxM,q=q0+vec2(sin(q0.y*.0131+q0.x*.0047)*17.+sin(q0.y*.037+2.)*5.,sin(q0.x*.0113-q0.y*.0061)*17.+sin(q0.x*.041)*5.); float gonfio=.80+.24*sin(q0.x*.0173+q0.y*.0091)*sin(q0.y*.0149-q0.x*.0067+uS*.08); float lat=(2.*atan(exp(PI-m.y*2.*PI))-PI*.5)*180./PI; vec2 c=vec2(fract(m.x)*1440.,(lat+90.)*4.),i=floor(c),f=c-i; vec3 s=vec3(0); float w=0.,H=0.;
 for(int k=0;k<4;k++){ vec2 n=i+vec2(k%2,k/2); vec4 t=texelFetch(uOnde,ivec2(int(n.x)%1440,clamp(int(n.y),0,720)),0); float p=(k%2==0?1.-f.x:f.x)*(k/2==0?1.-f.y:f.y)*step(.5,t.a); if(p<=0.)continue; float h=t.r*255./12.,d=t.g*510.*PI/180.; s+=p*onda(q,h,t.b*255./8.,vec2(-sin(d),cos(d)),caso(n.x+n.y*7.)*6.283); H+=p*h; w+=p; }
 if(w<.02){gl_Position=vec4(2,2,2,1);vVis=0.;return;} s*=gonfio/w;H/=w; vG=s; vQ=vec3(q0,H); gl_Position=proietta(rel,s.x*uMpp); }`,
   FRAG + `in vec3 vG; in vec2 vR; in vec3 vQ; uniform sampler2D uAcqua; uniform vec4 uRiq; uniform float uForza; void main(){ vec2 uv=(vR-uRiq.xy)/uRiq.zw; if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1))))discard; float mare=texture(uAcqua,uv).r; if(mare<.02)discard;
 float H=vQ.z,cr=vG.x/max(1.,H*1.6); vec2 q=vQ.xy; float n=fbm(vec3(q*.055,uS*.35)),n2=fbm(vec3(q*.055+vec2(.35,.2),uS*.35)); vec3 N=normalize(vec3(-vG.yz*1.25+vec2(n2-n)*.8,1.)); vec3 S=normalize(vec3(-.55,-.60,.58)); float dif=max(dot(N,S),0.),spec=pow(max(dot(reflect(-S,N),normalize(vec3(0.,.35,1.))),0.),18.);
 vec3 c=mix(vec3(.010,.060,.115),vec3(.045,.27,.36),clamp(dif*.95+cr*.28,0.,1.)); c+=vec3(.05,.22,.22)*smoothstep(.35,1.1,cr)*.8; float sch=smoothstep(.45,1.0,cr+(n-.5)*1.5)*smoothstep(1.2,4.5,H)+smoothstep(.62,.80,n)*smoothstep(4.,9.,H)*.35; c=mix(c,vec3(.90,.95,.97)*(.72+.35*dif),clamp(sch,0.,1.)*.92); c+=spec*vec3(.75,.85,.9)*.30;
 float a=uForza*vVis*smoothstep(.1,.9,mare)*mix(.72,.93,clamp(H/4.,0.,1.)); o=vec4(c*a,a); }`],
  // sagoma delle navi 3D: solo profondità, così le onde passano davanti e dietro agli scafi
  scafi: [VERT + `in vec4 aD; void main(){ gl_Position=proietta(aD.xy,aD.z); }`, FRAG + `void main(){ o=vec4(0); }`],
  // uragano visto dall'alto: dischi di nubi a spirale con l'occhio. aP: raggio da 0 a 1, angolo. Gira in senso antiorario nell'emisfero nord, orario nel sud
  uragano: [VERT + `in vec2 aP; uniform vec3 uB; uniform float uR; out vec2 vP; void main(){ float r=aP.x; vP=vec2(cos(aP.y),sin(aP.y))*r; float h=uR*.20*smoothstep(.02,.15,r)*(1.-.8*smoothstep(.12,1.,r)); gl_Position=alzata(uB.xy+vec2(vP.x,-vP.y)*uR*mk(uB.xy),uB.z+h); }`,
   FRAG + `in vec2 vP; uniform float uForza,uVerso,uOcchio; float nubi(vec2 p,out float banda){ float r=length(p),a=atan(p.y,p.x)*uVerso,s=a+3.1*log(r+.07)-uS*.30; vec2 g=vec2(cos(s),sin(s)); banda=.5+.5*cos(2.*s+1.2*sin(r*7.)); float t=a+1.1*log(r+.10)-uS*.30; vec2 q=vec2(cos(t),sin(t))*r; return .34*fbm(vec3(g*2.2,r*4.+uS*.02))+.66*fbm(vec3(q*9.,3.+uS*.05)); }
void main(){ float r=length(vP),b,b2; if(r>1.)discard; float n=nubi(vP,b),n2=nubi(vP*.985+vec2(-.012,.016),b2); float d=1.25*(1.-smoothstep(.22,1.,r))+(b-.5)*.85*smoothstep(.12,.45,r)+(n-.5)*2.1-.12;
 float a=smoothstep(.12,.62,d)*(1.-smoothstep(.86,1.,r)); a*=mix(1.,smoothstep(.042,.080,r+(n-.5)*.03),uOcchio); float luce=clamp(.70+(n-n2)*5.+(b-b2)*.7,0.,1.); luce*=mix(.62,1.,smoothstep(.03,.11,r));
 vec3 c=mix(vec3(.36,.43,.56),vec3(.98,.99,1.),luce); a*=uForza*vVis*.94; o=vec4(c*a,a); }`]};

 const prog = {}; // compilati una volta sola, con le posizioni di uniform e attributi
 function compila(n) {
  const p = gl.createProgram(); PROGRAMMI[n].forEach((s, i) => { const h = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(n + (i ? ' frag ' : ' vert ') + gl.getShaderInfoLog(h)); gl.attachShader(p, h); });
  ['aP', 'aD', 'aQ'].forEach((k, i) => gl.bindAttribLocation(p, i, k)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(n + ' ' + gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const x = gl.getActiveUniform(p, i); u[x.name] = gl.getUniformLocation(p, x.name); } return {p, u};
 }
 const usa = n => { const {p, u} = prog[n] ??= compila(n); gl.useProgram(p); const v = vista; gl.uniformMatrix4fv(u.uF, false, v.piano); if (u.uM) gl.uniformMatrix4fv(u.uM, false, v.sfera); if (u.uClip) gl.uniform4fv(u.uClip, v.clip);
  for (const k of ['uGlobo', 'uMz', 'uLean', 'uMpp', 'uS', 'uW0', 'uH', 'uForza']) if (u[k]) gl.uniform1f(u[k], v[k]); for (const k of ['uO', 'uSu', 'uPx']) if (u[k]) gl.uniform2fv(u[k], v[k]); return {p, u}; };
 // gruppi di istanze: numeri in fila, "forma" dice quanti per attributo
 function gruppo(n, dati, forma, uso) { const g = {vao: gl.createVertexArray(), b: gl.createBuffer(), n: 0}; g.forma = forma; g.passo = Object.values(forma).reduce((a, b) => a + b); g.prog = n; return riempi(g, dati, uso); }
 function riempi(g, dati) { gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.b); gl.bufferData(gl.ARRAY_BUFFER, dati, gl.DYNAMIC_DRAW); g.n = dati.length / g.passo; let o = 0;
  for (const [k, q] of Object.entries(g.forma)) { const l = {aP: 0, aD: 1, aQ: 2}[k]; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, q, gl.FLOAT, false, g.passo * 4, o * 4); gl.vertexAttribDivisor(l, 1); o += q; } gl.bindVertexArray(null); return g; }
 const istanze = g => { if (!g?.n) return; gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.n); };

 /* Prospettiva: quella che MapLibre ha appena usato. Le matrici si spostano sull'origine degli effetti, se no da vicino tutto trema */
 const my = lat => (1 - merc(lat) / Math.PI) / 2, per = (m, x, y, z = 0) => [0, 1, 2, 3].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
 const sul = (x, y) => { const a = x * 2 * Math.PI + Math.PI, b = 2 * Math.atan(Math.exp(Math.PI - y * 2 * Math.PI)) - Math.PI / 2; return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]; };
 let origine = [.5, .5], posa = '', mossa = false, ferma;
 function guarda(a) {
  const d = a.defaultProjectionData, c = map.getCenter(), z = map.getZoom(), coseno = Math.cos(c.lat * Math.PI / 180), cx = c.lng / 360 + .5, cy = my(c.lat), globo = d.projectionTransition > 0, F = globo ? d.fallbackMatrix : d.mainMatrix, b = map.getBearing() * Math.PI / 180, incl = map.getPitch();
  const {width: w, height: h} = map.getCanvas().getBoundingClientRect(); vista = {F, sfera: globo ? d.mainMatrix : F, clip: d.clippingPlane, uGlobo: +globo, uMz: 1 / (GIRO * coseno), uMpp: GIRO * coseno / (512 * 2 ** z), uSu: [Math.sin(b), -Math.cos(b)], uLean: Math.max(0, 1 - incl / 55) * .9, uPx: [2 / w, 2 / h], uForza: 1, uH: 0, uS: 0, z, cx, cy, incl, w, h};
  vista.uW0 = (globo ? per(d.mainMatrix, ...sul(cx, cy)) : per(F, cx, cy))[3]; sposta();
  const ora = [...F, w, h].join(); if (ora === posa) return; posa = ora; mossa = true; clearTimeout(ferma); ferma = setTimeout(acqua, 400);
 }
 function sposta() { const m = Float64Array.from(vista.F); per(vista.F, ...origine).forEach((x, i) => { m[12 + i] = x; }); vista.piano = new Float32Array(m); vista.uO = origine; }

 /* Dove cadono gocce e fiocchi: punti a caso ma sempre gli stessi per ogni riquadro, così spostando la mappa non saltano */
 const mescolaBit = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
 const catena = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
 // l'origine segue la vista a scatti: lontano da lei i numeri a 32 bit perdono precisione
 function ancora() { if (Math.hypot(vista.cx - origine[0], vista.cy - origine[1]) * 512 * 2 ** vista.z > 3000) { origine = [vista.cx, vista.cy]; sposta(); chiave = ''; } }
 const suolo = (lon, lat) => map.getTerrain() ? map.queryTerrainElevation([lon, lat]) || 0 : 0;
 const g = {}; let chiave = '', livello = -1, nata = 0;
 function semina() {
  const z = vista.z, liv = Math.floor(z), si = acceso && stato.meteo.on && piogge && z >= 3.4; if (!si) { if (g.gocce) g.gocce.n = g.nubi.n = 0; chiave = ''; livello = -1; return; }
  const n = 8 * 2 ** liv, b = map.getBounds(), x0 = Math.floor((b.getWest() / 360 + .5) * n) - 1, x1 = Math.min(x0 + n - 1, Math.ceil((b.getEast() / 360 + .5) * n) + 1), y0 = Math.max(0, Math.floor(my(Math.min(84, b.getNorth())) * n) - 1), y1 = Math.min(n - 1, Math.ceil(my(Math.max(-84, b.getSouth())) * n) + 2);
  const k = [liv, x0, x1, y0, y1, piogge.url, !!map.getTerrain()].join(); if (k === chiave) return; if (liv !== livello) nata = performance.now(); chiave = k; livello = liv;
  const celle = [], raggio = LIM.celle / Math.PI, ccx = vista.cx * n, ccy = vista.cy * n; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = (x + .5 - ccx) ** 2 + (y + .5 - ccy) ** 2; if (q <= raggio * 1.6) celle.push([x, y, q]); }
  const gocce = [], nubi = [], px = 512 / 8;
  for (const [x, y] of celle) { const r = catena(mescolaBit((x % n + n) % n, y, liv)); let q; for (let i = 0; i < LIM.semi; i++) { const a = (x + r()) / n, c = (y + r()) / n, fase = r(), soglia = r(), lon = a * 360 - 180, lat = latDa(Math.PI * (1 - 2 * c)), [mm, neve] = precipita(lon, lat);
    if (mm < PIOGGIA_MIN) continue; q ??= suolo(lon, lat); gocce.push(a - origine[0], c - origine[1], fase, soglia, mm, +neve, q); if (i < LIM.nubi) nubi.push(a - origine[0], c - origine[1], fase, mm, +neve, px * (TELEFONO ? 1.25 : .95), q); } }
  const f = {aP: 2, aD: 4, aQ: 1}; for (const [k, d] of [['gocce', gocce], ['nubi', nubi]]) if (g[k]) riempi(g[k], new Float32Array(d)); else g[k] = gruppo(k, new Float32Array(d), f);
 }
 const sfuma = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
 function disegnaPioggia() {
  const v = vista, z = v.z; if (!stato.meteo.on || !piogge) return;
  const nascita = RIDOTTO.matches ? 1 : sfuma(0, 500, performance.now() - nata), dens = 4 ** (z % 1) / 4, px = 34 + 62 * sfuma(3.5, 8, z); v.uH = px * v.uMpp;
  if (g.gocce?.n && z >= 3.4) {
   // prima le nubi, più leggere a mappa inclinata dove si sovrappongono: pioggia e neve devono restare visibili
   v.uForza = sfuma(5, 7, z) * nascita * (.7 - .25 * sfuma(25, 60, v.incl)); if (v.uForza > 0) { const {u} = usa('sbuffi'); gl.uniform1i(u.uTipo, 0); istanze(g.nubi); }
   v.uForza = sfuma(3.4, 4.4, z) * nascita; for (const n of ['schizzi', 'gocce']) { if (n === 'schizzi' && z < 6) continue; const {u} = usa(n); gl.uniform1f(u.uDens, dens); istanze(g.gocce); }
  }
  v.uForza = 1 - sfuma(5, 7, z); if (v.uForza > 0) { const {u} = usa('coltre'); if (!g.coltre) preparaColtre(); if (g.texDi !== piogge.url) texPiogge(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.tex); gl.uniform1i(u.uPiog, 0); gl.uniform1f(u.uFreq, 26 + 40 * sfuma(2, 6, z)); gl.bindVertexArray(g.coltre.vao); gl.drawElements(gl.TRIANGLES, g.coltre.n, gl.UNSIGNED_INT, 0); }
 }
 function maglia(vertici, indici, q) { const m = {vao: gl.createVertexArray(), n: indici.length}; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, vertici, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, q, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indici, gl.STATIC_DRAW); gl.bindVertexArray(null); return m; }
 function quadri(nx, ny) { const i = new Uint32Array(nx * ny * 6); let o = 0; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; i.set([a, b, a + 1, a + 1, b, b + 1], o); o += 6; } return i; }
 function preparaColtre() { const nx = TELEFONO ? 120 : 240, ny = nx / 2, v = new Float32Array((nx + 1) * (ny + 1) * 2); let o = 0; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { v[o++] = x / nx; v[o++] = my(85 - 170 * y / ny); } g.coltre = maglia(v, quadri(nx, ny), 2); }
 function texPiogge() { // media di 2x2 celle: quanto piove e quanto di quello è neve
  const W = piogge.w / 2, H = piogge.h / 2, d = new Uint8Array(W * H * 2), {mm, neve, w} = piogge; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0, n = 0; for (const k of [0, 1, w, w + 1]) { const i = y * 2 * w + x * 2 + k, v = mm[i] / 100; if (v < PIOGGIA_MIN) continue; const l = Math.log2(1 + v); m += l; if (neve[i] * 2 > mm[i]) n += l; } d[(y * W + x) * 2] = Math.min(255, m * 12.75); d[(y * W + x) * 2 + 1] = Math.min(255, n * 12.75); }
  g.tex ??= gl.createTexture(); g.texDi = piogge.url; gl.bindTexture(gl.TEXTURE_2D, g.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, W, H, 0, gl.RG, gl.UNSIGNED_BYTE, d); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }

 /* Uragani e vulcani: i luoghi arrivano dai livelli della mappa, con la voce che li accende */
 const luoghi = {}, accesi = k => Object.entries(luoghi).filter(([v]) => stato[v]?.on).flatMap(([, l]) => l[k] || []);
 const base = (u, l) => { const x = l.lon / 360 + .5; let dx = x - vista.cx; dx -= Math.round(dx); const q = vista.z > 6 ? suolo(l.lon, l.lat) : 0; gl.uniform3f(u.uB, vista.cx + dx - origine[0], my(l.lat) - origine[1], q); return Math.hypot(dx, my(l.lat) - vista.cy) * 512 * 2 ** vista.z; };
 const vicino = l => { let dx = l.lon / 360 + .5 - vista.cx; dx -= Math.round(dx); return vista.z < 4 || Math.hypot(dx, my(l.lat) - vista.cy) * 512 * 2 ** vista.z < 3.5 * Math.max(vista.w, vista.h); };
 const NUBI = 2.2, raggioUragano = l => Math.max((l.raggio || 100) * NUBI * 1000, 46 * vista.uMpp); // le nubi vanno oltre i venti forti; da lontano almeno 46 pixel, se no non si vedrebbe
 function disegnaUragani() {
  const l = accesi('uragani').filter(vicino); if (!l.length) return; if (!g.disco) { const na = 128, nr = TELEFONO ? 24 : 48, v = new Float32Array((na + 1) * (nr + 1) * 2); let o = 0; for (let y = 0; y <= nr; y++) for (let x = 0; x <= na; x++) { v[o++] = (y / nr) ** 1.5; v[o++] = x / na * 2 * Math.PI; } g.disco = maglia(v, quadri(na, nr), 2); }
  vista.uForza = 1 - .75 * sfuma(8, 11, vista.z); const {u} = usa('uragano'); gl.bindVertexArray(g.disco.vao); for (const x of l) { base(u, x); gl.uniform1f(u.uR, raggioUragano(x)); gl.uniform1f(u.uVerso, x.lat < 0 ? -1 : 1); gl.uniform1f(u.uOcchio, x.vento >= 119 ? 1 : 0); gl.drawElements(gl.TRIANGLES, g.disco.n, gl.UNSIGNED_INT, 0); }
 }
 function disegnaVulcani() {
  const l = accesi('vulcani').filter(vicino); if (!l.length || vista.z < 2) return;
  if (!g.fumo) for (const [k, n] of [['fumo', LIM.fumo], ['lapilli', LIM.lapilli]]) { const c = catena(n); g[k] = gruppo(k, new Float32Array(Array.from({length: n}, () => [0, 0, c(), 0, 0, 0, 0]).flat()), {aP: 2, aD: 4, aQ: 1}); }
  vista.uForza = sfuma(2, 3, vista.z); vista.uH = (38 + 165 * sfuma(3, 9, vista.z)) * vista.uMpp; const {u} = usa('sbuffi');
  for (const x of l) { base(u, x); gl.uniform1i(u.uTipo, 1); istanze(g.fumo); gl.uniform1i(u.uTipo, 2); istanze(g.lapilli); }
 }

 /* Mare da vicino. L'acqua viene dai poligoni della mappa: il dato delle onde ha celle di 28 km e da solo salirebbe sulla terra */
 let riquadro = null, scafi = [];
 function texOnde() { const n = onde.w * onde.h, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const h = onde.alt[i]; if (!(h >= 0) || !(onde.per[i] > 0)) continue; d[i * 4] = Math.min(255, h * 12); d[i * 4 + 1] = Math.round(onde.dir[i] / 2) % 180; d[i * 4 + 2] = Math.min(255, onde.per[i] * 8); d[i * 4 + 3] = 255; }
  // il dato si ferma qualche cella prima della costa: le celle vuote vicine prendono l'onda accanto, a tagliare sulla riva pensa la sagoma dell'acqua
  const u = new Uint32Array(d.buffer); for (let giri = 0; giri < 4; giri++) { const p = u.slice(); for (let i = 0; i < n; i++) if (!p[i]) { const x = i % onde.w, v = [i - 1, i + 1, i - onde.w, i + onde.w].find((j, k) => p[j] && (k > 1 || (k ? x < onde.w - 1 : x > 0))); if (v !== undefined) u[i] = p[v]; } }
  g.texO ??= gl.createTexture(); g.texODi = onde.url; gl.bindTexture(gl.TEXTURE_2D, g.texO); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, onde.w, onde.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); }
 const ONDE_DA = 8.6, estensione = () => .62 * Math.max(vista.w, vista.h) * (1 + .9 * Math.sin(vista.incl * Math.PI / 180)) / (512 * 2 ** vista.z), centroOnde = () => { const k = .75 * estensione() * Math.sin(vista.incl * Math.PI / 180); return [vista.cx + vista.uSu[0] * k, vista.cy + vista.uSu[1] * k]; };
 // sagoma del mare nella vista, ridisegnata quando la mappa si ferma
 function acqua() {
  if (!pronto || !vista || !acceso || !stato.mare?.on || !onde || vista.z < ONDE_DA - .3 || !map.getLayer('water')) return; const L = TELEFONO ? 512 : 1024, e = estensione() * 1.25, [cx, cy] = centroOnde(); g.tela ??= Object.assign(document.createElement('canvas'), {width: L, height: L}); const t = g.tela, x = t.getContext('2d', {willReadFrequently: true});
  const p = (lon, lat) => { let a = lon / 360 + .5 - cx; a -= Math.round(a); return [(a + e) / (2 * e) * L, (my(lat) - cy + e) / (2 * e) * L]; }; x.fillStyle = '#000'; x.fillRect(0, 0, L, L); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 1; let n = 0;
  for (const f of map.queryRenderedFeatures({layers: ['water']})) { if (f.properties.class !== 'ocean') continue; for (const poli of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) { x.beginPath(); for (const a of poli) { a.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...p(...q))); x.closePath(); } x.fill('evenodd'); n++; } }
  g.texA ??= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, g.texA); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  riquadro = n ? {x: cx - e, y: cy - e, l: 2 * e} : null; sveglia();
 }
 function disegnaScafi() { // prismi: ogni contorno è convesso, basta un ventaglio per il tetto e due triangoli per lato
  if (!scafi.length || vista.z < 13) return; const v = []; for (const f of scafi) { const c = f.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => { let a = lon / 360 + .5 - vista.cx; a -= Math.round(a); return [vista.cx + a - origine[0], my(lat) - origine[1]]; }), h = f.properties.alto, b = -40, P = ([x, y], z) => v.push(x, y, z, 0);
   for (let i = 0; i < c.length; i++) { const d = c[(i + 1) % c.length]; if (i > 0 && i < c.length - 1) { P(c[0], h); P(c[i], h); P(d, h); } P(c[i], b); P(d, b); P(c[i], h); P(c[i], h); P(d, b); P(d, h); } }
  g.scafi ??= {vao: gl.createVertexArray(), b: gl.createBuffer()}; gl.bindVertexArray(g.scafi.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.scafi.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  usa('scafi'); gl.colorMask(false, false, false, false); gl.drawArrays(gl.TRIANGLES, 0, v.length / 4); gl.colorMask(true, true, true, true);
 }
 const ondeVive = () => !!(stato.mare?.on && onde && riquadro && vista.z >= ONDE_DA);
 function disegnaOnde() {
  if (!ondeVive()) return; if (g.texODi !== onde.url) texOnde(); const v = vista, q = LIM.griglia; if (!g.mare) { const d = new Float32Array((q + 1) ** 2 * 2); let o = 0; for (let y = 0; y <= q; y++) for (let x = 0; x <= q; x++) { d[o++] = x / q * 2 - 1; d[o++] = y / q * 2 - 1; } g.mare = maglia(d, quadri(q, q), 2); }
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); disegnaScafi();
  const est = estensione(), passo = 2 * est / q, [cx, cy] = centroOnde(), a = i => Math.round(([cx, cy][i] - origine[i]) / passo) * passo; v.uForza = sfuma(ONDE_DA, ONDE_DA + 1, v.z); const {u} = usa('onde');
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.texO); gl.uniform1i(u.uOnde, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g.texA); gl.uniform1i(u.uAcqua, 1); gl.activeTexture(gl.TEXTURE0);
  gl.uniform2f(u.uCentro, a(0), a(1)); gl.uniform1f(u.uEst, est); gl.uniform1f(u.uPxM, 1 / (512 * 2 ** v.z)); gl.uniform4f(u.uRiq, riquadro.x - origine[0], riquadro.y - origine[1], riquadro.l, riquadro.l); gl.bindVertexArray(g.mare.vao); gl.drawElements(gl.TRIANGLES, g.mare.n, gl.UNSIGNED_INT, 0);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
 }

 /* Un fotogramma. Con movimento ridotto il tempo è fermo: si ridisegna solo quando si muove la mappa */
 const DISEGNA = [disegnaOnde, disegnaPioggia, disegnaUragani, disegnaVulcani];
 const serve = () => acceso && pronto && vista && !!(stato.meteo.on && piogge || accesi('uragani').length || accesi('vulcani').length || ondeVive());
 function fotogramma() {
  ultimo = performance.now(); const {w, h} = vista, r = TELEFONO ? 1 : Math.min(devicePixelRatio, 1.5), W = Math.round(w * r), H = Math.round(h * r); if (tela.width !== W || tela.height !== H) { tela.width = W; tela.height = H; }
  gl.viewport(0, 0, W, H); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); vuota = !serve(); if (vuota) return;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); vista.uS = RIDOTTO.matches ? 7.3 : ultimo / 1000 % 3600; ancora(); semina(); for (const f of DISEGNA) f(); gl.bindVertexArray(null); api.fotogrammi++;
 }
 let vuota = true;
 const prova = () => { try { fotogramma(); } catch (e) { console.error('effetti', e); spegni(); $('#effetti').disabled = true; } };
 function ciclo() { giro = 0; if (!serve() || document.hidden || RIDOTTO.matches) return; if (performance.now() - ultimo > 1000 / LIM.fps - 4) prova(); giro = requestAnimationFrame(ciclo); }
 const sveglia = () => { if (!pronto || !vista) return; if (serve() || !vuota) prova(); if (!giro) giro = requestAnimationFrame(ciclo); };
 function spegni() { acceso = false; $('#effetti').setAttribute('aria-pressed', false); if (pronto && vista && !gl.isContextLost()) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); vuota = true; } }

 const api = {fotogrammi: 0, nuoviDati() { acqua(); sveglia(); }, luoghi(voce, l) { luoghi[voce] = l; sveglia(); }, get luoghiAccesi() { return {uragani: accesi('uragani').length, vulcani: accesi('vulcani').length}; }, raggioUragano, scafi(l) { scafi = l; sveglia(); }, get mare() { return {vivo: ondeVive(), riquadro, tela: g.tela}; }, get acceso() { return acceso; }, get giro() { return giro; }, get gruppi() { return Object.fromEntries(Object.entries(g).filter(([, x]) => x?.n >= 0).map(([k, x]) => [k, x.n])); }, get gl() { return gl; }, get vista() { return vista; },
  accendi(si) { if (si) { acceso = pronto; acqua(); $('#effetti').setAttribute('aria-pressed', acceso); sveglia(); } else spegni(); try { localStorage.setItem('effetti', si ? 1 : 0); } catch {} },
  // chiamata una volta, a mappa pronta
  prepara() {
   tela = document.createElement('canvas'); tela.id = 'tela-effetti'; gl = tela.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: !TELEFONO, powerPreference: 'low-power'}); if (!gl) { $('#effetti').disabled = true; $('#effetti').title = 'Questo browser non li supporta'; return; }
   map.getCanvas().after(tela); pronto = true;
   tela.addEventListener('webglcontextlost', e => { e.preventDefault(); pronto = false; }); tela.addEventListener('webglcontextrestored', () => { for (const o of [prog, g]) for (const k in o) delete o[k]; chiave = ''; pronto = true; sveglia(); });
   map.addLayer({id: 'effetti', type: 'custom', renderingMode: '3d', render: (_, a) => guarda(a)}); // si segue la mappa solo se si è mossa: da ferma basta il ciclo, più lento
   map.on('render', () => { if (mossa && pronto && vista && (serve() || !vuota)) prova(); mossa = false; });
    map.on('idle', () => { if (map.getTerrain()) chiave = ''; acqua(); }); // le quote del rilievo arrivano dopo: a mappa ferma si riposano gocce e onde
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sveglia(); }); RIDOTTO.addEventListener('change', sveglia); $('#effetti').onclick = () => api.accendi(!acceso);
   let scelta; try { scelta = localStorage.getItem('effetti'); } catch {} api.accendi(scelta !== '0'); }};
 return api;
})();
