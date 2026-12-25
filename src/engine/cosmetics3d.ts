// Kozmetikler: başka insan modelinden kıyafet gövdesi (aynı iskelete giydirilir) + kafaya takılan komik aksesuarlar
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cosmeticOf, decodeLoadout, type Loadout } from '../game/profile';

// ---------------- kıyafet gövdeleri ----------------
const outfitScenes = new Map<string, THREE.Group>();
const loading = new Map<string, Promise<void>>();
/** kıyafet modelini yükle (bir kez) */
export function ensureOutfit(key: string): Promise<void> {
  if (outfitScenes.has(key)) return Promise.resolve();
  let p = loading.get(key);
  if (!p) {
    p = new GLTFLoader().loadAsync(`/models/outfits/${key}.glb`).then((g: GLTF) => { outfitScenes.set(key, g.scene as THREE.Group); })
      .catch((e) => console.warn('[kıyafet] yüklenemedi', key, e));
    loading.set(key, p);
  }
  return p;
}
export const isFemale = (char: number) => char === 0;
export function bodyKey(char: number, outfit: string): string | null {
  const c = cosmeticOf(outfit); if (!c?.body) return null;
  return (isFemale(char) ? c.body.f : c.body.m) ?? null;
}
/** bu kozmetik metni için gereken kıyafet modellerini önceden yükle */
export function preloadLoadout(char: number, enc?: string): Promise<void> {
  const k = bodyKey(char, decodeLoadout(enc).outfit);
  return k ? ensureOutfit(k) : Promise.resolve();
}
export const loadoutReady = (char: number, enc?: string) => { const k = bodyKey(char, decodeLoadout(enc).outfit); return !k || outfitScenes.has(k); };

/** karakter modelinin gövdesini kıyafet gövdesiyle değiştir (kafa, saç ve yüz korunur) */
function swapBody(model: THREE.Object3D, bones: Map<string, THREE.Bone>, key: string): boolean {
  const src = outfitScenes.get(key); if (!src) return false;
  const old: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && /body|helmet|tools|stetoskop|equip/.test((m.material as THREE.Material).name)) old.push(m); });
  if (!old.length) return false;
  const host = old[0];
  src.traverse((o) => {
    const s = o as THREE.SkinnedMesh;
    if (!s.isSkinnedMesh || !/body|equip/.test((s.material as THREE.Material).name)) return;
    const sk = new THREE.Skeleton(s.skeleton.bones.map((b) => bones.get(b.name) ?? b), s.skeleton.boneInverses.map((m) => m.clone()));
    const mat = (s.material as THREE.MeshStandardMaterial).clone();
    const nm = new THREE.SkinnedMesh(s.geometry, mat);
    nm.name = 'outfit'; nm.frustumCulled = false;
    nm.position.copy(host.position); nm.quaternion.copy(host.quaternion); nm.scale.copy(host.scale);
    host.parent!.add(nm);
    nm.bind(sk, s.bindMatrix.clone());
  });
  for (const m of old) m.visible = false;
  return true;
}

// ---------------- aksesuarlar ----------------
const std = (color: string, rough = 0.4, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const M = {
  black: std('#111', 0.35), lens: std('#0a0a0c', 0.05, 0.6, { transparent: true, opacity: 0.88, side: THREE.DoubleSide }), glass: std('#cfe8ff', 0.05, 0, { transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
  gold: std('#d9a62e', 0.25, 0.95), pink: std('#ff4f9a', 0.35), red: std('#e01b1b', 0.25), skin: std('#d8a88a', 0.6), brown: std('#5a3a1e', 0.75),
  white: std('#f4f2ea', 0.6), brown2: std('#3a2412', 0.7), orange: std('#ff6a10', 0.5), tape: std('#efe9d6', 0.9), fur: std('#f7d6e4', 0.95), furIn: std('#ff9ec4', 0.9),
};
type Acc = { g: THREE.Group; spin?: THREE.Object3D; sink?: number };
/** şapkanın kafaya ne kadar geçeceği (orijin, kafa tepesinin bu kadar altına konur) */
const SINK: Record<string, number> = { party: 0.012, cowboy: 0.062, propeller: 0.046, bunny: 0.058, crown: 0.042, cone: 0.035, pot: 0.055, tophat: 0.04, duck: -0.004, viking: 0.05, unicorn: 0.058, halo: -0.045 };
/** yerel eksen: +Y yukarı, -Z yüzün baktığı yön; orijin ≈ gözlerin ortası */
export function buildEyes(id: string): Acc | null {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  const temples = (m: THREE.Material, w = 0.068) => { for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.004, 0.006, 0.1), m, s * w, 0.005, 0.05); };
  switch (id) {
    case 'nerd':
      for (const s of [-1, 1]) { add(new THREE.TorusGeometry(0.024, 0.0055, 8, 24), M.black, s * 0.032, 0, -0.005); add(new THREE.CircleGeometry(0.022, 20), M.glass, s * 0.032, 0, -0.004); }
      add(new THREE.BoxGeometry(0.02, 0.012, 0.01), M.tape, 0, 0, -0.006); temples(M.black); break;
    case 'sun':
      for (const s of [-1, 1]) { const l = add(new THREE.CircleGeometry(0.026, 24), M.lens, s * 0.033, -0.002, -0.006); l.scale.set(1.15, 0.85, 1); const r = add(new THREE.TorusGeometry(0.026, 0.0022, 6, 24), M.gold, s * 0.033, -0.002, -0.006); r.scale.set(1.15, 0.85, 1); }
      add(new THREE.BoxGeometry(0.03, 0.003, 0.003), M.gold, 0, 0.014, -0.006); temples(M.gold); break;
    case 'heart': {
      const sh = new THREE.Shape(); sh.moveTo(0, -0.022); sh.bezierCurveTo(-0.034, 0.0, -0.022, 0.03, 0, 0.012); sh.bezierCurveTo(0.022, 0.03, 0.034, 0.0, 0, -0.022);
      for (const s of [-1, 1]) add(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: false }), M.pink, s * 0.034, 0, -0.008);
      add(new THREE.BoxGeometry(0.02, 0.004, 0.004), M.pink, 0, 0.006, -0.006); temples(M.pink); break;
    }
    case 'groucho':
      for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.022, 0.006, 8, 22), M.black, s * 0.031, 0, -0.005);
      add(new THREE.SphereGeometry(0.018, 14, 12), M.skin, 0, -0.03, -0.018).scale.set(0.9, 1.1, 1.3);
      add(new THREE.CapsuleGeometry(0.008, 0.05, 4, 10), M.black, 0, -0.054, -0.012, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.005, 0.03, 4, 8), M.black, s * 0.031, 0.028, -0.008, 0, 0, Math.PI / 2 + s * 0.2);
      temples(M.black); break;
    case 'pixel':
      for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) if (!(i === 3 && j === 1)) add(new THREE.BoxGeometry(0.011, 0.011, 0.006), M.black, -0.036 + i * 0.012, 0.004 - j * 0.011, -0.008);
      add(new THREE.BoxGeometry(0.1, 0.008, 0.006), M.black, 0, 0.012, -0.008); for (const x of [-0.03, 0.03, -0.018, 0.042]) add(new THREE.BoxGeometry(0.006, 0.006, 0.002), M.white, x - 0.006, 0.006, -0.0115); temples(M.black, 0.05); break;
    case 'stache': {
      for (const sd of [-1, 1]) {
        add(new THREE.CapsuleGeometry(0.0055, 0.022, 4, 10), M.brown2, sd * 0.014, -0.046, -0.006, 0, 0, Math.PI / 2 + sd * 0.22);
        add(new THREE.TorusGeometry(0.0065, 0.0028, 6, 12, Math.PI * 1.3), M.brown2, sd * 0.031, -0.041, -0.004, 0, sd > 0 ? 0 : Math.PI, 0.6);
      }
      break;
    }
    case 'mono':
      add(new THREE.TorusGeometry(0.019, 0.0028, 8, 24), M.gold, 0.032, 0.002, -0.004);
      add(new THREE.CircleGeometry(0.018, 20), M.glass, 0.032, 0.002, -0.0035);
      for (let i = 0; i < 9; i++) add(new THREE.TorusGeometry(0.0025, 0.0008, 4, 8), M.gold, 0.048 + i * 0.0015, -0.016 - i * 0.008, 0.004 + i * 0.004, 0, i % 2 ? Math.PI / 2 : 0, 0);
      break;
    case 'cine':
      add(new THREE.BoxGeometry(0.13, 0.04, 0.003), M.white, 0, 0.002, -0.006);
      add(new THREE.PlaneGeometry(0.044, 0.026), std('#ff2020', 0.2, 0, { transparent: true, opacity: 0.75, side: THREE.DoubleSide }), -0.032, 0.002, -0.008);
      add(new THREE.PlaneGeometry(0.044, 0.026), std('#20b0ff', 0.2, 0, { transparent: true, opacity: 0.75, side: THREE.DoubleSide }), 0.032, 0.002, -0.008);
      temples(M.white); break;
    case 'snorkel': {
      const mask = add(new THREE.CapsuleGeometry(0.03, 0.05, 6, 16), std('#1d6bd8', 0.4), 0, 0.0, -0.002, 0, 0, Math.PI / 2); mask.scale.set(1, 1, 0.35);
      const gl = add(new THREE.CapsuleGeometry(0.024, 0.044, 6, 16), M.glass, 0, 0.0, -0.014, 0, 0, Math.PI / 2); gl.scale.set(1, 1, 0.12);
      add(new THREE.TorusGeometry(0.085, 0.005, 6, 24, Math.PI), std('#111', 0.5), 0, 0.0, 0.06, 0, Math.PI / 2, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 10), std('#ffcf1a', 0.4), 0.075, 0.04, 0.02, 0.1, 0, 0);
      add(new THREE.TorusGeometry(0.02, 0.007, 6, 12, Math.PI / 2), std('#ffcf1a', 0.4), 0.055, -0.04, 0.0, 0, Math.PI / 2, Math.PI);
      break;
    }
    case 'clown':
      add(new THREE.SphereGeometry(0.02, 18, 14), std('#ff1a1a', 0.15, 0, { emissive: '#400000' }), 0, -0.032, -0.03); break;
    default: return null;
  }
  return { g };
}
/** yerel eksen: orijin ≈ kafanın tepesi */
export function buildHead(id: string): Acc | null {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  let spin: THREE.Object3D | undefined;
  switch (id) {
    case 'party': {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d')!;
      for (let i = 0; i < 8; i++) { x.fillStyle = ['#ff3b6b', '#ffd23b', '#3bb4ff', '#6be05a'][i % 4]; x.fillRect(0, i * 8, 64, 8); }
      x.fillStyle = '#fff'; for (let i = 0; i < 20; i++) { x.beginPath(); x.arc(Math.random() * 64, Math.random() * 64, 2, 0, 7); x.fill(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      add(new THREE.ConeGeometry(0.06, 0.16, 20, 1, true), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, side: THREE.DoubleSide }), 0, 0.075, 0.005, 0, 0, 0.12);
      add(new THREE.SphereGeometry(0.016, 10, 8), M.white, -0.01, 0.155, 0.005);
      break;
    }
    case 'cowboy':
      add(new THREE.CylinderGeometry(0.15, 0.155, 0.012, 32), M.brown, 0, -0.005, 0);
      add(new THREE.CylinderGeometry(0.07, 0.085, 0.1, 24), M.brown, 0, 0.045, 0);
      add(new THREE.TorusGeometry(0.083, 0.008, 6, 24), std('#2a1a0a', 0.6), 0, 0.006, 0, Math.PI / 2);
      g.children[0].scale.set(1, 1, 0.82); break;
    case 'propeller': {
      add(new THREE.SphereGeometry(0.09, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), std('#3b6bff', 0.5), 0, -0.035, 0);
      for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(0.0905, 20, 10, (i * Math.PI) / 2, Math.PI / 4, 0, Math.PI / 2), [M.red, std('#ffd23b', 0.5)][i % 2], 0, -0.035, 0);
      add(new THREE.BoxGeometry(0.07, 0.006, 0.016), std('#1e3aa8', 0.5), 0, -0.04, -0.075);
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6), M.black, 0, 0.068, 0);
      const p = new THREE.Group(); p.position.set(0, 0.088, 0); g.add(p);
      for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.003, 0.022), s > 0 ? M.red : std('#ffd23b', 0.5)); b.position.x = s * 0.055; b.rotation.x = s * 0.25; p.add(b); }
      spin = p; break;
    }
    case 'bunny':
      add(new THREE.TorusGeometry(0.085, 0.006, 6, 24, Math.PI), std('#333', 0.4), 0, -0.02, 0.01);
      for (const s of [-1, 1]) { const e = add(new THREE.CapsuleGeometry(0.022, 0.12, 6, 12), M.fur, s * 0.035, 0.08, 0.0, -0.1, 0, s * -0.18); e.scale.z = 0.45; const ein = add(new THREE.CapsuleGeometry(0.013, 0.09, 6, 10), M.furIn, s * 0.035, 0.08, -0.01, -0.1, 0, s * -0.18); ein.scale.z = 0.4; }
      break;
    case 'crown':
      add(new THREE.CylinderGeometry(0.068, 0.072, 0.04, 20, 1, true), M.gold, 0, 0.005, 0).material = new THREE.MeshStandardMaterial({ color: '#d9a62e', roughness: 0.25, metalness: 0.95, side: THREE.DoubleSide });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.012, 0.04, 4), M.gold, Math.sin(a) * 0.069, 0.044, Math.cos(a) * 0.069); add(new THREE.SphereGeometry(0.007, 8, 6), [M.red, std('#2a6bff', 0.1, 0.3)][i % 2], Math.sin(a) * 0.072, 0.01, Math.cos(a) * 0.072); }
      break;
    case 'cone':
      add(new THREE.ConeGeometry(0.07, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#ff6a10', roughness: 0.5, side: THREE.DoubleSide }), 0, 0.1, 0);
      for (const [y, r] of [[0.07, 0.047], [0.125, 0.03]] as [number, number][]) add(new THREE.CylinderGeometry(r, r + 0.008, 0.024, 24, 1, true), std('#f4f4f4', 0.3, 0.2, { side: THREE.DoubleSide }), 0, y, 0);
      add(new THREE.BoxGeometry(0.17, 0.012, 0.17), std('#222', 0.6), 0, -0.004, 0);
      break;
    case 'pot':
      add(new THREE.CylinderGeometry(0.1, 0.095, 0.095, 28, 1, true), std('#b8bcc0', 0.25, 0.9, { side: THREE.DoubleSide }), 0, 0.045, 0);
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.005, 28), std('#b8bcc0', 0.25, 0.9), 0, 0.093, 0);
      for (const sd of [-1, 1]) add(new THREE.TorusGeometry(0.018, 0.005, 6, 12, Math.PI), M.black, sd * 0.105, 0.065, 0, 0, Math.PI / 2, sd * Math.PI / 2);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), M.black, 0, 0.1, 0);
      break;
    case 'tophat':
      add(new THREE.CylinderGeometry(0.075, 0.075, 0.17, 28), std('#141414', 0.5), 0, 0.085, 0);
      add(new THREE.CylinderGeometry(0.125, 0.125, 0.008, 32), std('#141414', 0.5), 0, 0.003, 0).scale.set(1, 1, 0.85);
      add(new THREE.CylinderGeometry(0.0765, 0.0765, 0.025, 28, 1, true), std('#8a1010', 0.4, 0, { side: THREE.DoubleSide }), 0, 0.022, 0);
      break;
    case 'duck': {
      const y = std('#ffd21a', 0.35);
      add(new THREE.SphereGeometry(0.055, 18, 14), y, 0, 0.04, 0.01).scale.set(1, 0.75, 1.25);
      add(new THREE.SphereGeometry(0.035, 16, 12), y, 0, 0.095, -0.03);
      add(new THREE.ConeGeometry(0.015, 0.035, 10), M.orange, 0, 0.09, -0.07, -Math.PI / 2, 0, 0).scale.set(1.4, 1, 0.5);
      for (const sd of [-1, 1]) add(new THREE.SphereGeometry(0.006, 8, 6), M.black, sd * 0.016, 0.105, -0.058);
      add(new THREE.ConeGeometry(0.02, 0.04, 8), y, 0, 0.06, 0.075, -Math.PI / 3, 0, 0);
      break;
    }
    case 'viking': {
      const metal = std('#8a8f96', 0.35, 0.85);
      add(new THREE.SphereGeometry(0.092, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, -0.035, 0);
      add(new THREE.TorusGeometry(0.092, 0.008, 6, 28), std('#6a4a20', 0.5, 0.6), 0, -0.033, 0, Math.PI / 2);
      add(new THREE.BoxGeometry(0.014, 0.075, 0.006), std('#6a4a20', 0.5, 0.6), 0, -0.07, -0.094, 0.12);
      const horn = std('#efe6cf', 0.6);
      for (const sd of [-1, 1]) {
        // yana çıkıp yukarı kıvrılan boynuz: eğri boyunca incelen halkalar
        const cv = new THREE.QuadraticBezierCurve3(new THREE.Vector3(sd * 0.08, 0.0, 0), new THREE.Vector3(sd * 0.165, 0.005, -0.01), new THREE.Vector3(sd * 0.15, 0.11, -0.025));
        const N = 12; const up = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < N; i++) {
          const t = (i + 0.5) / N, r = 0.021 * (1 - t) + 0.002;
          const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r, cv.getLength() / N * 1.15, 12), horn);
          m.position.copy(cv.getPoint(t)); m.quaternion.setFromUnitVectors(up, cv.getTangent(t)); g.add(m);
        }
      }
      break;
    }
    case 'unicorn': {
      add(new THREE.TorusGeometry(0.085, 0.006, 6, 24, Math.PI), std('#ff8ad8', 0.4), 0, -0.02, 0.01);
      const c = document.createElement('canvas'); c.width = 16; c.height = 64; const x = c.getContext('2d')!;
      ['#ff4d4d', '#ffa64d', '#ffe14d', '#5fe05a', '#4db8ff', '#b06bff'].forEach((col, i) => { x.fillStyle = col; x.fillRect(0, i * 11, 16, 11); });
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2);
      add(new THREE.ConeGeometry(0.018, 0.12, 16), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: '#331133' }), 0, 0.055, -0.065, -0.5, 0, 0);
      for (const sd of [-1, 1]) add(new THREE.ConeGeometry(0.016, 0.035, 8), std('#ffffff', 0.6), sd * 0.055, 0.035, -0.01, 0, 0, -sd * 0.4);
      break;
    }
    case 'halo': {
      const p = new THREE.Group(); g.add(p);
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 10, 36), new THREE.MeshStandardMaterial({ color: '#ffe680', emissive: '#ffd040', emissiveIntensity: 1.6, roughness: 0.3 }));
      r.rotation.x = Math.PI / 2; p.add(r); spin = p;
      break;
    }
    default: return null;
  }
  return { g, spin, sink: SINK[id] ?? 0.02 };
}

// ---------------- kafa ölçümü (gözlük/şapka her karakterin yüzüne otursun) ----------------
const headPts = new Map<number, Float32Array>();
/** kafa kemiğine bağlı yüz/saç noktaları, kemiğin yerel uzayında (karakter başına bir kez) */
function headPoints(model: THREE.Object3D, head: THREE.Bone, char: number): Float32Array {
  const c = headPts.get(char); if (c) return c;
  const out: number[] = []; const v = new THREE.Vector3(); const seen = new Set<number>();
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || !/head/.test((m.material as THREE.Material).name)) return;
    const bi = m.skeleton.bones.findIndex((b) => b.name === head.name); if (bi < 0) return;
    const g = m.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const inv = m.skeleton.boneInverses[bi].clone().multiply(m.bindMatrix);
    // yüz kemikleri (burun, çene, kaş...) kafa kemiğinin çocukları: onlara bağlı noktalar da kafaya dahil
    const headSet = new Set<number>(); m.skeleton.bones.forEach((b, k) => { let x: THREE.Object3D | null = b; while (x) { if (x.name === head.name) { headSet.add(k); break; } x = x.parent; } });
    const idx = g.index; const start = g.drawRange.start, cnt = Math.min(g.drawRange.count, idx ? idx.count : pos.count);
    const groups = g.groups.length ? g.groups : [{ start, count: cnt }];
    for (const gr of groups) for (let k = gr.start; k < gr.start + gr.count; k++) {
      const i = idx ? idx.getX(k) : k; if (seen.has(i)) continue; seen.add(i);
      let w = 0; for (let j = 0; j < 4; j++) if (headSet.has(si.getComponent(i, j))) w += sw.getComponent(i, j);
      if (w < 0.6) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(inv); out.push(v.x, v.y, v.z);
    }
  });
  const a = new Float32Array(out); headPts.set(char, a); return a;
}
/** tutucunun (karakter yönlü) uzayında: gözlük yeri ve şapka yeri */
function measureHead(model: THREE.Object3D, head: THREE.Bone, holdQ: THREE.Quaternion, holdS: number, char: number) {
  const f = isFemale(char);
  const fallback = { eyes: new THREE.Vector3(0, f ? 0.088 : 0.098, f ? -0.11 : -0.115), top: new THREE.Vector3(0, f ? 0.175 : 0.19, -0.01), eyeScale: 1, hatScale: 1 };
  const P = headPoints(model, head, char); if (P.length < 300) return fallback;
  const qi = holdQ.clone().invert(); const v = new THREE.Vector3();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < P.length; i += 3) pts.push(v.set(P[i], P[i + 1], P[i + 2]).applyQuaternion(qi).divideScalar(holdS).clone());
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const H = maxY - minY;
  // burun ucu: yüz bandında en öndeki nokta (saç perçemi ve çene hariç), orta hatta
  let nose: THREE.Vector3 | null = null;
  // (kafa kemiği tutucunun orijininde; burun ucu her insanda ~4-11 cm yukarıda — şapka siperi/topuz karışmasın)
  void H;
  for (const p of pts) if (Math.abs(p.x) < 0.012 && p.y > 0.02 && p.y < 0.085 && (!nose || p.z < nose.z)) nose = p;
  if (!nose) return fallback;
  const eyeY = nose.y + 0.03;
  // göz hizasında yüzün önü (orta hattan biraz yanda: göz çukuru değil, kaş/elmacık hizası) ve kafa genişliği
  let front = Infinity, half = 0;
  for (const p of pts) if (Math.abs(p.y - eyeY) < 0.012) { half = Math.max(half, Math.abs(p.x)); if (Math.abs(p.x) > 0.02 && Math.abs(p.x) < 0.045) front = Math.min(front, p.z); }
  if (!isFinite(front)) front = nose.z + 0.02;
  // gözlük camı: kaş/elmacık önünde, burun ucunun biraz gerisinde
  const lensZ = Math.min(front - 0.008, nose.z + 0.016);
  // kafatasının ortası: burun ucunun ~9 cm gerisi (at kuyruğu/topuz kutuyu arkaya uzatıyor)
  const zc = nose.z + 0.09;
  let top = -Infinity; for (const p of pts) if (Math.abs(p.x) < 0.03 && Math.abs(p.z - zc) < 0.045) top = Math.max(top, p.y);
  if (!isFinite(top)) top = maxY;
  return {
    eyes: new THREE.Vector3(0, eyeY, lensZ),
    // tasarım: kafa yarı genişliği ~0.075 (saplar 0.068'de)
    eyeScale: THREE.MathUtils.clamp(half / 0.074, 0.85, 1.2),
    top: new THREE.Vector3(0, top, zc),
    hatScale: THREE.MathUtils.clamp(half / 0.074, 0.9, 1.2),
  };
}

/**
 * Kozmetikleri uygula. Kıyafet modeli yüklü değilse false döner (çağıran, yüklenince yeniden kurar).
 * Dönen update: her karede çağrılır (pervane vb.)
 */
export function applyCosmetics(root: THREE.Group, model: THREE.Object3D, bones: Map<string, THREE.Bone>, char: number, enc?: string): { ready: boolean; update: (dt: number, speed: number) => void } {
  const l: Loadout = decodeLoadout(enc);
  let ready = true;
  const key = bodyKey(char, l.outfit);
  if (key) { if (!swapBody(model, bones, key)) { ready = false; ensureOutfit(key); } }
  const head = bones.get('Bip01_Head');
  const spins: THREE.Object3D[] = [];
  if (head && (l.eyes !== 'none_e' || l.head !== 'none_h')) {
    // kafa kemiğine, karakterin yönüne hizalı bir tutucu
    root.updateMatrixWorld(true);
    const hold = new THREE.Group();
    const hq = head.getWorldQuaternion(new THREE.Quaternion()), rq = root.getWorldQuaternion(new THREE.Quaternion());
    hold.quaternion.copy(hq.invert().multiply(rq));
    hold.scale.setScalar(1 / head.getWorldScale(new THREE.Vector3()).x * root.getWorldScale(new THREE.Vector3()).x);
    head.add(hold);
    const fit = measureHead(model, head, hold.quaternion, hold.scale.x, char);
    const eyes = buildEyes(l.eyes); if (eyes) { eyes.g.position.copy(fit.eyes); eyes.g.scale.setScalar(fit.eyeScale); hold.add(eyes.g); }
    const hat = buildHead(l.head); if (hat) { hat.g.position.copy(fit.top); hat.g.position.y -= (hat.sink ?? 0) * fit.hatScale; hat.g.scale.setScalar(fit.hatScale); if (hat.spin) spins.push(hat.spin); hold.add(hat.g); }
  }
  return { ready, update: (dt, speed) => { for (const s of spins) s.rotation.y += dt * (3 + speed * 8); } };
}
