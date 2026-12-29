// GPU parçacık sistemleri: hareket tamamen gölgelendiricide hesaplanır (her karede işlemci yükü yok, tek çizim çağrısı).
//  - tavandan damlayan su   - bozuk lambalardan dökülen kıvılcımlar   - yerde sürünen sis bulutçukları   - lamba hareleri
import * as THREE from 'three';
import { FOG_TIME } from './volFog';

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}
function puff() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) { const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c);
}
const PR = { value: 1 };
export const setParticlePixelRatio = (v: number) => { PR.value = v; };

function points(n: number, attrs: Record<string, Float32Array | number[]>, mat: THREE.ShaderMaterial) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(v instanceof Float32Array ? v : new Float32Array(v), v.length / n));
  const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = 3; return p;
}

/** tavandan zemine düşen su damlaları (+ yerde minik sıçrama parlaması) */
export function drips(spots: { x: number; z: number; top: number; floor: number }[], perSpot = 3) {
  const n = spots.length * perSpot; const a0 = new Float32Array(n * 4), a1 = new Float32Array(n * 2);
  spots.forEach((s, i) => { for (let k = 0; k < perSpot; k++) { const j = i * perSpot + k; a0.set([s.x + (Math.random() - 0.5) * 0.4, s.top, s.z + (Math.random() - 0.5) * 0.4, s.floor], j * 4); a1.set([Math.random() * 10, 1.6 + Math.random() * 3.5], j * 2); } });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: FOG_TIME, uTex: { value: softDot() }, uPR: PR },
    vertexShader: /* glsl */`
      attribute vec4 a0; attribute vec2 a1; uniform float uTime; uniform float uPR; varying float vA; varying float vSplash;
      void main() {
        float per = a1.y, t = mod(uTime + a1.x, per);
        float hang = per - 0.9;                   // damla tavanda büyür, sonra düşer
        float fall = max(0.0, t - hang);
        float y = a0.y - 0.5 * 9.8 * fall * fall;
        vSplash = 0.0;
        if (y < a0.w) { y = a0.w + 0.01; vSplash = 1.0 - clamp((t - hang - sqrt(2.0 * (a0.y - a0.w) / 9.8)) * 6.0, 0.0, 1.0); }
        vec4 mv = modelViewMatrix * vec4(a0.x, y, a0.z, 1.0);
        gl_Position = projectionMatrix * mv;
        float grow = t < hang ? t / hang : 1.0;
        vA = fall > 0.0 ? 1.0 : grow * 0.8;
        gl_PointSize = (vSplash > 0.0 ? 10.0 * vSplash : 3.0 + grow * 1.5) * uPR * (6.0 / -mv.z);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; varying float vA; varying float vSplash;
      void main() { vec4 c = texture2D(uTex, gl_PointCoord); float a = c.a * (vSplash > 0.0 ? vSplash * 0.5 : vA * 0.7); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.75, 0.85, 0.9), a); }`,
    transparent: true, depthWrite: false,
  });
  return points(n, { a0, a1 }, mat);
}

/** bozuk lambadan ara ara dökülen kıvılcım demeti (yerçekimi, sönme) */
export function sparks(spots: { x: number; y: number; z: number }[], per = 22) {
  const n = spots.length * per; const a0 = new Float32Array(n * 3), a1 = new Float32Array(n * 4);
  spots.forEach((s, i) => { const off = Math.random() * 20; for (let k = 0; k < per; k++) { const j = i * per + k; a0.set([s.x, s.y, s.z], j * 3); const ang = Math.random() * 6.283, sp = 0.4 + Math.random() * 1.6; a1.set([Math.cos(ang) * sp, Math.random() * 1.2, Math.sin(ang) * sp, off], j * 4); } });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: FOG_TIME, uTex: { value: softDot() }, uPR: PR },
    vertexShader: /* glsl */`
      attribute vec4 a1; attribute vec3 a0; uniform float uTime; uniform float uPR; varying float vLife;
      void main() {
        float per = 9.0, t = mod(uTime + a1.w, per);     // 9 sn'de bir patlama, 1.2 sn sürer
        vLife = 1.0 - t / 1.2;
        vec3 p = a0 + vec3(a1.x, a1.y, a1.z) * t; p.y -= 4.9 * t * t;
        if (p.y < 0.02) { p.y = 0.02; }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = vLife > 0.0 ? (2.0 + 3.0 * vLife) * uPR * (6.0 / -mv.z) : 0.0;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; varying float vLife;
      void main() { if (vLife <= 0.0) discard; float a = texture2D(uTex, gl_PointCoord).a * vLife; gl_FragColor = vec4(1.0, 0.72 + 0.2 * vLife, 0.35, a) * 2.0; }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return points(n, { a0, a1 }, mat);
}

/** yerde sürünen sis bulutçukları (yumuşak, büyük, yavaş) */
export function groundMist(area: { x0: number; z0: number; x1: number; z1: number }[], count: number, color = '#8a9aa0') {
  const a0 = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { const r = area[Math.floor(Math.random() * area.length)]; a0.set([r.x0 + Math.random() * (r.x1 - r.x0), 0.25 + Math.random() * 0.5, r.z0 + Math.random() * (r.z1 - r.z0), Math.random() * 100], i * 4); }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: FOG_TIME, uTex: { value: puff() }, uPR: PR, uCol: { value: new THREE.Color(color) }, uOp: { value: 0.09 } },
    vertexShader: /* glsl */`
      attribute vec4 a0; uniform float uTime; uniform float uPR; varying float vRot; varying float vFade;
      void main() {
        vec3 p = a0.xyz + vec3(sin(uTime * 0.05 + a0.w) * 0.8, sin(uTime * 0.3 + a0.w) * 0.05, cos(uTime * 0.04 + a0.w * 1.3) * 0.8);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vRot = uTime * 0.03 + a0.w; vFade = smoothstep(1.5, 4.0, -mv.z) * (1.0 - smoothstep(10.0, 16.0, -mv.z));
        gl_PointSize = 950.0 * uPR / -mv.z;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform vec3 uCol; uniform float uOp; varying float vRot; varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), co = cos(vRot); c = mat2(co, -s, s, co) * c + 0.5;
        float a = texture2D(uTex, c).a * uOp * vFade; if (a < 0.004) discard; gl_FragColor = vec4(uCol, a);
      }`,
    transparent: true, depthWrite: false,
  });
  const p = points(count, { a0 }, mat); p.userData.op = mat.uniforms.uOp; return p;
}

/** lamba hareleri: sisli havada parlak lambanın etrafında yumuşak ışık halesi; parlaklık her karede verilir */
export function halos(pos: { x: number; y: number; z: number }[], color = '#dff6ea') {
  const n = pos.length; const a0 = new Float32Array(n * 3), lv = new Float32Array(n).fill(1);
  pos.forEach((p, i) => a0.set([p.x, p.y, p.z], i * 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: softDot() }, uPR: PR, uCol: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
      attribute vec3 a0; attribute float lv; uniform float uPR; varying float vL;
      void main() { vec4 mv = modelViewMatrix * vec4(a0, 1.0); gl_Position = projectionMatrix * mv; vL = lv; gl_PointSize = lv > 0.02 ? 700.0 * uPR / -mv.z : 0.0; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform vec3 uCol; varying float vL;
      void main() { float a = texture2D(uTex, gl_PointCoord).a; a = a * a * 0.16 * vL; if (a < 0.003) discard; gl_FragColor = vec4(uCol * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = points(n, { a0, lv }, mat);
  return { points: p, set(i: number, v: number) { lv[i] = v; }, commit() { (p.geometry.attributes.lv as THREE.BufferAttribute).needsUpdate = true; } };
}

/** el feneri hacim ışını: sisli havada görünen koni (duvara çarpınca kısalır) */
export function flashBeam() {
  const len = 1;
  const geo = new THREE.CylinderGeometry(0.03, 0.55, len, 24, 6, true); geo.translate(0, -len / 2, 0); geo.rotateX(Math.PI / 2);   // -z yönüne uzanır
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: FOG_TIME, uI: { value: 0 } },
    vertexShader: /* glsl */`
      varying float vT; varying vec3 vN; varying vec3 vV;
      void main() { vT = clamp(-position.z, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uI; uniform float uTime; varying float vT; varying vec3 vN; varying vec3 vV;
      float h(float x) { return fract(sin(x) * 43758.5453); }
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);      // kenarlar yumuşak
        float along = pow(1.0 - vT, 1.6) * smoothstep(0.0, 0.06, vT);
        float dust = 0.85 + 0.15 * sin(vT * 40.0 - uTime * 1.3);
        float a = uI * edge * along * dust * 0.16;
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4;
  return { mesh: m, uI: mat.uniforms.uI };
}
