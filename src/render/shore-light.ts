import * as THREE from 'three';
import type { SeaUniforms } from './sea-scene';
import { FAR_SHADOW_GLSL, type FarShadowUniforms } from './gfx/far-shadow';

export interface ShoreMaterialOptions { farShadow?: FarShadowUniforms; hdr?: boolean }

// 지형과 물도 같은 방향광의 그림자를 받는다. 사진의 감마 변환 전에 그림자를 적용한다.
export function shoreMaterial(sea:SeaUniforms, vertex:string, fragment:string, water=false, options:ShoreMaterialOptions={}) {
  const vertexShader = `
    #include <shadowmap_pars_vertex>
    ${vertex.replace('vW=w.xyz;', `
    vW=w.xyz;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(vW,1.);
    #endif`)}
  `;
  const shadow = `
    #include <packing>
    #include <shadowmap_pars_fragment>
    uniform float uShadow;
    float shade() {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 sc = vDirectionalShadowCoord[0];
      float blend = 1. - smoothstep(.38,.5,max(abs(sc.x-.5), abs(sc.y-.5)));
      if(blend > 0. && sc.z > 0. && sc.z < 1.){
        DirectionalLightShadow ls = directionalLightShadows[0];
        float light = getShadow(directionalShadowMap[0], ls.shadowMapSize,
          1., ls.shadowBias, ls.shadowRadius, sc);
        return mix(1., light, blend * uShadow * ${water?'.28':'.36'});
      }
    #endif
      return 1.;
    }
  `;
  let fragmentShader: string;
  if (options.hdr) {
    const shLit = `float shLit(){ return ${options.farShadow ? `min(shade(),farLit(vW,${water?'.22':'.30'}))` : 'shade()'}; }`;
    const body = fragment.replace('vec3 outc(vec3 c){', `${shLit}\nvec3 outc(vec3 c){ c *= shLit();`).replace(/\+hdrx\(/g, '+shLit()*hdrx(');
    fragmentShader = shadow + (options.farShadow ? FAR_SHADOW_GLSL : '') + body;
  } else {
    fragmentShader = options.farShadow
      ? shadow + FAR_SHADOW_GLSL + fragment.replace('vec3 outc(vec3 c){',
        `vec3 outc(vec3 c){ c *= min(shade(),farLit(vW,${water?'.22':'.30'}));`)
      : shadow + fragment.replace('vec3 outc(vec3 c){','vec3 outc(vec3 c){ c *= shade();');
  }
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent:water, depthWrite:!water,
    lights:true, uniforms:{ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...sea, ...options.farShadow },
  });
}
