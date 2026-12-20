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
  // GLB dışa aktarılırken zaten oyunun ileri yönüne (-Z) çevrildi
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

// ======================================================================
//  NÖBETÇİ — gerçek insan gövdesinden: ceset teni, ~2.4 m boy, uzamış kollar ve
//  parmaklar, dikey yarılan kafa, göğsünde kurban yüzleri, seğiren boyun
// ======================================================================
let monsterBase: Base | undefined;
let monsterLoading: Promise<void> | null = null;
export function preloadMonster(): Promise<void> {
  if (monsterLoading) return monsterLoading;
  monsterLoading = new GLTFLoader().loadAsync('/models/monster.glb').then((g: GLTF) => {
    const get = (n: string) => g.animations.find((a) => a.name === n)!;
    monsterBase = { scene: g.scene as THREE.Group, clips: { idle: get('idle'), walk: get('walk'), run: get('run'), crouch: get('crouch') ?? get('idle') } };
  }).catch((e) => console.warn('[canavar] yüklenemedi', e));
  return monsterLoading;
}

type MM = import('./models').MonsterModel;
let procMonster: (() => MM) | null = null;
/** models.ts tarafından çağrılır (döngüsel içe aktarmayı önler) */
export function registerProcMonster(f: () => MM) { procMonster = f; }

export function buildSkinnedMonster(): MM | null {
  if (!monsterBase || !procMonster) return null;
  const proc = procMonster();   // kafa ve kurban yüzleri prosedürel canavardan ödünç
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const model = skClone(monsterBase.scene) as THREE.Group;
  model.scale.setScalar(1.32);
  model.rotation.y = Math.PI;               // canavar grubu +Z'ye bakar
  body.add(model);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh; if (!m.isMesh) return;
    m.frustumCulled = false;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mt) => { const c = (mt as THREE.MeshStandardMaterial).clone(); c.roughness = 0.38; c.color.set('#a29e92'); return c; });
    m.material = Array.isArray(m.material) ? mats : mats[0];
  });
  const B = new Map<string, THREE.Bone>(); model.traverse((o) => { if ((o as THREE.Bone).isBone) B.set(o.name, o as THREE.Bone); });
  const bone = (n: string) => B.get(`Bip01_${n}`)!;
  // uzamış, sıska uzuvlar
  for (const s of ['L', 'R']) {
    bone(`${s}_UpperArm`)?.scale.set(1.45, 0.72, 0.72);
    bone(`${s}_Forearm`)?.scale.set(1.3, 0.8, 0.8);
    bone(`${s}_Hand`)?.scale.set(1.6, 0.9, 1.1);
    bone(`${s}_Thigh`)?.scale.set(1.08, 0.85, 0.85);
    bone(`${s}_Calf`)?.scale.set(1.1, 0.85, 0.85);
  }
  for (const n of ['Spine', 'Spine1', 'Spine2']) bone(n)?.scale.set(1.04, 0.86, 0.82);
  const axisOf = new Map<THREE.Bone, THREE.Vector3>();
  const axis = (b: THREE.Bone) => { let a = axisOf.get(b); if (!a) { const c = b.children.find((x) => (x as THREE.Bone).isBone); a = c ? c.position.clone().normalize() : new THREE.Vector3(1, 0, 0); axisOf.set(b, a); } return a; };
  const mixer = new THREE.AnimationMixer(model);
  const acts = { idle: mixer.clipAction(monsterBase.clips.idle), walk: mixer.clipAction(monsterBase.clips.walk), run: mixer.clipAction(monsterBase.clips.run) };
  Object.values(acts).forEach((a) => { a.play(); a.setEffectiveWeight(0); });
  acts.idle.setEffectiveWeight(1); mixer.update(0.01);
  const w = { idle: 1, walk: 0, run: 0 };

  // insan kafasını gizle, yerine yarılan kafayı boyna tak
  g.updateMatrixWorld(true);
  const neck = bone('Neck'), headB = bone('Head');
  const headW = headB.getWorldPosition(new THREE.Vector3());
  headB.scale.setScalar(0.01);
  const head = proc.group.getObjectByName('mhead')!;
  head.removeFromParent();
  const gq = g.getWorldQuaternion(new THREE.Quaternion());
  const hold = new THREE.Group();
  hold.quaternion.copy(neck.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(gq));
  hold.scale.setScalar(1 / neck.getWorldScale(new THREE.Vector3()).x);
  hold.position.copy(neck.worldToLocal(headW.clone()));
  neck.add(hold);
  head.position.set(0, 0.0, 0.01); head.rotation.set(0, 0, 0); head.scale.setScalar(1.3);
  hold.add(head);
  const halves = [head.getObjectByName('half0')!, head.getObjectByName('half1')!];
  // göğse gömülü kurban yüzleri
  const sp = bone('Spine2');
  const spHold = new THREE.Group();
  spHold.quaternion.copy(sp.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(gq));
  spHold.scale.setScalar(1 / sp.getWorldScale(new THREE.Vector3()).x);
  sp.add(spHold);
  const faces: THREE.Object3D[] = [];
  proc.group.traverse((o) => { if (o.name === 'vface') faces.push(o); });
  faces.forEach((f, i) => {
    f.removeFromParent();
    spHold.add(f); f.position.set([0.06, -0.09, 0.03][i], [0.1, -0.04, -0.18][i], 0.15); f.scale.multiplyScalar(1.3);
  });
  g.updateMatrixWorld(true);
  const faceW = head.getWorldPosition(new THREE.Vector3());

  const aim = (b: THREE.Bone, dir: THREE.Vector3, k = 1) => {
    if (!b) return;
    const pw = b.parent!.getWorldQuaternion(_q2);
    _v.copy(dir).normalize().applyQuaternion(body.getWorldQuaternion(_q));
    _v.applyQuaternion(pw.invert());
    _q.setFromUnitVectors(axis(b), _v);
    if (k >= 1) b.quaternion.copy(_q); else b.quaternion.slerp(_q, k);
    b.updateMatrixWorld(true);
  };
  // canavar +Z'ye baktığı için sol taraf +X'tedir
  const D = (x: number, y: number, z: number) => new THREE.Vector3(-x, y, z);
  const eyeLight = new THREE.PointLight('#ffd8a0', 0, 0); eyeLight.visible = false;
  let snap = 0, snapT = 0, twitch = 0, phase = 0;
  return {
    group: g, eyeLight, faceY: faceW.y, faceZ: faceW.z, face: head,
    update(t, dt, speed, agitated, scare = false, stunned = false) {
      const want = stunned || scare ? { idle: 1, walk: 0, run: 0 } : speed > 2.6 ? { idle: 0, walk: 0, run: 1 } : speed > 0.3 ? { idle: 0, walk: 1, run: 0 } : { idle: 1, walk: 0, run: 0 };
      const k = Math.min(1, dt * 6);
      (Object.keys(w) as (keyof typeof w)[]).forEach((n) => { w[n] += (want[n] - w[n]) * k; acts[n].setEffectiveWeight(w[n]); });
      acts.walk.timeScale = Math.max(0.5, speed / 1.5) * 0.8;
      acts.run.timeScale = Math.max(0.7, speed / 4) * 0.9;
      mixer.update(dt);
      phase += dt;
      body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
      g.updateMatrixWorld(true);
      if (stunned) {
        // sırtüstü yere yığılmış, seğiriyor
        body.rotation.x = -1.48; body.position.set(0, 0.22, 1.25);
        g.updateMatrixWorld(true);
        aim(bone('L_UpperArm'), D(-0.5, -1, 0.3)); aim(bone('R_UpperArm'), D(0.6, -0.8, -0.2));
        aim(bone('L_Forearm'), D(-0.6, -1, 0.5)); aim(bone('R_Forearm'), D(0.9, -0.3, 0.2));
        const tw = Math.random() < 0.25 ? Math.sin(t * 40) * 0.4 : 0;
        aim(bone('Neck'), D(0.5 + tw, 1, 0.2));
        halves[0].rotation.y = -0.45; halves[1].rotation.y = 0.45;
        return;
      }
      // kambur, öne eğik gövde
      aim(bone('Spine1'), D(0, 1, agitated ? 0.75 : 0.45), 0.6);
      aim(bone('Spine2'), D(0, 1, agitated ? 0.6 : 0.3), 0.5);
      // boyun: ani dik açılı seğirmeler
      snapT -= dt;
      if (snapT <= 0) { snap = (Math.random() - 0.5) * (Math.random() < 0.3 ? 2.2 : 0.7); snapT = 0.25 + Math.random() * 1.8; }
      twitch += (snap - twitch) * Math.min(1, dt * 28);
      aim(bone('Neck'), D(Math.sin(twitch) * 0.9, 1, agitated ? 0.5 : 0.25), 0.85);
      if (scare) {
        // kollar seni kavramak için öne açılır
        aim(bone('L_UpperArm'), D(-1, 0.45, 0.35)); aim(bone('R_UpperArm'), D(1, 0.45, 0.35));
        aim(bone('L_Forearm'), D(-0.5, 0.6, 1)); aim(bone('R_Forearm'), D(0.5, 0.6, 1));
        aim(bone('Neck'), D((Math.random() - 0.5) * 0.3, 1, 0.9));
      } else if (agitated) {
        const s2 = Math.sin(phase * 9) * 0.25;
        aim(bone('L_UpperArm'), D(-0.35, -0.3 + s2, 1), 0.7); aim(bone('R_UpperArm'), D(0.35, -0.3 - s2, 1), 0.7);
        aim(bone('L_Forearm'), D(-0.1, 0, 1), 0.7); aim(bone('R_Forearm'), D(0.1, 0, 1), 0.7);
      } else {
        // uzun kollar sarkık
        aim(bone('L_UpperArm'), D(-0.18, -1, 0.15 + Math.sin(phase * 2) * 0.08), 0.6); aim(bone('R_UpperArm'), D(0.15, -1, 0.1 - Math.sin(phase * 2) * 0.08), 0.6);
      }
      const open = scare ? 0.75 + Math.random() * 0.08 : agitated ? 0.2 + Math.abs(Math.sin(t * 7)) * 0.15 : 0.03 + Math.max(0, Math.sin(t * 0.8)) * 0.06;
      halves[0].rotation.y = -open; halves[1].rotation.y = open;
      faces.forEach((f, i) => { f.position.z = 0.15 + Math.sin(t * (agitated ? 9 : 2.2) + i * 2) * 0.012; });
    },
  };
}
