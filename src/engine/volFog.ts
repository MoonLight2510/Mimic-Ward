// Hacimsel görünümlü sis: yere yakın yoğunlaşan (yükseklik sisi) ve havada yavaşça sürüklenen, düzensiz yoğunluklu sis.
// Ek çizim yok: Three.js'in sis parçacıklarını (ShaderChunk) değiştirir, her malzeme otomatik kullanır.
import * as THREE from 'three';

export const FOG_TIME = { value: 0 };
let installed = false;

export function installVolumetricFog(lite: boolean) {
  if (installed) return; installed = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
  C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  // görünüş uzayından dünyaya (dönme matrisi dik → tersi = devriği)
  vFogWorld = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
  C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform float uFogTime;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  float fogHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float fogNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fogHash(i), fogHash(i + vec3(1,0,0)), f.x), mix(fogHash(i + vec3(0,1,0)), fogHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(fogHash(i + vec3(0,0,1)), fogHash(i + vec3(1,0,1)), f.x), mix(fogHash(i + vec3(0,1,1)), fogHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
#endif`;
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fh = vFogWorld.y;
    ${lite
      ? 'float fn = 0.5;'
      : 'vec3 fq = vFogWorld * 0.3 + vec3(uFogTime * 0.11, uFogTime * 0.025, uFogTime * 0.06); float fn = fogNoise(fq) * 0.65 + fogNoise(fq * 2.3 + 7.1) * 0.35;'}
    // yere yakın daha yoğun, havada düzensiz bulutçuklar
    float fdens = fogDensity * (0.74 + 0.56 * fn) * (1.0 + 0.75 * exp(-max(fh, 0.0) * 1.6));
    float fogFactor = 1.0 - exp(- fdens * fdens * vFogDepth * vFogDepth);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;
  // tüm malzemelere ortak zaman (kendi onBeforeCompile'ı olmayanlar)
  const proto = THREE.Material.prototype as unknown as { onBeforeCompile: (s: { uniforms: Record<string, unknown> }) => void };
  proto.onBeforeCompile = function (shader) { shader.uniforms.uFogTime = FOG_TIME; };
}
