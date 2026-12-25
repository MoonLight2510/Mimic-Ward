// Bodrum dekoru: örümcek ağları, kan izleri, zincirler, et kancaları, ceset torbaları, hücre parmaklıkları,
// borular, su birikintileri, merdiven ve kanalizasyon ızgarası. Hepsi statik (birleştirilir).
import * as THREE from 'three';
import { CELL, WALL_H, cellAt, cellCenter } from '../game/map';
import { decalTexture, metalTexture, rng } from './textures';

const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cyl = (a: number, b: number, h: number, s = 10) => new THREE.CylinderGeometry(a, b, h, s);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** köşe örümcek ağı: köşeden yayılan teller + sarmal */
function webTexture(seed: number) {
  const r = rng(seed);
  return canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(225,225,215,0.55)'; g.lineWidth = 1;
    const n = 9, rays: number[] = [];
    for (let i = 0; i < n; i++) rays.push((i / (n - 1)) * Math.PI / 2 + (r() - 0.5) * 0.08);
    for (const a of rays) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 250, Math.sin(a) * 250); g.stroke(); }
    g.strokeStyle = 'rgba(220,220,210,0.4)';
    for (let rad = 14; rad < 240; rad += 9 + r() * 7) {
      g.beginPath();
      rays.forEach((a, i) => { const rr = rad * (0.92 + r() * 0.16); const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(Math.cos(a - 0.1) * rr * 0.93, Math.sin(a - 0.1) * rr * 0.93, x, y); });
      g.stroke();
    }
    // toz ve kırık teller
    g.fillStyle = 'rgba(200,200,190,0.25)';
    for (let i = 0; i < 60; i++) g.fillRect(r() * 200, r() * 200, 1.5, 1.5);
  });
}
/** duvarda kan: sıçrama + aşağı akan damlalar + el izleri */
function wallBloodTexture(seed: number, hands = false) {
  const r = rng(seed);
  return canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const red = (a: number) => `rgba(${60 + r() * 30},${2 + r() * 6},${2 + r() * 6},${a})`;
    for (let i = 0; i < 14; i++) { g.fillStyle = red(0.75); g.beginPath(); g.ellipse(70 + r() * 120, 40 + r() * 70, 6 + r() * 26, 4 + r() * 16, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 18; i++) {
      const x = 60 + r() * 140, y = 50 + r() * 60, len = 40 + r() * 150, w = 1.5 + r() * 4;
      const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, red(0.85)); gr.addColorStop(1, red(0.1));
      g.fillStyle = gr; g.fillRect(x, y, w, len); g.beginPath(); g.arc(x + w / 2, y + len, w * 0.9, 0, 7); g.fill();
    }
    for (let i = 0; i < 70; i++) { g.fillStyle = red(0.8); g.beginPath(); g.arc(30 + r() * 200, 20 + r() * 120, 0.8 + r() * 3, 0, 7); g.fill(); }
    if (hands) for (let k = 0; k < 3; k++) {
      // el izi: avuç + 4 parmak + başparmak, aşağı sürüklenmiş
      const hx = 50 + k * 60 + r() * 20, hy = 90 + r() * 60, s = 0.9 + r() * 0.3;
      g.fillStyle = red(0.8);
      g.beginPath(); g.ellipse(hx, hy, 13 * s, 16 * s, 0, 0, 7); g.fill();
      for (let f = 0; f < 4; f++) { g.beginPath(); g.ellipse(hx - 12 * s + f * 8 * s, hy - 24 * s, 3.4 * s, 10 * s, (f - 1.5) * 0.12, 0, 7); g.fill(); }
      g.beginPath(); g.ellipse(hx + 16 * s, hy - 4 * s, 3.5 * s, 9 * s, 0.9, 0, 7); g.fill();
      const gr = g.createLinearGradient(0, hy, 0, hy + 70); gr.addColorStop(0, red(0.6)); gr.addColorStop(1, red(0));
      g.fillStyle = gr; for (let f = 0; f < 4; f++) g.fillRect(hx - 13 * s + f * 8 * s, hy, 4 * s, 50 + r() * 30);
    }
  });
}
/** yerde sürüklenme izi (uzun) */
function dragTexture(seed: number) {
  const r = rng(seed);
  return canvasTex(128, 512, (g) => {
    g.clearRect(0, 0, 128, 512);
    for (let i = 0; i < 9; i++) {
      const x = 30 + r() * 68, w = 4 + r() * 16;
      const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, 'rgba(70,4,4,0.85)'); gr.addColorStop(0.6, 'rgba(60,3,3,0.5)'); gr.addColorStop(1, 'rgba(50,3,3,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= 512; y += 32) g.lineTo(x + Math.sin(y * 0.02 + i) * 6, y);
      g.lineTo(x + w, 512); g.lineTo(x + w, 0); g.fill();
    }
    g.fillStyle = 'rgba(80,5,5,0.9)'; g.beginPath(); g.ellipse(64, 30, 46, 34, 0, 0, 7); g.fill();
  });
}

export function buildBasementDecor(root: THREE.Group, addCol: (x: number, z: number, hw: number, hd: number) => void) {
  const r = rng(6602);
  const B0 = 25;   // bodrum başlangıç satırı
  // ---- kirli beton zemin ve tavan (hastane karosunun üstüne)
  const concrete = (seed: number, base: string, stains: string, size = 512) => {
    const cr = rng(seed);
    const t = canvasTex(size, size, (g) => {
      g.fillStyle = base; g.fillRect(0, 0, size, size);
      for (let i = 0; i < 9000; i++) { const v = cr() * 40 - 20; g.fillStyle = `rgba(${128 + v},${126 + v},${118 + v},0.08)`; g.fillRect(cr() * size, cr() * size, 2 + cr() * 3, 2 + cr() * 3); }
      for (let i = 0; i < 26; i++) { const x = cr() * size, y = cr() * size, rr = 20 + cr() * 90; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, stains); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
      g.strokeStyle = 'rgba(15,12,10,0.7)';
      for (let i = 0; i < 14; i++) { g.lineWidth = 0.6 + cr() * 1.6; g.beginPath(); let x = cr() * size, y = cr() * size; g.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (cr() - 0.5) * 50; y += (cr() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
      // döküm derzleri
      g.fillStyle = 'rgba(10,10,8,0.35)'; g.fillRect(0, 0, size, 3); g.fillRect(0, 0, 3, size);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  {
    const x0 = 0, z0 = 25 * CELL, w = 42 * CELL, d = 14 * CELL;
    const ft = concrete(301, '#3b3933', 'rgba(25,18,12,0.55)'); ft.repeat.set(w / 5, d / 5);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: ft, bumpMap: ft, bumpScale: 2, roughness: 0.85, color: '#8a8478' }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(x0 + w / 2, 0.006, z0 + d / 2); root.add(fl);
    const ct = concrete(302, '#2c2b27', 'rgba(20,24,10,0.6)'); ct.repeat.set(w / 6, d / 6);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: ct, bumpMap: ct, bumpScale: 2, roughness: 1, color: '#6a6658' }));
    ce.rotation.x = Math.PI / 2; ce.position.set(x0 + w / 2, WALL_H - 0.006, z0 + d / 2); root.add(ce);
  }
  const wetMat = new THREE.MeshStandardMaterial({ color: '#0a0806', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const webMats = [0, 1, 2].map((i) => new THREE.MeshStandardMaterial({ map: webTexture(70 + i), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1, alphaTest: 0.02 }));
  const bloodWall = [0, 1, 2, 3].map((i) => new THREE.MeshStandardMaterial({ map: wallBloodTexture(90 + i, i % 2 === 0), transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
  const bloodFloor = [decalTexture('blood', 201), decalTexture('blood', 202), decalTexture('blood', 203)].map((t) => new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.15, color: '#b06060', polygonOffset: true, polygonOffsetFactor: -2 }));
  const dragMat = new THREE.MeshStandardMaterial({ map: dragTexture(7), transparent: true, depthWrite: false, roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
  const rustT = metalTexture(612, '#4a3424');
  const rust = new THREE.MeshStandardMaterial({ map: rustT.map, bumpMap: rustT.bump, roughness: 0.7, metalness: 0.6 });
  const pipeMat = new THREE.MeshStandardMaterial({ map: metalTexture(613, '#3c4038').map, roughness: 0.5, metalness: 0.7 });
  const chainMat = new THREE.MeshStandardMaterial({ color: '#5a5550', roughness: 0.45, metalness: 0.85 });
  const bagMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.25, metalness: 0.1 });
  const sheetMat = new THREE.MeshStandardMaterial({ color: '#8f8a7c', roughness: 0.95 });
  const fleshMat = new THREE.MeshStandardMaterial({ color: '#5a1a14', roughness: 0.3 });

  const inB = (x: number, z: number) => z >= B0 && cellAt(x, z) !== '#';
  // ---- her hücre: tavan köşelerinde örümcek ağı, duvarlarda kan, yerde birikinti
  for (let z = B0; z < B0 + 14; z++) for (let x = 0; x < 49; x++) {
    if (!inB(x, z)) continue;
    const c = cellCenter(x, z);
    const wN = cellAt(x, z - 1) === '#', wS = cellAt(x, z + 1) === '#', wW = cellAt(x - 1, z) === '#', wE = cellAt(x + 1, z) === '#';
    // köşe ağları (iki duvarın birleştiği yer)
    const corners: [boolean, number, number, number][] = [[wN && wW, -1, -1, 0], [wN && wE, 1, -1, Math.PI / 2], [wS && wE, 1, 1, Math.PI], [wS && wW, -1, 1, -Math.PI / 2]];
    for (const [ok, sx, sz, rot] of corners) {
      if (!ok || r() < 0.25) continue;
      const s = 0.7 + r() * 0.8;
      const web = new THREE.Mesh(new THREE.PlaneGeometry(s, s), webMats[Math.floor(r() * 3)]);
      web.geometry.translate(s / 2, -s / 2, 0);
      web.position.set(c.x + sx * (CELL / 2 - 0.02), WALL_H - 0.01, c.z + sz * (CELL / 2 - 0.02));
      web.rotation.set(0, rot + Math.PI / 4 + Math.PI, 0); web.rotateX(-0.55);
      root.add(web);
    }
    // duvar boyunca sarkan ağ perdeleri
    if ((wN || wS) && r() < 0.18) {
      const w = 0.6 + r() * 0.8, h = 0.5 + r() * 0.7;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), webMats[Math.floor(r() * 3)]);
      m.position.set(c.x + (r() - 0.5) * 1.4, WALL_H - h / 2 - 0.02, c.z + (wN ? -1 : 1) * (CELL / 2 - 0.12)); m.rotation.x = (wN ? 1 : -1) * 0.25;
      root.add(m);
    }
    // duvarda kan
    const walls: [boolean, number, number, number][] = [[wN, 0, -1, 0], [wS, 0, 1, Math.PI], [wW, -1, 0, Math.PI / 2], [wE, 1, 0, -Math.PI / 2]];
    for (const [ok, dx, dz, rot] of walls) {
      if (!ok || r() > 0.17) continue;
      const s = 1.0 + r() * 0.8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), bloodWall[Math.floor(r() * 4)]);
      m.position.set(c.x + dx * (CELL / 2 - 0.005), 0.5 + r() * 1.1, c.z + dz * (CELL / 2 - 0.005)); m.rotation.y = rot; root.add(m);
    }
    // yerde kan ve su birikintisi
    if (r() < 0.45) {
      const s = 0.6 + r() * 1.8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), bloodFloor[Math.floor(r() * 3)]);
      m.rotation.set(-Math.PI / 2, 0, r() * 6); m.position.set(c.x + (r() - 0.5) * 1.4, 0.013, c.z + (r() - 0.5) * 1.4); root.add(m);
    }
    if (r() < 0.22) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.4 + r() * 0.7, 18), wetMat);
      m.scale.set(1, 0.4 + r() * 0.6, 1); m.rotation.set(-Math.PI / 2, 0, r() * 6); m.position.set(c.x + (r() - 0.5) * 1.2, 0.011, c.z + (r() - 0.5) * 1.2); root.add(m);
    }
  }
  // ---- koridor tavanında paslı borular
  for (const [z, off] of [[30, -0.85], [30, -0.55]] as const) {
    const c0 = cellCenter(1, z), c1 = cellCenter(40, z);
    const p = new THREE.Mesh(cyl(off < -0.7 ? 0.09 : 0.06, off < -0.7 ? 0.09 : 0.06, c1.x - c0.x + CELL, 12), pipeMat);
    p.rotation.z = Math.PI / 2; p.position.set((c0.x + c1.x) / 2, WALL_H - 0.18, c0.z + off); root.add(p);
    for (let x = 2; x < 40; x += 4) { const cc = cellCenter(x, z); const b = new THREE.Mesh(box(0.05, 0.2, 0.05), rust); b.position.set(cc.x, WALL_H - 0.08, c0.z + off); root.add(b); }
  }
  // ---- sürüklenme izleri: merdivenden ceset deposuna
  const trail = (x0: number, z0: number, x1: number, z1: number) => {
    const a = cellCenter(x0, z0), b = cellCenter(x1, z1);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, len), dragMat);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(b.x - a.x, b.z - a.z)); m.position.set((a.x + b.x) / 2, 0.015, (a.z + b.z) / 2); root.add(m);
  };
  trail(4, 28, 4, 30); trail(4, 30, 15, 30); trail(15, 30, 15, 33);
  // ---- hücreler: paslı parmaklıklar (odanın orta çizgisi), içeride zincirli kelepçeler
  {
    for (let x = 9; x <= 15; x++) {
      if (x === 12) continue;
      const c = cellCenter(x, 27);
      for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(cyl(0.018, 0.018, WALL_H, 6), rust); b.position.set(c.x - CELL / 2 + 0.2 + i * 0.42, WALL_H / 2, c.z + 0.4); root.add(b); }
      const bar = new THREE.Mesh(box(CELL, 0.06, 0.05), rust); bar.position.set(c.x, 1.1, c.z + 0.4); root.add(bar);
    }
    for (const x of [9.6, 11, 13.5, 15]) {
      const c = cellCenter(Math.floor(x), 26);
      for (let k = 0; k < 2; k++) {
        const ax = c.x + (x % 1) * CELL + k * 0.5 - 0.25;
        for (let i = 0; i < 8; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 5, 8), chainMat); l.position.set(ax, 1.7 - i * 0.055, c.z - CELL / 2 + 0.08); l.rotation.y = i % 2 ? Math.PI / 2 : 0; root.add(l); }
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 6, 12), chainMat); cuff.position.set(ax, 1.22, c.z - CELL / 2 + 0.1); root.add(cuff);
      }
    }
  }
  // ---- ceset deposu: kancalarda asılı ceset torbaları, sedyelerde çarşaflı bedenler
  {
    const rail = cellCenter(11, 34), rail2 = cellCenter(19, 34);
    const rl = new THREE.Mesh(box(rail2.x - rail.x, 0.08, 0.08), rust); rl.position.set((rail.x + rail2.x) / 2, WALL_H - 0.15, rail.z - 0.9); root.add(rl);
    for (let i = 0; i < 5; i++) {
      const x = rail.x + 0.6 + i * 1.75 + (r() - 0.5) * 0.3, z = rail.z - 0.9;
      for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 5, 8), chainMat); l.position.set(x, WALL_H - 0.24 - k * 0.055, z); l.rotation.y = k % 2 ? Math.PI / 2 : 0; root.add(l); }
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI * 1.4), chainMat); hook.position.set(x, WALL_H - 0.62, z); root.add(hook);
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.1, 6, 14), bagMat);
      bag.scale.set(1, 1, 0.75); bag.position.set(x, WALL_H - 1.45, z); bag.rotation.z = (r() - 0.5) * 0.15; root.add(bag);
      const zip = new THREE.Mesh(box(0.012, 1.2, 0.012), new THREE.MeshStandardMaterial({ color: '#777', metalness: 0.8, roughness: 0.3 })); zip.position.set(x, WALL_H - 1.45, z + 0.17); root.add(zip);
      if (i === 2) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.32, 4, 8), new THREE.MeshStandardMaterial({ color: '#6b5d55', roughness: 0.6 })); arm.position.set(x + 0.18, WALL_H - 1.9, z + 0.12); arm.rotation.z = 0.25; root.add(arm); }
      const drip = new THREE.Mesh(new THREE.CircleGeometry(0.25 + r() * 0.2, 14), bloodFloor[i % 3]); drip.rotation.x = -Math.PI / 2; drip.position.set(x, 0.014, z); root.add(drip);
    }
    addCol((rail.x + rail2.x) / 2, rail.z - 0.9, (rail2.x - rail.x) / 2, 0.3);
  }
  // ---- otopsi çukuru: ortada kanlı yer gideri, etrafta kova ve et parçaları
  {
    const c = cellCenter(5, 34);
    const drain = new THREE.Mesh(cyl(0.22, 0.22, 0.02, 16), rust); drain.position.set(c.x, 0.012, c.z); root.add(drain);
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(box(0.42, 0.005, 0.02), new THREE.MeshStandardMaterial({ color: '#111' })); s.position.set(c.x, 0.024, c.z - 0.16 + i * 0.08); root.add(s); }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), bloodFloor[0]); pool.rotation.x = -Math.PI / 2; pool.position.set(c.x, 0.012, c.z); root.add(pool);
    const bucket = new THREE.Mesh(cyl(0.16, 0.13, 0.32, 14, ), rust); bucket.position.set(c.x + 1.1, 0.16, c.z - 0.6); root.add(bucket);
    const gore = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), fleshMat); gore.scale.set(1, 0.4, 0.8); gore.position.set(c.x + 1.1, 0.3, c.z - 0.6); root.add(gore);
    for (let i = 0; i < 4; i++) { const g = new THREE.Mesh(new THREE.SphereGeometry(0.05 + r() * 0.05, 8, 6), fleshMat); g.scale.y = 0.5; g.position.set(c.x + (r() - 0.5) * 2, 0.03, c.z + (r() - 0.5) * 2); root.add(g); }
  }
  // ---- sedyelerde çarşaf altında bedenler (ceset deposu ve çukur)
  for (const [x, z] of [[14, 34], [17, 34], [4, 34]]) {
    const c = cellCenter(x, z);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.2, 6, 14), sheetMat); body.scale.set(1, 1, 0.6); body.rotation.x = Math.PI / 2; body.position.set(c.x, 0.98, c.z); root.add(body);
    const stain = new THREE.Mesh(new THREE.CircleGeometry(0.25, 14), bloodFloor[1]); stain.position.set(c.x + 0.05, 1.11, c.z + 0.1); stain.rotation.x = -Math.PI / 2; root.add(stain);
    const feet = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: '#8a7e74', roughness: 0.6 })); feet.position.set(c.x, 0.98, c.z + 0.82); root.add(feet);
  }
  // ---- su pompası: büyük paslı pompa ve borular
  {
    const c = cellCenter(25, 34);
    const tank = new THREE.Mesh(cyl(0.6, 0.6, 1.5, 18), rust); tank.position.set(c.x, 0.75, c.z - 0.6); root.add(tank);
    const motor = new THREE.Mesh(box(0.8, 0.6, 0.6), pipeMat); motor.position.set(c.x + 1.1, 0.3, c.z - 0.6); root.add(motor);
    const pipeUp = new THREE.Mesh(cyl(0.1, 0.1, WALL_H, 10), pipeMat); pipeUp.position.set(c.x - 0.5, WALL_H / 2, c.z - 1.0); root.add(pipeUp);
    const valve = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 16), new THREE.MeshStandardMaterial({ color: '#7a1a12', roughness: 0.5 })); valve.position.set(c.x - 0.5, 1.2, c.z - 0.88); root.add(valve);
    addCol(c.x + 0.3, c.z - 0.6, 1.0, 0.6);
  }
  // ---- kanalizasyon ızgarası (Z) : yerde paslı demir ızgara, altında kara su
  {
    const c = cellCenter(37, 35);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: '#020202' })); hole.rotation.x = -Math.PI / 2; hole.position.set(c.x, 0.012, c.z); root.add(hole);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 6, 24), rust); ring.rotation.x = Math.PI / 2; ring.position.set(c.x, 0.02, c.z); root.add(ring);
    const slime = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), new THREE.MeshStandardMaterial({ color: '#141a0c', roughness: 0.08, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    slime.rotation.x = -Math.PI / 2; slime.position.set(c.x, 0.011, c.z); root.add(slime);
  }
  // ---- merdivenler (görsel): üstte aşağı inen karanlık boşluk + korkuluk + tabela, altta yukarı çıkan basamaklar
  {
    const stepMat = new THREE.MeshStandardMaterial({ color: '#3d3a34', roughness: 0.95 });
    const sign = (text: string, sub: string) => canvasTex(256, 128, (g) => {
      g.fillStyle = '#0d3a1c'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#d8e8d0'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 116);
      g.fillStyle = '#e8f4e0'; g.font = 'bold 50px Arial'; g.textAlign = 'center'; g.fillText(text, 128, 62); g.font = 'bold 26px Arial'; g.fillText(sub, 128, 104);
      g.fillStyle = 'rgba(60,10,5,0.55)'; for (let i = 0; i < 14; i++) g.fillRect(150 + Math.random() * 90, 60 + Math.random() * 60, 3, 6 + Math.random() * 16);
    });
    const addSign = (x: number, y: number, z: number, ry: number, text: string, sub: string) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshStandardMaterial({ map: sign(text, sub), emissive: '#ffffff', emissiveMap: sign(text, sub), emissiveIntensity: 0.55, roughness: 0.6 }));
      m.position.set(x, y, z); m.rotation.y = ry; root.add(m);
    };
    /** üst ağız: open = girişin olduğu yön (+x) — korkuluklar diğer üç kenarda */
    const top = (cx: number, cz: number, railAlongX: boolean) => {
      const t = cellCenter(cx, cz);
      const pit = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 0.9, CELL * 0.9), new THREE.MeshBasicMaterial({ color: '#000' }));
      pit.rotation.x = -Math.PI / 2; pit.position.set(t.x, 0.014, t.z); root.add(pit);
      // aşağı inen basamak kenarları (karanlığa doğru)
      for (let i = 0; i < 6; i++) {
        const s = new THREE.Mesh(box(railAlongX ? 0.06 : CELL * 0.85, 0.02, railAlongX ? CELL * 0.85 : 0.06), new THREE.MeshStandardMaterial({ color: '#4a463e', roughness: 0.9 }));
        if (railAlongX) s.position.set(t.x + CELL * 0.4 - i * 0.2, 0.016 - i * 0.004, t.z); else s.position.set(t.x, 0.016, t.z - CELL * 0.4 + i * 0.24);
        root.add(s);
      }
      for (const sd of [-1, 1]) {
        const rail = new THREE.Mesh(cyl(0.025, 0.025, CELL * 0.9, 8), rust);
        if (railAlongX) { rail.rotation.z = Math.PI / 2; rail.position.set(t.x, 0.95, t.z + sd * CELL * 0.45); } else { rail.rotation.x = Math.PI / 2; rail.position.set(t.x + sd * CELL * 0.45, 0.95, t.z); }
        root.add(rail);
        for (const d of [-0.45, 0.45]) {
          const post = new THREE.Mesh(cyl(0.025, 0.025, 0.95, 8), rust);
          if (railAlongX) post.position.set(t.x + d * CELL, 0.475, t.z + sd * CELL * 0.45); else post.position.set(t.x + sd * CELL * 0.45, 0.475, t.z + d * CELL);
          root.add(post);
        }
      }
      return t;
    };
    /** alt uç: duvara doğru yükselen basamaklar (dir = -1: batıya doğru yükselir) */
    const bottom = (cx: number, cz: number, dir: number) => {
      const b = cellCenter(cx, cz);
      for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(box(0.3, 0.2 * (i + 1), CELL * 0.9), stepMat); s.position.set(b.x - dir * (CELL / 2 - 0.15) + dir * i * 0.27, (0.2 * (i + 1)) / 2, b.z); root.add(s); }
      return b;
    };
    // 1) ana koridor batı ucu ↔ bodrum koridoru (en kolay bulunan giriş)
    const t1 = top(1, 8, true);
    addSign(t1.x - CELL / 2 + 0.02, 1.85, t1.z, Math.PI / 2, 'BODRUM ↓', 'B1 · MORG · ARŞİV');
    // girişi koridordan da görünsün diye: koridor duvarında ok
    addSign(cellCenter(6, 8).x, 2.1, cellCenter(6, 8).z - CELL / 2 + 0.02, 0, '◄ BODRUM', 'MERDİVEN');
    const b1 = bottom(1, 30, -1);
    addSign(b1.x - CELL / 2 + 0.02, 2.0, b1.z, Math.PI / 2, 'ZEMİN ↑', 'ÇIKIŞ · KORİDOR');
    // 2) kazan dairesi ↔ merdiven sahanlığı
    const t2 = top(5, 19, false);
    addSign(t2.x - CELL / 2 + 0.02, 1.85, t2.z, Math.PI / 2, 'BODRUM ↓', 'KAZAN MERDİVENİ');
    bottom(2, 27, 1);
  }
}

/** bodrum duvarları için küflü, koyu malzeme */
export function basementWallMaterial(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = base.clone(); m.color = new THREE.Color('#4a4a3c'); m.roughness = 0.95; return m;
}
