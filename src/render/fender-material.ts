import type * as THREE from 'three';
import type { SeaUniforms } from './sea-scene';

// A006: a 3.6 cm transition keeps the top of the recently wetted rubber
// soft. Its upper limit is the recent highest tide, not today's nominal
// waterline plus an artificial minimum wet band.
const CONTACT_EDGE = .036;

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Reference for the material's wet and submerged masks (world metres).
 * At long distance the shader may broaden the transition inward for antialiasing.
 */
export function fenderContact(y: number, water: number, wetTop: number, edge = CONTACT_EDGE) {
  const contactTop = Math.max(water, wetTop);
  return {
    wet: 1 - smooth((y - (contactTop - edge)) / edge),
    submerged: 1 - smooth((y - (water - edge)) / edge),
  };
}

/** Keep the baked scuffs, rubber normals and galvanized hardware on the dry
 * GLB. Only alter their PBR response where the surface has met the water
 * during the last 90 game minutes. Use absolute world Y so independently
 * rotated and batched fenders share the actual tide level. */
export function fenderMaterial(m: THREE.Material, sea: SeaUniforms) {
  m.onBeforeCompile = s => {
    s.uniforms.iivFenderWater = sea.uWater;
    s.uniforms.iivFenderWetTop = sea.uWet;
    const varying = 'varying float iivFenderY;\n';
    s.vertexShader = varying + s.vertexShader.replace('#include <project_vertex>', `
      vec4 fenderPosition = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        fenderPosition = instanceMatrix * fenderPosition;
      #endif
      iivFenderY = (modelMatrix * fenderPosition).y;
      #include <project_vertex>
    `);
    s.fragmentShader = varying + 'uniform float iivFenderWater, iivFenderWetTop;\n' +
      s.fragmentShader.replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      // Apply after both PBR maps. The metalness mask distinguishes the
      // galvanized strip and bolts from the rubber in the one web material.
      float fenderEdge = max(${CONTACT_EDGE.toFixed(3)}, min(.13, fwidth(iivFenderY)));
      float contactTop = max(iivFenderWater, iivFenderWetTop);
      float fenderWet = 1. - smoothstep(contactTop-fenderEdge, contactTop, iivFenderY);
      float fenderUnder = 1. - smoothstep(iivFenderWater-fenderEdge, iivFenderWater, iivFenderY);
      float fenderSteel = smoothstep(.12,.70,metalnessFactor);
      vec3 wetTint = mix(vec3(.42,.41,.39), vec3(.72,.71,.69), fenderSteel);
      diffuseColor.rgb *= mix(vec3(1.), wetTint, fenderWet);
      // The real water plane also covers the submerged geometry.
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.016,.090,.110), .38*fenderUnder);
      roughnessFactor = mix(roughnessFactor, mix(.245,.36,fenderSteel), fenderWet);
    `);
  };
  m.customProgramCacheKey = () => 'iiv-fender-a006-pbr-v1';
}
