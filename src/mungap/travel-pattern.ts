/** 여행 기록에서 해석한 작은 원본 배열을 동일한 2D/3D 도안에 사용한다.
 * 저장은 이 파일에서 하지 않으며, 고정된 원본 점의 좌우 순서를 보존한다. */
export interface PotTravelPattern {
  ink?: readonly number[];
  waves?: readonly (number|null)[];
  flower?: 'rugosa';
}
export type PotPatternKind='ink'|'shore'|'flower';
export interface PatternPoint {u:number;v:number;}
export interface PotPatternStroke {kind:PotPatternKind;points:PatternPoint[];}
const finiteInt=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=max;
/** §5.5. 전면의 산, 아래 띠, 입구 가까운 작은 해당화 도장. */
export function potPatternStrokes(pattern?:PotTravelPattern|null):PotPatternStroke[] {
  const strokes:PotPatternStroke[]=[];
  if(pattern?.ink?.length===65&&pattern.ink.every(n=>finiteInt(n,255))){
    strokes.push({kind:'ink',points:pattern.ink.map((n,i)=>({u:.32+.36*i/64,v:.34+.36*n/255}))});
  }
  const waves=pattern?.waves;
  if(waves?.length===33&&waves.every(n=>n===null||finiteInt(n,719))){
    let segment:PatternPoint[]=[];
    let prev:number|null=null;
    const flush=()=>{if(segment.length>=2)strokes.push({kind:'shore',points:segment});segment=[];};
    for(let i=0;i<waves.length;i++){
      const n=waves[i];
      if(n===null){flush();prev=null;continue;}
      if(prev!==null&&Math.abs(prev-n)>72)flush();
      segment.push({u:.32+.36*i/32,v:.28-.10*n/719});
      prev=n;
    }
    flush();
  }
  if(pattern?.flower==='rugosa'){
    const petals:PatternPoint[]=[];
    for(let i=0;i<=60;i++){
      const angle=i*2*Math.PI/60;
      const r=.71-.25*Math.cos(5*angle);
      petals.push({u:.5+.045*r*Math.sin(angle),v:.79+.045*r*Math.cos(angle)});
    }
    strokes.push({kind:'flower',points:petals});
  }
  return strokes;
}

export function hidesBaseMark(strokes:readonly PotPatternStroke[],mark:{u:number;v:number}):boolean {
  return strokes.some(s=>{
    const us=s.points.map(p=>p.u), vs=s.points.map(p=>p.v);
    // The mark extends .08 around its centre; preserve all other base marks.
    return mark.u+.08>=Math.min(...us)&&mark.u-.08<=Math.max(...us)&&
      mark.v+.045>=Math.min(...vs)&&mark.v-.045<=Math.max(...vs);
  });
}
