import * as THREE from 'three';
import { gunMesh } from './gunModel';
import { fabricTexture, knurlTexture, labelTexture, paleSkinTexture, tatteredTexture } from './textures';
import { charOf } from '../game/characters';

const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r: number, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, len: number, seg = 12) => new THREE.CapsuleGeometry(r, len, 6, seg);

/** Köşe noktalarını normal boyunca gürültüyle it (organik görünüm) */
function organic<T extends THREE.BufferGeometry>(g: T, amp: number, freq = 9, seed = 1): T {
  const p = g.attributes.position as THREE.BufferAttribute;
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.sin(x * freq + seed) * Math.sin(y * freq * 1.3 + seed * 2) * Math.sin(z * freq * 0.9 + seed * 3) + Math.sin(y * freq * 2.7 + x * 3) * 0.3;
    p.setXYZ(i, x + n.getX(i) * k * amp, y + n.getY(i) * k * amp, z + n.getZ(i) * k * amp);
  }
  g.computeVertexNormals();
  return g;
}

/** Kökü (0,0,0) olan, -Y'ye uzanan uzuv */
function limb(mat: THREE.Material, len: number, r0: number, r1: number, seg = 10) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(cyl(r1, r0, len, seg), mat);
  m.position.y = -len / 2;
  g.add(m);
  return g;
}

// ======================================================================
//  NÖBETÇİ — dikey yarılan yüz, gövdeye gömülü kurban yüzleri, ters dizler
// ======================================================================
/** sinematik pozlar: k = 0..1 hareket miktarı */
export interface MonsterPose { name: 'drag' | 'pour' | 'saw' | 'match' | 'lean' | 'push' | 'none' | 'loom'; k?: number; /** ağız açıklığını zorla (0..1) */ jaw?: number }
export interface MonsterModel {
  group: THREE.Group;
  update(t: number, dt: number, speed: number, agitated: boolean, scare?: boolean, stunned?: boolean, pose?: MonsterPose): void;
  /** sağ/sol el kemiği (sinematik eşyalar için) */
  hand?: THREE.Object3D; handL?: THREE.Object3D;
  eyeLight: THREE.PointLight;
  /** yüzün grup içindeki konumu (jumpscare çerçevelemesi) */
  faceY?: number; faceZ?: number;
  /** jumpscare'de kameraya hizalanacak yüz düğümü */
  face?: THREE.Object3D;
}

/** Gerçekçi gövdeli canavar yüklendiyse onu, yoksa prosedürel olanı kur */
export function buildMonster(): MonsterModel { return buildSkinnedMonster() ?? buildProceduralMonster(); }

export function buildProceduralMonster(): MonsterModel {
  const skinTex = paleSkinTexture();
  const skin = new THREE.MeshStandardMaterial({ map: skinTex, bumpMap: skinTex, bumpScale: 3, color: '#9c9a8e', roughness: 0.38, metalness: 0.02 });
  const wet = new THREE.MeshStandardMaterial({ map: skinTex, color: '#8f8a86', roughness: 0.15, metalness: 0.05 });
  const flesh = new THREE.MeshStandardMaterial({ color: '#2a0507', emissive: '#3a0205', emissiveIntensity: 0.25, roughness: 0.15, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: '#070303', roughness: 0.9 });
  const bone = new THREE.MeshStandardMaterial({ color: '#ddd3b8', roughness: 0.45 });
  const victimSkin = new THREE.MeshStandardMaterial({ map: skinTex, color: '#e2cdb8', roughness: 0.4 });
  const gown = new THREE.MeshStandardMaterial({ map: tatteredTexture('#5a6460', 71), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, color: '#8a8a80' });
  const pin = new THREE.MeshBasicMaterial({ color: '#fff4c0' });

  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const hips = new THREE.Group(); hips.position.y = 1.22; body.add(hips);
  const pelvis = new THREE.Mesh(organic(sph(0.17), 0.02, 12, 2), skin); pelvis.scale.set(1.2, 0.7, 0.8); hips.add(pelvis);

  // --- ters dizli bacaklar ---
  const legs: { thigh: THREE.Group; shin: THREE.Group; foot: THREE.Group }[] = [];
  for (const sx of [-1, 1]) {
    const thigh = limb(skin, 0.55, 0.1, 0.07); thigh.position.set(sx * 0.15, -0.02, 0); hips.add(thigh);
    const knee = new THREE.Mesh(sph(0.065, 10, 8), bone); knee.position.y = -0.55; thigh.add(knee);
    const shin = limb(skin, 0.55, 0.065, 0.04); shin.position.y = -0.55; thigh.add(shin);
    const foot = limb(wet, 0.38, 0.04, 0.03); foot.position.y = -0.55; shin.add(foot);
    for (let i = 0; i < 3; i++) { const cl = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.16, 5), bone); cl.position.set((i - 1) * 0.035, -0.42, 0.05); cl.rotation.x = 1.9; foot.add(cl); }
    legs.push({ thigh, shin, foot });
  }

  // --- gövde (lathe — sıska kaburga kafesi) ---
  const torso = new THREE.Group(); torso.position.y = 0.05; hips.add(torso);
  const prof = [[0.12, 0], [0.15, 0.12], [0.11, 0.3], [0.17, 0.48], [0.23, 0.66], [0.25, 0.8], [0.2, 0.92], [0.09, 0.98]].map(([r, y]) => new THREE.Vector2(r, y));
  const chestGeo = organic(new THREE.LatheGeometry(prof, 20), 0.012, 14, 5);
  const chest = new THREE.Mesh(chestGeo, skin); chest.scale.z = 0.72; torso.add(chest);
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.2 + Math.sin(i / 5 * Math.PI) * 0.045, 0.013, 5, 18, Math.PI * 1.1), bone);
    rib.position.set(0, 0.5 + i * 0.07, 0.015); rib.rotation.set(Math.PI / 2 + 0.25, 0, Math.PI * 0.95); rib.scale.z = 0.72;
    torso.add(rib);
  }
  for (let i = 0; i < 10; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12 + (i % 3) * 0.04, 5), bone); s.position.set(0, 0.15 + i * 0.085, -0.17); s.rotation.x = -1.3; torso.add(s); }
  // gövdeye gömülü kurban yüzleri
  const faces: { g: THREE.Group; mouth: THREE.Mesh }[] = [];
  for (const [x, y, s, ry] of [[0.07, 0.62, 1, 0.2], [-0.1, 0.42, 0.85, -0.3], [0.05, 0.22, 0.7, 0.1]] as const) {
    const f = new THREE.Group(); f.position.set(x, y, 0.13); f.rotation.y = ry; f.scale.setScalar(s); f.name = 'vface'; torso.add(f);
    const head = new THREE.Mesh(sph(0.075, 14, 12), victimSkin); head.scale.set(0.85, 1.1, 0.55); f.add(head);
    for (const ex of [-0.027, 0.027]) { const e = new THREE.Mesh(sph(0.015, 8, 6), dark); e.position.set(ex, 0.018, 0.035); e.scale.z = 0.5; f.add(e); }
    const mouth = new THREE.Mesh(sph(0.02, 8, 6), dark); mouth.position.set(0, -0.035, 0.035); mouth.scale.set(0.9, 1.4, 0.4); f.add(mouth);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.02, 4), victimSkin); nose.rotation.x = Math.PI / 2; nose.position.set(0, -0.005, 0.042); f.add(nose);
    faces.push({ g: f, mouth });
  }
  // yırtık önlük parçaları
  const gowns: THREE.Mesh[] = [];
  // belden sarkan yırtık önlük şeritleri (göğüs açıkta kalır)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    if (Math.cos(a) > 0.55) continue; // ön orta boş
    const h = 0.35 + ((i * 37) % 10) / 20;
    const geo = new THREE.PlaneGeometry(0.11, h, 2, 6);
    geo.translate(0, -h / 2, 0);
    const m = new THREE.Mesh(geo, gown); m.position.set(Math.sin(a) * 0.15, 0.32, Math.cos(a) * 0.12); m.rotation.y = a; torso.add(m); gowns.push(m);
  }
  const shoulderRag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35, 4, 4).translate(0, -0.17, 0), gown); shoulderRag.position.set(0, 0.88, -0.16); shoulderRag.rotation.y = Math.PI; torso.add(shoulderRag); gowns.push(shoulderRag);

  // --- omuzlar + kollar (yere sürünen) ---
  const shoulders = new THREE.Group(); shoulders.position.y = 0.86; torso.add(shoulders);
  const arms: { up: THREE.Group; fore: THREE.Group; hand: THREE.Group; fingers: THREE.Group[] }[] = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Mesh(organic(sph(0.08, 12, 10), 0.01, 20), skin); sh.position.set(sx * 0.27, 0, 0); shoulders.add(sh);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18, 5), bone); spike.position.set(sx * 0.3, 0.09, -0.03); spike.rotation.z = -sx * 0.5; shoulders.add(spike);
    const len = sx < 0 ? 0.78 : 0.7;
    const up = limb(skin, len, 0.065, 0.045); up.position.set(sx * 0.29, 0, 0); up.rotation.z = sx * 0.12; shoulders.add(up);
    const elbow = new THREE.Mesh(sph(0.05, 8, 6), bone); elbow.position.y = -len; up.add(elbow);
    const fore = limb(skin, len * 1.05, 0.045, 0.03); fore.position.y = -len; up.add(fore);
    const hand = new THREE.Group(); hand.position.y = -len * 1.05; fore.add(hand);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.03), wet); palm.position.y = -0.04; hand.add(palm);
    const fingers: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const f1 = limb(wet, 0.14, 0.011, 0.009, 6); f1.position.set(-0.03 + i * 0.02, -0.08, 0); hand.add(f1);
      const f2 = limb(wet, 0.13, 0.009, 0.006, 6); f2.position.y = -0.14; f1.add(f2);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.08, 4), bone); claw.position.y = -0.17; claw.rotation.x = Math.PI; f2.add(claw);
      fingers.push(f1);
    }
    arms.push({ up, fore, hand, fingers });
  }

  // --- boyun + dikey yarılan kafa ---
  const neck = new THREE.Group(); neck.position.y = 0.94; torso.add(neck);
  const neckM = new THREE.Mesh(organic(cyl(0.045, 0.07, 0.42, 10), 0.008, 25), skin); neckM.position.y = 0.21; neck.add(neckM);
  const head = new THREE.Group(); head.position.y = 0.44; head.name = 'mhead'; neck.add(head);
  const cranium = new THREE.Mesh(organic(new THREE.SphereGeometry(0.15, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.4), 0.012, 16, 7), skin);
  cranium.scale.set(0.95, 1.35, 1.1); cranium.position.y = 0.04; head.add(cranium);
  const halves: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(0, 0, -0.08); pivot.name = side < 0 ? 'half0' : 'half1'; head.add(pivot);
    const half = new THREE.Mesh(organic(new THREE.SphereGeometry(0.15, 16, 16, side < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI, Math.PI * 0.32, Math.PI * 0.68), 0.01, 18, side * 3), skin);
    half.scale.set(0.95, 1.5, 1.15); half.position.set(0, 0.02, 0.08); pivot.add(half);
    const inner = new THREE.Mesh(organic(new THREE.SphereGeometry(0.135, 14, 12, side < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI, Math.PI * 0.36, Math.PI * 0.64), 0.015, 25, side), flesh);
    inner.scale.set(0.6, 1.4, 1.05); inner.position.set(0, 0.0, 0.08); pivot.add(inner);
    for (let i = 0; i < 13; i++) {
      const a = 0.42 - i * 0.15;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.065 + (i % 3) * 0.02, 4), bone);
      tooth.position.set(-side * 0.004, Math.sin(a) * 0.2 * 1.0, 0.08 + Math.cos(a) * 0.16); tooth.rotation.z = side * Math.PI / 2; pivot.add(tooth);
    }
    // asimetrik küçük gözler (yarıklarda)
    const e = new THREE.Mesh(sph(side < 0 ? 0.012 : 0.008, 8, 6), pin); e.position.set(side * 0.06, 0.05 + side * 0.02, 0.21); pivot.add(e);
    halves.push(pivot);
  }
  const throat = new THREE.Mesh(sph(0.06, 10, 8), dark); throat.position.set(0, -0.05, 0.02); head.add(throat);
  // boş, çökük göz çukurları (alnın üstünde, asimetrik)
  for (const [x, y, s] of [[-0.055, 0.115, 1], [0.06, 0.1, 0.8], [0.0, 0.16, 0.45]] as const) {
    const sock = new THREE.Mesh(sph(0.03 * s, 10, 8), dark); sock.scale.set(1.3, 0.8, 0.5); sock.position.set(x, y, 0.128 - Math.abs(x) * 0.25); head.add(sock);
    const pinE = new THREE.Mesh(sph(0.006 * s, 6, 4), pin); pinE.position.set(x, y, 0.135 - Math.abs(x) * 0.25); head.add(pinE);
  }
  // ışık yerine yalnızca parlayan malzeme kullanılır (performans); arayüz uyumu için sahte ışık nesnesi
  const eyeLight = new THREE.PointLight('#ffd8a0', 0, 0); eyeLight.visible = false;

  let phase = 0, snap = 0, snapT = 0, tilt = 0;
  return {
    group: g, eyeLight, face: head,
    update(t, dt, speed, agitated, scare = false, stunned = false) {
      phase += dt * (1.0 + speed * 1.5);
      const sw = Math.min(1, speed / 2.4);
      // bacaklar (digitigrade döngü)
      legs.forEach((l, i) => {
        const p = phase + i * Math.PI;
        l.thigh.rotation.x = -0.55 + Math.sin(p) * 0.5 * sw;
        l.shin.rotation.x = 1.25 + Math.max(0, Math.cos(p)) * 0.5 * sw;
        l.foot.rotation.x = -1.05 - Math.max(0, -Math.sin(p)) * 0.3 * sw;
      });
      hips.position.y = 1.18 + Math.abs(Math.sin(phase)) * 0.05 * sw - (agitated ? 0.08 : 0);
      hips.rotation.z = Math.sin(phase) * 0.07 * sw;
      torso.rotation.x = 0.38 + (agitated ? 0.22 : 0) + Math.sin(t * 1.1) * 0.03;
      torso.rotation.y = Math.sin(phase * 0.5) * 0.08 * sw;
      arms.forEach((a, i) => {
        const p = phase + i * Math.PI;
        a.up.rotation.x = Math.sin(p) * 0.35 * sw - (agitated ? 0.7 : 0.1);
        a.fore.rotation.x = -0.2 - (agitated ? 0.5 : 0.05) + Math.sin(t * 6 + i) * 0.03;
        a.fingers.forEach((f, k) => (f.rotation.x = 0.3 + Math.sin(t * 3 + k + i) * 0.15 + (agitated ? 0.3 : 0)));
      });
      faces.forEach((f, i) => {
        const k = Math.sin(t * (agitated ? 9 : 2.2) + i * 2);
        f.g.position.z = 0.13 + k * 0.012;
        f.mouth.scale.y = 1.2 + (agitated ? 1.4 + k * 0.6 : Math.max(0, k) * 0.8);
      });
      gowns.forEach((m, i) => {
        const p = m.geometry.attributes.position as THREE.BufferAttribute;
        for (let v = 0; v < p.count; v++) { const y = p.getY(v); p.setZ(v, Math.sin(t * 2.5 + p.getX(v) * 8 + i) * 0.04 * -y); }
        p.needsUpdate = true;
      });
      // kafa: ani dik açılı seğirmeler
      snapT -= dt;
      if (snapT <= 0) { snap = (Math.random() - 0.5) * (Math.random() < 0.25 ? 2.6 : 0.9); snapT = 0.3 + Math.random() * 2.2; tilt = (Math.random() - 0.5) * 0.5; }
      head.rotation.z += (snap - head.rotation.z) * Math.min(1, dt * 30);
      head.rotation.y += (tilt - head.rotation.y) * Math.min(1, dt * 10);
      head.rotation.x = agitated ? -0.6 : -0.4;
      const open = agitated ? 0.18 + Math.abs(Math.sin(t * 7)) * 0.12 : 0.03 + Math.max(0, Math.sin(t * 0.8)) * 0.05;
      halves[0].rotation.y = -open; halves[1].rotation.y = open;
      eyeLight.intensity = agitated ? 0.6 : 0.2;
      body.rotation.set(0, 0, 0); body.position.set(0, 0, 0);
      if (stunned) {
        // yere yığılmış, seğiriyor
        body.rotation.set(-1.42, 0, 0.18); body.position.set(0, 0.3, 1.3);
        head.rotation.z = Math.sin(t * 23) * 0.3 * (Math.random() < 0.3 ? 1 : 0.1);
        halves[0].rotation.y = -0.5; halves[1].rotation.y = 0.5;
        arms.forEach((a, i) => { a.up.rotation.x = 0.2 - i * 0.5; a.up.rotation.z = (i ? 1 : -1) * 0.5; a.fore.rotation.x = -0.3 + Math.sin(t * 17) * 0.12 * (Math.random() < 0.3 ? 1 : 0.2); });
        legs.forEach((l, i) => { l.thigh.rotation.x = -0.15 - i * 0.2; l.shin.rotation.x = 0.25 + i * 0.3; l.foot.rotation.x = -0.3; });
      }
      if (scare) {
        halves[0].rotation.y = -0.72 - Math.random() * 0.08; halves[1].rotation.y = 0.72 + Math.random() * 0.08;
        head.rotation.z = (Math.random() - 0.5) * 0.4; head.rotation.y = (Math.random() - 0.5) * 0.25; head.rotation.x = -0.62;
        arms.forEach((a, i) => { a.up.rotation.x = -2.1; a.up.rotation.z = (i ? 1 : -1) * 0.5; a.fore.rotation.x = -0.6; a.fingers.forEach((f) => (f.rotation.x = -0.4)); });
        faces.forEach((f) => (f.mouth.scale.y = 3));
        eyeLight.intensity = 0.9;
      }
    },
  };
}

// ======================================================================
//  OYUNCU KARAKTERLERİ
// ======================================================================
import { buildCharacter as buildProcedural, type PlayerModel } from './human';
import { buildSkinned, buildSkinnedMonster } from './skinned';
/** Önce gerçek iskeletli modeli dene; yüklenmediyse prosedürel modele dön */
export const buildCharacter = (charId: number, opts: { label?: string; labelColor?: string; outfit?: string } = {}): PlayerModel => buildSkinned(charId, opts) ?? buildProcedural(charId, opts);
function lathe(points: [number, number][], seg = 20) { return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
export type { PlayerModel };

export const buildPlayer = (charId: number, name: string, color: string, outfit?: string) => buildCharacter(charId, { label: name, labelColor: color, outfit });

// ======================================================================
//  1. ŞAHIS: gerçekçi el feneri + el, kurusıkı tabanca
// ======================================================================
export function buildViewHands(skinColor = '#c9a88e', sleeveColor = '#4a5254'): { group: THREE.Group; lens: THREE.MeshBasicMaterial } {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.7 });
  const knurl = new THREE.MeshStandardMaterial({ map: knurlTexture(), roughness: 0.55, metalness: 0.7, color: '#888' });
  const alu = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.35, metalness: 0.85 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#0e0e0e', roughness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e6e6e6', roughness: 0.08, metalness: 1 });
  // fener gövdesi (Z ekseni boyunca, ileri = -Z)
  const fl = new THREE.Group(); g.add(fl);
  const tube = new THREE.Mesh(cyl(0.019, 0.019, 0.17, 20), knurl); tube.rotation.x = Math.PI / 2; tube.position.z = 0.01; fl.add(tube);
  const tail = new THREE.Mesh(cyl(0.021, 0.02, 0.03, 20), alu); tail.rotation.x = Math.PI / 2; tail.position.z = 0.11; fl.add(tail);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0025, 6, 14), chrome); ring.position.set(0, 0, 0.13); fl.add(ring);
  const neckP = lathe([[0.019, 0], [0.021, 0.012], [0.03, 0.04], [0.033, 0.06], [0.033, 0.07]], 24);
  const headM = new THREE.Mesh(neckP, alu); headM.rotation.x = -Math.PI / 2; headM.position.z = -0.075; fl.add(headM);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.004, 8, 24), chrome); bezel.position.z = -0.146; fl.add(bezel);
  const reflector = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.025, 24, 1, true), chrome); reflector.rotation.x = Math.PI / 2; reflector.position.z = -0.135; fl.add(reflector);
  const lensMat = new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0.95 });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 24), lensMat); lens.position.z = -0.147; lens.rotation.y = Math.PI; fl.add(lens);
  const btn = new THREE.Mesh(cyl(0.006, 0.006, 0.008, 10), rubber); btn.position.set(0, 0.02, -0.03); fl.add(btn);
  // el (parmaklar gövdeyi kavrıyor)
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.035, 0.085), skin); palm.position.set(0.012, -0.028, 0.03); g.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 6, 10, Math.PI * 1.25), skin);
    f.rotation.set(0, Math.PI / 2, -0.4); f.position.set(0.0, -0.002, 0.065 - i * 0.02); g.add(f);
  }
  const thumb = new THREE.Mesh(cap(0.009, 0.035, 8), skin); thumb.position.set(-0.006, 0.02, -0.012); thumb.rotation.x = Math.PI / 2 + 0.2; g.add(thumb);
  const wrist = new THREE.Mesh(cap(0.032, 0.12, 10), skin); wrist.rotation.x = Math.PI / 2; wrist.position.set(0.015, -0.03, 0.13); g.add(wrist);
  const sleeve = new THREE.Mesh(cyl(0.045, 0.05, 0.25, 14), new THREE.MeshStandardMaterial({ map: fabricTexture(sleeveColor, 5), roughness: 0.95 }));
  sleeve.rotation.x = Math.PI / 2; sleeve.position.set(0.015, -0.03, 0.3); g.add(sleeve);
  return { group: g, lens: lensMat };
}

export function buildViewGun(skinColor = '#c9a88e'): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.35, metalness: 0.8 });
  const grip = new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: 0.7 });
  const orange = new THREE.MeshStandardMaterial({ color: '#ff6a10', emissive: '#5a1a00', roughness: 0.5 });
  const skin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.7 });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.16), metal); slide.position.set(0, 0.03, -0.03); g.add(slide);
  const barrel = new THREE.Mesh(cyl(0.008, 0.008, 0.03, 12), orange); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.025, -0.12); g.add(barrel);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.02, 0.12), metal); frame.position.set(0, 0.005, -0.02); g.add(frame);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.09, 0.04), grip); gr.position.set(0, -0.04, 0.03); gr.rotation.x = -0.25; g.add(gr);
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 6, 12, Math.PI), metal); guard.position.set(0, -0.006, -0.012); guard.rotation.set(0, Math.PI / 2, Math.PI); g.add(guard);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.006), metal); sight.position.set(0, 0.049, -0.1); g.add(sight);
  // gerçek model gelince basit gövdeyi gizle
  const simple = [...g.children];
  gunMesh((real) => { for (const c of simple) c.visible = false; real.position.set(0, 0.03, -0.01); real.scale.setScalar(0.9); g.add(real); });
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.07), skin); hand.position.set(0.004, -0.045, 0.04); hand.rotation.x = -0.25; g.add(hand);
  const wrist = new THREE.Mesh(cap(0.03, 0.12, 10), skin); wrist.rotation.x = Math.PI / 2; wrist.position.set(0.004, -0.07, 0.13); g.add(wrist);
  return g;
}
