// Kozmetik ekranı için küçük resimler: karakter portreleri, kıyafetli tam boy, aksesuarlar (tek gizli çizici)
import * as THREE from 'three';
import { buildCharacter } from './models';
import { buildEyes, buildHead, preloadLoadout } from './cosmetics3d';
import { charsReady, preloadCharacters } from './skinned';

let R: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string>();
const queue: (() => void)[] = [];
let busy = false;

function renderer() {
  if (!R) {
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    R.setSize(256, 256, false); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.1; R.outputColorSpace = THREE.SRGBColorSpace;
  }
  return R;
}
function stage() {
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight('#c8d4dc', '#2a2420', 1.3));
  const k = new THREE.DirectionalLight('#fff2e0', 2.4); k.position.set(1.5, 2.5, 3); sc.add(k);
  const rim = new THREE.DirectionalLight('#ff5a40', 1.2); rim.position.set(-2, 1.5, -2); sc.add(rim);
  return sc;
}
function snap(sc: THREE.Scene, cam: THREE.Camera) { const r = renderer(); r.render(sc, cam); return r.domElement.toDataURL('image/png'); }

function run() {
  if (busy) return; const job = queue.shift(); if (!job) return;
  busy = true; requestAnimationFrame(() => { try { job(); } finally { busy = false; run(); } });
}
function enqueue(key: string, make: () => string | null, cb: (u: string) => void) {
  const c = cache.get(key); if (c) { cb(c); return; }
  queue.push(() => { const u = make(); if (u) { cache.set(key, u); cb(u); } });
  run();
}

/** karakter: portre (head=true) ya da tam boy, verilen kozmetiklerle */
export function charThumb(char: number, enc: string, head: boolean, cb: (u: string) => void) {
  const key = `c${char}|${enc}|${head}`;
  if (cache.has(key)) { cb(cache.get(key)!); return; }
  const go = () => enqueue(key, () => {
    const sc = stage(); const m = buildCharacter(char, { outfit: enc }); m.flash.intensity = 0;
    for (let i = 0; i < 5; i++) m.update(0.1, false, false, false, false, -0.3);
    m.group.rotation.y = Math.PI + (head ? 0.35 : 0.5); sc.add(m.group);
    const cam = new THREE.PerspectiveCamera(head ? 22 : 30, 1, 0.05, 20);
    if (head) { cam.position.set(0, 1.62, 1.05); cam.lookAt(0, 1.58, 0); } else { cam.position.set(0, 0.95, 3.6); cam.lookAt(0, 0.88, 0); }
    return snap(sc, cam);
  }, cb);
  const ready = () => preloadLoadout(char, enc).then(go);
  if (!charsReady()) preloadCharacters().then(ready); else ready();
}
/** aksesuar tek başına */
export function accThumb(slot: 'eyes' | 'head', id: string, cb: (u: string) => void) {
  enqueue(`a${id}`, () => {
    const a = slot === 'eyes' ? buildEyes(id) : buildHead(id); if (!a) return null;
    const sc = stage(); sc.add(a.g); a.g.rotation.y = Math.PI + 0.5;
    const box = new THREE.Box3().setFromObject(a.g); const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10); cam.position.set(c.x + s * 0.4, c.y + s * 0.6, c.z - s * 1.9); cam.lookAt(c);
    return snap(sc, cam);
  }, cb);
}
