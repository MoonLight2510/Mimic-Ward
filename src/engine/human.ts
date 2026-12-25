// Gerçekçi oranlı, prosedürel insan modelleri (oyuncu karakterleri)
import * as THREE from 'three';
import { fabricTexture, labelTexture, rng } from './textures';
import { charOf } from '../game/characters';

export interface PlayerModel {
  group: THREE.Group;
  flash: THREE.SpotLight;
  flashLens: THREE.Mesh;
  /** kozmetik kıyafeti yüklendi mi (değilse yüklenince yeniden kurulmalı) */
  cosReady?: boolean;
  update(dt: number, moving: boolean, run: boolean, crouch: boolean, downed: boolean, pitch: number): void;
}

// ---------- dokular ----------
const texCache = new Map<string, THREE.Texture>();
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, srgb = true) {
  const k = `${key}|${w}x${h}`;
  const hit = texCache.get(k); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, rng(key.length * 97 + w));
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  texCache.set(k, t); return t;
}
/** Ten: hafif renk dalgalanması, kızarıklık, gözenek */
function skinTex(tone: string) {
  return canvasTex(`skin${tone}`, 256, 256, (g, r) => {
    g.fillStyle = tone; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 256, rad = 10 + r() * 40; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${r() < 0.5 ? '190,90,80' : '120,90,70'},0.08)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    for (let i = 0; i < 5000; i++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${r() * 0.035})`; g.fillRect(r() * 256, r() * 256, 1, 1); }
  });
}
/** Saç: ince teller */
function hairTex(color: string) {
  return canvasTex(`hair${color}`, 128, 256, (g, r) => {
    g.fillStyle = color; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 900; i++) {
      const x = r() * 128, l = 20 + r() * 80, a = r() < 0.5 ? 255 : 0;
      g.strokeStyle = `rgba(${a},${a},${a},${0.04 + r() * 0.08})`; g.lineWidth = 0.6 + r();
      g.beginPath(); g.moveTo(x, r() * 256); g.lineTo(x + (r() - 0.5) * 6, l); g.stroke();
    }
  });
}

// ---------- geometri yardımcıları ----------
const seg = 16;
/** kökü (0,0,0), -Y yönünde uzanan konik uzuv */
function tube(mat: THREE.Material, len: number, rTop: number, rBot: number) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, seg, 4); geo.translate(0, -len / 2, 0);
  g.add(new THREE.Mesh(geo, mat)); return g;
}
const sph = (r: number, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
function lathe(points: [number, number][], segs = 28, phiStart = 0, phiLen = Math.PI * 2) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segs, phiStart, phiLen);
}

/** Kafatası: yüz düzlüğü, çene incelmesi, arka kafa hacmi */
function skullGeo() {
  const R = 0.095;
  const g = new THREE.SphereGeometry(R, 36, 28);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = y < 0 ? -y / R : 0;
    x *= 1 - 0.36 * k * k; // çene incelir
    z *= 1 - 0.1 * k;
    if (z < 0) z -= 0.012 * k * (1 - Math.abs(x) / R); // çene öne
    if (z > 0) z *= 1.1; // arka kafa
    if (z < -0.062) z = -0.062 + (z + 0.062) * 0.55; // yüz düzlüğü
    if (Math.abs(y) < 0.03 && z < 0) x *= 0.95; // şakaklar
    y *= 1.2;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export function buildCharacter(charId: number, opts: { label?: string; labelColor?: string } = {}): PlayerModel {
  const ch = charOf(charId);
  const skin = new THREE.MeshStandardMaterial({ color: '#ffffff', map: skinTex(ch.skin), roughness: 0.52, metalness: 0 });
  const lip = new THREE.MeshStandardMaterial({ color: '#a86460', roughness: 0.4 });
  const hairM = new THREE.MeshStandardMaterial({ color: '#ffffff', map: hairTex(ch.hair), roughness: 0.75 });
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.25 });
  const irisM = new THREE.MeshStandardMaterial({ color: ['#4a3322', '#3d5a6a', '#2e2418', '#556644'][charId % 4], roughness: 0.15 });
  const black = new THREE.MeshStandardMaterial({ color: '#0a0a0a', roughness: 0.2 });
  const fab = (color: string, seed: number) => { const t = fabricTexture(color, seed); return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.6, roughness: 0.92, side: THREE.DoubleSide }); };
  const cloth = fab(ch.cloth, 20 + charId);
  const accent = fab(ch.accent, 40 + charId);
  const pantsM = ch.outfit === 'doctor' ? fab('#2c3036', 61) : ch.outfit === 'patient' ? skin : cloth;
  const shoeM = new THREE.MeshStandardMaterial({ color: ch.outfit === 'nurse' ? '#e8e8e2' : ch.outfit === 'patient' ? '#b8b2a4' : '#221d1a', roughness: 0.45 });
  const soleM = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.4, metalness: 0.5 });

  const g = new THREE.Group();
  const body = new THREE.Group(); body.scale.setScalar(ch.height); g.add(body);

  // ---------- gövde ----------
  const torso = new THREE.Group(); torso.position.y = 0.9; body.add(torso);
  const torsoProf: [number, number][] = [[0.0, -0.02], [0.12, -0.01], [0.168, 0.05], [0.172, 0.13], [0.152, 0.25], [0.148, 0.31], [0.163, 0.39], [0.19, 0.47], [0.198, 0.53], [0.172, 0.575], [0.1, 0.605], [0.05, 0.615]];
  const topMat = ch.outfit === 'patient' ? cloth : ch.outfit === 'doctor' ? fab('#c9d6e4', 62) : ch.outfit === 'tech' ? accent : cloth;
  const torsoM = new THREE.Mesh(lathe(torsoProf), topMat); torsoM.scale.z = 0.62; torso.add(torsoM);
  // V yaka / boyun dibi ten
  const chestSkin = new THREE.Mesh(new THREE.CircleGeometry(0.05, 3), skin); chestSkin.position.set(0, 0.56, -0.118); chestSkin.rotation.set(0.25, Math.PI, Math.PI); chestSkin.scale.set(1, 1.3, 1); torso.add(chestSkin);
  for (const sx of [-1, 1]) { const sh = new THREE.Mesh(sph(0.058), topMat); sh.scale.set(1, 0.82, 0.9); sh.position.set(sx * 0.188, 0.555, 0); torso.add(sh); }
  const neck = tube(skin, 0.12, 0.044, 0.05); neck.position.y = 0.72; torso.add(neck);

  // ---------- kafa ----------
  const head = new THREE.Group(); head.position.y = 0.79; torso.add(head);
  const skull = new THREE.Mesh(skullGeo(), skin); head.add(skull);
  // gözler
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(sx * 0.031, 0.014, -0.074); head.add(eye);
    const ball = new THREE.Mesh(sph(0.0118, 16, 12), white); eye.add(ball);
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0058, 18), irisM); iris.position.z = -0.0116; iris.rotation.y = Math.PI; eye.add(iris);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0026, 12), black); pupil.position.z = -0.0118; pupil.rotation.y = Math.PI; eye.add(pupil);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0128, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), skin); lid.rotation.x = -0.35; eye.add(lid);
    const low = new THREE.Mesh(new THREE.SphereGeometry(0.0124, 16, 6, 0, Math.PI * 2, Math.PI * 0.72, Math.PI * 0.28), skin); eye.add(low);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0034, 0.024, 4, 8), hairM); brow.position.set(sx * 0.002, 0.021, -0.006); brow.rotation.z = Math.PI / 2 - sx * 0.12; eye.add(brow);
  }
  // burun
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.0115, 0.042, 12), skin); nose.position.set(0, -0.004, -0.084); nose.rotation.x = -Math.PI / 2 - 0.42; head.add(nose);
  const tip = new THREE.Mesh(sph(0.0088, 12, 10), skin); tip.position.set(0, -0.019, -0.097); head.add(tip);
  for (const sx of [-1, 1]) { const w2 = new THREE.Mesh(sph(0.0062, 10, 8), skin); w2.position.set(sx * 0.0095, -0.022, -0.09); head.add(w2); }
  // dudaklar
  const upLip = new THREE.Mesh(new THREE.TorusGeometry(0.0135, 0.0036, 6, 14, Math.PI), lip); upLip.position.set(0, -0.039, -0.082); upLip.rotation.z = Math.PI; upLip.scale.set(1, 0.42, 0.6); head.add(upLip);
  const loLip = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0042, 6, 14, Math.PI), lip); loLip.position.set(0, -0.043, -0.081); loLip.scale.set(1, 0.45, 0.6); head.add(loLip);
  // kulaklar
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(sph(0.022, 14, 10), skin); ear.scale.set(0.32, 1, 0.68); ear.position.set(sx * 0.083, 0.004, 0.008); ear.rotation.y = sx * 0.3; head.add(ear);
    const lobe = new THREE.Mesh(sph(0.008, 8, 6), skin); lobe.position.set(sx * 0.084, -0.016, 0.004); head.add(lobe);
  }
  // saç / başlık
  const hairShell = (thetaLen: number, sc: [number, number, number], y = 0.008, z = 0.006, opacity = 1) => {
    const geo = new THREE.SphereGeometry(0.1, 32, 20, 0, Math.PI * 2, 0, thetaLen);
    const m = new THREE.Mesh(geo, opacity < 1 ? new THREE.MeshStandardMaterial({ color: ch.hair, roughness: 1, transparent: true, opacity }) : hairM);
    m.scale.set(...sc); m.position.set(0, y, z); m.rotation.x = -0.32; head.add(m); return m;
  };
  if (ch.outfit === 'nurse') {
    hairShell(Math.PI * 0.6, [1.02, 1.2, 1.1]);
    const bun = new THREE.Mesh(sph(0.045, 18, 14), hairM); bun.scale.set(1, 0.85, 0.9); bun.position.set(0, 0.03, 0.1); head.add(bun);
    const capM = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.042, 24, 1, true), white); capM.position.set(0, 0.112, 0.0); capM.rotation.x = -0.3; head.add(capM);
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.068, 24), white); top.position.set(0, 0.133, -0.006); top.rotation.x = -Math.PI / 2 - 0.3; head.add(top);
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), new THREE.MeshBasicMaterial({ color: '#b02020', side: THREE.DoubleSide })); cross.position.set(0, 0.112, -0.083); cross.rotation.x = -0.3; head.add(cross);
  } else if (ch.outfit === 'tech') {
    hairShell(Math.PI * 0.5, [1.0, 1.1, 1.04]);
    const capTop = new THREE.Mesh(new THREE.SphereGeometry(0.102, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), cloth); capTop.scale.set(1.02, 0.95, 1.06); capTop.position.y = 0.03; head.add(capTop);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.006, 24, 1, false, Math.PI * 0.62, Math.PI * 0.76), cloth); brim.position.set(0, 0.04, -0.05); brim.scale.z = 1.6; head.add(brim);
    const stub = new THREE.Mesh(new THREE.SphereGeometry(0.0965, 28, 14, Math.PI * 0.1, Math.PI * 0.8, Math.PI * 0.52, Math.PI * 0.3), new THREE.MeshStandardMaterial({ color: ch.hair, roughness: 1, transparent: true, opacity: 0.55 }));
    stub.rotation.y = Math.PI; stub.scale.set(1, 1.2, 1.02); head.add(stub);
  } else if (ch.outfit === 'patient') {
    hairShell(Math.PI * 0.55, [1.0, 1.2, 1.08], 0.004, 0.004, 0.55);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.014, 10, 32), fab('#ece8de', 7)); band.rotation.x = Math.PI / 2 + 0.28; band.position.y = 0.05; band.scale.set(1, 1.08, 1); head.add(band);
    const stain = new THREE.Mesh(sph(0.014, 8, 6), new THREE.MeshStandardMaterial({ color: '#6a1414', roughness: 0.6 })); stain.position.set(0.062, 0.062, -0.06); stain.scale.set(1, 0.5, 0.4); head.add(stain);
  } else {
    hairShell(Math.PI * 0.6, [1.03, 1.2, 1.1]);
    const side = new THREE.Mesh(sph(0.05, 16, 12), hairM); side.scale.set(1.2, 0.5, 1.4); side.position.set(-0.05, 0.09, -0.01); head.add(side);
    const gm = new THREE.MeshStandardMaterial({ color: '#111', metalness: 0.9, roughness: 0.25 });
    const lm = new THREE.MeshPhysicalMaterial({ color: '#cfe0ea', transparent: true, opacity: 0.18, roughness: 0.02, metalness: 0.1 });
    for (const sx of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0022, 6, 20), gm); rim.position.set(sx * 0.031, 0.013, -0.088); rim.scale.set(1.15, 0.85, 1); head.add(rim);
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.0175, 18), lm); l.position.set(sx * 0.031, 0.013, -0.089); l.rotation.y = Math.PI; head.add(l);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.002, 0.09), gm); arm.position.set(sx * 0.06, 0.015, -0.045); head.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.002, 0.002), gm); bridge.position.set(0, 0.016, -0.09); head.add(bridge);
  }

  // ---------- kollar ----------
  const longSleeve = ch.outfit === 'tech' || ch.outfit === 'doctor';
  const sleeveM = ch.outfit === 'doctor' ? cloth : ch.outfit === 'tech' ? accent : cloth;
  const arms: { up: THREE.Group; fo: THREE.Group; hand: THREE.Group }[] = [];
  for (const sx of [-1, 1]) {
    const up = tube(longSleeve ? sleeveM : skin, 0.29, 0.047, 0.038); up.position.set(sx * 0.205, 0.545, 0); torso.add(up);
    if (!longSleeve) { const sl = tube(sleeveM, 0.13, 0.056, 0.05); up.add(sl); }
    const elbow = new THREE.Mesh(sph(0.037, 14, 10), longSleeve ? sleeveM : skin); elbow.position.y = -0.29; up.add(elbow);
    const fo = tube(longSleeve ? sleeveM : skin, 0.255, 0.036, 0.027); fo.position.y = -0.29; up.add(fo);
    if (longSleeve) { const cuff = tube(skin, 0.03, 0.026, 0.025); cuff.position.y = -0.245; fo.add(cuff); }
    const hand = new THREE.Group(); hand.position.y = -0.27; fo.add(hand);
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.04, 6, 12), skin); palm.scale.set(1.28, 1, 0.55); palm.position.y = -0.035; hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const fg = new THREE.Group(); fg.position.set((f - 1.5) * 0.012 * -sx, -0.065, 0); fg.rotation.x = 0.25 + f * 0.04; hand.add(fg);
      const len = [0.042, 0.048, 0.045, 0.036][f];
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, len, 4, 8), skin); m.position.y = -len / 2; fg.add(m);
    }
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.035, 4, 8), skin); th.position.set(sx * 0.024, -0.03, -0.01); th.rotation.z = sx * 0.6; th.rotation.x = -0.3; hand.add(th);
    arms.push({ up, fo, hand });
  }

  // ---------- bacaklar ----------
  const legs: { th: THREE.Group; sh: THREE.Group }[] = [];
  for (const sx of [-1, 1]) {
    const th = tube(pantsM, 0.43, 0.078, 0.056); th.position.set(sx * 0.088, 0.92, 0); body.add(th);
    const knee = new THREE.Mesh(sph(0.054, 14, 10), pantsM); knee.position.y = -0.43; th.add(knee);
    const sh = new THREE.Group(); sh.position.y = -0.43; th.add(sh);
    const shin = new THREE.Mesh(lathe([[0.034, -0.42], [0.04, -0.34], [0.054, -0.2], [0.056, -0.12], [0.05, 0]], 18), ch.outfit === 'patient' ? skin : pantsM); sh.add(shin);
    if (ch.outfit === 'patient') { const sock = tube(fab('#d8d4c8', 8), 0.08, 0.037, 0.035); sock.position.y = -0.36; sh.add(sock); }
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.15, 6, 14), shoeM); shoe.rotation.x = Math.PI / 2; shoe.scale.set(1, 1, 0.62); shoe.position.set(0, -0.455, -0.045); sh.add(shoe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.25), soleM); sole.position.set(0, -0.485, -0.045); sh.add(sole);
    legs.push({ th, sh });
  }
  // kalça bağlantısı
  const pelvis = new THREE.Mesh(sph(0.16, 24, 16), pantsM); pelvis.scale.set(1.08, 0.55, 0.68); pelvis.position.y = 0.92; body.add(pelvis);

  // ---------- kıyafet katmanları ----------
  if (ch.outfit === 'doctor') {
    const coatProf: [number, number][] = [[0.205, -0.5], [0.2, -0.3], [0.18, -0.05], [0.175, 0.1], [0.16, 0.22], [0.176, 0.32], [0.2, 0.4], [0.207, 0.46], [0.182, 0.51], [0.11, 0.545]];
    const coat = new THREE.Mesh(lathe(coatProf, 30, Math.PI + 0.32, Math.PI * 2 - 0.64), cloth); coat.position.y = 0.05; coat.scale.z = 0.66; torso.add(coat);
    for (const sx of [-1, 1]) { const lap = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.2), cloth); lap.position.set(sx * 0.045, 0.47, -0.122); lap.rotation.set(-0.15, Math.PI, sx * 0.3); torso.add(lap); }
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.26, 0.004), new THREE.MeshStandardMaterial({ color: '#6a1c22', roughness: 0.6 })); tie.position.set(0, 0.42, -0.118); tie.rotation.x = 0.06; torso.add(tie);
    const steth = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.005, 8, 28, Math.PI * 1.25), dark); steth.position.set(0, 0.5, -0.085); steth.rotation.set(0.45, 0, Math.PI * 1.12); torso.add(steth);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 8), new THREE.MeshStandardMaterial({ color: '#2244aa' })); pen.position.set(-0.1, 0.42, -0.124); torso.add(pen);
  } else if (ch.outfit === 'tech') {
    const bib = new THREE.Mesh(lathe([[0.165, 0.0], [0.17, 0.12], [0.158, 0.22], [0.15, 0.3], [0.16, 0.38]], 24, Math.PI * 0.62, Math.PI * 0.76), cloth); bib.scale.z = 0.66; bib.position.y = 0.0; torso.add(bib);
    for (const sx of [-1, 1]) { const strap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.24, 0.26), cloth); strap.position.set(sx * 0.085, 0.46, 0.0); torso.add(strap); }
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.045, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#3a2a1a', roughness: 0.55, side: THREE.DoubleSide })); belt.position.y = 0.06; belt.scale.z = 0.66; torso.add(belt);
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.05), new THREE.MeshStandardMaterial({ color: '#4a3622', roughness: 0.7 })); pouch.position.set(0.17, 0.0, -0.03); torso.add(pouch);
    for (const sx of [-1, 1]) for (const y of [-0.3, -0.36]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.055, 0.02, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#d8c020', emissive: '#554400', emissiveIntensity: 0.4, side: THREE.DoubleSide })); st.position.y = y; legs[(sx + 1) / 2].th.add(st); }
  } else if (ch.outfit === 'patient') {
    const gown = new THREE.Mesh(lathe([[0.215, -0.42], [0.205, -0.22], [0.178, 0.02], [0.17, 0.15], [0.162, 0.26], [0.18, 0.37], [0.204, 0.46], [0.208, 0.52], [0.18, 0.57], [0.1, 0.6]], 30), cloth);
    gown.scale.z = 0.66; torso.add(gown);
    for (const y of [0.3, 0.45]) { const tie2 = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 10), accent); tie2.position.set(0, y, 0.115); torso.add(tie2); }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.022, 14, 1, true), white); band.position.y = -0.2; arms[0].fo.add(band);
  } else {
    const pocket = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.065), accent); pocket.position.set(0.08, 0.43, -0.121); pocket.rotation.y = Math.PI; torso.add(pocket);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.06, 8), dark); pen.position.set(0.09, 0.47, -0.123); torso.add(pen);
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 14), dark); watch.position.set(0.075, 0.405, -0.124); watch.rotation.x = Math.PI / 2; torso.add(watch);
    const lanyard = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.0035, 6, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#2050a0', roughness: 0.6 })); lanyard.position.set(0, 0.52, -0.1); lanyard.rotation.set(0.35, 0, Math.PI); torso.add(lanyard);
  }
  // yaka kartı (oyuncu rengi)
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.07), new THREE.MeshStandardMaterial({ color: '#f0ece0', emissive: opts.labelColor ?? '#888', emissiveIntensity: 0.3 }));
  badge.position.set(-0.08, 0.42, ch.outfit === 'doctor' ? -0.132 : -0.124); badge.rotation.y = Math.PI; torso.add(badge);

  // ---------- sağ elde fener ----------
  const hR = arms[1].hand;
  const flBody = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.15, 14), dark); flBody.position.set(0, -0.06, -0.012); hR.add(flBody);
  const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.045, 16), dark); flHead.position.set(0, -0.155, -0.012); hR.add(flHead);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 16), new THREE.MeshBasicMaterial({ color: '#fff7d8' }));
  lens.position.set(0, -0.179, -0.012); lens.rotation.x = Math.PI / 2; hR.add(lens);
  const flash = new THREE.SpotLight('#ffe9c0', 0, 22, 0.42, 0.45, 1.5);
  flash.position.set(0, -0.182, -0.012); hR.add(flash);
  const tgt = new THREE.Object3D(); tgt.position.set(0, -3, -0.012); hR.add(tgt); flash.target = tgt;

  if (opts.label) {
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(opts.label, opts.labelColor ?? '#ccc'), transparent: true, depthWrite: false, opacity: 0.6 }));
    label.scale.set(0.8, 0.2, 1); label.position.y = 2.05; g.add(label);
  }

  let ph = 0, breathe = 0;
  return {
    group: g, flash, flashLens: lens,
    update(dt, moving, run, crouch, downed, pitch) {
      ph += dt * (moving ? (run ? 10 : 6.5) : 1.1);
      breathe += dt * (run ? 4 : 1.6);
      const a = moving ? (run ? 0.8 : 0.5) : 0;
      legs.forEach((l, i) => {
        const s = Math.sin(ph + i * Math.PI);
        l.th.rotation.x = s * a + (crouch ? 1.2 : 0);
        l.sh.rotation.x = -(Math.max(0, -Math.cos(ph + i * Math.PI)) * a * 1.2 + (crouch ? 1.9 : 0));
      });
      arms[0].up.rotation.set(-Math.sin(ph) * a * 0.7, 0, -0.07);
      arms[0].fo.rotation.x = 0.2 + (run ? 0.8 : 0.1);
      arms[1].up.rotation.set(0.85 + pitch * 0.8, 0, 0.05);
      arms[1].fo.rotation.x = 0.55;
      torso.rotation.x = run ? -0.1 : crouch ? -0.2 : 0;
      torso.scale.set(1 + Math.sin(breathe) * 0.008, 1, 1 + Math.sin(breathe) * 0.012);
      head.rotation.x = -pitch * 0.4 + Math.sin(ph * 0.5) * 0.015;
      body.position.y = crouch ? -0.42 : (moving ? Math.abs(Math.sin(ph)) * 0.022 : 0);
      body.rotation.x = downed ? -Math.PI / 2 + 0.12 : 0;
      body.position.z = downed ? -0.85 : 0;
      if (downed) {
        body.position.y = 0.16;
        const c = moving ? ph * 0.55 : 0;
        arms[0].up.rotation.x = Math.PI * 0.82 + Math.sin(c) * (moving ? 0.55 : 0.1); arms[0].fo.rotation.x = 0.3 + Math.max(0, -Math.sin(c)) * 0.9;
        arms[1].up.rotation.x = Math.PI * 0.82 - Math.sin(c) * (moving ? 0.55 : 0.1); arms[1].fo.rotation.x = 0.3 + Math.max(0, Math.sin(c)) * 0.9;
        legs.forEach((l, i) => { l.th.rotation.x = moving ? Math.sin(c + i * Math.PI) * 0.15 : 0; l.sh.rotation.x = -0.2; });
        head.rotation.x = -0.9;
        body.position.x = moving ? Math.sin(c) * 0.04 : 0;
      } else body.position.x = 0;
    },
  };
}
