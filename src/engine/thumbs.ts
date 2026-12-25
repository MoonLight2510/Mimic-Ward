// Kozmetik ekranı için küçük resimler: stüdyo ışığında gerçek 3D çekim (tek gizli çizici, önbellekli)
//  - kıyafet: karakter tam boy, 3/4 açı
//  - gözlük / şapka: seçili karakterin kafasına takılı yakın çekim (eşyanın yüzde nasıl durduğu görünür)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildCharacter } from './models';
import { preloadLoadout } from './cosmetics3d';
import { charsReady, preloadCharacters } from './skinned';
import { DEFAULTS, encodeLoadout } from '../game/profile';

const SIZE = 320;
let R: THREE.WebGLRenderer | null = null;
let ENV: THREE.Texture | null = null;
const cache = new Map<string, string>();
const queue: (() => void)[] = [];
let busy = false;

function renderer() {
  if (!R) {
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    R.setSize(SIZE, SIZE, false); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(R); ENV = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  }
  return R;
}
/** fotoğraf stüdyosu: yumuşak ortam yansıması + sıcak ana ışık + soğuk dolgu + beyaz kontur ışığı */
function stage() {
  renderer();
  const sc = new THREE.Scene();
  sc.environment = ENV; sc.environmentIntensity = 0.55;
  sc.add(new THREE.HemisphereLight('#dfe6ee', '#2a2622', 0.5));
  const key = new THREE.DirectionalLight('#fff1e0', 2.6); key.position.set(1.6, 2.6, 2.4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; sc.add(key); sc.add(key.target);
  const fill = new THREE.DirectionalLight('#b8ccff', 0.7); fill.position.set(-2.2, 1.2, 1.5); sc.add(fill);
  const rim = new THREE.DirectionalLight('#ffffff', 2.2); rim.position.set(-1.2, 2.2, -2.5); sc.add(rim);
  return { sc, key };
}
function snap(sc: THREE.Scene, cam: THREE.Camera) { const r = renderer(); r.render(sc, cam); return r.domElement.toDataURL('image/png'); }

function run() {
  if (busy) return; const job = queue.shift(); if (!job) return;
  busy = true; requestAnimationFrame(() => { try { job(); } finally { busy = false; run(); } });
}
function enqueue(key: string, make: () => string | null, cb: (u: string) => void) {
  const c = cache.get(key); if (c) { cb(c); return; }
  queue.push(() => { const c2 = cache.get(key); if (c2) { cb(c2); return; } const u = make(); if (u) { cache.set(key, u); cb(u); } });
  run();
}
function poseChar(char: number, enc: string) {
  const m = buildCharacter(char, { outfit: enc }); m.flash.intensity = 0;
  for (let i = 0; i < 6; i++) m.update(0.1, false, false, false, false, 0);
  m.group.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; } });
  return m;
}
const ready = (char: number, enc: string, go: () => void) => {
  const r = () => preloadLoadout(char, enc).then(go);
  if (!charsReady()) preloadCharacters().then(r); else r();
};

/** karakter: portre (head=true) ya da tam boy, verilen kozmetiklerle */
export function charThumb(char: number, enc: string, head: boolean, cb: (u: string) => void) {
  const key = `c${char}|${enc}|${head}`;
  if (cache.has(key)) { cb(cache.get(key)!); return; }
  ready(char, enc, () => enqueue(key, () => {
    const { sc, key: kl } = stage(); const m = poseChar(char, enc);
    m.group.rotation.y = Math.PI + (head ? 0.4 : 0.55); sc.add(m.group); m.group.updateMatrixWorld(true);
    if (head) {
      const h = headPos(m.group);
      const cam = new THREE.PerspectiveCamera(20, 1, 0.05, 20); cam.position.set(h.x + 0.05, h.y + 0.06, h.z + 1.0); cam.lookAt(h.x, h.y + 0.04, h.z);
      return snap(sc, cam);
    }
    // zemine yumuşak gölge
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 40), new THREE.ShadowMaterial({ opacity: 0.45 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    kl.target.position.set(0, 0.9, 0);
    const cam = new THREE.PerspectiveCamera(21, 1, 0.05, 20); cam.position.set(0.15, 1.15, 4.1); cam.lookAt(0, 1.02, 0);
    return snap(sc, cam);
  }, cb));
}
function headPos(g: THREE.Object3D) {
  const hb = g.getObjectByName('Bip01_Head'); const v = new THREE.Vector3(0, 1.6, 0);
  if (hb) hb.getWorldPosition(v);
  return v;
}
/** aksesuar: seçili karakterin kafasında yakın çekim (gözlük yüzden, şapka biraz yukarıdan) */
export function accThumb(slot: 'eyes' | 'head', id: string, char: number, cb: (u: string) => void) {
  const enc = encodeLoadout({ ...DEFAULTS, [slot]: id });
  const key = `a${char}|${id}`;
  if (cache.has(key)) { cb(cache.get(key)!); return; }
  ready(char, enc, () => enqueue(key, () => {
    const { sc, key: kl } = stage(); const m = poseChar(char, enc);
    m.group.rotation.y = Math.PI + (slot === 'eyes' ? 0.38 : 0.5); sc.add(m.group); m.group.updateMatrixWorld(true);
    const h = headPos(m.group); kl.target.position.copy(h);
    // bakılacak nokta: yüzün önü (gözlük) ya da kafa tepesi (şapka)
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(m.group.quaternion);
    const cam = new THREE.PerspectiveCamera(slot === 'eyes' ? 17 : 24, 1, 0.05, 20);
    if (slot === 'eyes') { const t = h.clone().addScaledVector(fwd, 0.07).add(new THREE.Vector3(0, 0.07, 0)); cam.position.set(t.x, t.y + 0.04, t.z + 0.95); cam.lookAt(t); }
    else { const t = h.clone().addScaledVector(fwd, 0.03).add(new THREE.Vector3(0, 0.17, 0)); cam.position.set(t.x, t.y + 0.3, t.z + 0.95); cam.lookAt(t); }
    return snap(sc, cam);
  }, cb));
}
