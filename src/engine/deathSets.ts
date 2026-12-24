// Ölüm sahneleri için dekor ve efektler: morg (krematoryum fırını), ateş, kan, benzin, testere
import * as THREE from 'three';
import { decalTexture, floorTexture, metalTexture, signTexture, wallTexture } from './textures';

/** Morg haritanın dışında, uzakta kurulur (sis haritayı gizler) */
export const MORGUE = new THREE.Vector3(-110, 0, 0);

let _glow: THREE.Texture | null = null;
function glow() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!; const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); return _glow;
}
function brickTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#2a2420'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 5; x++) {
    const ox = (y % 2) * 26; const v = 60 + Math.random() * 40;
    g.fillStyle = `rgb(${v + 30},${v * 0.6},${v * 0.45})`; g.fillRect(x * 52 + ox - 26, y * 16 + 1, 50, 14);
  }
  // is
  const gr = g.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export interface MorgueSet {
  root: THREE.Group;
  ovenDoor: THREE.Mesh; tray: THREE.Group;
  tables: THREE.Vector3[];            // masa üst merkezleri (dünya)
  w(x: number, y: number, z: number): THREE.Vector3;   // yerel → dünya
  update(t: number): void;
  dispose(): void;
  /** lambaların parlaklık çarpanı (fırının içindeyken söner) */
  lampScale: number;
}

export function buildMorgue(bank?: LightBank): MorgueSet {
  const root = new THREE.Group(); root.position.copy(MORGUE);
  const w = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).add(MORGUE);
  const wt = wallTexture(31), ft = floorTexture(32), mt = metalTexture(33, '#8a9091');
  const rep = (t: THREE.Texture, x: number, y: number) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const wallM = (rx: number) => new THREE.MeshStandardMaterial({ map: rep(wt.map, rx, 1), bumpMap: rep(wt.bump, rx, 1), bumpScale: 2, color: '#b9c4b4', roughness: 0.85 });
  const steel = new THREE.MeshStandardMaterial({ map: mt.map, bumpMap: mt.bump, bumpScale: 1.5, color: '#c4cacb', roughness: 0.35, metalness: 0.8 });
  const darkSteel = new THREE.MeshStandardMaterial({ map: mt.map, color: '#55595a', roughness: 0.5, metalness: 0.7 });
  const box = (sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); root.add(b); return b; };
  const H = 2.9;
  // zemin ve tavan
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 24), new THREE.MeshStandardMaterial({ map: rep(ft.map, 4, 9), bumpMap: rep(ft.bump, 4, 9), roughness: 0.45, color: '#c8ccc4' }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 5); root.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 24), new THREE.MeshStandardMaterial({ color: '#4a4f4a', roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, 5); root.add(ceil);
  // koridor (z 4..16) ve oda (z -6..4)
  box(0.2, H, 12, wallM(4), -1.3, H / 2, 10); box(0.2, H, 12, wallM(4), 1.3, H / 2, 10); box(2.6, H, 0.2, wallM(1), 0, H / 2, 16.1);
  box(0.2, H, 10, wallM(4), -4.6, H / 2, -1); box(0.2, H, 10, wallM(4), 4.6, H / 2, -1);
  box(3.3, H, 0.2, wallM(1), -2.95, H / 2, 4); box(3.3, H, 0.2, wallM(1), 2.95, H / 2, 4);
  // arka duvar: tuğla, ortasında fırın ağzı (x -0.5..0.5, y 0.75..1.5)
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 });
  (brick.map as THREE.Texture).repeat.set(3, 2);
  box(4.1, H, 0.4, brick, -2.55, H / 2, -6.2); box(4.1, H, 0.4, brick, 2.55, H / 2, -6.2);
  box(1.0, 0.75, 0.4, brick, 0, 0.375, -6.2); box(1.0, H - 1.5, 0.4, brick, 0, 1.5 + (H - 1.5) / 2, -6.2);
  // fırın çerçevesi ve iç hazne
  box(1.2, 0.08, 0.1, darkSteel, 0, 1.54, -5.98); box(1.2, 0.08, 0.1, darkSteel, 0, 0.71, -5.98);
  box(0.08, 0.9, 0.1, darkSteel, -0.56, 1.12, -5.98); box(0.08, 0.9, 0.1, darkSteel, 0.56, 1.12, -5.98);
  const soot = new THREE.MeshStandardMaterial({ color: '#120d0b', roughness: 1, side: THREE.BackSide });
  const ch = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 2.6), soot); ch.position.set(0, 1.125, -7.7); root.add(ch);
  for (let i = 0; i < 6; i++) for (const sx of [-0.42, 0.42]) box(0.05, 0.05, 0.05, darkSteel, sx, 0.8, -6.7 - i * 0.35);
  // giyotin kapak (raylı)
  const ovenDoor = box(1.04, 0.8, 0.06, darkSteel, 0, 2.05, -5.92);
  box(0.06, 2.2, 0.08, darkSteel, -0.6, 1.6, -5.94); box(0.06, 2.2, 0.08, darkSteel, 0.6, 1.6, -5.94);
  // fırın tepsisi (makaralı)
  const tray = new THREE.Group(); root.add(tray);
  const tp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 2.1), steel); tray.add(tp);
  for (let i = 0; i < 7; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 8), darkSteel); r.rotation.z = Math.PI / 2; r.position.set(0, -0.04, -0.95 + i * 0.32); tray.add(r); }
  tray.position.set(0, 0.8, -4.9);
  // tepsi rayları ve ayak
  box(0.05, 0.05, 3.6, darkSteel, -0.36, 0.74, -5.6); box(0.05, 0.05, 3.6, darkSteel, 0.36, 0.74, -5.6);
  box(0.05, 0.74, 0.05, darkSteel, -0.36, 0.37, -3.85); box(0.05, 0.74, 0.05, darkSteel, 0.36, 0.37, -3.85);
  // morg çekmeceleri (sol duvar)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const z = -4.6 + c * 1.05, y = 0.45 + r * 0.75;
    box(0.06, 0.66, 0.95, steel, -4.47, y, z);
    box(0.04, 0.05, 0.3, darkSteel, -4.42, y + 0.18, z);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshStandardMaterial({ color: '#d9d2bd', roughness: 1 }));
    lab.position.set(-4.43, y - 0.15, z); lab.rotation.y = Math.PI / 2; root.add(lab);
  }
  // açık çekmece: çarşaf altında bir beden
  box(0.9, 0.05, 0.6, steel, -3.95, 1.15, -0.4);
  const sheet = new THREE.MeshStandardMaterial({ color: '#cfcab8', roughness: 1 });
  const lump = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.55, 6, 12), sheet); lump.rotation.z = Math.PI / 2; lump.scale.set(1, 1, 0.65); lump.position.set(-3.95, 1.27, -0.4); root.add(lump);
  const foot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: '#9a9488', roughness: 0.6 })); foot.position.set(-3.45, 1.24, -0.4); root.add(foot);
  // otopsi masaları (4)
  const tables: THREE.Vector3[] = [];
  [-3, -1, 1, 3].forEach((x, i) => {
    const z = 0.2;
    box(0.82, 0.05, 2.0, steel, x, 0.9, z);
    box(0.86, 0.06, 0.04, steel, x, 0.93, z - 1.0); box(0.86, 0.06, 0.04, steel, x, 0.93, z + 1.0);
    box(0.1, 0.88, 0.1, darkSteel, x, 0.44, z - 0.6); box(0.1, 0.88, 0.1, darkSteel, x, 0.44, z + 0.6);
    box(0.5, 0.05, 1.3, darkSteel, x, 0.15, z);
    // kayışlar
    for (const dz of [-0.55, 0.05, 0.6]) box(0.86, 0.015, 0.07, new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.8 }), x, 0.94, z + dz);
    tables.push(w(x, 0.93, z));
    if (i === 1 || i === 3) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshStandardMaterial({ map: decalTexture('blood', 40 + i), transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
      d.rotation.x = -Math.PI / 2; d.position.set(x + 0.2, 0.004, z + 0.6); root.add(d);
    }
  });
  // koridorda sürüklenme izi
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 14), new THREE.MeshStandardMaterial({ map: decalTexture('blood', 77), transparent: true, opacity: 0.8, depthWrite: false, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 }));
  trail.rotation.x = -Math.PI / 2; trail.position.set(0.1, 0.004, 6); root.add(trail);
  // tabela
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.32), new THREE.MeshBasicMaterial({ map: signTexture('MORG', 'room'), transparent: true }));
  sign.position.set(-1.19, 2.1, 6.5); sign.rotation.y = Math.PI / 2; root.add(sign);
  // floresanlar
  const lamps: { l: THREE.PointLight; m: THREE.MeshStandardMaterial; base: number; ph: number }[] = [];
  // en önemli 3 lambada gerçek ışık var (ödünç), diğerleri yalnızca parlıyor
  for (const [x, z, b, real] of [[0, 8, 30, 1], [-1, -0.5, 45, 1], [0.8, -4.6, 26, 1], [0, 13, 0, 0], [2, 2.5, 0, 0]] as const) {
    const m = new THREE.MeshStandardMaterial({ color: '#dfeee4', emissive: '#cfeadb', emissiveIntensity: 1.6 });
    box(1.2, 0.05, 0.18, m, x, H - 0.03, z);
    const l = real && bank ? bank.take('#cfe8dc', 13, 1.5) : new THREE.PointLight();
    l.position.set(x, H - 0.25, z); if (real && bank) root.add(l);
    lamps.push({ l, m, base: b, ph: Math.random() * 10 });
  }
  return {
    root, ovenDoor, tray, tables, w, lampScale: 1,
    update(t) {
      for (const L of lamps) {
        const fl = (Math.sin(t * 13 + L.ph) > 0.93 || Math.random() < 0.02 ? 0.15 : 1) * this.lampScale;
        L.l.intensity = L.base * fl; L.m.emissiveIntensity = 1.6 * fl;
      }
    },
    dispose() { root.removeFromParent(); },
  };
}

// ---------------- parçacıklar ----------------
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number }

/** Oyundaki hazır ışık havuzundan ışık ödünç verir (ışık sayısı değişirse tüm gölgelendiriciler yeniden derlenir → donma) */
export interface LightBank { take(color: string, distance: number, decay: number): THREE.PointLight }

let _flameTex: THREE.Texture | null = null, _smokeTex: THREE.Texture | null = null;
/** alev dili: altı geniş, üstü sivri, içi gürültülü */
function flameTex() {
  if (_flameTex) return _flameTex;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  const id = g.createImageData(S, S);
  const h = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
  };
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = px / S * 2 - 1, y = 1 - py / S;          // y: 0 alt, 1 üst
    const n = vn(px / 10, py / 7) * 0.6 + vn(px / 4, py / 3) * 0.4;
    const w = 0.5 * Math.pow(Math.max(0, 1 - y), 0.75) * (0.75 + n * 0.4) + 0.02;
    const edge = Math.max(0, 1 - Math.abs(x + (n - 0.5) * 0.25 * y) / w);
    const v = Math.pow(edge, 1.4) * Math.min(1, y * 6) * (0.65 + n * 0.5);
    const o = (py * S + px) * 4; const b = Math.min(255, v * 300);
    id.data[o] = id.data[o + 1] = id.data[o + 2] = b; id.data[o + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  _flameTex = new THREE.CanvasTexture(c); return _flameTex;
}
function smokeTex() {
  if (_smokeTex) return _smokeTex;
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) {
    const x = 16 + Math.random() * 32, y = 16 + Math.random() * 32, r = 8 + Math.random() * 14;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  _smokeTex = new THREE.CanvasTexture(c); return _smokeTex;
}
const FIRE_VS = `
attribute float aSize; attribute float aLife; attribute float aSeed;
uniform float uScale;
varying float vLife; varying float vSeed;
void main() {
  vLife = aLife; vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(512.0, aSize * uScale / max(0.05, -mv.z));
}`;
const FIRE_FS = `
uniform sampler2D uTex; uniform float uSmoke;
varying float vLife; varying float vSeed;
void main() {
  vec2 uv = gl_PointCoord;
  float a = (vSeed - 0.5) * (uSmoke > 0.5 ? 6.0 : 0.5);
  uv -= 0.5; uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv; uv += 0.5;
  float m = texture2D(uTex, uv).r;
  if (uSmoke > 0.5) {
    float f = smoothstep(0.0, 0.25, vLife) * (1.0 - smoothstep(0.5, 1.0, vLife));
    gl_FragColor = vec4(vec3(0.05, 0.045, 0.04), m * f * 0.55);
  } else {
    vec3 c1 = vec3(1.0, 0.92, 0.65), c2 = vec3(1.0, 0.45, 0.08), c3 = vec3(0.55, 0.06, 0.01);
    vec3 col = vLife < 0.3 ? mix(c1, c2, vLife / 0.3) : mix(c2, c3, (vLife - 0.3) / 0.7);
    float f = smoothstep(0.0, 0.1, vLife) * (1.0 - smoothstep(0.5, 1.0, vLife));
    gl_FragColor = vec4(col * 1.25, m * f * 0.85);
  }
  if (gl_FragColor.a < 0.004) discard;
}`;
interface FP extends P { size: number; seed: number }
class Particles {
  points: THREE.Points; ps: FP[] = [];
  private mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Scene, private N: number, smoke: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    for (const a of ['aSize', 'aLife', 'aSeed']) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(N), 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: smoke ? smokeTex() : flameTex() }, uScale: { value: 500 }, uSmoke: { value: smoke ? 1 : 0 } },
      vertexShader: FIRE_VS, fragmentShader: FIRE_FS, transparent: true, depthWrite: false,
      blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    this.points.renderOrder = smoke ? 2 : 3;
    const v = new THREE.Vector2();
    this.points.onBeforeRender = (r, _s, cam) => {
      const pc = cam as THREE.PerspectiveCamera;
      this.mat.uniforms.uScale.value = r.getDrawingBufferSize(v).y * 0.5 / Math.tan(THREE.MathUtils.degToRad(pc.fov ?? 60) / 2);
    };
    scene.add(this.points);
  }
  write(sizeAt: (p: FP, k: number) => number) {
    const g = this.points.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute, sz = g.attributes.aSize as THREE.BufferAttribute, lf = g.attributes.aLife as THREE.BufferAttribute, sd = g.attributes.aSeed as THREE.BufferAttribute;
    let j = 0;
    for (const p of this.ps) { const k = p.life / p.max; pos.setXYZ(j, p.x, p.y, p.z); sz.setX(j, sizeAt(p, k)); lf.setX(j, k); sd.setX(j, p.seed); j++; }
    for (let i = j; i < this.N; i++) { pos.setXYZ(i, 0, -50, 0); sz.setX(i, 0); }
    pos.needsUpdate = sz.needsUpdate = lf.needsUpdate = sd.needsUpdate = true;
  }
  dispose() { this.points.removeFromParent(); this.points.geometry.dispose(); this.mat.dispose(); }
}

/** alev: alev dilleri + közler + koyu duman + titreyen ışık */
export class FireFX {
  light: THREE.PointLight;
  private flames: Particles; private smoke: Particles;
  emitters: { c: THREE.Vector3; r: number; rate: number }[] = [];
  intensity = 0;
  constructor(scene: THREE.Scene, private size = 0.3, bank?: LightBank) {
    this.flames = new Particles(scene, 600, false);
    this.smoke = new Particles(scene, 160, true);
    this.light = bank ? bank.take('#ff7a2a', 14, 1.4) : new THREE.PointLight('#ff7a2a', 0, 14, 1.4);
  }
  update(dt: number, t: number) {
    const F = this.flames.ps, S = this.smoke.ps;
    for (const e of this.emitters) {
      let n = e.rate * dt * this.intensity;
      while (n > 0 && F.length < 600) {
        if (n < 1 && Math.random() > n) break;
        n--;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * e.r;
        const ember = Math.random() < 0.06;
        F.push({
          x: e.c.x + Math.cos(a) * r, y: e.c.y + Math.random() * 0.06, z: e.c.z + Math.sin(a) * r,
          vx: (Math.random() - 0.5) * (ember ? 0.8 : 0.25), vy: ember ? 1.6 + Math.random() * 1.5 : 0.7 + Math.random() * 0.9, vz: (Math.random() - 0.5) * (ember ? 0.8 : 0.25),
          life: 0, max: ember ? 1.4 + Math.random() : 0.45 + Math.random() * 0.5, size: ember ? this.size * 0.07 : this.size * (0.7 + Math.random() * 0.6), seed: Math.random(),
        });
        if (Math.random() < 0.12 && S.length < 160) S.push({ x: e.c.x + (Math.random() - 0.5) * e.r, y: e.c.y + 0.5, z: e.c.z + (Math.random() - 0.5) * e.r, vx: (Math.random() - 0.5) * 0.2, vy: 0.5 + Math.random() * 0.4, vz: (Math.random() - 0.5) * 0.2, life: 0, max: 2 + Math.random() * 1.5, size: this.size * 1.6, seed: Math.random() });
      }
    }
    let cx = 0, cy = 0, cz = 0;
    for (const L of [F, S]) for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; p.life += dt; if (p.life > p.max) L.splice(i, 1); }
    for (const p of F) {
      // yukarı çekilen, yalpalayan diller
      p.vx += (Math.random() - 0.5) * dt * 2.5 + Math.sin(t * 7 + p.seed * 20) * dt * 0.6; p.vz += (Math.random() - 0.5) * dt * 2.5;
      p.vy += dt * 0.8;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      cx += p.x; cy += p.y; cz += p.z;
    }
    for (const p of S) { p.x += p.vx * dt + Math.sin(t + p.seed * 9) * dt * 0.1; p.y += p.vy * dt; p.z += p.vz * dt; }
    this.flames.write((p, k) => (p.size < this.size * 0.1 ? p.size : p.size * (0.55 + Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.6)));
    this.smoke.write((p, k) => p.size * (0.6 + k * 1.6));
    const j = F.length;
    if (j) this.light.position.set(cx / j, cy / j + 0.2, cz / j);
    const fl = 0.75 + Math.sin(t * 17) * 0.12 + Math.sin(t * 31 + 1) * 0.08 + Math.random() * 0.12;
    this.light.intensity = this.intensity * 9 * fl * Math.min(1, j / 60);
  }
  dispose() { this.flames.dispose(); this.smoke.dispose(); this.light.intensity = 0; }
}

/** kan / benzin: yerçekimli damlalar, yere düşünce leke */
export class DropFX {
  points: THREE.Points;
  private ps: P[] = []; private N = 700;
  private decals: THREE.Mesh[] = []; private decalMat: THREE.Material | null;
  floorY = 0;
  constructor(private scene: THREE.Scene, color: string, size = 0.045, private stain = true, opacity = 1) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 3), 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, color, map: glow(), transparent: true, opacity, depthWrite: false, alphaTest: 0.05 }));
    this.points.frustumCulled = false; scene.add(this.points);
    this.decalMat = stain ? new THREE.MeshStandardMaterial({ map: decalTexture('blood', 91), color, transparent: true, depthWrite: false, roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -3 }) : null;
  }
  spray(o: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, spread = 0.5) {
    for (let i = 0; i < n && this.ps.length < this.N; i++) {
      const s = speed * (0.5 + Math.random() * 0.7);
      this.ps.push({ x: o.x, y: o.y, z: o.z, vx: (dir.x + (Math.random() - 0.5) * spread) * s, vy: (dir.y + (Math.random() - 0.5) * spread) * s, vz: (dir.z + (Math.random() - 0.5) * spread) * s, life: 0, max: 3 });
    }
  }
  update(dt: number) {
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    let j = 0;
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.life += dt;
      if (p.y <= this.floorY || p.life > p.max) {
        if (this.stain && p.y <= this.floorY && Math.random() < 0.08 && this.decals.length < 40) {
          const d = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.decalMat!); const s = 0.12 + Math.random() * 0.3;
          d.scale.set(s, s, 1); d.rotation.set(-Math.PI / 2, 0, Math.random() * 6); d.position.set(p.x, this.floorY + 0.005 + this.decals.length * 0.0004, p.z);
          this.scene.add(d); this.decals.push(d);
        }
        this.ps.splice(i, 1);
      }
    }
    for (const p of this.ps) pos.setXYZ(j++, p.x, p.y, p.z);
    for (let i = j; i < this.N; i++) pos.setXYZ(i, 0, -50, 0);
    pos.needsUpdate = true;
  }
  dispose() { this.points.removeFromParent(); this.decals.forEach((d) => d.removeFromParent()); }
}

// ---------------- eşyalar ----------------
/** paslı, kanlı daire testere */
export function buildSaw(): { group: THREE.Group; blade: THREE.Object3D } {
  const g = new THREE.Group();
  const mt = metalTexture(81, '#7d6e60');
  const rust = new THREE.MeshStandardMaterial({ map: mt.map, bumpMap: mt.bump, bumpScale: 2, roughness: 0.55, metalness: 0.7, color: '#b6a28e' });
  const blade = new THREE.Group(); g.add(blade);
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.01, 40), rust); disk.rotation.x = Math.PI / 2; blade.add(disk);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2; const t = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 4), rust);
    t.position.set(Math.cos(a) * 0.275, Math.sin(a) * 0.275, 0); t.rotation.z = a - Math.PI / 2 + 0.5; blade.add(t);
  }
  const blood = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24, 0, 2.2), new THREE.MeshStandardMaterial({ color: '#3a0303', roughness: 0.15, side: THREE.DoubleSide }));
  blood.position.z = 0.007; blade.add(blood);
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2a28', roughness: 0.6, metalness: 0.5 });
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 16), dark); motor.rotation.x = Math.PI / 2; motor.position.z = 0.1; g.add(motor);
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.06, 32, 1, true, 0, Math.PI), dark); guard.rotation.x = Math.PI / 2; guard.position.z = 0.02; g.add(guard);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), dark); handle.position.set(0, -0.1, 0.18); handle.rotation.x = 0.4; g.add(handle);
  return { group: g, blade };
}
/** kırmızı benzin bidonu */
export function buildJerrycan(): THREE.Group {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#8d1a12', roughness: 0.45, metalness: 0.3 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.26), red); g.add(b);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), red); h.position.set(0, 0.19, 0.03); h.rotation.y = Math.PI / 2; g.add(h);
  const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.14, 8), new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.6 }));
  sp.position.set(0, 0.2, -0.12); sp.rotation.x = -0.7; g.add(sp);
  const tip = new THREE.Object3D(); tip.name = 'spout'; tip.position.set(0, 0.25, -0.17); g.add(tip);
  return g;
}
/** yanan kibrit */
export function buildMatch(bank?: LightBank): { group: THREE.Group; light: THREE.PointLight; flame: THREE.Sprite } {
  const g = new THREE.Group();
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.006), new THREE.MeshStandardMaterial({ color: '#c9a66b' })); g.add(st);
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: '#ffb050', blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.position.y = 0.05; flame.scale.set(0.05, 0.08, 1); g.add(flame);
  const light = bank ? bank.take('#ff9a40', 4, 1.5) : new THREE.PointLight(); light.intensity = 0; light.position.set(0, 0.06, 0); g.add(light);
  return { group: g, light, flame };
}
/** oyuncuları birbirine bağlayan ip halkası */
export function ropeRing(r: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 40), new THREE.MeshStandardMaterial({ color: '#8a7550', roughness: 0.95 }));
  m.rotation.x = Math.PI / 2; return m;
}
