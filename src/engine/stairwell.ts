// U dönüşlü gerçek merdiven boşluğu modeli (iki uçta da birebir aynısı kurulur).
// Yerel eksenler: x = u (doğu, 0..CELL), z = v (güney, 0..CELL), y = 0 alt kat zemini … 3 üst kat zemini … TOP tavan.
import * as THREE from 'three';
import { CELL, STAIR_LAND } from '../game/map';
import { rng } from './textures';
import { bloodMaterial } from './blood';

export const STAIR_TOP = 5.9;
const C = CELL, L = STAIR_LAND, T = 0.09; // duvar kalınlığı
const DA = { v0: 0.16, v1: 1.1, y0: 3, y1: 5.05 };   // üst kapı (kuzey yarı)
const DB = { v0: 1.4, v1: 2.34, y0: 0, y1: 2.05 };   // alt kapı (güney yarı)

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let mats: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  const r = rng(4242);
  // duvar: altı eski hastane yeşili yağlı boya, üstü kirli badana; ayrımda koyu şerit; lekeler, kabarmış boya, rutubet
  const wall = canvasTex(512, 1024, (g) => {
    g.fillStyle = '#b9b6a8'; g.fillRect(0, 0, 512, 1024);
    g.fillStyle = '#3f5a4c'; g.fillRect(0, 600, 512, 424);
    g.fillStyle = '#1f2a24'; g.fillRect(0, 590, 512, 14);
    for (let i = 0; i < 140; i++) { const x = r() * 512, y = r() * 1024, rr = 10 + r() * 60; const gr0 = g.createRadialGradient(x, y, 0, x, y, rr); gr0.addColorStop(0, `rgba(${40 + r() * 30},${35 + r() * 25},${18 + r() * 15},${0.05 + r() * 0.1})`); gr0.addColorStop(1, 'rgba(40,35,20,0)'); g.fillStyle = gr0; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 4000; i++) { const v = r() * 40; g.fillStyle = `rgba(${v},${v},${v * 0.8},0.05)`; g.fillRect(r() * 512, r() * 1024, 1, 1); }
    // rutubet: aşağıdan yukarı kahverengi
    const gr = g.createLinearGradient(0, 1024, 0, 760); gr.addColorStop(0, 'rgba(40,30,15,0.55)'); gr.addColorStop(1, 'rgba(40,30,15,0)'); g.fillStyle = gr; g.fillRect(0, 760, 512, 264);
    // akıntı izleri
    for (let i = 0; i < 26; i++) { const x = r() * 512, y = r() * 500, h = 80 + r() * 380; const g2 = g.createLinearGradient(0, y, 0, y + h); g2.addColorStop(0, 'rgba(50,40,20,0.22)'); g2.addColorStop(1, 'rgba(50,40,20,0)'); g.fillStyle = g2; g.fillRect(x, y, 2 + r() * 5, h); }
    // kabarmış/dökülmüş boya
    for (let i = 0; i < 18; i++) { const x = r() * 512, y = 600 + r() * 400; g.fillStyle = 'rgba(120,116,104,0.9)'; g.beginPath(); g.ellipse(x, y, 6 + r() * 20, 4 + r() * 10, r() * 3, 0, 7); g.fill(); g.strokeStyle = 'rgba(25,30,25,0.6)'; g.lineWidth = 1; g.stroke(); }
    // çatlaklar
    g.strokeStyle = 'rgba(20,18,12,0.5)'; g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) { let x = r() * 512, y = r() * 1024; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 40; y += r() * 30; g.lineTo(x, y); } g.stroke(); }
  });
  wall.repeat.set(1, 1);
  // basamak: aşınmış mozaik (terrazzo), kenarı kirli
  const step = canvasTex(256, 256, (g) => {
    g.fillStyle = '#8d877a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) { const v = 90 + r() * 120; g.fillStyle = `rgba(${v},${v * 0.95},${v * 0.85},0.8)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3); }
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(30,25,18,${0.05 + r() * 0.1})`; g.beginPath(); g.arc(r() * 256, r() * 256, 3 + r() * 18, 0, 7); g.fill(); }
    // ortası daha aşınmış/açık (çok basılmış)
    const gr = g.createRadialGradient(128, 128, 10, 128, 128, 130); gr.addColorStop(0, 'rgba(200,195,180,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  });
  const concreteT = canvasTex(256, 256, (g) => {
    g.fillStyle = '#6b675e'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1200; i++) { const v = 60 + r() * 70; g.fillStyle = `rgba(${v},${v},${v * 0.9},0.35)`; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(20,18,12,${0.06 + r() * 0.1})`; g.beginPath(); g.arc(r() * 256, r() * 256, 4 + r() * 30, 0, 7); g.fill(); }
  });
  const doorT = canvasTex(256, 512, (g) => {
    g.fillStyle = '#56645a'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(30,30,25,${r() * 0.12})`; g.beginPath(); g.arc(r() * 256, r() * 512, 1 + r() * 9, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,70,40,${0.2 + r() * 0.3})`; g.beginPath(); g.arc(r() * 256, 300 + r() * 212, 2 + r() * 10, 0, 7); g.fill(); }   // pas
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4; g.strokeRect(18, 18, 220, 476);
    g.fillStyle = '#0c0f0e'; g.fillRect(78, 70, 100, 130);                              // tel camlı pencere
    g.strokeStyle = 'rgba(160,170,170,0.35)'; g.lineWidth = 1; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(78 + k * 12.5, 70); g.lineTo(78 + k * 12.5, 200); g.stroke(); g.beginPath(); g.moveTo(78, 70 + k * 16); g.lineTo(178, 70 + k * 16); g.stroke(); }
  });
  const sign = (text: string, sub: string, bg = '#0d3a1c') => canvasTex(256, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#d8e8d0'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 116);
    g.fillStyle = '#e8f4e0'; g.font = 'bold 48px Arial'; g.textAlign = 'center'; g.fillText(text, 128, 62); g.font = 'bold 24px Arial'; g.fillText(sub, 128, 104);
    g.fillStyle = 'rgba(70,8,5,0.6)'; for (let i = 0; i < 10; i++) g.fillRect(140 + r() * 100, 60 + r() * 60, 3, 6 + r() * 16);
  });
  const stencil = canvasTex(512, 256, (g) => {
    g.clearRect(0, 0, 512, 256); g.fillStyle = 'rgba(25,22,18,0.82)'; g.font = 'bold 170px Arial Black, Arial'; g.textAlign = 'center'; g.fillText('-1', 256, 190);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${r()})`; g.fillRect(r() * 512, r() * 256, 2 + r() * 8, 2 + r() * 8); }
  });
  return {
    wall: new THREE.MeshStandardMaterial({ map: wall, roughness: 0.85 }),
    step: new THREE.MeshStandardMaterial({ map: step, roughness: 0.6 }),
    concrete: new THREE.MeshStandardMaterial({ map: concreteT, roughness: 0.95 }),
    nosing: new THREE.MeshStandardMaterial({ color: '#2b2a27', roughness: 0.45, metalness: 0.7 }),
    rail: new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.4, metalness: 0.75 }),
    door: new THREE.MeshStandardMaterial({ map: doorT, roughness: 0.55, metalness: 0.4 }),
    frame: new THREE.MeshStandardMaterial({ color: '#2d332e', roughness: 0.5, metalness: 0.6 }),
    signDown: new THREE.MeshStandardMaterial({ map: sign('BODRUM ↓', 'B1 · MORG · ARŞİV'), emissive: '#ffffff', emissiveMap: sign('BODRUM ↓', 'B1 · MORG · ARŞİV'), emissiveIntensity: 0.5 }),
    signUp: new THREE.MeshStandardMaterial({ map: sign('ZEMİN ↑', 'ÇIKIŞ · KORİDOR'), emissive: '#ffffff', emissiveMap: sign('ZEMİN ↑', 'ÇIKIŞ · KORİDOR'), emissiveIntensity: 0.5 }),
    stencil: new THREE.MeshStandardMaterial({ map: stencil, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    bulb: new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb860', emissiveIntensity: 2.2 }),
    cage: new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.5, metalness: 0.8 }),
  };
}

export interface StairwellModel { group: THREE.Group; doorA: THREE.Object3D; doorB: THREE.Object3D; bulb: THREE.MeshStandardMaterial }

/** kapı: menteşe noktası pivot; kapalıyken kanat +z yönünde uzanır */
function makeDoor(m: ReturnType<typeof makeMats>, w: number, h: number) {
  const pivot = new THREE.Group();
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - 0.02, w - 0.03), m.door); leaf.position.set(0, h / 2, w / 2); pivot.add(leaf);
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, w * 0.62, 8), m.nosing); bar.rotation.x = Math.PI / 2; bar.position.set(side * 0.06, 1.0, w * 0.5); pivot.add(bar);
    for (const k of [0.22, 0.78]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), m.nosing); st.position.set(side * 0.035, 1.0, w * k); pivot.add(st); }
  }
  return pivot;
}

export function buildStairwell(): StairwellModel {
  const m = mats ?? (mats = makeMats());
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; };
  const boxAt = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: THREE.Material) => add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  // duvar dokusunu yüksekliğe göre ölçekle (yeşil kısım her katta aynı hizada: kat başına 1 tekrar)
  const wallBox = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const o = boxAt(x0, x1, y0, y1, z0, z1, m.wall);
    const geo = o.geometry as THREE.BoxGeometry; const uv = geo.attributes.uv as THREE.BufferAttribute; const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) { const wy = pos.getY(i) + o.position.y, wx = pos.getX(i) + o.position.x, wz = pos.getZ(i) + o.position.z; uv.setXY(i, (wx + wz) / 2.4, wy / 3); }
    m.wall.map!.wrapT = THREE.RepeatWrapping; uv.needsUpdate = true;
    return o;
  };
  // ---- dört duvar (içte, kalınlıklı: dışarıdan da görünür) ----
  wallBox(0, T, 0, STAIR_TOP, 0, C);                    // batı
  wallBox(0, C, 0, STAIR_TOP, 0, T);                    // kuzey
  wallBox(0, C, 0, STAIR_TOP, C - T, C);                // güney
  // doğu: iki kapı boşluğu
  wallBox(C - T, C, 0, STAIR_TOP, T, DA.v0);
  wallBox(C - T, C, 0, DA.y0, DA.v0, DA.v1); wallBox(C - T, C, DA.y1, STAIR_TOP, DA.v0, DA.v1);
  wallBox(C - T, C, 0, STAIR_TOP, DA.v1, DB.v0);
  wallBox(C - T, C, DB.y1, STAIR_TOP, DB.v0, DB.v1);
  wallBox(C - T, C, 0, STAIR_TOP, DB.v1, C - T);
  // kapı kasaları
  for (const d of [DA, DB]) {
    boxAt(C - T - 0.02, C + 0.02, d.y1 - 0.02, d.y1 + 0.07, d.v0 - 0.06, d.v1 + 0.06, m.frame);
    for (const v of [d.v0 - 0.03, d.v1 + 0.03]) boxAt(C - T - 0.02, C + 0.02, d.y0, d.y1 + 0.05, v - 0.03, v + 0.03, m.frame);
  }
  // tavan ve zemin
  const ceil = add(new THREE.PlaneGeometry(C - 2 * T, C - 2 * T), m.concrete, C / 2, STAIR_TOP - 0.02, C / 2); ceil.rotation.x = Math.PI / 2;
  const floor = add(new THREE.PlaneGeometry(C - 2 * T, C - 2 * T), m.step, C / 2, 0.012, C / 2); floor.rotation.x = -Math.PI / 2;
  // ---- sahanlık (altı dolu) ----
  boxAt(T, L, 0, 1.5, T, C - T, m.concrete);
  const landTop = add(new THREE.PlaneGeometry(L - T, C - 2 * T), m.step, (T + L) / 2, 1.503, C / 2); landTop.rotation.x = -Math.PI / 2;
  // ---- kollar: 9 basamak ----
  const N = 9, rise = 1.5 / N, tread = (C - T - L) / N;
  const halfA = [T, C / 2 - 0.06], halfB = [C / 2 + 0.06, C - T];
  // kol A'nın altı (kuzey yarı, 0..1.5) dolu
  boxAt(L, C - T, 0, 1.5, halfA[0], halfA[1], m.concrete);
  for (let i = 0; i < N; i++) {
    const u0 = L + i * tread, u1 = u0 + tread;
    // A: çıkan (doğuya)
    const ta = 1.5 + (i + 1) * rise;
    boxAt(u0, u1, 1.5, ta, halfA[0], halfA[1], m.step);
    boxAt(u0 - 0.012, u0 + 0.03, ta - 0.035, ta + 0.004, halfA[0], halfA[1], m.nosing);
    // B: inen (doğuya)
    const tb = 1.5 - (i + 1) * rise;
    if (tb > 0.01) { boxAt(u0, u1, 0, tb, halfB[0], halfB[1], m.step); boxAt(u1 - 0.03, u1 + 0.012, tb - 0.035, tb + 0.004, halfB[0], halfB[1], m.nosing); }
  }
  // ---- orta bölme: alçak beton perde + korkuluk ----
  boxAt(L, C - T, 0, 1.5, C / 2 - 0.06, C / 2 + 0.06, m.concrete);
  const hA = (u: number) => 1.5 + 1.5 * Math.min(1, Math.max(0, (u - L) / (C - T - L)));
  for (let u = L + 0.05; u <= C - T - 0.05; u += 0.2) {
    const post = add(new THREE.CylinderGeometry(0.012, 0.012, hA(u) + 0.9 - 1.5, 6), m.rail, u, (hA(u) + 0.9 + 1.5) / 2, C / 2); void post;
  }
  // tırabzanlar: eğimli borular
  const rail = (u0: number, y0: number, u1: number, y1: number, v: number) => {
    const len = Math.hypot(u1 - u0, y1 - y0); const o = add(new THREE.CylinderGeometry(0.022, 0.022, len, 8), m.rail, (u0 + u1) / 2, (y0 + y1) / 2, v);
    o.rotation.z = -Math.atan2(u1 - u0, y1 - y0); return o;
  };
  rail(L, 2.4, C - T, 3.9, C / 2);                        // orta, A tarafı
  rail(L, 2.4, C - T, 0.9, C / 2 + 0.04);                 // orta, B tarafı (aynı borudan iner)
  rail(L, 2.4, C - T, 3.9, T + 0.06);                     // kuzey duvarı
  rail(L, 2.4, C - T, 0.9, C - T - 0.06);                 // güney duvarı
  const wr = add(new THREE.CylinderGeometry(0.022, 0.022, C - 2 * T - 0.2, 8), m.rail, T + 0.06, 2.4, C / 2); wr.rotation.x = Math.PI / 2;   // batı duvarı (sahanlık)
  // ---- kafesli ampul (sahanlık), tabelalar, kat numarası ----
  const bulb = add(new THREE.SphereGeometry(0.06, 12, 10), m.bulb, T + 0.14, 4.1, C / 2);
  const cage = add(new THREE.SphereGeometry(0.09, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.75), m.cage, T + 0.14, 4.1, C / 2); (cage.material as THREE.MeshStandardMaterial).wireframe = false;
  void bulb;
  const stencil = add(new THREE.PlaneGeometry(1.1, 0.55), m.stencil, T + 0.012, 2.6, C / 2); stencil.rotation.y = Math.PI / 2;
  const sUp = add(new THREE.PlaneGeometry(0.6, 0.3), m.signUp, C - T - 0.012, DA.y1 + 0.35, (DA.v0 + DA.v1) / 2); sUp.rotation.y = -Math.PI / 2;
  const sOutDown = add(new THREE.PlaneGeometry(0.6, 0.3), m.signDown, C + 0.012, DA.y1 + 0.35, (DA.v0 + DA.v1) / 2); sOutDown.rotation.y = Math.PI / 2;
  const sOutUp = add(new THREE.PlaneGeometry(0.6, 0.3), m.signUp, C + 0.012, DB.y1 + 0.35, (DB.v0 + DB.v1) / 2); sOutUp.rotation.y = Math.PI / 2;
  // ---- kan: basamaklarda sürüklenme, duvarda el izi ve sıçrama ----
  // kol B basamaklarında damla damla kan (aşağı sürüklenmiş gibi)
  for (let i = 0; i < N - 1; i += 1) {
    const u0 = L + i * tread, tb = 1.5 - (i + 1) * rise;
    const d = add(new THREE.PlaneGeometry(0.42, 0.42), bloodMaterial({ kind: 'pool', seed: 50 + (i % 4) }), u0 + tread / 2, tb + 0.004, C * 0.72 + Math.sin(i * 1.7) * 0.12);
    d.rotation.set(-Math.PI / 2, 0, i * 1.3); d.scale.set(0.6 + (i % 3) * 0.25, 0.6 + (i % 2) * 0.3, 1);
  }
  const hands = add(new THREE.PlaneGeometry(1.1, 1.1), bloodMaterial({ kind: 'hands', seed: 33 }), T + 0.014, 2.2, C * 0.72); hands.rotation.y = Math.PI / 2;
  const splat = add(new THREE.PlaneGeometry(1.3, 1.3), bloodMaterial({ kind: 'wall', seed: 35 }), C * 0.62, 3.6, T + 0.014); void splat;
  const pool = add(new THREE.PlaneGeometry(0.9, 0.9), bloodMaterial({ kind: 'pool', seed: 37 }), (T + L) / 2 + 0.05, 1.51, C * 0.62); pool.rotation.x = -Math.PI / 2;
  // ---- kapılar ----
  const doorA = makeDoor(m, DA.v1 - DA.v0, DA.y1 - DA.y0); doorA.position.set(C - 0.03, DA.y0, DA.v0); g.add(doorA);
  const doorB = makeDoor(m, DB.v1 - DB.v0, DB.y1 - DB.y0); doorB.position.set(C - 0.03, DB.y0, DB.v0); g.add(doorB);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; } });
  return { group: g, doorA, doorB, bulb: m.bulb };
}

/** çarpışma kutuları (dünya), üst uç mu alt uç mu */
export function stairwellColliders(cx: number, cz: number, top: boolean) {
  const x0 = cx * C, z0 = cz * C;
  const b = (u0: number, u1: number, v0: number, v1: number) => ({ minX: x0 + u0, maxX: x0 + u1, minZ: z0 + v0, maxZ: z0 + v1 });
  const out = [b(0, T, 0, C), b(0, C, 0, T), b(0, C, C - T, C), b(L, C - T, C / 2 - 0.07, C / 2 + 0.07)];
  // doğu kenar: yalnızca bu uçtaki kapı açık
  const gap = top ? DA : DB;
  out.push(b(C - T, C, 0, gap.v0), b(C - T, C, gap.v1, C));
  return out;
}
