/**
 * 지형·물·하늘 셰이더. 0단계 물때 시안(docs/prototype/물때시안.html)에서 그대로 옮겼다.
 * - uLin: 사진을 찍는 동안만 1. three.js의 sRGB 렌더 타깃이 저장할 때 색을 한 번 더 바꾸므로,
 *   직접 짠 셰이더는 그동안 선형 값으로 내보낸다. 빼면 사진이 화면보다 밝아진다.
 * - tmap: 0.82보다 밝은 부분만 부드럽게 누른다(한낮 모래가 하얗게 날아가지 않게).
 */
export const NOISE = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1.,0.)),u.x),mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),u.x),u.y);}`;
export const OUTF = `uniform float uLin;vec3 tmap(vec3 x){return mix(x,.82+.18*(1.-exp(-(x-.82)/.18)),step(.82,x));}
vec3 outc(vec3 c){c=clamp(c,0.,1.);return mix(c,mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),uLin);}`;
export const TERRAIN_VERT = `varying vec3 vW;varying vec3 vN;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*w;}`;
export const TERRAIN_FRAG = `precision highp float;uniform float uWater,uWet,uLight,uFogN,uFogF;uniform vec3 uSun,uSunCol,uAmb,uFogC;varying vec3 vW;varying vec3 vN;${NOISE}${OUTF}
void main(){vec3 N=normalize(vN);float h=vW.y,sl=1.-N.y;
vec3 sand=vec3(.87,.78,.58),seabed=vec3(.50,.47,.38),grass=vec3(.36,.50,.29),forest=vec3(.21,.36,.22),rock=vec3(.47,.44,.40);
float rip=nz(vW.xz*vec2(1.7,.6))*.55+nz(vW.xz*3.1+7.)*.45;
vec3 c=mix(seabed,sand,smoothstep(-7.,-1.5,h));c*=.93+.13*rip;
c=mix(c,grass,smoothstep(3.,6.5,h)*(1.-smoothstep(.35,.6,sl)));
c=mix(c,forest,smoothstep(11.,20.,h)*(1.-smoothstep(.42,.62,sl)));
c=mix(c,rock,smoothstep(.45,.65,sl)*smoothstep(1.,4.,h));
float ab=h-uWater;
float wet=ab<0.?1.:1.-smoothstep(0.,max(uWet-uWater,.06),ab);
c=mix(c,c*vec3(.6,.58,.55),wet*.78);
float df=max(dot(N,uSun),0.);vec3 lit=c*(uAmb+uSunCol*df);
vec3 V=normalize(cameraPosition-vW);vec3 R=reflect(-uSun,N);
lit+=uSunCol*pow(max(dot(R,V),0.),36.)*wet*step(0.,ab)*.55;
lit=tmap(lit);if(ab<0.)lit=mix(lit,lit*vec3(.5,.74,.76),smoothstep(0.,4.,-ab));
float fd=length(cameraPosition-vW);lit=mix(lit,uFogC,smoothstep(uFogN,uFogF,fd));
gl_FragColor=vec4(outc(lit),1.);}`;
export const WATER_VERT = `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
export const WATER_FRAG = `precision highp float;uniform sampler2D uH;uniform float uL,uN,uWater,uTime,uCalm,uLight,uFogN,uFogF;uniform vec3 uSun,uSunCol,uSkyH,uSkyZ,uFogC;varying vec3 vW;${NOISE}${OUTF}
void main(){vec2 f=clamp((vW.xz+uL*.5)/uL,0.,1.);vec2 uv=(f*(uN-1.)+.5)/uN;
float h=texture2D(uH,uv).r;float dp=uWater-h;if(dp<-.08)discard;
float t=uTime*(1.-.75*uCalm);vec2 p=vW.xz*.32;
float a=nz(p+vec2(t*.55,t*.35)),b=nz(p*2.3-vec2(t*.45,-t*.62)),c=nz(p*.23+vec2(-t*.07,t*.04));
vec3 N=normalize(vec3((a-.5)*.3+(b-.5)*.16+(c-.5)*.26,1.,(b-.5)*.3+(a-.5)*.1+(c-.5)*.26));
vec3 V=normalize(cameraPosition-vW);float fr=pow(1.-max(dot(N,V),0.),3.)*.8+.07;
vec3 deep=vec3(.04,.24,.30),mid=vec3(.08,.41,.46),sh=vec3(.44,.74,.67);
vec3 col=mix(sh,mid,smoothstep(0.,2.2,dp));col=mix(col,deep,smoothstep(2.2,9.,dp));
col=mix(col*max(uLight,.25),mix(uSkyH,uSkyZ,.35),fr*.55);
vec3 R=reflect(-V,N);col+=uSunCol*pow(max(dot(R,uSun),0.),320.)*1.1;
float band=1.-smoothstep(0.,.2,dp);
float fn=nz(vW.xz*1.6+vec2(t*.9,0.))*.6+nz(vW.xz*4.-vec2(0.,t*1.25))*.4;
float foam=band*smoothstep(.5,.86,fn+band*.3);
col=mix(col,vec3(.97,.97,.93)*max(uLight,.35),foam*.7);
float al=mix(.36,.93,smoothstep(0.,3.6,dp));al=max(al,foam*.9);
float fd=length(cameraPosition-vW);float fg=smoothstep(uFogN,uFogF,fd);col=mix(col,uFogC,fg);al=mix(al,1.,fg);
gl_FragColor=vec4(outc(tmap(col)),al);}`;
export const SKY_VERT = `varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const SKY_FRAG = `precision highp float;uniform vec3 uSkyH,uSkyZ,uSun,uSunCol,uMoon;uniform float uMoonI;varying vec3 vD;${OUTF}
void main(){vec3 d=normalize(vD);float e=max(d.y,0.);vec3 c=mix(uSkyH,uSkyZ,pow(e,.55));
float s=max(dot(d,uSun),0.);c+=uSunCol*(pow(s,700.)*2.6+pow(s,9.)*.18)*step(-.04,uSun.y);
float m=max(dot(d,uMoon),0.);c+=vec3(.92,.94,1.)*smoothstep(.99935,.9997,m)*uMoonI;
if(d.y<0.)c=uSkyH;gl_FragColor=vec4(outc(c),1.);}`;
