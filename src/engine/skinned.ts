// Gerçekçi, iskeletli insan modelleri (Microsoft Rocketbox avatarları, MIT lisansı)
// public/models/{nurse,tech,patient,doctor}.glb — yürüme/koşma/bekleme animasyonları dosyaya pişirilmiş
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { labelTexture } from './textures';
import type { PlayerModel } from './human';
import { outfitOf } from '../game/profile';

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
let _glow: THREE.Texture | null = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,240,210,0.7)'); gr.addColorStop(0.5, 'rgba(255,200,150,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace; return _glow;
}

/** kıyafet rengi: gövde dokusunda ten olmayan (ten tonu dışındaki) pikselleri seçilen renge boyar */
function applyOutfit(m: THREE.MeshStandardMaterial, outfit?: string) {
  const o = outfitOf(outfit); if (!o.amt) return;
  m.userData.outfit = o.id;
  if (o.gloss) { m.metalness = 0.55; m.roughness = 0.35; }
  m.onBeforeCompile = (sh) => { 
    sh.uniforms.uTint = { value: new THREE.Color(...o.tint) }; sh.uniforms.uAmt = { value: o.amt };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint; uniform float uAmt;\nvec3 rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 hsv = rgb2hsv(diffuseColor.rgb);
          // ten: turuncu-pembe ton, orta doygunluk
          float skin = smoothstep(0.0, 0.03, hsv.x) * (1.0 - smoothstep(0.1, 0.14, hsv.x)) * smoothstep(0.22, 0.32, hsv.y) * (1.0 - smoothstep(0.65, 0.8, hsv.y)) * smoothstep(0.18, 0.3, hsv.z);
          skin = max(skin, (1.0 - smoothstep(0.94, 0.98, hsv.x)) > 0.0 ? 0.0 : 0.0);
          float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 dyed = uTint * (0.12 + pow(l, 1.4) * 0.75);
          diffuseColor.rgb = mix(diffuseColor.rgb, dyed, min(1.0, uAmt * 1.1) * (1.0 - skin));
        }`);
  };
  m.customProgramCacheKey = () => 'outfit-' + o.id;
}

export function buildSkinned(charId: number, opts: { label?: string; labelColor?: string; outfit?: string } = {}): PlayerModel | null {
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
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mt) => {
      const c = (mt as THREE.MeshStandardMaterial).clone();
      // kirpik/saç kartları: kesik alfa titriyor → yumuşak karışım
      if (c.alphaTest > 0) { c.transparent = true; c.alphaTest = 0.08; c.depthWrite = false; }
      if (/body|helmet|tools|stetoskop/.test(c.name) && opts.outfit) applyOutfit(c, opts.outfit);
      return c;
    });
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
    b.updateWorldMatrix(false, false);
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
  // telefonda hafif model (daha az üçgen, daha küçük dosya)
  const lite = matchMedia('(pointer: coarse)').matches || location.search.includes('lite');
  monsterLoading = new GLTFLoader().loadAsync(lite ? '/models/monster_lite.glb' : '/models/monster.glb').then((g: GLTF) => {
    const get = (n: string) => g.animations.find((a) => a.name === n)!;
    // gövde ve kafa normalleri dosyada yok (boyut için) → burada üret
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.attributes.normal) m.geometry.computeVertexNormals(); });
    // göz bebekleri piksel altı kalıp pırpır ediyordu → yumuşak parıltı ekle
    const eyes: THREE.Mesh[] = [];
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'goz') eyes.push(m); });
    for (const e of eyes) {
      e.geometry.computeBoundingSphere();
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ffe6c0', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 }));
      sp.position.copy(e.geometry.boundingSphere!.center); sp.position.z -= 0.006; sp.scale.setScalar(0.028);
      e.parent!.add(sp);
    }
    monsterBase = { scene: g.scene as THREE.Group, clips: { idle: get('idle'), walk: get('walk'), run: get('run'), crouch: get('crouch') ?? get('idle') } };
  }).catch((e) => console.warn('[canavar] yüklenemedi', e));
  return monsterLoading;
}

type MM = import('./models').MonsterModel;

export function buildSkinnedMonster(): MM | null {
  if (!monsterBase) return null;
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const model = skClone(monsterBase.scene) as THREE.Group;
  model.scale.setScalar(1.27);
  model.rotation.y = Math.PI;               // canavar grubu +Z'ye bakar
  body.add(model);
  const B = new Map<string, THREE.Bone>(); model.traverse((o) => { if ((o as THREE.Bone).isBone) B.set(o.name, o as THREE.Bone); });
  const bone = (n: string) => B.get(`Bip01_${n}`)!;
  // sert parçalar (yarılan kafa, dişler, saçlar, pençeler) bağlı oldukları kemiğe takılır
  g.updateMatrixWorld(true);
  const att: THREE.Object3D[] = [];
  model.traverse((o) => { if (o.name.startsWith('@')) att.push(o); });
  for (const o of att) B.get(o.name.slice(1).split('#')[0])?.attach(o);
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
  // yeni kafa: üst kafatası + aşağı açılan çene; eski model: dikey açılan iki yarım
  const jaw = model.getObjectByName('jaw');
  const halves = jaw ? [model.getObjectByName('skull')!, jaw] : [model.getObjectByName('half0')!, model.getObjectByName('half1')!];
  const setOpen = (open: number) => {
    if (jaw) { jaw.rotation.x = -open * 0.5; return; }
    halves[0].rotation.y = -open; halves[1].rotation.y = open;
  };
  const face = att.find((o) => o.name.endsWith('#face'))!;
  // kafanın gövdeye göre dik duruşu (bağlama pozunda)
  const headRest = body.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(B.get('Bip01_Head')!.getWorldQuaternion(new THREE.Quaternion()));
  const axisOf = new Map<THREE.Bone, THREE.Vector3>();
  const axis = (b: THREE.Bone) => { let a = axisOf.get(b); if (!a) { const c = b.children.find((x) => (x as THREE.Bone).isBone); a = c ? c.position.clone().normalize() : new THREE.Vector3(1, 0, 0); axisOf.set(b, a); } return a; };
  const mixer = new THREE.AnimationMixer(model);
  const acts = { idle: mixer.clipAction(monsterBase.clips.idle), walk: mixer.clipAction(monsterBase.clips.walk), run: mixer.clipAction(monsterBase.clips.run) };
  Object.values(acts).forEach((a) => { a.play(); a.setEffectiveWeight(0); });
  acts.idle.setEffectiveWeight(1); mixer.update(0.01);
  const w = { idle: 1, walk: 0, run: 0 };
  g.updateMatrixWorld(true);
  const faceW = face.getWorldPosition(new THREE.Vector3());

  const aim = (b: THREE.Bone, dir: THREE.Vector3, k = 1) => {
    if (!b) return;
    const pw = b.parent!.getWorldQuaternion(_q2);
    _v.copy(dir).normalize().applyQuaternion(body.getWorldQuaternion(_q));
    _v.applyQuaternion(pw.invert());
    _q.setFromUnitVectors(axis(b), _v);
    if (k >= 1) b.quaternion.copy(_q); else b.quaternion.slerp(_q, k);
    b.updateWorldMatrix(false, false);
  };
  // canavar +Z'ye baktığı için sol taraf +X'tedir
  const D = (x: number, y: number, z: number) => new THREE.Vector3(-x, y, z);
  /** kemiği gövdenin ileri ekseni etrafında yatır (kafayı yana kırmak için) */
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), fw = new THREE.Vector3();
  /** kafayı gövde kambur olsa da dik tut (yüz hep sana bakar), ileri eksen etrafında yana yatır */
  const levelHead = (k: number, ang: number) => {
    const b = bone('Head');
    body.getWorldQuaternion(qa).multiply(headRest);
    fw.set(0, 0, 1).applyQuaternion(body.getWorldQuaternion(qb));
    qa.premultiply(qb.setFromAxisAngle(fw, ang));
    qa.premultiply(b.parent!.getWorldQuaternion(qb).invert());
    b.quaternion.slerp(qa, k);
    b.updateWorldMatrix(false, false);
  };
  // açılan kafanın iki yarısı arasında gerilen et/salya telleri
  const strandMat = new THREE.MeshStandardMaterial({ color: '#2a0304', roughness: 0.1, transparent: true, opacity: 0.85 });
  const strands: { a: THREE.Object3D; b: THREE.Object3D; m: THREE.Mesh[] }[] = [];
  if (halves[0] && halves[1]) {
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); cyl.translate(0, 0.5, 0); cyl.rotateX(Math.PI / 2);
    for (let i = 0; i < 7; i++) {
      // yeni modelde bağlantı noktaları dosyada (ağız içi üst/alt)
      const ea = halves[0].getObjectByName(`sa${i}`), eb = halves[1].getObjectByName(`sb${i}`);
      if (jaw && !(ea && eb)) continue;
      const y = -0.08 + i * 0.022 + Math.random() * 0.01, z = -0.13 - Math.random() * 0.06;
      const a = ea ?? new THREE.Object3D(); if (!ea) { a.position.set(0.004, y, z); halves[0].add(a); }
      const b = eb ?? new THREE.Object3D(); if (!eb) { b.position.set(-0.004, y + (Math.random() - 0.5) * 0.03, z + (Math.random() - 0.5) * 0.02); halves[1].add(b); }
      const r = 0.0005 + Math.random() * 0.0009;
      const m = [0, 1].map(() => { const mm = new THREE.Mesh(cyl, strandMat); mm.scale.set(r, r, 1); mm.frustumCulled = false; mm.visible = false; g.add(mm); return mm; });
      strands.push({ a, b, m });
    }
  }
  const sa = new THREE.Vector3(), sb = new THREE.Vector3(), sm = new THREE.Vector3();
  const updStrands = (open: number) => {
    for (const s of strands) {
      const vis = open > 0.08;
      s.m.forEach((m) => (m.visible = vis)); if (!vis) continue;
      s.a.getWorldPosition(sa); s.b.getWorldPosition(sb); g.worldToLocal(sa); g.worldToLocal(sb);
      sm.lerpVectors(sa, sb, 0.5); sm.y -= sa.distanceTo(sb) * 0.12;   // ortası sarkar
      for (const [m, p, q] of [[s.m[0], sa, sm], [s.m[1], sm, sb]] as const) {
        m.position.copy(p); m.lookAt(fw.copy(q).applyMatrix4(g.matrixWorld)); m.scale.z = p.distanceTo(q);
      }
    }
  };
  const eyeLight = new THREE.PointLight('#ffd8a0', 0, 0); eyeLight.visible = false;
  const fingerRest = new Map<THREE.Bone, THREE.Quaternion>();
  const curlQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.5);
  let snap = 0, snapT = 0, twitch = 0, phase = 0, tilt = 0, tiltT = 2;
  return {
    group: g, eyeLight, faceY: faceW.y, faceZ: faceW.z, face, hand: bone('R_Hand'), handL: bone('L_Hand'),
    update(t, dt, speed, agitated, scare = false, stunned = false, pose) {
      const want = stunned || scare ? { idle: 1, walk: 0, run: 0 } : speed > 2.6 ? { idle: 0, walk: 0, run: 1 } : speed > 0.3 ? { idle: 0, walk: 1, run: 0 } : { idle: 1, walk: 0, run: 0 };
      const k = Math.min(1, dt * 6);
      (Object.keys(w) as (keyof typeof w)[]).forEach((n) => { w[n] += (want[n] - w[n]) * k; acts[n].setEffectiveWeight(w[n]); });
      acts.walk.timeScale = Math.max(0.5, speed / 1.5) * 0.75;
      acts.run.timeScale = Math.max(0.7, speed / 4) * 0.85;
      mixer.update(dt);
      phase += dt;
      body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
      g.updateMatrixWorld(true);
      if (stunned) {
        // sırtüstü yere yığılmış, seğiriyor
        body.rotation.x = -1.48; body.position.set(0, 0.2, 1.2);
        g.updateMatrixWorld(true);
        aim(bone('L_UpperArm'), D(-0.5, -1, 0.3)); aim(bone('R_UpperArm'), D(0.6, -0.8, -0.2));
        aim(bone('L_Forearm'), D(-0.6, -1, 0.5)); aim(bone('R_Forearm'), D(0.9, -0.3, 0.2));
        const tw = Math.random() < 0.25 ? Math.sin(t * 40) * 0.4 : 0;
        aim(bone('Neck'), D(0.5 + tw, 1, 0.2));
        setOpen(0.35); updStrands(0.35);
        return;
      }
      // derin kambur, öne sarkık gövde; dururken dizler bükük
      aim(bone('Spine1'), D(0, 1, agitated ? 1.0 : 0.75), 0.7);
      aim(bone('Spine2'), D(0, 1, agitated ? 0.9 : 0.7), 0.65);
      const still = w.idle;
      if (still > 0.05 && !scare) {
        aim(bone('L_Thigh'), D(-0.12, -1, 0.42), 0.7 * still); aim(bone('R_Thigh'), D(0.12, -1, 0.42), 0.7 * still);
        aim(bone('L_Calf'), D(-0.08, -1, -0.2), 0.7 * still); aim(bone('R_Calf'), D(0.08, -1, -0.2), 0.7 * still);
        body.position.y = -0.1 * still; g.updateMatrixWorld(true);
      }
      // pençe gibi kıvrık parmaklar
      for (const sd of ['L', 'R']) for (let i = 1; i < 5; i++) for (const sfx of ['1', '2']) {
        const fb = B.get(`Bip01_${sd}_Finger${i}${sfx}`); if (!fb) continue;
        const r0 = fingerRest.get(fb) ?? fingerRest.set(fb, fb.quaternion.clone()).get(fb)!;
        fb.quaternion.copy(r0).multiply(curlQ);
      }
      // boyun: ani seğirmeler + arada kafayı tamamen yana yatırma
      snapT -= dt; tiltT -= dt;
      if (snapT <= 0) { snap = (Math.random() - 0.5) * (Math.random() < 0.3 ? 2.2 : 0.7); snapT = 0.25 + Math.random() * 1.8; }
      if (tiltT <= 0) { tilt = tilt ? 0 : (Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random() * 0.4); tiltT = tilt ? 1.2 + Math.random() * 2 : 2 + Math.random() * 4; }
      twitch += (snap + tilt - twitch) * Math.min(1, dt * 28);
      if (!scare) {
        aim(bone('Neck'), D(Math.sin(twitch) * 0.5, 1, agitated ? 0.55 : 0.35), 0.85);
        levelHead(0.7, -twitch * 0.9);
      }
      if (scare) {
        // kollar seni kavramak için öne açılır, pençeler gerilir
        aim(bone('L_UpperArm'), D(-1, 0.45, 0.35)); aim(bone('R_UpperArm'), D(1, 0.45, 0.35));
        aim(bone('L_Forearm'), D(-0.5, 0.6, 1)); aim(bone('R_Forearm'), D(0.5, 0.6, 1));
        aim(bone('Neck'), D((Math.random() - 0.5) * 0.2, 1, 0.6));
        levelHead(1, (Math.random() - 0.5) * 0.12);
      } else if (agitated) {
        // kovalarken kollar iki yana açık, öne uzanır (sana doğru)
        const s2 = Math.sin(phase * 9) * 0.2;
        aim(bone('L_UpperArm'), D(-0.75, -0.35 + s2, 0.8), 0.75); aim(bone('R_UpperArm'), D(0.75, -0.35 - s2, 0.8), 0.75);
        aim(bone('L_Forearm'), D(-0.25, -0.35, 1), 0.75); aim(bone('R_Forearm'), D(0.25, -0.35, 1), 0.75);
      } else {
        // uzun kollar dizlere kadar sarkık
        aim(bone('L_UpperArm'), D(-0.22, -1, 0.3 + Math.sin(phase * 2) * 0.08), 0.7); aim(bone('R_UpperArm'), D(0.2, -1, 0.25 - Math.sin(phase * 2) * 0.08), 0.7);
        aim(bone('L_Forearm'), D(-0.06, -1, 0.35), 0.6); aim(bone('R_Forearm'), D(0.06, -1, 0.3), 0.6);
      }
      if (pose) {
        // sinematik pozlar (ölüm sahneleri)
        const k = pose.k ?? 0;
        if (pose.name === 'drag') {
          aim(bone('R_UpperArm'), D(0.3, -0.75, -0.6)); aim(bone('R_Forearm'), D(0.15, -0.8, -0.65));
        } else if (pose.name === 'pour') {
          aim(bone('R_UpperArm'), D(0.4, -0.15, 1)); aim(bone('R_Forearm'), D(0.25, -0.55 - k * 0.4, 0.75));
        } else if (pose.name === 'match') {
          aim(bone('R_UpperArm'), D(0.3, 0.05, 1)); aim(bone('R_Forearm'), D(-0.2, 0.7, 0.8));
        } else if (pose.name === 'saw') {
          const up = 0.15 + k * 0.9;
          aim(bone('R_UpperArm'), D(0.25, up - 0.3, 1)); aim(bone('R_Forearm'), D(0.05, up, 1));
          aim(bone('L_UpperArm'), D(-0.25, up - 0.35, 1)); aim(bone('L_Forearm'), D(-0.05, up - 0.1, 1));
        } else if (pose.name === 'lean') {
          aim(bone('Spine1'), D(0, 1, 1.2)); aim(bone('Spine2'), D(0, 0.6, 1.4));
          aim(bone('Neck'), D(0, 0.4, 1)); levelHead(0.4, 0.3);
          aim(bone('L_UpperArm'), D(-0.3, -1, 0.6)); aim(bone('R_UpperArm'), D(0.3, -1, 0.6));
        } else if (pose.name === 'loom') {
          // üstüne eğilir: gövde öne, boyun aşağı, yüz sana dönük
          aim(bone('Spine1'), D(0, 1, 0.85)); aim(bone('Spine2'), D(0, 0.75, 1));
          aim(bone('Neck'), D(0, 0.45, 1)); levelHead(0.85, 0);
        } else if (pose.name === 'push') {
          aim(bone('Spine1'), D(0, 1, 0.8), 0.8);
          aim(bone('L_UpperArm'), D(-0.2, -0.4, 1)); aim(bone('R_UpperArm'), D(0.2, -0.4, 1));
          aim(bone('L_Forearm'), D(-0.05, -0.3, 1)); aim(bone('R_Forearm'), D(0.05, -0.3, 1));
        }
      }
      const open = scare ? 0.58 + Math.random() * 0.07 : agitated ? 0.12 + Math.abs(Math.sin(t * 7)) * 0.14 : 0.0 + Math.max(0, Math.sin(t * 0.8) - 0.6) * 0.12;
      setOpen(pose?.jaw ?? open);
      if (open > 0.08 || strands.some((s) => s.m[0].visible)) { g.updateMatrixWorld(true); updStrands(open); }
    },
  };
}
