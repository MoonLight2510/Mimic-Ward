// Gerçekçi, iskeletli insan modelleri (Microsoft Rocketbox avatarları, MIT lisansı)
// public/models/{nurse,tech,patient,doctor}.glb — yürüme/koşma/bekleme animasyonları dosyaya pişirilmiş
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { labelTexture } from './textures';
import type { PlayerModel } from './human';

const FILES = ['nurse', 'tech', 'patient', 'doctor'];
interface Base { scene: THREE.Group; clips: Record<'idle' | 'walk' | 'run' | 'crouch', THREE.AnimationClip> }
const bases: (Base | undefined)[] = [];
let loading: Promise<void> | null = null;
export const charsReady = () => FILES.every((_, i) => !!bases[i]);

/** Uygulama açılırken modelleri arka planda yükle */
export function preloadCharacters(): Promise<void> {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(FILES.map((f, i) => loader.loadAsync(`/models/${f}.glb`).then((g: GLTF) => {
    const get = (n: string) => g.animations.find((a) => a.name === n)!;
    bases[i] = { scene: g.scene as THREE.Group, clips: { idle: get('idle'), walk: get('walk'), run: get('run'), crouch: get('crouch') ?? get('idle') } };
  }).catch((e) => console.warn('[karakter] yüklenemedi:', f, e)))).then(() => undefined);
  return loading;
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export function buildSkinned(charId: number, opts: { label?: string; labelColor?: string } = {}): PlayerModel | null {
  const base = bases[((charId % 4) + 4) % 4];
  if (!base) return null;
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);           // yüzüstü yatma / çömelme
  const model = skClone(base.scene) as THREE.Group;
  model.rotation.y = Math.PI;                             // model +Z'ye bakar, oyun -Z
  body.add(model);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    m.frustumCulled = false;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mt) => (mt as THREE.MeshStandardMaterial).clone());
    m.material = Array.isArray(m.material) ? mats : mats[0];
  });
  const B = new Map<string, THREE.Bone>();
  model.traverse((o) => { if ((o as THREE.Bone).isBone) B.set(o.name, o as THREE.Bone); });
  const bone = (n: string) => B.get(`Bip01_${n}`)!;
  // her kemiğin "uzandığı" yerel eksen (ilk çocuk kemiğe doğru)
  const axisOf = new Map<THREE.Bone, THREE.Vector3>();
  const axis = (b: THREE.Bone) => {
    let a = axisOf.get(b);
    if (!a) { const c = b.children.find((x) => (x as THREE.Bone).isBone); a = c ? c.position.clone().normalize() : new THREE.Vector3(1, 0, 0); axisOf.set(b, a); }
    return a;
  };
  const mixer = new THREE.AnimationMixer(model);
  const acts = { idle: mixer.clipAction(base.clips.idle), walk: mixer.clipAction(base.clips.walk), run: mixer.clipAction(base.clips.run), crouch: mixer.clipAction(base.clips.crouch) };
  Object.values(acts).forEach((a) => { a.play(); a.setEffectiveWeight(0); });
  acts.idle.setEffectiveWeight(1);
  mixer.update(Math.random() * 3);
  const w = { idle: 1, walk: 0, run: 0, crouch: 0 };

  // elde tutulan fener
  const torch = new THREE.Group(); g.add(torch);
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.17, 12), new THREE.MeshStandardMaterial({ color: '#25272a', roughness: 0.4, metalness: 0.8 }));
  tb.rotation.x = Math.PI / 2; torch.add(tb);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 14), new THREE.MeshBasicMaterial({ color: '#fff2d0' }));
  lens.position.z = -0.086; lens.rotation.y = Math.PI; torch.add(lens);
  const flash = new THREE.SpotLight('#ffe9c0', 0, 22, 0.42, 0.45, 1.5);
  flash.position.z = -0.09; torch.add(flash);
  const ft = new THREE.Object3D(); ft.position.z = -4; torch.add(ft); flash.target = ft;

  if (opts.label) {
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(opts.label, opts.labelColor ?? '#ccc'), transparent: true, depthWrite: false, opacity: 0.6 }));
    label.scale.set(0.8, 0.2, 1); label.position.y = 2.12; g.add(label);
  }

  /** kemiği, gövde uzayında verilen yöne çevir (k: karışım) */
  const aim = (b: THREE.Bone, dir: THREE.Vector3, k = 1) => {
    if (!b) return;
    const pw = b.parent!.getWorldQuaternion(_q2);
    _v.copy(dir).normalize().applyQuaternion(body.getWorldQuaternion(_q));
    _v.applyQuaternion(pw.invert());
    _q.setFromUnitVectors(axis(b), _v);
    if (k >= 1) b.quaternion.copy(_q); else b.quaternion.slerp(_q, k);
    b.updateMatrixWorld(true);
  };
  const D = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  let crawlT = 0, crouchK = 0, downK = 0, aimK = 0;

  return {
    group: g, flash, flashLens: lens,
    update(dt, moving, run, crouch, downed, pitch) {
      const want = downed ? { idle: 1, walk: 0, run: 0, crouch: 0 } : crouch ? { idle: 0, walk: 0, run: 0, crouch: 1 } : moving ? (run ? { idle: 0, walk: 0, run: 1, crouch: 0 } : { idle: 0, walk: 1, run: 0, crouch: 0 }) : { idle: 1, walk: 0, run: 0, crouch: 0 };
      const k = Math.min(1, dt * 8);
      (Object.keys(w) as (keyof typeof w)[]).forEach((n) => { w[n] += (want[n] - w[n]) * k; acts[n].setEffectiveWeight(w[n]); });
      acts.crouch.timeScale = moving ? 2.2 : 1;
      mixer.update(dt);
      crouchK += ((crouch && !downed ? 1 : 0) - crouchK) * Math.min(1, dt * 8);
      downK += ((downed ? 1 : 0) - downK) * Math.min(1, dt * 5);
      body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
      g.updateMatrixWorld(true);
      if (downK > 0.02) {
        // Devour gibi yüzüstü sürünme: kollar sırayla öne uzanıp çeker
        if (moving) crawlT += dt * 2.6;
        const a = Math.sin(crawlT), b2 = Math.sin(crawlT + Math.PI);
        body.rotation.x = -Math.PI / 2 * downK;
        body.position.set(0, 0.17 * downK, 0.85 * downK);
        g.updateMatrixWorld(true);
        // gövde uzayı: +Y baş üstü (yatınca ileri), -Z ön (yatınca yer)
        aim(bone('L_UpperArm'), D(-0.4, 1, -0.3 + a * 0.25), downK);
        aim(bone('L_Forearm'), D(-0.15, 1, -0.55 + a * 0.3), downK);
        aim(bone('R_UpperArm'), D(0.4, 1, -0.3 + b2 * 0.25), downK);
        aim(bone('R_Forearm'), D(0.15, 1, -0.55 + b2 * 0.3), downK);
        aim(bone('L_Thigh'), D(-0.12, -1, -0.05 + b2 * 0.1), downK);
        aim(bone('R_Thigh'), D(0.12, -1, -0.05 + a * 0.1), downK);
        aim(bone('L_Calf'), D(-0.1, -1, 0.1 + Math.max(0, b2) * 0.5), downK);
        aim(bone('R_Calf'), D(0.1, -1, 0.1 + Math.max(0, a) * 0.5), downK);
      } else if (crouchK > 0.02 && moving) {
        // çömelik yürürken hafif sallanma
        body.position.y = Math.abs(Math.sin(performance.now() * 0.008)) * 0.03 * crouchK;
      }
      // sağ kol feneri bakış yönüne tutar
      aimK += ((downed ? 0 : 1) - aimK) * Math.min(1, dt * 6);
      if (aimK > 0.02) {
        const p = Math.max(-0.9, Math.min(0.9, pitch));
        aim(bone('R_UpperArm'), D(0.18, Math.sin(p) * 0.8 - 0.55, -1), aimK * 0.85);
        aim(bone('R_Forearm'), D(0.02, Math.sin(p) - 0.05, -1), aimK);
      }
      const hand = bone('R_Hand'), fore = bone('R_Forearm');
      hand.getWorldPosition(_v); g.worldToLocal(_v);
      const fp = fore.getWorldPosition(new THREE.Vector3()); g.worldToLocal(fp);
      const dir = _v.clone().sub(fp).normalize();
      torch.position.copy(_v).addScaledVector(dir, 0.06);
      torch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    },
  };
}
