import * as THREE from 'three';
import { surfaceHeight } from './coastal-grid';
import { WALK } from '../play/walk';
import { NOISE } from './shaders';
import type { BoatVisualState } from './actors';
import { waveUniformGLSL } from './gfx/waves';

type Point = { x: number; z: number };
type Height = (x: number, z: number) => number;
type Step = Point & { y: number; h: number; side: number; born: number; splash: number };
type Crest = Point & { dx: number; dz: number; strength: number; born: number; widthScale: number };

// 수면의 흔적은 물을 그린 뒤, 땅에 남는 흔적은 물을 그리기 전에 그린다.
// 모든 발자국·물보라는 작은 사각형에 그린다. 물방울만 카메라를 향한다.
const SHADOW = 0, PRINT = 1, RIPPLE = 2, DROP = 3, WAKE = 4, HULL = 5;
export const VERT = `
attribute vec4 mark;
varying vec4 v;
varying vec2 world;
void main(){
  v=mark;
  world=position.xz;
  vec4 p=modelViewMatrix*vec4(position,1.);
  if(mark.w==${DROP}.0) p.xy += mark.xy*vec2(.022,.036);
  gl_Position=projectionMatrix*p;
}`;
export const FRAG = `
uniform float lightLevel;
uniform float flow;
varying vec4 v;
varying vec2 world;
${NOISE}
void main() {
  vec2 p=v.xy;
  float strength=v.z;
  float k=v.w;
  vec3 color=vec3(.84,.975,.96)*lightLevel;
  if(k<.5 || k>4.5){
    // 사람의 발밑과 배가 물에 닿는 자리를 부드럽게 어둡게 한다.
    color=vec3(.006,.017,.021);
    strength *= 1.-smoothstep(.02,.99,dot(p,p));
  }else if(k<1.5){
    // 장화 앞창과 뒤꿈치 사이에 간격을 두고 밑창 요철을 남긴다.
    float toe=length((p-vec2(.045,.32))/vec2(.70,.52));
    float heel=length((p+vec2(.03,.51))/vec2(.60,.32));
    float d=min(toe,heel);
    float tread=smoothstep(.27,.45,abs(fract(p.y*5.+abs(p.x)*.6)-.5));
    float core=1.-smoothstep(.76,1.04,d);
    color=mix(vec3(.58,.43,.24)*lightLevel,vec3(.062,.033,.017),core);
    strength *= (.44+.56*core)*(1.-smoothstep(.94,1.18,d))*(1.-tread*.25);
  }else if(k<2.5){
    float d=length(p)+.07*(nz(world*19.)-.5);
    float ring=1.-smoothstep(.025,.105,abs(d-.83));
    strength *= ring*(.32+.68*nz(world*12.))+max(0.,.55-d)*.43;
  }else if(k<3.5){
    strength *= 1.-smoothstep(.38,1.,dot(p,p));
  }else{
    //  뱃길을 따라 바깥으로 퍼지는 양쪽 물마루와 중앙의 희미한 거품.
    float t=flow*.28;
    float grain=nz(world*12.+t)+.48*nz(world*23.-t);
    float curl=nz(world*2.8-t)-.5;
    float crest=abs(abs(p.x)-p.y+curl*.38);
    float edge=1.-smoothstep(.015,.38+.09*p.y,crest);
    float froth=1.-smoothstep(.12,p.y,abs(p.x));
    float lace=smoothstep(.42,1.14,grain+curl*.5);
    strength *= edge*(.18+.79*lace)+froth*(.10+.49*lace);
  }
  gl_FragColor=vec4(color,strength);
  #include <colorspace_fragment>
}`;

export const TRAIL_WAVE_VERT = waveUniformGLSL + VERT.replace(
  '  vec4 p=modelViewMatrix*vec4(position,1.);',`  vec3 shifted=position;
  if(mark.w>=1.5) shifted+=waveOffsetAt(position.xz);
  vec4 p=modelViewMatrix*vec4(shifted,1.);`);
export type TrailWaveUniforms = Record<'uH'|'uL'|'uN'|'uWater'|'uTime'|'uCalm'|'uSea',THREE.IUniform>;
export type TrailEffects = {foam?:boolean;spray?:boolean};

// 위치와 효과 값을 미리 할당해 흔적 수가 늘어도 그리기 횟수는 일정하다.
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly positions: THREE.BufferAttribute;
  private readonly marks: THREE.BufferAttribute;
  private count = 0;

  constructor(material: THREE.ShaderMaterial, quads: number, order: number, ribbon = false) {
    const g = new THREE.BufferGeometry();
    const n = ribbon ? 2 * (quads + 1) : 4 * quads;
    this.positions = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.marks = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.positions);
    g.setAttribute('mark', this.marks);
    const indices = [];
    for (let i = 0; i < quads; i++) {
      const a = i * (ribbon ? 2 : 4);
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    g.setIndex(indices);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.name = ribbon ? 'boat-wake' : order < 2 ? 'sand-prints' : 'sea-spray';
    this.finish();
  }

  vertex(x: number, y: number, z: number, u: number, v: number, opacity: number, kind: number) {
    this.positions.setXYZ(this.count, x, y, z);
    this.marks.setXYZW(this.count, u, v, opacity, kind);
    this.count++;
  }

  quad(kind: number, x: number, y: number, z: number, h: number, w: number, l: number, opacity: number, side = 1, ground?: Height) {
    const dx = Math.sin(h), dz = Math.cos(h);
    for (let i = 0; i < 4; i++) {
      const u = (i & 1) * 2 - 1, v = (i & 2) - 1;
      const px = x + dx * v * l + dz * u * w;
      const pz = z + dz * v * l - dx * u * w;
      this.vertex(px, ground ? ground(px, pz) + .013 : y, pz, side * u, v, opacity, kind);
    }
  }

  finish(ribbon = false) {
    this.mesh.visible = this.count >= 4;
    const faces = ribbon ? Math.max(0, this.count / 2 - 1) : this.count / 4;
    this.mesh.geometry.setDrawRange(0, 6 * faces);
    if (this.mesh.visible) {
      this.positions.needsUpdate = true;
      this.marks.needsUpdate = true;
    }
    this.count = 0;
  }
}

const STEP_LIMIT = 34;
const CREST_LIMIT = 84;
const DROPS = 6;
const FOIL_DROPS = 24; // 발자국이 아직 남아 있어도 같은 묶음에 담는다.
const wakeLife = 2.8;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

export class Trails {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private waveUniforms:TrailWaveUniforms|null=null;
  private readonly sand: Strip;
  private readonly spray: Strip;
  private readonly wake: Strip;
  private readonly steps: Step[] = [];
  private readonly crests: Crest[] = [];
  private size = 0;
  private grid = 0;
  private prevX = 0;
  private prevZ = 0;
  private prevTide = 0;
  private prevMode: boolean | null = null;
  // 걷기 애니메이션은 주기의 1/4, 3/4에서 양발이 땅에 닿는다.
  private stepPhase = .5;
  private foot = 1;
  private bearing = 1;
  private sample: Height = () => 0;

  constructor(light = { value: 1 }) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: { lightLevel: light, flow: { value: 0 } },
    });
    this.sand = new Strip(this.material, STEP_LIMIT + 1, 1);
    this.spray = new Strip(this.material, STEP_LIMIT * (1 + DROPS) + 1 + FOIL_DROPS, 4);
    this.wake = new Strip(this.material, CREST_LIMIT, 3, true);
    this.group.name = 'tidal-trails';
    this.group.add(this.sand.mesh, this.spray.mesh, this.wake.mesh);
  }

  /** Shared with the visible water surface. Restore the original shader when disabled. */
  setWaveUniforms(uniforms:TrailWaveUniforms|null){
    if(this.waveUniforms===uniforms)return;
    this.waveUniforms=uniforms;
    for(const key of ['uH','uL','uN','uWater','uTime','uCalm','uSea'] as const){
      if(uniforms)this.material.uniforms[key]=uniforms[key];
      else delete this.material.uniforms[key];
    }
    this.material.vertexShader=uniforms?TRAIL_WAVE_VERT:VERT;
    this.material.needsUpdate=true;
  }

  setGroundGrid(size: number, meshN = 256) {
    this.size = size;
    this.grid = size / (meshN - 1);
    this.clear();
  }

  // 이동 판정은 높이 지도 원본을 따르되 모래 위 흔적은 화면의 삼각형에 밀착시킨다.
  private displayedHeight = (x: number, z: number) => surfaceHeight(this.sample, this.size, this.grid, x, z);

  clear() {
    this.prevMode = null;
    this.stepPhase = .5;
    this.steps.length = this.crests.length = 0;
    this.sand.finish();
    this.spray.finish();
    this.wake.finish(true);
  }

  update(dt: number, time: number, tide: number, calm: boolean, boat: Point & { h: number }, person: Point, walking: boolean, heightAt: Height, visual?: BoatVisualState, structuralSupport = false, effects?:TrailEffects) {
    this.sample = heightAt;
    this.material.uniforms.flow.value = time * (calm ? .25 : 1);
    const p = walking ? person : boat;
    const mx = p.x - this.prevX, mz = p.z - this.prevZ, distance = Math.hypot(mx, mz);
    const maxSpeed = !walking && visual ? 27 : 13;
    if (this.prevMode !== null && (Math.abs(tide - this.prevTide) > .3 ||
        (this.prevMode === walking && (distance > Math.max(1, dt * maxSpeed) || distance >= 50)))) this.clear();
    if (this.prevMode !== walking) {
      this.stepPhase = .5;
      this.crests.length = 0;
    } else if (dt > 0 && distance > .001) {
      if (walking && !structuralSupport) {
        const depth = tide - heightAt(p.x, p.z);
        const fast = distance / dt > (WALK.speed + WALK.runSpeed) / 2;
        const stepLength = depth > WALK.wadeDepth ? WALK.wadeSpeed * .6 : fast ? WALK.runSpeed * WALK.runCycle / 2 : WALK.speed * .4;
        this.stepPhase += distance / stepLength;
        if (this.stepPhase >= 1) {
          this.stepPhase %= 1;
          const h = Math.atan2(mx, mz);
          this.foot *= -1;
          const x = p.x + .095 * this.foot * Math.cos(h), z = p.z - .095 * this.foot * Math.sin(h);
          const y = heightAt(x, z);
          if (y < 3.2) {
            const splash = depth > .008 ? clamp(.43 + depth * 2) : 0;
            if (this.steps.length >= STEP_LIMIT) this.steps.shift();
            this.steps.push({ x, z, h, y, side: this.foot, born: time, splash });
          }
        }
      } else if (!walking && distance / dt > .36 && tide - heightAt(p.x, p.z) > .28) {
        const fx = Math.sin(boat.h), fz = Math.cos(boat.h);
        const sign = mx * fx + mz * fz >= 0 ? 1 : -1;
        if (sign !== this.bearing) this.crests.length = 0;
        this.bearing = sign;
        const dx = sign * fx, dz = sign * fz;
        const x = p.x + dx * 1.55, z = p.z + dz * 1.55;
        const strength = clamp(distance / dt / 6.5);
        const widthScale = 1 + .5 * clamp(visual?.mix ?? 0);
        const speed = Math.abs(visual?.v ?? distance / dt);
        const spacing = visual ? Math.max(.32, speed * .035) : .32;
        const last = this.crests.at(-1);
        if (!last) {
          this.pushCrest({ x, z, dx, dz, born: time, strength, widthScale });
        } else {
          const gap = Math.hypot(x - last.x, z - last.z);
          if (!visual && gap > spacing) {
            this.pushCrest({ x, z, dx, dz, born: time, strength, widthScale });
          } else if (visual && gap >= spacing) {
            // 낮은 프레임률이라도 한 장의 실제 이동을 여러 물마루로 잇는다.
            const n = Math.min(CREST_LIMIT, Math.floor(gap / spacing));
            for (let i = 1; i <= n; i++) {
              const along = gap * i / n;
              const k = along / gap;
              this.pushCrest({
                x: last.x + (x - last.x) * k, z: last.z + (z - last.z) * k, dx, dz,
                born: Math.max(last.born, time - (gap - along) / Math.max(.36, speed)),
                strength, widthScale,
              });
            }
          }
        }
      }
    }
    this.prevMode = walking;
    this.prevX = p.x;
    this.prevZ = p.z;
    this.prevTide = tide;

    if (walking && !structuralSupport) {
      this.sand.quad(SHADOW, p.x, 0, p.z, 0, .55, .55, .42, 1, this.displayedHeight);
    }
    if (tide > heightAt(boat.x, boat.z)) {
      const mix = clamp(visual?.mix ?? 0);
      this.spray.quad(HULL, boat.x, tide + .005, boat.z, boat.h, 1.68 * (1 - .3 * mix), 3.86, .46 * (1 - .55 * mix));
      if (!walking && !calm && visual && !visual.lowEffects && !effects?.spray) this.drawFoilSpray(time, tide, boat, visual);
    }
    this.drawSteps(time, tide, calm);
    this.drawWake(time, tide, calm);
    this.sand.finish();
    this.spray.finish();
    this.wake.finish(true);
    if(effects?.foam)this.wake.mesh.visible=false;
  }

  private pushCrest(crest: Crest) {
    if (this.crests.length >= CREST_LIMIT) this.crests.shift();
    this.crests.push(crest);
  }

  /** 양옆 수중 날개에서 퍼지는 작은 물방울. 기존 물보라 한 묶음으로 그린다. */
  private drawFoilSpray(time: number, tide: number, boat: Point & { h: number }, visual: BoatVisualState) {
    const poseTime = visual.p * 2.6;
    const unfolding = clamp(Math.min((poseTime - 1) / .15, (1.8 - poseTime) / .15));
    const speed = clamp(visual.v / 16.8);
    const strength = Math.max(.3 * unfolding, clamp(visual.mix) * speed);
    if (strength <= .01) return;
    const dx = Math.sin(boat.h), dz = Math.cos(boat.h);
    for (const side of [-1, 1]) {
      for (let i = 0; i < FOIL_DROPS / 2; i++) {
        const age = (time * 2.9 + i / (FOIL_DROPS / 2) + .19 * side + 1) % 1;
        const out = side * (1.18 + age * (1 + .8 * strength));
        const back = .45 + age * (.7 + 2.2 * speed);
        const x = boat.x + dz * out - dx * back;
        const z = boat.z - dx * out - dz * back;
        const y = tide + .04 + (.22 + .78 * strength) * 4 * age * (1 - age);
        const alpha = strength * .88 * (1 - age);
        this.spray.quad(DROP, x, y, z, 0, 0, 0, alpha);
      }
    }
  }

  private drawSteps(time: number, tide: number, calm: boolean) {
    for (let i = this.steps.length - 1; i >= 0; i--) {
      const s = this.steps[i], age = time - s.born;
      if (age > (s.splash ? .94 : 12) || (!s.splash && tide >= s.y)) {
        this.steps.splice(i, 1); // 물이 한 번 지나가면 다시 썰물이 되어도 남지 않는다.
      } else if (!s.splash) {
        const alpha = .56 * clamp((s.y - tide) / .09) * clamp((12 - age) / 5);
        this.sand.quad(PRINT, s.x, 0, s.z, s.h + s.side * .08, .114, .206, alpha, s.side, this.displayedHeight);
      } else {
        const radius = .14 + age * (.45 + .31 * s.splash);
        this.spray.quad(RIPPLE, s.x, tide + .016, s.z, s.h, radius, radius, (.94 - age) * s.splash * (calm ? .4 : .95));
        if (calm || age > .41) continue;
        for (let j = 0; j < DROPS; j++) {
          const a = j * 2.4 + s.h;
          const r = .07 + age * (1.16 - j * .11);
          const y = age * ((1.35 + j * .13) * s.splash - 4.9 * age);
          if (y > 0) this.spray.quad(DROP, s.x + Math.cos(a) * r, tide + y, s.z + Math.sin(a) * r, 0, 0, 0, .8);
        }
      }
    }
  }

  private drawWake(time: number, tide: number, calm: boolean) {
    while (this.crests.length && time - this.crests[0].born >= wakeLife) this.crests.shift();
    for (let i = 0; i < this.crests.length; i++) {
      const s = this.crests[i], age = time - s.born;
      const width = (.84 + age * (.59 + 1.01 * s.strength)) * s.widthScale;
      const opacity = s.strength * (calm ? .32 : .84) * clamp(age * 7) * (1 - age / wakeLife) * Math.min(1, i / 3);
      for (let side = -1; side <= 1; side += 2) {
        const d = (width + .85 * s.widthScale) * side;
        this.wake.vertex(s.x + s.dz * d, tide + .012, s.z - s.dx * d, d, width, opacity, WAKE);
      }
    }
  }

  dispose() {
    this.clear();
    this.group.clear();
    for (const batch of [this.sand, this.spray, this.wake]) batch.mesh.geometry.dispose();
    this.material.dispose();
  }
}
