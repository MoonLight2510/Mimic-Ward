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
  black: std('#111', 0.35), lens: std('#0a0a0c', 0.05, 0.6, { transparent: true, opacity: 0.85 }), glass: std('#cfe8ff', 0.05, 0, { transparent: true, opacity: 0.25 }),
  gold: std('#d9a62e', 0.25, 0.95), pink: std('#ff4f9a', 0.35), red: std('#e01b1b', 0.25), skin: std('#d8a88a', 0.6), brown: std('#5a3a1e', 0.75),
  white: std('#f4f2ea', 0.6), tape: std('#efe9d6', 0.9), fur: std('#f7d6e4', 0.95), furIn: std('#ff9ec4', 0.9),
};
type Acc = { g: THREE.Group; spin?: THREE.Object3D };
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
      add(new THREE.TorusGeometry(0.085, 0.006, 6, 24, Math.PI), std('#333', 0.4), 0, -0.02, 0.01, 0, Math.PI / 2, 0);
      for (const s of [-1, 1]) { const e = add(new THREE.CapsuleGeometry(0.022, 0.12, 6, 12), M.fur, s * 0.035, 0.08, 0.0, -0.1, 0, s * -0.18); e.scale.z = 0.45; const ein = add(new THREE.CapsuleGeometry(0.013, 0.09, 6, 10), M.furIn, s * 0.035, 0.08, -0.01, -0.1, 0, s * -0.18); ein.scale.z = 0.4; }
      break;
    case 'crown':
      add(new THREE.CylinderGeometry(0.068, 0.072, 0.04, 20, 1, true), M.gold, 0, 0.005, 0).material = new THREE.MeshStandardMaterial({ color: '#d9a62e', roughness: 0.25, metalness: 0.95, side: THREE.DoubleSide });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.012, 0.04, 4), M.gold, Math.sin(a) * 0.069, 0.044, Math.cos(a) * 0.069); add(new THREE.SphereGeometry(0.007, 8, 6), [M.red, std('#2a6bff', 0.1, 0.3)][i % 2], Math.sin(a) * 0.072, 0.01, Math.cos(a) * 0.072); }
      break;
    default: return null;
  }
  return { g, spin };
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
    const f = isFemale(char);
    const eyes = buildEyes(l.eyes); if (eyes) { eyes.g.position.set(0, f ? 0.088 : 0.098, f ? -0.098 : -0.102); hold.add(eyes.g); }
    const hat = buildHead(l.head); if (hat) { hat.g.position.set(0, f ? 0.175 : 0.19, -0.01); if (hat.spin) spins.push(hat.spin); hold.add(hat.g); }
  }
  return { ready, update: (dt, speed) => { for (const s of spins) s.rotation.y += dt * (3 + speed * 8); } };
}
