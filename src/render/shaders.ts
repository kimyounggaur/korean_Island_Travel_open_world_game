import { MEOK_COAST_GLSL, MEOK_RELIEF_GLSL } from './meok-coast';
import { WAVE_GLSL, waveUniformGLSL } from './gfx/waves';
/**
 * 월드 좌표를 공유하는 갯벌·수면과 원경 하늘. 외부 텍스처 없이 같은 지형과 물때를 따른다.
 * uLin은 사진용 sRGB 렌더 타깃에서만 1이다. 화면과 같은 색을 얻기 위해 그때만 선형화한다.
 * tmap은 밝은 모래와 포말의 색이 날아가지 않게 0.82 이상만 부드럽게 누른다.
 */
export const NOISE = `
float hs(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float nz(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  vec2 u=f*f*(3.-2.*f);
  return mix(mix(hs(i),hs(i+vec2(1.,0.)),u.x),
             mix(hs(i+vec2(0.,1.)),hs(i+1.),u.x),u.y);
}`;
export const OUTF = `
uniform float uLin;
vec3 tmap(vec3 x){return mix(x,.82+.18*(1.-exp(-(x-.82)/.18)),step(.82,x));}
vec3 outc(vec3 c){
  c=clamp(c,0.,1.);
  return mix(c,mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),uLin);
}`;

/** Screen-space cutout in drawing-buffer pixels; disabled path does no lens work. */
export const LENS_GLSL = `
uniform vec3 uLens;
uniform float uLensOn;
float lensWeight(){
  if(uLensOn<=0.) return 0.;
  return uLensOn*(1.-smoothstep(max(0.,uLens.z-3.),uLens.z,distance(gl_FragCoord.xy,uLens.xy)));
}
`;

export const TERRAIN_VERT = `
varying vec3 vW,vN;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vW=w.xyz;
  vN=normal;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const TERRAIN_FRAG = `
precision highp float;
uniform float uWater,uWet,uLight,uFogN,uFogF,uTime,uCalm;
uniform vec3 uSun,uSunCol,uAmb,uFogC,uSkyZ;
varying vec3 vW,vN;
${NOISE}
${OUTF}
${MEOK_COAST_GLSL}
${MEOK_RELIEF_GLSL}
${LENS_GLSL}
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  float h=vW.y, ab=h-uWater, fd=length(cameraPosition-vW);
  // 바람 방향으로 길게 물결무늬를 내고 화면 한 픽셀보다 좁아지는 잔결부터 지운다.
  vec2 p=mat2(.8,.6,-.6,.8)*vW.xz;
  float px=length(fwidth(p));
  float drift=nz(p*vec2(.021,.042));
  float bank=nz(p*vec2(.095,.17)+3.*drift);
  float grain=nz(p*vec2(.65,1.3)+bank)-.5;
  grain*=1.-smoothstep(.27,1.3,px);
  float dust=(nz(p*9.)-.5)*(1.-smoothstep(.03,.13,px));
  float ripple=sin(p.y*11.+bank*14.+grain*3.)*(1.-smoothstep(.08,.32,px));
  float mottle=drift*.6+bank*.4;
  vec3 sand=mix(vec3(.73,.56,.37),vec3(.98,.87,.66),mottle);
  sand*=.97+.15*grain+.16*dust+.044*ripple;
  vec3 c=mix(vec3(.39,.38,.31),sand,smoothstep(-6.,-1.8,h));
  float slope=1.-N.y;
  float hill=h+5.*(mottle-.5)+grain;
  vec3 scrub=mix(vec3(.32,.47,.22),vec3(.61,.65,.31),bank);
  vec3 pine=mix(vec3(.10,.26,.22),vec3(.31,.47,.23),drift);
  vec3 stone=mix(vec3(.29,.28,.28),vec3(.62,.59,.51),mottle);
  float cliff=smoothstep(.09,.35,slope+.12*(bank-.5));
  vec3 cover=mix(scrub,pine,smoothstep(7.,19.,hill))*(1.+.19*grain+.08*dust);
  c=mix(c,cover,smoothstep(2.8,6.,hill));
  c=mix(c,stone,cliff*smoothstep(.25,3.5,hill));
  // The protected island has dark layered coastal stone; this changes
  // color only, never the terrain used for the navigation/ink silhouette.
  float mk=meokCoast(vW.xz);
  if(mk>.001){
    vec3 darkRock=meokRelief(vW,p,px,bank,cliff,mottle);
    float wash=(1.-smoothstep(.1,1.8,abs(ab)))*smoothstep(.28,.72,bank);
    darkRock=mix(darkRock,vec3(.13,.18,.15),wash*.35);
    // Small normal variation only, preserving the actual vertex normals used by terrain geometry.
    float relief=(nz(p*.43+vec2(h*.35))-0.5)*(1.-smoothstep(.4,2.3,px));
    N=normalize(N+vec3(relief*.14,0.,-relief*.18)*mk*cliff);
    float bare=mix(.78,.35,smoothstep(8.,22.,h))+.22*cliff;
    c=mix(c,darkRock,mk*clamp(bare,0.,1.)*smoothstep(-4.,1.,h));
  }
  // 직전 만조의 흔적과 지금 물가의 얕은 물막을 구별한다.
  float line=ab+.23*(bank-.5)+.12*grain+.025*ripple;
  float wet=1.-smoothstep(0.,max(uWet-uWater,.14),line);
  float film=(1.-smoothstep(.03,.36,line))*smoothstep(-.42,-.01,ab);
  float lk=lensWeight();
  // The glass reveals submerged sand only, and fades out by 8 game metres.
  if(lk>0.) lk*=step(0.,-ab)*(1.-smoothstep(6.,8.,-ab));
  c*=mix(vec3(1.),vec3(.56,.59,.62),wet*(1.-lk));
  vec3 lit=c*(uAmb+uSunCol*max(dot(N,uSun),0.));
  float edge=1.-clamp(dot(V,N),0.,1.);
  lit=mix(lit,mix(uFogC,uSkyZ,.27),film*(.12+.47*edge*edge));
  float shine=max(dot(reflect(-uSun,N),V),0.);
  lit+=uSunCol*pow(shine,58.)*film*(.23+.18*grain+.06*ripple);
  lit*=mix(vec3(1.),vec3(.48,.74,.78),smoothstep(0.,4.,-ab)*(1.-.5*lk));
  if(lk>0.){
    lit*=1.+.30*lk;
    // Reduced motion keeps this pattern still instead of merely slowing it down.
    float lt=uTime*(1.-uCalm);
    float cz=nz(p*vec2(.55,.8)+vec2(.35,-.27)*lt)+nz(p*vec2(1.05,.7)-vec2(.21,.33)*lt);
    float caus=smoothstep(1.02,1.5,cz);
    lit+=lk*smoothstep(0.,.5,-ab)*(1.-smoothstep(5.,9.,-ab))*caus*uSunCol*.30;
  }
  // Deep optional fog can have a near distance below 38 m. Keep edge0 < edge1.
  float haze=.17*smoothstep(min(38.,uFogN*.85),uFogN,fd);
  lit=mix(tmap(lit),uFogC,mix(haze,1.,smoothstep(uFogN,uFogF,fd)));
  gl_FragColor=vec4(outc(lit),1.);
}`;

export const WATER_VERT = `
varying vec3 vW;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const WATER_FRAG = `
precision highp float;
uniform sampler2D uH;
uniform float uL,uN,uWater,uTime,uCalm,uLight,uFogN,uFogF;
uniform vec3 uSun,uSunCol,uSkyH,uSkyZ,uFogC;
varying vec3 vW;
${NOISE}
${OUTF}
${MEOK_COAST_GLSL}
${LENS_GLSL}
void main(){
  vec2 f=clamp((vW.xz+uL*.5)/uL,0.,1.);
  vec2 uv=(f*(uN-1.)+.5)/uN;
  // 노출 여부는 지형 메시의 깊이 검사에 맡긴다. 더 촘촘한 높이 텍스처와
  // 삼각형 사이에 작은 오차가 있어도 해안선에 수면이 비지 않는다.
  float dp=max(uWater-texture2D(uH,uv).r,0.);
  vec2 p=mat2(.89,.456,-.456,.89)*vW.xz;
  float px=length(fwidth(p));
  float softness=clamp(fwidth(dp),.012,.2);
  float t=uTime*(1.-.75*uCalm);
  float fd=length(cameraPosition-vW);
  float nearWave=1.-smoothstep(.12,.88,px);
  float longWave=(nz(p*vec2(.025,.045)-t*.034)-.5)*(1.-smoothstep(5.,31.,px));
  float swell=nz(p*vec2(.073,.14)+vec2(.06,-.115)*t)-.5;
  float a=nz(p*vec2(.29,.81)+vec2(-.13,.52)*t+swell)-.5;
  float b=nz(p*vec2(.88,1.92)+vec2(.28,-.72)*t-a)-.5;
  float wave=sin(10.*p.y+2.4*t+4.*a+swell*7.);
  float fine=1.-smoothstep(.05,.42,px);
  float ripples=b*nearWave+wave*.19*fine;
  float farWave=1.-smoothstep(.72,4.4,px);
  swell*=1.-smoothstep(2.,10.,px);
  vec3 N=normalize(vec3(.14*swell+.17*a*farWave+.17*ripples+.09*longWave,1.,
                        .17*swell-.19*a*farWave-.31*ripples-.06*longWave));
  vec3 V=normalize(cameraPosition-vW);
  float fr=pow(1.-clamp(dot(N,V),0.,1.),3.);
  vec3 deep=vec3(.047,.288,.37),mid=vec3(.074,.50,.52),sh=vec3(.48,.78,.69);
  vec3 col=mix(sh,mid,smoothstep(0.,2.8,dp));
  col=mix(col,deep,smoothstep(2.,12.,dp));
  col*=uLight*(1.+swell*.15+.11*a*farWave+.22*ripples+.15*longWave);
  vec3 R=reflect(-V,N);
  col=mix(col,mix(uSkyH,uSkyZ,clamp(R.y,0.,1.)),.085+fr*.49);
  float spec=clamp(dot(R,uSun),0.,1.);
  float dusk=smoothstep(.015,.255,uSkyH.r-uSkyH.b);
  vec3 glint=uSunCol*mix(vec3(1.),vec3(1.4,.98,.6),dusk);
  col+=glint*(pow(spec,34.)*.24+pow(spec,410.)*1.8);
  float gleam=smoothstep(.47,.68,ripples+.38*a)*nearWave;
  float spark=smoothstep(.64,.72,ripples+.48*a+swell*.22)*fine;
  col+=glint*(gleam*(.19+.81*fr)+spark*.71);
  // 해안선은 지형 텍스처의 실수심에 맞춘다. 좁은 포말과 뒤따르는 작은 파도.
  float foam=0.;
  if(dp<.88){
    float froth=nz(p*3.2+vec2(t*.48,a));
    float pulse=.5+.5*sin(2.*t+swell*5.);
    float band=1.-smoothstep(.02,.15+softness,dp+.09*a);
    float crest=abs(dp-.38+.13*pulse+.12*swell+.08*a);
    float lace=1.-smoothstep(.02,.08+softness*.5,crest);
    float flecks=mix(.46,froth,nearWave)+.38*a*farWave+.32*swell;
    foam=band*(.27+.73*smoothstep(.06,.69,flecks+.1))+
         lace*smoothstep(.29,.88,flecks+.14*swell)*(.36+.48*pulse);
    float mk=meokCoast(vW.xz);
    foam+=mk*(1.-smoothstep(.05,.70,dp))*smoothstep(.20,.63,flecks)*.45;
    foam=clamp(foam,0.,1.);
    col=mix(col,vec3(.97,.99,.93)*uLight,foam);
  }
  float al=max(mix(.39,.965,smoothstep(0.,3.6,dp)),foam*.94);
  float lk=lensWeight();
  if(lk>0.){
    vec3 body=mix(sh,mid,smoothstep(0.,9.,dp))*uLight*(1.+.10*ripples);
    col=mix(col,mix(body,col,.16),lk);
    float glass=min(mix(.06,.22,smoothstep(0.,6.,dp))+.62*smoothstep(6.,8.,dp)
      +.30*smoothstep(22.,70.,fd),.97);
    // Above 8m the cutout shows water rather than a transparent seabed.
    glass=mix(glass,1.,smoothstep(6.,8.,dp));
    al=mix(al,max(glass,foam*.94),lk);
  }
  float fg=smoothstep(uFogN,uFogF,fd);
  col=mix(col,uFogC,fg);
  gl_FragColor=vec4(outc(tmap(col)),mix(al,1.,fg));
}`;

export const SKY_VERT = `
varying vec3 vD;
void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;

export const SKY_FRAG = `
precision highp float;
uniform vec3 uSkyH,uSkyZ,uSun,uSunCol,uMoon,uFogC;
uniform float uMoonI,uLight,uTime,uCalm,uWater,uRidge,uFogSky,uFogHorizon;
varying vec3 vD;
${NOISE}
${OUTF}
void main(){
  vec3 d=normalize(vD);
  if(d.y<0.){gl_FragColor=vec4(outc(uSkyH),1.);return;}
  float e=d.y;
  float day=smoothstep(.35,.61,uLight);
  vec3 c=mix(uSkyH,uSkyZ,pow(e,.37)*smoothstep(0.,.045,e));
  float s=clamp(dot(d,uSun),0.,1.);
  float dusk=smoothstep(.015,.255,uSkyH.r-uSkyH.b);
  float halo=pow(s,9.)*day;
  c+=uSunCol*(pow(s,700.)*2.6*day+halo*.18);
  c+=vec3(.34,.14,.012)*halo*dusk;
  float m=clamp(dot(d,uMoon),0.,1.);
  c+=vec3(.92,.94,1.)*(smoothstep(.99935,.9997,m)+.15*pow(m,160.))*uMoonI;
  if(uLight<.6 && e>.07){
    vec2 star=d.xz/(e+1.)*109.;
    float lum=smoothstep(.974,1.,hs(floor(star)));
    c+=vec3(.86,.92,1.)*lum*(1.-day)*smoothstep(.07,.35,e)
        *(1.-smoothstep(.01,.19,length(fract(star)-.5)));
  }
  // 수평선 위로 눕는 구름. 밝은 윗면과 푸른 밑면은 해질녘과 밤의 색을 함께 받는다.
  vec2 q=d.xz*1.48/(e+.137)+vec2(.016,.006)*uTime*(1.-.75*uCalm);
  mat2 rot=mat2(1.6,1.2,-1.2,1.6);
  float tops=nz(q-d.xz*.29);
  float cloud=.54*nz(q);
  q=rot*q;
  cloud+=.26*nz(q);
  q=rot*q;
  cloud+=.14*nz(q)+.06*nz(rot*q);
  float density=smoothstep(.498,.605,cloud)*smoothstep(.008,.075,e);
  float edge=smoothstep(.38,.74,tops*.77+cloud*.36-.12);
  vec3 pearl=mix(uSkyH*.74+uSkyZ*.18,uSkyH*.62+uSunCol*vec3(.674,.591,.55),edge);
  pearl+=vec3(.3,.12,.023)*halo*dusk;
  c=mix(c,pearl,density*.94);
  // 원경의 겹섬은 수평선에서 시작한다. 방위각 대신 방향 벡터로 이음새를 없앤다.
  // 진짜 먼 섬 띠(horizon-band)가 있는 권역에서는 uRidge가 0이라 이 가짜 무늬를 그리지 않는다.
  if(uRidge>.5 && e<.12 && uFogHorizon>0.){
    vec2 ring=normalize(d.xz);
    float ridge=nz(ring*4.2)+.32*nz(ring*13.)+.08*nz(ring*57.);
    float outer=.097*(ridge-.59);
    float inner=.073*(nz(ring*7.+3.)+.37*nz(ring*17.)-.73);
    vec3 ink=mix(uSkyZ,vec3(.12,.25,.32)*uLight,.55);
    float air=(.48+.52*smoothstep(0.,.012,e))*(1.-smoothstep(12.,93.,cameraPosition.y-uWater))*uFogHorizon;
    c=mix(c,ink,.37*air*(1.-smoothstep(outer-.003,outer+.003,e)));
    c=mix(c,ink,.52*air*(1.-smoothstep(inner-.002,inner+.002,e)));
  }
  // Sea fog blends into the horizon without an extra full-screen pass.
  c=mix(c,uFogC,uFogSky*(1.-.8*smoothstep(0.,.72,e)));
  gl_FragColor=vec4(outc(c),1.);
}`;

/** Only requested variants are generated. The exported legacy strings above are unchanged. */
export interface GfxShaderOptions{
  waves?:boolean;sss?:boolean;ripples?:boolean;skyrefl?:boolean;foam?:boolean;
  rock?:boolean;rockHigh?:boolean;mirror?:boolean;hdr?:boolean;
}
const HDR_GLSL=`
#ifdef GFX_HDR
uniform float uHdr;
// Preserve display-calibrated tone curve and add only the real highlight excess.
vec3 hdrx(vec3 c){return uHdr*max(c-vec3(1.),vec3(0.));}
#endif
`;
const RIPPLE_GLSL=`
uniform sampler2D uRip;
vec3 ripLayer(vec2 p,mat2 r,float scale,vec2 drift,float t){
  vec3 q=texture2D(uRip,r*p/scale+drift*t).rgb;
  return vec3((q.rg*2.-1.)*r,q.b);
}
`;
/** Same four sky noise bands and parameters as SKY_FRAG; no moon, stars or island silhouette. */
export const SKY_REFLECTION_GLSL=`
uniform float uFogSky;
vec3 skyRefl(vec3 d,float soft){
  float e=max(0.,d.y);
  float day=smoothstep(.35,.61,uLight);
  vec3 c=mix(uSkyH,uSkyZ,pow(e,.37)*smoothstep(0.,.045,e));
  float s=clamp(dot(d,uSun),0.,1.);
  float dusk=smoothstep(.015,.255,uSkyH.r-uSkyH.b);
  float halo=pow(s,9.)*day;
  c+=uSunCol*halo*.18;
  c+=vec3(.34,.14,.012)*halo*dusk;
  vec2 q=d.xz*1.48/(e+.137)+vec2(.016,.006)*uTime*(1.-.75*uCalm);
  mat2 rot=mat2(1.6,1.2,-1.2,1.6);
  float tops=nz(q-d.xz*.29);
  float cloud=.54*nz(q);
  q=rot*q; cloud+=.26*nz(q);
  q=rot*q; cloud+=.14*nz(q)+.06*nz(rot*q);
  float density=smoothstep(.498,.605,cloud)*smoothstep(.008,.075,e);
  float edge=smoothstep(.38,.74,tops*.77+cloud*.36-.12);
  vec3 pearl=mix(uSkyH*.74+uSkyZ*.18,uSkyH*.62+uSunCol*vec3(.674,.591,.55),edge);
  pearl+=vec3(.3,.12,.023)*halo*dusk;
  return mix(c,pearl,density*.94*soft);
}
`;
const MIRROR_GLSL=`
uniform sampler2D uMirror;
uniform mat4 uMirrorMat;
uniform float uMirrorK;
vec3 mirrorSRGB(vec3 c){
  return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),c));
}
`;

/** The source strings are built from the original shader using its named hook points. */
export function gfxShaderSources(o:GfxShaderOptions={}){
  let waterVert=WATER_VERT,waterFrag=WATER_FRAG,terrainFrag=TERRAIN_FRAG,skyFrag=SKY_FRAG;
  if(o.waves){
    waterVert=waterVert.replace('varying vec3 vW;',`varying vec3 vW;
varying float vAmp;
varying vec2 vWaveBase;
${waveUniformGLSL}`)
      .replace('  vW=w.xyz;',`  vWaveBase=w.xz;vAmp=waveAmpAt(w.xz);
  w.xyz+=waveOffsetAt(w.xz);
  vW=w.xyz;`);
    waterFrag=waterFrag.replace('varying vec3 vW;',`varying vec3 vW;
varying float vAmp;
varying vec2 vWaveBase;
uniform float uSea;
${WAVE_GLSL}`);
  }
  if(o.ripples){
    waterFrag=waterFrag.replace('void main(){',RIPPLE_GLSL+'\nvoid main(){')
      .replace(`  float a=nz(p*vec2(.29,.81)+vec2(-.13,.52)*t+swell)-.5;
  float b=nz(p*vec2(.88,1.92)+vec2(.28,-.72)*t-a)-.5;
  float wave=sin(10.*p.y+2.4*t+4.*a+swell*7.);
  float fine=1.-smoothstep(.05,.42,px);
  float ripples=b*nearWave+wave*.19*fine;`,`  mat2 basis=mat2(.89,.456,-.456,.89);
  vec3 l0=ripLayer(p,mat2(1.,0.,0.,1.),17.,vec2(.011,.034),t);
  vec3 l1=ripLayer(p,mat2(.80,.60,-.60,.80),5.3,vec2(-.018,.061),t);
  vec3 l2=ripLayer(p,mat2(.48,-.88,.88,.48),1.9,vec2(.027,-.090),t);
  vec2 slope=(.5*l0.xy+.3*l1.xy+.2*l2.xy)*basis*.32*(1.-smoothstep(140.,620.,fd));
  float a=l0.z-.5;
  float fine=1.-smoothstep(.05,.42,px);
  float ripples=.5*l0.z+.3*l1.z+.2*l2.z-.5;`)
      .replace(`  vec3 N=normalize(vec3(.14*swell+.17*a*farWave+.17*ripples+.09*longWave,1.,
                        .17*swell-.19*a*farWave-.31*ripples-.06*longWave));`,`  vec3 N=normalize(vec3(.14*swell-slope.x+.09*longWave,1.,.17*swell-slope.y-.06*longWave));`);
  }
  if(o.waves){
    // Replace the legacy broad-wave normal as geometric waves take over, rather
    // than adding their large-scale slopes twice. Zero amplitude stays legacy.
    waterFrag=waterFrag.replace('  vec3 N=normalize(vec3(',`  float legacySlope=1.-clamp(vAmp,0.,1.);
  vec3 N=normalize(vec3(`)
      .replace('.14*swell','.14*swell*legacySlope').replace('.17*swell','.17*swell*legacySlope')
      .replace('+.09*longWave','+.09*longWave*legacySlope').replace('-.06*longWave','-.06*longWave*legacySlope')
      .replace('  vec3 V=normalize(cameraPosition-vW);',`  vec2 gSlope=seaSlopeG(vWaveBase,t,vAmp,px);
  N=normalize(N-vec3(gSlope.x,0.,gSlope.y));
  vec3 V=normalize(cameraPosition-vW);`);
  }
  if(o.skyrefl||o.mirror){
    waterFrag=waterFrag.replace('void main(){',SKY_REFLECTION_GLSL+(o.mirror?MIRROR_GLSL:'')+'\nvoid main(){');
    const reflection=`  vec3 Rs=reflect(-V,normalize(mix(N,vec3(0.,1.,0.),.55)));
  vec3 reflection=mix(skyRefl(Rs,.7*(1.-smoothstep(1.5,9.,px))),uFogC,uFogSky);
`+(o.mirror?`  if(uMirrorK>0.){
    vec4 mc=uMirrorMat*vec4(vW.x,uWater,vW.z,1.);
    if(mc.w>0.){
      vec2 mu=mc.xy/mc.w+N.xz*.045/(1.+fd*.03);
      if(all(greaterThanEqual(mu,vec2(0.)))&&all(lessThanEqual(mu,vec2(1.)))){
        vec4 m=texture2D(uMirror,mu);
        reflection=mix(reflection,mirrorSRGB(m.rgb),uMirrorK*m.a*(1.-smoothstep(260.,420.,fd)));
      }
    }
  }
`:'')+`  col=mix(col,reflection,.085+fr*.49);`;
    waterFrag=waterFrag.replace('  col=mix(col,mix(uSkyH,uSkyZ,clamp(R.y,0.,1.)),.085+fr*.49);',reflection);
  }
  if(o.waves&&(o.sss||o.foam)){
    waterFrag=waterFrag.replace('  col+=glint*(gleam*(.19+.81*fr)+spark*.71);',`  col+=glint*(gleam*(.19+.81*fr)+spark*.71);
  float crestN=clamp((vW.y-uWater)/(.265*max(vAmp,.05))*.5+.5,0.,1.);
`+(o.sss?`#define GFX_SSS
#ifdef GFX_SSS
  float thru=pow(clamp(dot(V,-uSun)*.5+.5,0.,1.),4.)*smoothstep(.02,.35,uSun.y+.12);
  col+=vec3(.04,.30,.25)*uSunCol*crestN*crestN*thru*vAmp*1.6;
#endif
`:''));
  }
  if(o.foam){
    // The dependency resolver enables ripple data, even when waves or SSS are absent.
    waterFrag=waterFrag.replace('void main(){',`${o.ripples?'':'uniform sampler2D uRip;'}
uniform sampler2D uFoam;
uniform vec2 uFoamCenter;
void main(){`).replace(`    col=mix(col,vec3(.97,.99,.93)*uLight,foam);
  }
  float al=`,`  }
  vec2 fu=(vW.xz-uFoamCenter)/96.+.5;
  float wk=0.;
  if(all(greaterThanEqual(fu,vec2(0.)))&&all(lessThanEqual(fu,vec2(1.))))wk=texture2D(uFoam,fu).r;
  float fLace=texture2D(uRip,vW.xz/3.1+vec2(.02,-.015)*t).a;
  float wakeFoam=smoothstep(.18,.62,wk*(.55+.9*fLace));
  float crestFoam=${o.waves?'smoothstep(.70,.98,crestN)*smoothstep(1.3,2.2,uSea)*fLace':'0.'};
  foam=max(foam,max(.9*wakeFoam,.7*crestFoam));
  col=mix(col,vec3(.97,.99,.93)*uLight,foam);
  float al=`);
  }
  if(o.rock){
    terrainFrag=terrainFrag.replace('void main(){',`uniform sampler2D uLand;
uniform float uRockK;
void main(){`).replace('  vec3 lit=c*(uAmb+uSunCol*max(dot(N,uSun),0.));',`
  vec2 bump=texture2D(uLand,vW.xz/9.).rg*2.-1.;
`+(o.rockHigh?`  bump=.6*bump+.6*(texture2D(uLand,vW.xz/41.+.37).rg*2.-1.);
  if(cliff>.05){
    vec3 w=abs(N);w*=w;
    float strata=mix(texture2D(uLand,vW.zy/7.).b,texture2D(uLand,vW.xy/7.).b,w.z/(w.x+w.z+1e-4));
    c*=1.-.28*strata*cliff;
  }
`:'')+`  float rk=mix(mix(.10,.22,smoothstep(2.8,6.,hill)),.45,cliff);
  if(mk>.001)rk*=.4;
  bump*=rk*uRockK*(1.-smoothstep(90.,420.,fd));
  N=normalize(N+vec3(bump.x,0.,bump.y));
  vec3 lit=c*(uAmb+uSunCol*max(dot(N,uSun),0.));`);
  }
  if(o.hdr){
    const hdr=(s:string)=>'#define GFX_HDR\n'+s.replace(OUTF,OUTF+'\n'+HDR_GLSL);
    terrainFrag=hdr(terrainFrag).replace(`  lit=mix(tmap(lit),uFogC,mix(haze,1.,smoothstep(uFogN,uFogF,fd)));
  gl_FragColor=vec4(outc(lit),1.);`,`#ifdef GFX_HDR
  vec3 rawLit=lit;
  float fogk=mix(haze,1.,smoothstep(uFogN,uFogF,fd));
  lit=mix(tmap(lit),uFogC,fogk);
  gl_FragColor=vec4(outc(lit)+hdrx(rawLit)*(1.-fogk),1.);
#else
  lit=mix(tmap(lit),uFogC,mix(haze,1.,smoothstep(uFogN,uFogF,fd)));
  gl_FragColor=vec4(outc(lit),1.);
#endif`);
    waterFrag=hdr(waterFrag).replace('  gl_FragColor=vec4(outc(tmap(col)),mix(al,1.,fg));',`#ifdef GFX_HDR
  gl_FragColor=vec4(outc(tmap(col))+hdrx(col),mix(al,1.,fg));
#else
  gl_FragColor=vec4(outc(tmap(col)),mix(al,1.,fg));
#endif`);
    skyFrag=hdr(skyFrag).replace('  gl_FragColor=vec4(outc(c),1.);',`#ifdef GFX_HDR
  gl_FragColor=vec4(outc(c)+hdrx(c),1.);
#else
  gl_FragColor=vec4(outc(c),1.);
#endif`);
  }
  return {waterVert,waterFrag,terrainVert:TERRAIN_VERT,terrainFrag,skyVert:SKY_VERT,skyFrag};
}
