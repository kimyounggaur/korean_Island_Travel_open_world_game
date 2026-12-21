/** Original concept diagrams, not surveyed depictions or gameplay screenshots.
 * node tools/art/mungap-rollbook.mjs (requires Inkscape and ImageMagick)
 */
import { writeFileSync, mkdirSync, unlinkSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
const out = resolve('public/rollbook');
const source = resolve('art/rollbook/mungap');
mkdirSync(source, { recursive: true });
const C = { ink:'#21474a', sky:'#d9e8e2', sea:'#88b7b5', deep:'#3e8390', cream:'#faf0d3', sand:'#d8b786', turf:'#a6b58d', leaf:'#668b62', moss:'#365f53', clay:'#c78b4c', pink:'#cd5a80', white:'#fff6e3', timber:'#875e45' };
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="1024" viewBox="0 0 512 1024"><defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#d2e2dc"/><stop offset="1" stop-color="#f8edce"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#a7cdca"/><stop offset="1" stop-color="#56999f"/></linearGradient>
<linearGradient id="pot" x2="1" y2="0"><stop stop-color="#a05e32"/><stop offset=".45" stop-color="#eeb87b"/><stop offset="1" stop-color="#9b5c33"/></linearGradient>
<pattern id="paper" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M3 4l1 -1m8 9l1 1m-2 5l2 -1" stroke="#fff6de" stroke-opacity=".16" stroke-width="1.2"/></pattern>
</defs><rect width="512" height="1024" fill="${C.cream}"/>${inner}<rect width="512" height="1024" fill="url(#paper)" pointer-events="none"/></svg>`;
const g = (x,y,scale,inner) => `<g transform="translate(${x} ${y}) scale(${scale})">${inner}</g>`;
const paint = (name, value) => /^#[0-9a-f]{8}$/i.test(value)
  ? `${name}="${value.slice(0,7)}" ${name}-opacity="${(parseInt(value.slice(7),16)/255).toFixed(3)}"`
  : `${name}="${value}"`;
const path = (d,fill,stroke='none',width=1) => `<path d="${d}" ${paint('fill',fill)} ${paint('stroke',stroke)} stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ellipse=(x,y,rx,ry,fill,stroke='none',sw=1)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${paint('fill',fill)} ${paint('stroke',stroke)} stroke-width="${sw}"/>`;
const rect=(x,y,w,h,fill,rx=0,stroke='none',sw=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${paint('fill',fill)} ${paint('stroke',stroke)} stroke-width="${sw}"/>`;
function flower(color) {
 const petals=Array.from({length:5},(_,i)=>`<g transform="rotate(${i*72})">${ellipse(0,-9,8.4,10,color,C.ink,.65)}</g>`).join('');
 return petals+ellipse(0,0,4,4,'#e8b65b',C.ink,.8);
}
const plant=(color=C.pink,size=1)=>g(0,0,size,
 path('M0 1Q-4 -25 -19 -49M0 1 Q15 -26 9 -66M0 1Q2 -18 26 -40','none',C.moss,3.6)+
 path('M-4 -23Q-29 -39 -34 -21Q-12 -13 -4 -23M4 -34Q26 -47 30 -33Q17 -23 4 -34M-11 -39Q-29 -44 -26 -54Q-14 -56 -11 -39',C.leaf,C.moss,1)+
 g(-19,-50,.85,flower(color))+g(9,-66,1,flower(color))+g(26,-40,.7,flower(color)));
const pot=(color=C.pink,planted=true,square=false)=>{
 const shell=square?path('M-45 -9 L-38 36Q0 49 38 36L45 -9Z','url(#pot)',C.ink,2.2):path('M-41 -11 Q-48 12 -31 33Q0 50 31 33Q48 12 41 -11 Z','url(#pot)',C.ink,2.2);
 return ellipse(0,37,46,10,'#77543b25')+shell+ellipse(0,-10,43,13,'#edb67e',C.ink,2.2)+ellipse(0,-10,35,8,'#604d39',C.ink,1.6)+path('M-35 15Q-24 7 -13 15T9 15T31 15','none','#fff0bb',2.4)+(planted?g(0,-9,.9,plant(color)):'');
};
function bench(more=false) {
 const pine=(x,y)=>rect(x,y,7,29,C.timber,1);
 // slatted wooden bench seen from a slight angle, seat and back
 return ellipse(18,40,85,18,'#345a5027')+
 rect(-58,-4,116,12,'#b0774c',3,C.ink,2)+rect(-58,11,116,9,'#c59762',2,C.ink,2)+
 pine(-49,20)+pine(44,20)+rect(-55,-35,7,37,C.timber,1)+rect(47,-35,7,37,C.timber,1)+
 rect(-59,-38,118,13,'#b98255',3,C.ink,2)+rect(-59,-19,118,11,'#b98255',3,C.ink,2)+
 (more?g(87,15,.53,chair()):'');
}
function chair() {
 return ellipse(9,37,36,9,'#345a5020')+
 rect(-18,1,39,10,'#b77d4b',2,C.ink,2)+rect(-18,9,5,29,C.timber,1)+rect(16,9,5,29,C.timber,1)+
 rect(-18,-30,5,32,C.timber,1)+rect(16,-30,5,32,C.timber,1)+rect(-19,-32,41,10,'#b77d4b',2,C.ink,2)+rect(-19,-18,41,8,'#ba915d',2,C.ink,2);
}
const house=(x,y,s)=>g(x,y,s,rect(-42,-3,84,49,'#eed6a9',1,C.ink,2)+path('M-50 1L0 -43L50 1Z','#425b5c',C.ink,2)+path('M-32 -8 L0 -36L33 -8','none','#70837c',2)+rect(-8,20,16,26,'#876b4d',1)+rect(-29,12,15,14,'#92bab9',2,C.ink,1)+rect(15,12,15,14,'#92bab9',2,C.ink,1));
const tree=(x,y,s)=>g(x,y,s,rect(-4,-22,8,54,C.timber,2)+path('M0 -100Q-29 -83 -18 -65Q-47 -52 -29 -35Q-46 -15 -16 -8Q-2 3 17 -12Q39 -15 30 -36Q49 -54 19 -64Q28 -83 0 -100Z','#486e59',C.moss,2)+path('M-22 -34Q0 -41 20 -35M-11 -64Q0 -67 12 -63','none','#7d986f',1.7));
const coast=(y)=>`<g transform="translate(0 ${y})">${rect(0,-340,512,350,'url(#sky)')}${path('M0 -90Q92 -175 174 -115Q285 -237 387 -120Q472 -192 512 -110V40H0Z','#759482')}${path('M0 -44Q116 -62 194 -31Q333 -130 512 -39V92H0Z','#a5b293')}${path('M0 -5Q138 -34 249 2Q394 32 512 -3V136H0Z','#d8bc8b')}${rect(0,85,512,252,'url(#sea)')}${Array.from({length:8},(_,i)=>path(`M${(i*59)%512} ${100+i*23}q30 -6 62 0t55 0`,'none','#f7f0d266',2)).join('')}</g>`;
const arrow=(x,y,angle=0)=>g(x,y,1,`<g transform="rotate(${angle})">${path('M-20 0H20M10 -10L20 0L10 10','none',C.ink,5)}</g>`);
const card=(x,y,w,h,fill=C.cream)=>rect(x,y,w,h,fill,22,'#78948a',2);
function branchGarden(){
 return path('M-185 104 Q-54 39 -22 -31 Q-7 -45 5 -100L25 -100Q12 -32 4 -14Q66 22 184 98L168 127Q62 64 -12 20Q-79 91 -167 135Z','#ebd0a2','#ad9672',2)+
 house(-108,-78,.7)+house(105,-72,.85)+tree(-168,-56,.8)+tree(161,-51,.7);
}
const boat=(x,y,s)=>g(x,y,s,
 ellipse(0,36,124,19,'#204c592a')+path('M-145 6Q-120 55 103 46L142 7L133 -8H-138Z','#faf0d5',C.ink,3)+
 path('M-103 44Q-6 55 103 46L120 28H-111Z','#4b8b91',C.ink,1.8)+rect(-42,-51,94,53,'#f7e7c9',4,C.ink,2.6)+
 path('M-49 -54H59L51 -64H-39Z','#345d61',C.ink,2)+rect(-29,-41,29,23,'#a6c8c8',3,C.ink,2)+rect(12,-41,29,23,'#a6c8c8',3,C.ink,2)+rect(-100,-23,38,26,'#d6b37b',3,C.ink,2));
const watercan=()=>path('M-28 0L-22 -26H15Q34 -24 33 -9L30 14H-20Z','#5b9398',C.ink,2.5)+path('M-28 -7Q-50 -37 -47 -50L-35 -54Q-34 -37 -18 -23Z','#5b9398',C.ink,2.5)+path('M21 -19Q50 -32 46 1Q42 18 29 14','none',C.ink,7)+path('M-48 -52l4 -11 12 4 1 11Z','#a2c5c3',C.ink,2);
const shell=svg(
 coast(275)+boat(256,382,1.55)+
 path('M0 510Q64 473 108 481H404Q465 485 512 513V1024H0Z','#7d5c45',C.ink,2)+
 path('M0 526H512V1010H0Z','#cfa574')+
 Array.from({length:7},(_,i)=>path(`M0 ${565+i*71}H512`,'none','#a47b55',1.5)).join('')+
 card(28,555,456,430,'#f5e5bf')+
 g(257,758,2.5,pot(C.pink,false))+g(224,690,1.75,plant(C.pink))+
 g(385,648,1.22,watercan())+
 [[330,634],[335,650],[323,660],[337,675]].map(([x,y])=>path(`M${x} ${y}q-5 7 0 11q5 -4 0 -11`,'#6fb8c8',C.ink,.7)).join('')+
 g(113,886,.72,pot(C.pink,false,true))+g(372,886,.72,pot(C.pink,true))+
 arrow(254,895)+
 ellipse(256,527,50,4,'#f2d7a5')
);
const share=svg(
 rect(0,0,512,1024,'#e5e6cf')+coast(225)+boat(250,317,1.15)+
 card(22,447,468,174,'#fff2d5')+g(116,561,1.15,pot(C.pink,true))+g(366,559,.88,plant(C.pink))+arrow(247,527)+
 path('M256 621V649M256 649Q160 657 124 684M256 649Q354 658 388 684','none',C.ink,4)+
 card(18,692,230,302,'#a7b793')+card(264,692,230,302,'#aac2b6')+
 g(133,835,.51,branchGarden())+g(134,866,.70,pot(C.pink,true))+
 path('M266 756H493V813Q382 773 266 811Z','#80b6b8')+
 g(376,854,.78,bench())+g(466,896,.55,pot(C.pink,true))
);
const returned=svg(
 card(20,20,472,476,'#a4b690')+
 g(256,240,1.06,branchGarden())+g(166,338,.84,pot(C.pink,true))+g(234,307,.66,pot(C.white,true))+g(303,280,.52,pot(C.white,true))+g(346,244,.44,pot(C.white,false))+
 ellipse(235,408,151,26,'#25484017')+
 card(20,515,472,489,'#b3c7ad')+
 path('M22 548Q240 596 490 547V734H22Z','url(#sea)')+
 path('M23 721Q144 680 254 739Q359 782 490 716V881Q272 919 22 861Z','#d6bd91')+
 tree(100,677,.86)+tree(447,690,.78)+g(230,826,1.20,bench(true))+g(114,863,.76,pot(C.pink,true))+g(396,879,.67,pot(C.white,true))
);
const back=svg(
 rect(0,0,512,1024,'#9db48b')+
 path('M0 590Q166 513 286 620Q424 662 512 575V1024H0Z','url(#sea)')+
 house(132,158,1.25)+house(398,151,1.2)+tree(44,210,1.15)+tree(448,342,1.1)+
 card(122,218,269,161,'#c0b18a')+
 rect(140,232,100,128,'#839b73',8)+rect(270,232,100,128,'#839b73',8)+
 g(190,281,.57,pot(C.pink,true))+g(190,332,.57,pot(C.white,true))+g(321,281,.57,pot(C.white,true))+g(321,332,.57,pot(C.pink,true))+
 path('M240 230H270V390Q278 444 258 490Q236 565 265 618H219Q196 560 222 487Q250 419 240 390Z','#ead0a4',C.timber,2)+
 path('M220 606L266 606L284 652L204 652Z','#bb935c',C.ink,2)+
 rect(204,654,80,262,'#b58b59',0,C.ink,3)+
 Array.from({length:15},(_,i)=>path(`M205 ${659+i*17}H283`,'none','#745e4d',1.5)).join('')+
 boat(380,822,.69)+path('M284 819L304 815M284 826L303 822','none','#c7d3c3',4)+
 arrow(260,493,90)+arrow(244,740,90)+arrow(284,823,0)
);
for (const [id,content] of [
  ['mungap-first-pot',shell],['mungap-share-bud',share],['mungap-return',returned],['mungap-back-to-boat',back],
]) {
  const file=resolve(source,`${id}.svg`);
  writeFileSync(file,content);
  const temp = resolve(source,`.${id}.png`);
  const converted = resolve(source,`.${id}.webp`);
  execFileSync('inkscape',[file,'--export-type=png',`--export-filename=${temp}`]);
  execFileSync('magick',['-limit','thread','1',temp,'-strip','-quality','87',converted]);
  renameSync(converted,resolve(out,`${id}.webp`));
  unlinkSync(temp);
}
