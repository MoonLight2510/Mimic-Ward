// Gerçek tabanca (Glock 19 gövdesi, kurusıkı: turuncu namlu tıkacı) ve 9mm mermi modelleri — GLB, bir kez yüklenir
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const cache = new Map<string, Promise<THREE.Group>>();
function load(name: string) {
  let p = cache.get(name);
  if (!p) { p = new GLTFLoader().loadAsync(`/models/${name}.glb`).then((g) => g.scene as THREE.Group); cache.set(name, p); }
  return p;
}
/** tabanca: namlu -Z yönünde, kabza aşağı; orijin namlu ekseninin hizasında (tetik üstü) */
export function gunMesh(cb: (g: THREE.Group) => void) {
  load('glock').then((src) => {
    const g = new THREE.Group();
    const m = src.clone(true); m.rotation.y = -Math.PI / 2; m.position.y = -0.042; g.add(m);
    // kurusıkı: namluda turuncu tıkaç
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.004, 14), new THREE.MeshStandardMaterial({ color: '#ff6a10', emissive: '#5a1a00', roughness: 0.5 }));
    tip.rotation.x = Math.PI / 2; tip.position.set(0, 0.0, -0.0945); g.add(tip);
    cb(g);
  }).catch((e) => console.warn('tabanca modeli yüklenemedi', e));
}
export function bulletMesh(cb: (g: THREE.Group) => void) {
  load('bullet').then((src) => cb(src.clone(true))).catch(() => {});
}
export const preloadGun = () => { void load('glock'); void load('bullet'); };
