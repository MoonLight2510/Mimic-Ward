import * as THREE from 'three';
import { basementWallMaterial, buildBasementDecor } from './basementDecor';
import { bloodMaterial } from './blood';
import { buildStairwell, stairwellColliders, type StairwellModel } from './stairwell';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL, EMERGENCY, FIXTURES, H, MAP, SIGNS, W, WALL_H, cellAt, cellCenter, isDoor, type DoorId, STAIR_PAIRS, STAIR_DROP } from '../game/map';
import type { CSub, Interactable } from '../game/interactables';
import { distanceField } from '../game/pathfinding';
import {
  arrowTexture, beamTexture, ceilingTexture, clockTexture, decalTexture, doorTexture, fabricTexture, floorTexture, lockerTexture, metalTexture,
  posterTexture, rng, signTexture, wallTexture, woodTexture,
} from './textures';

export interface AABB { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Fixture { x: number; z: number; kind: 0 | 1 | 2; panel: THREE.MeshStandardMaterial; cone: THREE.MeshBasicMaterial | null; phase: number; level: number }
export interface Emergency { x: number; z: number; mat: THREE.MeshStandardMaterial }
export interface ContainerVis { part: THREE.Object3D; sub: CSub; open: number }
export interface Level {
  root: THREE.Group;
  colliders: AABB[];
  stairwells: { pair: number; top: boolean; cx: number; cz: number; model: StairwellModel }[];
  doors: Record<DoorId, { mesh: THREE.Object3D; open: number }>;
  fixtures: Fixture[];
  emergency: Emergency[];
  containers: Map<string, ContainerVis>;
  lockers: Map<string, { door: THREE.Object3D; open: number }>;
  glowMats: THREE.MeshStandardMaterial[];
  wallMat: THREE.Material;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, s = 12) => new THREE.CylinderGeometry(r0, r1, h, s);

export function buildLevel(items: Interactable[]): Level {
  const root = new THREE.Group();
  const colliders: AABB[] = [];
  const r = rng(1998);

  // ---- malzemeler ----
  const wallP = [wallTexture(11), wallTexture(12), wallTexture(13)];
  const wallMats = wallP.map((p) => new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normal ?? null, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: p.rough ?? null, roughness: 1, metalness: 0.02 }));
  const fl = floorTexture(); fl.map.repeat.set(W, H); fl.bump.repeat.set(W, H); fl.normal?.repeat.set(W, H); fl.rough?.repeat.set(W * 0.6, H * 0.6);
  const floorMat = new THREE.MeshStandardMaterial({ map: fl.map, normalMap: fl.normal ?? null, normalScale: new THREE.Vector2(1, 1), roughness: 0.7, roughnessMap: fl.rough ?? null, metalness: 0.06 });
  const ce = ceilingTexture(); ce.map.repeat.set(W, H); ce.bump.repeat.set(W, H); ce.normal?.repeat.set(W, H);
  const ceilMat = new THREE.MeshStandardMaterial({ map: ce.map, normalMap: ce.normal ?? null, roughness: 0.95 });
  const mt = metalTexture(); const metal = new THREE.MeshStandardMaterial({ map: mt.map, bumpMap: mt.bump, roughness: 0.55, metalness: 0.6 });
  const rust = metalTexture(77, '#5b4a3c'); const rustMat = new THREE.MeshStandardMaterial({ map: rust.map, bumpMap: rust.bump, roughness: 0.8, metalness: 0.5 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#a8aeb2', roughness: 0.3, metalness: 0.9 });
  const sheet = new THREE.MeshStandardMaterial({ map: fabricTexture('#c9c4b4', 3), roughness: 0.95 });
  const sheet2 = new THREE.MeshStandardMaterial({ map: fabricTexture('#a9b4b0', 4), roughness: 0.95 });
  const black = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.7 });
  const wood = woodTexture(); const woodMat = new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.bump, bumpScale: 1.2, roughness: 0.7 });
  const woodDark = woodTexture(51, '#3a2617'); const woodDarkMat = new THREE.MeshStandardMaterial({ map: woodDark.map, bumpMap: woodDark.bump, roughness: 0.75 });
  const cabMat = new THREE.MeshStandardMaterial({ map: metalTexture(31, '#6f7c74').map, roughness: 0.55, metalness: 0.45 });
  const lk = lockerTexture(); const lockerMat = new THREE.MeshStandardMaterial({ map: lk.map, bumpMap: lk.bump, bumpScale: 2, roughness: 0.5, metalness: 0.55 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b08a3a', roughness: 0.35, metalness: 0.9 });

  // ---- duvarlar ----
  const wallCells: [number, number][] = [];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (MAP[z][x] !== '#') continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => cellAt(x + dx, z + dz) !== '#')) wallCells.push([x, z]);
  }
  const wallGeo = box(CELL, WALL_H, CELL);
  const groups: [number, number][][] = [[], [], [], []];
  wallCells.forEach((c) => groups[c[1] >= 25 ? 3 : Math.floor(r() * 3)].push(c));
  const bWall = basementWallMaterial(wallMats[1]);
  groups.forEach((cells, gi) => {
    if (!cells.length) return;
    const im = new THREE.InstancedMesh(wallGeo, gi === 3 ? bWall : wallMats[gi], cells.length);
    const m = new THREE.Matrix4();
    cells.forEach(([x, z], i) => { const c = cellCenter(x, z); m.makeRotationY(Math.floor(r() * 4) * Math.PI / 2); m.setPosition(c.x, WALL_H / 2, c.z); im.setMatrixAt(i, m); });
    im.receiveShadow = true; root.add(im);
  });
  // zemin ve tavan: merdiven boşluklarında delik (üst uçta zemin, alt uçta tavan)
  const holed = (w: number, h: number, holes: { cx: number; cz: number }[]) => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(w, 0); sh.lineTo(w, -h); sh.lineTo(0, -h); sh.lineTo(0, 0);
    for (const o of holes) { const p = new THREE.Path(); const x0 = o.cx * CELL, z0 = o.cz * CELL; p.moveTo(x0, -z0); p.lineTo(x0, -z0 - CELL); p.lineTo(x0 + CELL, -z0 - CELL); p.lineTo(x0 + CELL, -z0); p.lineTo(x0, -z0); sh.holes.push(p); }
    const geo = new THREE.ShapeGeometry(sh);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (W * CELL), 1 + pos.getY(i) / (H * CELL));
    return geo;
  };
  const floor = new THREE.Mesh(holed(W * CELL, H * CELL, STAIR_PAIRS.map((p) => p[0])), floorMat);
  floor.rotation.x = -Math.PI / 2; root.add(floor);
  const BW = 42; // bina genişliği (hücre) — sağındaki avlunun tavanı yok
  const ceilGeo = holed(BW * CELL, H * CELL, STAIR_PAIRS.map((p) => p[1]));
  { const pos = ceilGeo.attributes.position, uv = ceilGeo.attributes.uv; for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (BW * CELL), 1 + pos.getY(i) / (H * CELL)); }
  const ceilM = ceilMat.clone(); ceilM.side = THREE.BackSide;
  const ceil = new THREE.Mesh(ceilGeo, ceilM);
  ceil.rotation.x = -Math.PI / 2; ceil.position.y = WALL_H; root.add(ceil);
  // gerçek merdiven boşlukları (iki uçta birebir aynı model; üstte 3 m aşağıda başlar)
  const stairwells: Level['stairwells'] = [];
  STAIR_PAIRS.forEach(([t, b], i) => {
    for (const [c, top] of [[t, true], [b, false]] as const) {
      const sw = buildStairwell(); sw.group.position.set(c.cx * CELL, top ? -STAIR_DROP : 0, c.cz * CELL); root.add(sw.group);
      for (const a of stairwellColliders(c.cx, c.cz, top)) colliders.push(a);
      stairwells.push({ pair: i, top, cx: c.cx, cz: c.cz, model: sw });
    }
  });

  // ---- kilitli kapılar ----
  const doors = {} as Level['doors'];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const ch = MAP[z][x];
    if (!isDoor(ch)) continue;
    const c = cellCenter(x, z);
    const passNS = cellAt(x, z - 1) !== '#' || cellAt(x, z + 1) !== '#';
    const g = new THREE.Group(); g.position.set(c.x, 0, c.z);
    if (!passNS) g.rotation.y = Math.PI / 2;
    if (ch === '5') {
      // ana giriş: paslı demir parmaklıklı kapı + zincir
      const P = new THREE.Group(); P.name = 'P'; P.position.y = WALL_H / 2; g.add(P);
      const bar = new THREE.MeshStandardMaterial({ color: '#3a302a', roughness: 0.6, metalness: 0.7, map: rust.map });
      for (let i = 0; i < 11; i++) { const b = new THREE.Mesh(cyl(0.022, 0.022, WALL_H, 8), bar); b.position.set(-CELL / 2 + 0.12 + i * (CELL - 0.24) / 10, 0, 0); P.add(b); }
      for (const y of [-WALL_H / 2 + 0.1, 0, WALL_H / 2 - 0.12]) { const h = new THREE.Mesh(box(CELL, 0.08, 0.06), bar); h.position.y = y; P.add(h); }
      const chain = new THREE.Group(); chain.name = 'chain'; P.add(chain);
      const cm = new THREE.MeshStandardMaterial({ color: '#8a8f93', roughness: 0.35, metalness: 0.9 });
      for (let i = 0; i < 14; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.009, 6, 10), cm); l.position.set(-0.32 + i * 0.05, -0.15 + Math.sin(i * 0.5) * 0.05, 0.07); l.rotation.y = i % 2 ? Math.PI / 2 : 0; chain.add(l); }
      const lock = new THREE.Mesh(box(0.09, 0.11, 0.04), brass); lock.position.set(0.05, -0.25, 0.08); chain.add(lock);
    } else {
      const dt = doorTexture(ch === '1' ? 50 : ch === '2' ? 51 : ch === '3' ? 53 : 52, ch === '1' ? 'B-101' : ch === '2' ? 'K-001' : ch === '3' ? 'GÜVENLİK' : 'C-KANAT');
      const dm = new THREE.MeshStandardMaterial({ map: dt.map, bumpMap: dt.bump, roughness: 0.7, metalness: 0.3 });
      const p = new THREE.Mesh(box(CELL, WALL_H, 0.12), [metal, metal, metal, metal, dm, dm]);
      p.position.y = WALL_H / 2; p.name = 'P'; g.add(p);
    }
    g.userData.dynamic = true;
    root.add(g);
    doors[ch] = { mesh: g, open: 0 };
  }

  const addCol = (x: number, z: number, hw: number, hd: number) => colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  const addColRot = (x: number, z: number, w: number, d: number, rot: number) => {
    const side = Math.abs(Math.sin(rot)) > 0.5; addCol(x, z, (side ? d : w) / 2, (side ? w : d) / 2);
  };
  const faceIntoRoom = (x: number, z: number) => {
    if (cellAt(x, z - 1) === '#') return 0;
    if (cellAt(x, z + 1) === '#') return Math.PI;
    if (cellAt(x - 1, z) === '#') return Math.PI / 2;
    if (cellAt(x + 1, z) === '#') return -Math.PI / 2;
    return 0;
  };

  // ---- dekor eşyalar ----
  function bed(): THREE.Group {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(box(0.95, 0.07, 1.95), metal); frame.position.y = 0.5; g.add(frame);
    const matt = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.15, 1.85, 4, 1, 8), r() < 0.5 ? sheet : sheet2); matt.position.y = 0.61; g.add(matt);
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 1.0, 6, 1, 6), new THREE.MeshStandardMaterial({ map: fabricTexture('#8a9aa0', Math.floor(r() * 99)), roughness: 1 }));
    blanket.position.set(0, 0.7, 0.35); blanket.rotation.z = (r() - 0.5) * 0.06; g.add(blanket);
    const pillow = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.4, 4, 8), sheet); pillow.rotation.z = Math.PI / 2; pillow.position.set(0, 0.72, -0.72); g.add(pillow);
    for (const sx of [-0.44, 0.44]) for (const sz of [-0.93, 0.93]) { const l = new THREE.Mesh(cyl(0.022, 0.022, 0.5, 8), chrome); l.position.set(sx, 0.25, sz); g.add(l); const w = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.015, 6, 10), black); w.position.set(sx, 0.04, sz); w.rotation.y = Math.PI / 2; g.add(w); }
    const head = new THREE.Group(); head.position.set(0, 0.5, -0.97); g.add(head);
    for (const sx of [-0.45, 0.45]) { const p = new THREE.Mesh(cyl(0.02, 0.02, 0.6, 8), chrome); p.position.set(sx, 0.3, 0); head.add(p); }
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(cyl(0.01, 0.01, 0.5, 6), chrome); b.position.set(-0.375 + i * 0.15, 0.3, 0); head.add(b); }
    const top = new THREE.Mesh(cyl(0.02, 0.02, 0.92, 8), chrome); top.rotation.z = Math.PI / 2; top.position.y = 0.6; head.add(top);
    const strap = new THREE.Mesh(box(0.96, 0.02, 0.07), new THREE.MeshStandardMaterial({ color: '#4a3a2a' })); strap.position.set(0, 0.69, 0.1); g.add(strap);
    return g;
  }
  function stretcher(): THREE.Group {
    const g = new THREE.Group();
    const top = new THREE.Mesh(box(0.65, 0.07, 1.85), sheet2); top.position.y = 0.85; g.add(top);
    const fr = new THREE.Mesh(box(0.55, 0.04, 1.5), chrome); fr.position.y = 0.3; g.add(fr);
    for (const sx of [-0.27, 0.27]) for (const sz of [-0.75, 0.75]) {
      const l = new THREE.Mesh(cyl(0.02, 0.02, 0.8, 6), chrome); l.position.set(sx, 0.45, sz); g.add(l);
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 10), black); w.position.set(sx, 0.07, sz); w.rotation.y = Math.PI / 2; g.add(w);
    }
    const blood = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), bloodMaterial({ kind: 'pool', seed: 5 }));
    blood.rotation.x = -Math.PI / 2; blood.position.set(0, 0.89, 0.2); g.add(blood);
    return g;
  }
  function ivPole(): THREE.Group {
    const g = new THREE.Group();
    const p = new THREE.Mesh(cyl(0.013, 0.013, 1.9, 6), chrome); p.position.y = 0.95; g.add(p);
    for (let i = 0; i < 5; i++) { const leg = new THREE.Mesh(box(0.3, 0.02, 0.03), chrome); leg.rotation.y = i * Math.PI * 2 / 5; leg.position.y = 0.04; g.add(leg); }
    const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 8), new THREE.MeshStandardMaterial({ color: '#c8a090', transparent: true, opacity: 0.7, roughness: 0.15 }));
    bag.position.set(0.13, 1.7, 0); g.add(bag);
    return g;
  }

  // ---- aranabilir kaplar ----
  const containers = new Map<string, ContainerVis>();
  const lockers = new Map<string, { door: THREE.Object3D; open: number }>();
  const knob = () => { const k = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), brass); return k; };
  function nightstand(): { g: THREE.Group; part: THREE.Object3D } {
    const g = new THREE.Group();
    const body = new THREE.Mesh(box(0.48, 0.58, 0.42), woodMat); body.position.y = 0.29; g.add(body);
    const topM = new THREE.Mesh(box(0.52, 0.03, 0.46), woodDarkMat); topM.position.y = 0.595; g.add(topM);
    const lower = new THREE.Mesh(box(0.42, 0.24, 0.02), woodDarkMat); lower.position.set(0, 0.16, 0.212); g.add(lower);
    const k2 = knob(); k2.position.set(0, 0.16, 0.235); g.add(k2);
    const drawer = new THREE.Group(); drawer.position.set(0, 0.44, 0); g.add(drawer);
    const front = new THREE.Mesh(box(0.42, 0.16, 0.02), woodDarkMat); front.position.z = 0.212; drawer.add(front);
    const inside = new THREE.Mesh(box(0.38, 0.12, 0.36), new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 0.9 })); inside.position.set(0, -0.01, 0.02); drawer.add(inside);
    const k = knob(); k.position.set(0, 0, 0.235); drawer.add(k);
    // üstünde eşya
    const cup = new THREE.Mesh(cyl(0.03, 0.025, 0.08, 10), new THREE.MeshStandardMaterial({ color: '#d8d8d0', roughness: 0.3 })); cup.position.set(0.12, 0.65, -0.05); g.add(cup);
    return { g, part: drawer };
  }
  function desk(): { g: THREE.Group; part: THREE.Object3D } {
    const g = new THREE.Group();
    const top = new THREE.Mesh(box(1.2, 0.04, 0.6), woodMat); top.position.y = 0.75; g.add(top);
    const ped = new THREE.Mesh(box(0.4, 0.72, 0.56), cabMat); ped.position.set(0.38, 0.36, 0); g.add(ped);
    for (const sx of [-0.56]) for (const sz of [-0.26, 0.26]) { const l = new THREE.Mesh(box(0.04, 0.73, 0.04), cabMat); l.position.set(sx, 0.365, sz); g.add(l); }
    for (let i = 0; i < 2; i++) { const f = new THREE.Mesh(box(0.36, 0.2, 0.02), cabMat); f.position.set(0.38, 0.14 + i * 0.22, 0.285); g.add(f); const h = new THREE.Mesh(box(0.12, 0.015, 0.02), chrome); h.position.set(0.38, 0.2 + i * 0.22, 0.3); g.add(h); }
    const drawer = new THREE.Group(); drawer.position.set(0.38, 0.6, 0); g.add(drawer);
    const front = new THREE.Mesh(box(0.36, 0.16, 0.02), cabMat); front.position.z = 0.285; drawer.add(front);
    const inside = new THREE.Mesh(box(0.33, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: '#1e2022' })); inside.position.z = 0.02; drawer.add(inside);
    const h = new THREE.Mesh(box(0.12, 0.015, 0.02), chrome); h.position.set(0, 0.04, 0.3); drawer.add(h);
    // masa üstü: kağıtlar, lamba
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshStandardMaterial({ map: decalTexture('paper', Math.floor(r() * 50)), transparent: true }));
    paper.rotation.set(-Math.PI / 2, 0, r()); paper.position.set(-0.2, 0.775, 0); g.add(paper);
    const lampB = new THREE.Mesh(cyl(0.07, 0.08, 0.02, 12), black); lampB.position.set(-0.45, 0.78, -0.18); g.add(lampB);
    const lampA = new THREE.Mesh(cyl(0.01, 0.01, 0.35, 6), black); lampA.position.set(-0.45, 0.95, -0.18); lampA.rotation.z = 0.3; g.add(lampA);
    const lampH = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#2a4a3a', side: THREE.DoubleSide })); lampH.position.set(-0.38, 1.1, -0.18); lampH.rotation.z = -0.8; g.add(lampH);
    return { g, part: drawer };
  }
  function chest(): { g: THREE.Group; part: THREE.Object3D } {
    const g = new THREE.Group();
    const body = new THREE.Mesh(box(0.85, 0.42, 0.5), woodDarkMat); body.position.y = 0.21; g.add(body);
    for (const sx of [-0.3, 0.3]) { const band = new THREE.Mesh(box(0.05, 0.43, 0.52), rustMat); band.position.set(sx, 0.21, 0); g.add(band); }
    const inner = new THREE.Mesh(box(0.78, 0.02, 0.43), new THREE.MeshStandardMaterial({ color: '#1a120a' })); inner.position.y = 0.41; g.add(inner);
    const lid = new THREE.Group(); lid.position.set(0, 0.42, -0.25); g.add(lid);
    const lidM = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.85, 14, 1, false, 0, Math.PI), woodDarkMat); lidM.rotation.set(0, 0, Math.PI / 2); lidM.scale.set(0.35, 1, 1); lidM.position.set(0, 0, 0.25); lid.add(lidM);
    for (const sx of [-0.3, 0.3]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.05, 14, 1, true, 0, Math.PI), rustMat); b.rotation.set(0, 0, Math.PI / 2); b.scale.set(0.36, 1, 1); b.position.set(sx, 0, 0.25); lid.add(b); }
    const lock = new THREE.Mesh(box(0.07, 0.09, 0.03), brass); lock.position.set(0, -0.03, 0.51); lid.add(lock);
    return { g, part: lid };
  }
  function cabinet(): { g: THREE.Group; part: THREE.Object3D } {
    const g = new THREE.Group();
    const body = new THREE.Mesh(box(0.5, 1.32, 0.6), cabMat); body.position.y = 0.66; g.add(body);
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(box(0.44, 0.3, 0.02), cabMat); f.position.set(0, 0.2 + i * 0.32, 0.305); g.add(f); const h = new THREE.Mesh(box(0.14, 0.02, 0.025), chrome); h.position.set(0, 0.28 + i * 0.32, 0.32); g.add(h); const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.04), new THREE.MeshStandardMaterial({ color: '#e8e0c8' })); lbl.position.set(0, 0.22 + i * 0.32, 0.317); g.add(lbl); }
    const drawer = new THREE.Group(); drawer.position.set(0, 1.16, 0); g.add(drawer);
    const front = new THREE.Mesh(box(0.44, 0.26, 0.02), cabMat); front.position.z = 0.305; drawer.add(front);
    const inside = new THREE.Mesh(box(0.4, 0.2, 0.56), new THREE.MeshStandardMaterial({ color: '#1c1e1d' })); inside.position.z = 0.02; drawer.add(inside);
    for (let i = 0; i < 6; i++) { const folder = new THREE.Mesh(box(0.36, 0.17, 0.01), new THREE.MeshStandardMaterial({ color: ['#c8a868', '#a88850', '#d8c090'][i % 3] })); folder.position.set(0, 0.01, -0.2 + i * 0.07); drawer.add(folder); }
    const h = new THREE.Mesh(box(0.14, 0.02, 0.025), chrome); h.position.set(0, 0.05, 0.32); drawer.add(h);
    return { g, part: drawer };
  }
  function locker(): { g: THREE.Group; door: THREE.Object3D } {
    const g = new THREE.Group();
    const bodyM = new THREE.MeshStandardMaterial({ color: '#4c585e', roughness: 0.5, metalness: 0.55 });
    const back = new THREE.Mesh(box(0.62, 1.95, 0.03), bodyM); back.position.set(0, 0.975, -0.27); g.add(back);
    for (const sx of [-0.31, 0.31]) { const s = new THREE.Mesh(box(0.02, 1.95, 0.56), bodyM); s.position.set(sx, 0.975, 0); g.add(s); }
    const topM = new THREE.Mesh(box(0.64, 0.03, 0.58), bodyM); topM.position.y = 1.965; g.add(topM);
    const bot = new THREE.Mesh(box(0.62, 0.05, 0.56), bodyM); bot.position.y = 0.025; g.add(bot);
    const hook = new THREE.Mesh(box(0.4, 0.02, 0.02), chrome); hook.position.set(0, 1.75, -0.2); g.add(hook);
    const coat = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.8), new THREE.MeshStandardMaterial({ map: fabricTexture('#d8d6cc', 9), side: THREE.DoubleSide })); coat.position.set(0.08, 1.3, -0.18); g.add(coat);
    const door = new THREE.Group(); door.position.set(-0.3, 0, 0.28); g.add(door);
    const dm = new THREE.Mesh(box(0.6, 1.93, 0.025), [bodyM, bodyM, bodyM, bodyM, lockerMat, bodyM]); dm.position.set(0.3, 0.975, 0); door.add(dm);
    return { g, door };
  }

  for (const it of items) {
    if (it.kind === 'container') {
      const builder = { nightstand, desk, chest, cabinet }[it.sub!];
      const { g, part } = builder();
      g.position.set(it.x, 0, it.z); g.rotation.y = it.face; root.add(g);
      part.userData.dynamic = true;
      containers.set(it.id, { part, sub: it.sub!, open: 0 });
      const size: Record<CSub, [number, number]> = { nightstand: [0.5, 0.45], desk: [1.2, 0.6], chest: [0.86, 0.52], cabinet: [0.52, 0.62] };
      addColRot(it.x, it.z, size[it.sub!][0], size[it.sub!][1], it.face);
    } else if (it.kind === 'locker') {
      const { g, door } = locker();
      g.position.set(it.x, 0, it.z); g.rotation.y = it.face; root.add(g);
      door.userData.dynamic = true;
      lockers.set(it.id, { door, open: 0 });
      addColRot(it.x, it.z, 0.64, 0.58, it.face);
    }
  }

  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const ch = MAP[z][x]; const c = cellCenter(x, z);
    if (ch === 'B') {
      const rot = faceIntoRoom(x, z);
      const off = 0.25; const ox = -Math.sin(rot) * off, oz = -Math.cos(rot) * off;
      const b = bed(); b.position.set(c.x + ox, 0, c.z + oz); b.rotation.y = rot; root.add(b);
      addColRot(c.x + ox, c.z + oz, 0.98, 2.0, rot);
    } else if (ch === 's') {
      const s = stretcher(); s.position.set(c.x, 0, c.z); s.rotation.y = r() * 0.6 - 0.3; root.add(s); addCol(c.x, c.z, 0.45, 0.95);
    } else if (ch === 'i') {
      const p = ivPole(); p.position.set(c.x + 0.4, 0, c.z - 0.3); root.add(p); addCol(c.x + 0.4, c.z - 0.3, 0.14, 0.14);
    }
  }

  // ---- sabit etkileşimler ----
  const glowMats: THREE.MeshStandardMaterial[] = [];
  const glow = (color: string, i = 1.0) => { const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.4 }); glowMats.push(m); return m; };
  for (const it of items) {
    const g = new THREE.Group(); g.position.set(it.x, it.y, it.z); g.rotation.y = it.face;
    switch (it.kind) {
      case 'file': {
        const board = new THREE.Mesh(box(0.32, 0.42, 0.015), woodMat); g.add(board);
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.34), new THREE.MeshStandardMaterial({ map: decalTexture('paper', 2), transparent: true })); p.position.z = 0.009; g.add(p);
        const clip = new THREE.Mesh(box(0.1, 0.03, 0.02), chrome); clip.position.set(0, 0.2, 0.012); g.add(clip);
        const tag = new THREE.Mesh(box(0.05, 0.02, 0.005), glow('#c03020', 0.6)); tag.position.set(0.1, -0.15, 0.012); g.add(tag);
        break;
      }
      case 'breaker': {
        const b = new THREE.Mesh(box(0.42, 0.6, 0.14), rustMat); g.add(b);
        const stripe = new THREE.Mesh(box(0.42, 0.07, 0.142), glow('#c03018', 0.5)); stripe.position.y = 0.26; g.add(stripe);
        const lever = new THREE.Group(); lever.position.set(0, 0, 0.09); lever.name = 'lever'; g.add(lever);
        const lh = new THREE.Mesh(box(0.05, 0.28, 0.05), new THREE.MeshStandardMaterial({ color: '#c02010' })); lh.position.y = 0.11; lever.add(lh);
        break;
      }
      case 'fusebox': {
        const b = new THREE.Mesh(box(0.55, 0.7, 0.16), metal); g.add(b);
        for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(box(0.09, 0.16, 0.02), black); s.position.set(-0.14 + i * 0.14, -0.02, 0.085); s.name = `slot${i}`; g.add(s); }
        const warn = new THREE.Mesh(box(0.55, 0.08, 0.162), glow('#d0a018', 0.4)); warn.position.y = 0.3; g.add(warn);
        break;
      }
      case 'generator': {
        const b = new THREE.Mesh(box(1.4, 0.95, 0.85), rustMat); b.position.y = -0.1; g.add(b);
        const tank = new THREE.Mesh(cyl(0.3, 0.3, 1.25, 16), new THREE.MeshStandardMaterial({ color: '#7a1a14', roughness: 0.5, metalness: 0.4 })); tank.rotation.z = Math.PI / 2; tank.position.set(0, 0.6, 0); g.add(tank);
        const capM = new THREE.Mesh(cyl(0.06, 0.06, 0.06, 12), chrome); capM.position.set(0.3, 0.93, 0); g.add(capM);
        const pipe = new THREE.Mesh(cyl(0.07, 0.07, 2.0), rustMat); pipe.position.set(0.55, 1.3, 0.25); g.add(pipe);
        const panel = new THREE.Mesh(box(0.35, 0.25, 0.02), glow('#30c040', 0.2)); panel.position.set(-0.3, 0.05, 0.435); panel.name = 'panel'; g.add(panel);
        const gauge = new THREE.Mesh(cyl(0.05, 0.05, 0.02, 16), new THREE.MeshStandardMaterial({ color: '#eee' })); gauge.rotation.x = Math.PI / 2; gauge.position.set(0.2, 0.1, 0.44); g.add(gauge);
        const can = new THREE.Mesh(box(0.25, 0.35, 0.15), new THREE.MeshStandardMaterial({ color: '#8a1a10', roughness: 0.5 })); can.position.set(0.9, -0.35, 0.2); can.visible = false; can.name = 'can'; g.add(can);
        addCol(it.x, it.z, 0.75, 0.48);
        break;
      }
      case 'fltable': {
        g.position.y = 0;
        const top = new THREE.Mesh(box(1.3, 0.05, 0.75), woodMat); top.position.y = 0.8; g.add(top);
        for (const sx of [-0.6, 0.6]) for (const sz of [-0.32, 0.32]) { const l = new THREE.Mesh(box(0.05, 0.8, 0.05), metal); l.position.set(sx, 0.4, sz); g.add(l); }
        const tray = new THREE.Mesh(box(0.9, 0.02, 0.4), new THREE.MeshStandardMaterial({ color: '#2b2f31', roughness: 0.5, metalness: 0.4 })); tray.position.y = 0.835; g.add(tray);
        const flMat = new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.35, metalness: 0.85 });
        const lensM = new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffe7b0', emissiveIntensity: 0.25 });
        for (let i = 0; i < 4; i++) {
          const f = new THREE.Group(); f.name = `fl${i}`; f.position.set(-0.33 + i * 0.22, 0.865, (i % 2 ? 0.06 : -0.06)); f.rotation.y = 0.2 * (i - 1.5);
          const b = new THREE.Mesh(cyl(0.02, 0.018, 0.2, 12), flMat); b.rotation.x = Math.PI / 2; f.add(b);
          const h = new THREE.Mesh(cyl(0.028, 0.022, 0.05, 12), flMat); h.rotation.x = Math.PI / 2; h.position.z = -0.12; f.add(h);
          const ln = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), lensM); ln.position.z = -0.146; ln.rotation.y = Math.PI; f.add(ln);
          g.add(f);
        }
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.12), new THREE.MeshStandardMaterial({ map: decalTexture('paper', 7), transparent: true }));
        tag.rotation.x = -Math.PI / 2; tag.position.set(0.45, 0.83, 0.18); g.add(tag);
        addCol(it.x, it.z, 0.68, 0.4);
        break;
      }
      case 'vent': {
        const frame = new THREE.Mesh(box(0.66, 0.44, 0.05), metal); g.add(frame);
        const hole = new THREE.Mesh(box(0.58, 0.36, 0.02), black); hole.position.z = 0.02; g.add(hole);
        for (let i = 0; i < 6; i++) { const sl = new THREE.Mesh(box(0.58, 0.025, 0.03), rustMat); sl.position.set(0, -0.15 + i * 0.06, 0.035); sl.rotation.x = 0.5; g.add(sl); }
        for (const sx of [-0.3, 0.3]) for (const sy of [-0.19, 0.19]) { const sc = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), chrome); sc.position.set(sx, sy, 0.03); g.add(sc); }
        break;
      }
      case 'gate': {
        const b = new THREE.Mesh(box(0.5, 0.65, 0.2), rustMat); g.add(b);
        const stripe = new THREE.Mesh(box(0.5, 0.08, 0.202), glow('#d0a018', 0.4)); stripe.position.y = 0.26; g.add(stripe);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff2010', emissiveIntensity: 1.5 })); lamp.position.set(0.15, 0.1, 0.11); lamp.name = 'lamp'; g.add(lamp);
        const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.1), new THREE.MeshStandardMaterial({ map: signTexture('KAPI MOTORU', 'warn'), roughness: 0.7 })); lbl.position.set(-0.04, -0.12, 0.102); g.add(lbl);
        const cm = new THREE.MeshStandardMaterial({ color: '#8a8f93', roughness: 0.35, metalness: 0.9 });
        const chain = new THREE.Group(); chain.name = 'chain'; g.add(chain);
        for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 10), cm); l.position.set(-0.2 + i * 0.05, -0.36 - Math.sin(i * 0.4) * 0.04, 0.12); l.rotation.y = i % 2 ? Math.PI / 2 : 0; chain.add(l); }
        break;
      }
      default: continue;
    }
    g.name = it.id; g.userData.dynamic = true; root.add(g);
  }

  // ---- tavan lambaları ----
  const fixtures: Fixture[] = [];
  const beamTex = beamTexture();
  const coneGeo = new THREE.ConeGeometry(1.25, WALL_H - 0.1, 20, 1, true);
  for (const f of FIXTURES) {
    const c = cellCenter(f.cx, f.cz);
    const housing = new THREE.Mesh(box(1.1, 0.07, 0.3), metal); housing.position.set(c.x, WALL_H - 0.04, c.z); root.add(housing);
    const pm = new THREE.MeshStandardMaterial({ color: '#d8e8e0', emissive: '#e8fff2', emissiveIntensity: f.kind === 2 ? 0 : 2, roughness: 0.3 });
    const panel = new THREE.Mesh(box(1.0, 0.02, 0.24), pm); panel.position.set(c.x, WALL_H - 0.085, c.z); root.add(panel);
    let cone: THREE.MeshBasicMaterial | null = null;
    if (f.kind === 2) { housing.rotation.z = 0.5; housing.position.y -= 0.35; panel.rotation.z = 0.5; panel.position.y -= 0.35; }
    else {
      cone = new THREE.MeshBasicMaterial({ map: beamTex, color: '#cfeee0', transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const cm = new THREE.Mesh(coneGeo, cone); cm.position.set(c.x, (WALL_H - 0.1) / 2, c.z); cm.renderOrder = 2; root.add(cm);
    }
    fixtures.push({ x: c.x, z: c.z, kind: f.kind, panel: pm, cone, phase: r() * 100, level: 1 });
  }
  const emergency: Emergency[] = [];
  for (const e of EMERGENCY) {
    const c = cellCenter(e.cx, e.cz);
    const mat = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff2010', emissiveIntensity: 0, roughness: 0.4 });
    const m = new THREE.Mesh(cyl(0.1, 0.12, 0.1, 12), mat); m.position.set(c.x, WALL_H - 0.07, c.z); root.add(m);
    emergency.push({ x: c.x, z: c.z, mat });
  }

  // ---- tabelalar ----
  const sideOffset = (side: string) => ({ N: [0, -1, 0], S: [0, 1, Math.PI], W: [-1, 0, Math.PI / 2], E: [1, 0, -Math.PI / 2] } as Record<string, number[]>)[side];
  for (const s of SIGNS) {
    const c = cellCenter(s.cx, s.cz); const [dx, dz, rot] = sideOffset(s.side);
    const mat = s.kind === 'exit' ? new THREE.MeshBasicMaterial({ map: signTexture(s.text, s.kind), color: '#7fbf8f' }) : new THREE.MeshStandardMaterial({ map: signTexture(s.text, s.kind), roughness: 0.7 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.33), mat);
    m.position.set(c.x + dx * (CELL / 2 - 0.02), s.kind === 'exit' ? 2.5 : 2.2, c.z + dz * (CELL / 2 - 0.02)); m.rotation.y = rot;
    root.add(m);
  }

  // ---- fosforlu yön okları (ana kapıya) ----
  const df = distanceField(40, 19, (x, z) => cellAt(x, z) === '#');
  const arrowMat = new THREE.MeshBasicMaterial({ map: arrowTexture(), transparent: true, opacity: 0.55, depthWrite: false, color: '#9fffb0' });
  const arrowGeo = new THREE.PlaneGeometry(0.4, 0.4);
  let k = 0;
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const corridor = ((z === 8 || z === 15) && x <= 40) || ((x === 6 || x === 23) && z > 8 && z < 15) || (x === 35 && z > 8 && z < 17);
    if (!corridor || cellAt(x, z) === '#') continue;
    if ((k++ % 3) !== 0) continue;
    const d0 = df[z * W + x]; if (d0 <= 0) continue;
    let dir: [number, number] | null = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) { const nd = df[(z + dz) * W + (x + dx)]; if (nd >= 0 && nd < d0) { dir = [dx, dz]; break; } }
    if (!dir) continue;
    const sides: [number, number, number][] = dir[0] !== 0 ? [[0, -1, 0], [0, 1, Math.PI]] : [[-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]];
    const c = cellCenter(x, z);
    for (const [sx, sz, rot] of sides) {
      if (cellAt(x + sx, z + sz) !== '#') continue;
      const m = new THREE.Mesh(arrowGeo, arrowMat);
      m.position.set(c.x + sx * (CELL / 2 - 0.015), 0.8, c.z + sz * (CELL / 2 - 0.015)); m.rotation.y = rot;
      if (Math.cos(rot) * dir[0] + -Math.sin(rot) * dir[1] < 0) m.rotation.z = Math.PI;
      root.add(m); break;
    }
  }

  // ---- borular & kazanlar ----
  const corridorPipe = (x0: number, x1: number, z: number, y: number, rad: number) => {
    const len = (x1 - x0) * CELL; const p = new THREE.Mesh(cyl(rad, rad, len, 10), rustMat);
    p.rotation.z = Math.PI / 2; p.position.set((x0 + x1) / 2 * CELL, y, z); root.add(p);
  };
  corridorPipe(1, 41, 8 * CELL + 0.35, WALL_H - 0.22, 0.08);
  corridorPipe(1, 41, 8 * CELL + 2.15, WALL_H - 0.3, 0.05);
  corridorPipe(1, 41, 15 * CELL + 0.4, WALL_H - 0.25, 0.1);
  corridorPipe(5, 25, 17 * CELL + 0.35, WALL_H - 0.35, 0.17);
  corridorPipe(5, 25, 21 * CELL + 2.1, WALL_H - 0.4, 0.2);
  for (const [cx, cz] of [[7, 19], [22, 19]]) {
    const c = cellCenter(cx, cz);
    const boiler = new THREE.Mesh(cyl(0.85, 0.85, 2.4, 18), rustMat); boiler.position.set(c.x, 1.2, c.z); root.add(boiler);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), rustMat); top.position.set(c.x, 2.4, c.z); top.scale.y = 0.3; root.add(top);
    addCol(c.x, c.z, 0.85, 0.85);
  }

  // ---- kapı kasaları ----
  const frameMat = new THREE.MeshStandardMaterial({ map: metalTexture(61, '#5e6a62').map, roughness: 0.6, metalness: 0.4 });
  const isOpenSide = (x: number, z: number) => cellAt(x, z) !== '#' && (cellAt(x - 1, z) !== '#' || cellAt(x + 1, z) !== '#');
  const isOpenSideV = (x: number, z: number) => cellAt(x, z) !== '#' && (cellAt(x, z - 1) !== '#' || cellAt(x, z + 1) !== '#');
  for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
    const ch = cellAt(x, z); if (ch === '#' || ch === 'E') continue;
    const horiz = cellAt(x - 1, z) === '#' && cellAt(x + 1, z) === '#' && isOpenSide(x, z - 1) && isOpenSide(x, z + 1);
    const vert = cellAt(x, z - 1) === '#' && cellAt(x, z + 1) === '#' && isOpenSideV(x - 1, z) && isOpenSideV(x + 1, z);
    if (!horiz && !vert) continue;
    const c = cellCenter(x, z); const g = new THREE.Group(); g.position.set(c.x, 0, c.z); if (vert) g.rotation.y = Math.PI / 2;
    const lintel = new THREE.Mesh(box(CELL, 0.6, CELL * 0.98), wallMats[0]); lintel.position.y = WALL_H - 0.3; g.add(lintel);
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(box(0.25, WALL_H - 0.6, 0.3), frameMat); post.position.set(sx * (CELL / 2 - 0.125), (WALL_H - 0.6) / 2, 0); g.add(post); }
    root.add(g);
    // dar kapı aralığı: kasa direkleri çarpışır
    if (horiz) { addCol(c.x - CELL / 2 + 0.125, c.z, 0.125, 0.15); addCol(c.x + CELL / 2 - 0.125, c.z, 0.125, 0.15); }
    else { addCol(c.x, c.z - CELL / 2 + 0.125, 0.15, 0.125); addCol(c.x, c.z + CELL / 2 - 0.125, 0.15, 0.125); }
  }

  // ---- dekor: posterler, saatler, yangın tüpleri ----
  const posterMats = [0, 1, 2, 3].map((k2) => new THREE.MeshStandardMaterial({ map: posterTexture(k2), roughness: 0.85 }));
  const clockMat = new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.5 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#a01810', roughness: 0.4, metalness: 0.3 });
  const sides: [number, number, number][] = [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (MAP[z][x] !== '.') continue;
    const c = cellCenter(x, z);
    for (const [dx, dz, rot] of sides) {
      if (cellAt(x + dx, z + dz) !== '#') continue;
      const roll = r();
      const wx = c.x + dx * (CELL / 2 - 0.01), wz = c.z + dz * (CELL / 2 - 0.01);
      const along = { x: Math.cos(rot), z: -Math.sin(rot) };
      if (roll < 0.06) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), posterMats[Math.floor(r() * 4)]);
        const o = (r() - 0.5) * 1.2; m.position.set(wx + along.x * o, 1.5, wz + along.z * o); m.rotation.y = rot; m.rotation.z = (r() - 0.5) * 0.08; root.add(m);
      } else if (roll < 0.075) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), clockMat); m.position.set(wx, 2.2, wz); m.rotation.y = rot; root.add(m);
      } else if (roll < 0.1 && (z === 8 || z === 15)) {
        const body = new THREE.Mesh(cyl(0.08, 0.08, 0.45, 12), redMat); body.position.set(c.x + dx * (CELL / 2 - 0.1), 0.9, c.z + dz * (CELL / 2 - 0.1)); root.add(body);
        break;
      }
    }
  }
  const curtainMat = new THREE.MeshStandardMaterial({ map: fabricTexture('#9db7b0', 81), side: THREE.DoubleSide, transparent: true, opacity: 0.92, roughness: 0.95 });
  for (const [cx, cz] of [[3, 1], [3, 5]]) {
    const c = cellCenter(cx, cz);
    const geo = new THREE.PlaneGeometry(2.0, 2.0, 24, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 9) * 0.05);
    geo.computeVertexNormals();
    const cm = new THREE.Mesh(geo, curtainMat); cm.position.set(c.x - 0.6, 1.15, c.z); cm.rotation.y = Math.PI / 2; root.add(cm);
  }

  // ---- lekeler ----
  const decalMats = [bloodMaterial({ kind: 'pool', seed: 11 }), bloodMaterial({ kind: 'pool', seed: 12 }), ...[decalTexture('dirt', 13), decalTexture('paper', 14), decalTexture('dirt', 15)]
    .map((t) => new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }))];
  // duvarlarda kan sıçramaları ve el izleri (zemin kat)
  {
    const wm = [0, 1, 2, 3, 4].map((i) => bloodMaterial({ kind: i % 2 ? 'hands' : 'wall', seed: 400 + i }));
    let n = 0;
    for (let k = 0; k < 400 && n < 26; k++) {
      const x = 1 + Math.floor(r() * (W - 2)), z = 1 + Math.floor(r() * 23);
      const ch = cellAt(x, z); if (ch !== '.') continue;
      const dirs = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([dx, dz]) => cellAt(x + dx, z + dz) === '#');
      if (!dirs.length) continue;
      const [dx, dz] = dirs[Math.floor(r() * dirs.length)];
      const c = cellCenter(x, z); const s = 0.9 + r() * 0.9;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), wm[Math.floor(r() * wm.length)]);
      m.position.set(c.x + dx * (CELL / 2 - 0.012), 0.75 + r() * 0.8, c.z + dz * (CELL / 2 - 0.012));
      m.rotation.y = Math.atan2(-dx, -dz); m.renderOrder = 2; root.add(m); n++;
    }
  }
  for (let i = 0; i < 80; i++) {
    const x = Math.floor(r() * W), z = Math.floor(r() * H);
    if (cellAt(x, z) === '#' || cellAt(x, z) === 'E') continue;
    const c = cellCenter(x, z);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), decalMats[Math.floor(r() * decalMats.length)]);
    const s = 0.5 + r() * 1.3; m.scale.set(s, s, 1);
    m.rotation.x = -Math.PI / 2; m.rotation.z = r() * 6.28; m.position.set(c.x + (r() - 0.5) * 1.6, 0.01 + i * 0.0001, c.z + (r() - 0.5) * 1.6);
    root.add(m);
  }
  // ---- avlu (dışarısı): ıslak asfalt, ay ışığı, sokak lambası ----
  const yx0 = 42 * CELL, yz0 = 16 * CELL, yw = 6 * CELL, yd = 7 * CELL;
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(yw, yd), new THREE.MeshStandardMaterial({ map: metalTexture(404, '#2a2d2e').map, roughness: 0.35, metalness: 0.15, color: '#6a7075' }));
  asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(yx0 + yw / 2, 0.012, yz0 + yd / 2); root.add(asphalt);
  const moon = new THREE.SpotLight('#9fb8d8', 420, 40, 0.9, 0.8, 1.0);
  moon.position.set(yx0 + yw / 2 + 2, 14, yz0 + yd / 2 - 2); moon.target.position.set(yx0 + yw / 2, 0, yz0 + yd / 2);
  root.add(moon, moon.target);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ color: '#dfe8f0', fog: false }));
  moonDisc.position.set(yx0 + yw + 30, 32, yz0 + yd / 2 - 10); moonDisc.lookAt(yx0, 0, yz0 + yd / 2); root.add(moonDisc);
  // ana kapının üstünde projektör: eşik aydınlık, içerisi karanlık
  const gx = 42 * CELL, gz = 19 * CELL + CELL / 2;
  const flood = new THREE.SpotLight('#ffe2b0', 90, 16, 0.75, 0.55, 1.1);
  flood.position.set(gx + 0.25, WALL_H - 0.15, gz); flood.target.position.set(gx - 1.2, 0, gz);
  root.add(flood, flood.target);
  const floodBox = new THREE.Mesh(box(0.35, 0.18, 0.5), new THREE.MeshStandardMaterial({ color: '#fff1d0', emissive: '#ffd9a0', emissiveIntensity: 2.2 }));
  floodBox.position.set(gx + 0.12, WALL_H - 0.12, gz); root.add(floodBox);
  const pole = new THREE.Mesh(cyl(0.06, 0.08, 4.2, 10), black); pole.position.set(yx0 + yw - 1.2, 2.1, yz0 + 1.2); root.add(pole);
  const lampHead = new THREE.Mesh(box(0.5, 0.12, 0.25), new THREE.MeshStandardMaterial({ color: '#ffe0a0', emissive: '#ffcf80', emissiveIntensity: 2.5 })); lampHead.position.set(yx0 + yw - 1.5, 4.2, yz0 + 1.2); root.add(lampHead);
  // avlu duvarlarının üstünde dikenli tel
  const wire = new THREE.MeshStandardMaterial({ color: '#555', roughness: 0.5, metalness: 0.8 });
  for (let i = 0; i < 3; i++) { const w2 = new THREE.Mesh(cyl(0.01, 0.01, yd, 4), wire); w2.rotation.x = Math.PI / 2; w2.position.set(yx0 + yw + 0.2, WALL_H + 0.15 + i * 0.12, yz0 + yd / 2); root.add(w2); }

  buildBasementDecor(root, addCol);
  mergeStatic(root);
  return { root, colliders, doors, fixtures, emergency, containers, lockers, glowMats, wallMat: wallMats[0], stairwells };
}

/**
 * Hareket etmeyen tüm meshleri malzeme + bölge (15 m) bazında birleştir.
 * Binlerce çizim çağrısını birkaç yüze indirir (özellikle mobilde büyük FPS kazancı).
 */
function mergeStatic(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const CH = 15;
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  const visit = (o: THREE.Object3D) => {
    if (o.userData.dynamic) return;
    for (const c of [...o.children]) visit(c);
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const mat = m.material as THREE.Material;
    const wp = new THREE.Vector3(); m.getWorldPosition(wp);
    const key = `${mat.uuid}|${Math.floor(wp.x / CH)}|${Math.floor(wp.z / CH)}`;
    let b = buckets.get(key);
    if (!b) { b = { mat, geos: [], meshes: [] }; buckets.set(key, b); }
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    b.geos.push(g); b.meshes.push(m);
  };
  visit(root);
  let merged = 0, removed = 0;
  for (const b of buckets.values()) {
    if (b.meshes.length < 2) { b.geos.forEach((g) => g.dispose()); continue; }
    const geo = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.renderOrder = b.meshes[0].renderOrder;
    root.add(mesh);
    for (const m of b.meshes) { m.parent?.remove(m); removed++; }
    merged++;
  }
  // boşalan grupları temizle
  const prune = (o: THREE.Object3D) => { for (const c of [...o.children]) prune(c); if (o !== root && o.type === 'Group' && o.children.length === 0 && !o.userData.dynamic) o.parent?.remove(o); };
  prune(root);
  if (import.meta.env.DEV) console.info(`[level] ${removed} mesh → ${merged} birleşik mesh`);
}

/** Telefon için hafif malzemeler (bkz. Game.liteLevel) */
export function liteLevel(level: Level) {
  const cache = new Map<THREE.Material, THREE.Material>();
  const conv = (m: THREE.Material): THREE.Material => {
    const s = m as THREE.MeshStandardMaterial;
    if (!s.isMeshStandardMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return m;
    let l = cache.get(m);
    if (!l) {
      const lm = new THREE.MeshLambertMaterial({
        color: s.color, map: s.map, emissive: s.emissive, emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity,
        bumpMap: s.bumpMap, bumpScale: s.bumpScale, normalMap: s.normalMap, aoMap: s.aoMap, alphaMap: s.alphaMap,
        transparent: s.transparent, opacity: s.opacity, alphaTest: s.alphaTest, side: s.side, depthWrite: s.depthWrite,
        polygonOffset: s.polygonOffset, polygonOffsetFactor: s.polygonOffsetFactor, polygonOffsetUnits: s.polygonOffsetUnits,
        vertexColors: s.vertexColors, fog: s.fog,
      });
      lm.name = s.name; lm.userData = s.userData;
      // ıslak/metal yüzeyler mat görünmesin diye hafif aydınlat
      if (s.metalness > 0.5) lm.color = s.color.clone().multiplyScalar(0.8);
      cache.set(m, lm); l = lm;
    }
    return l;
  };
  const lights: THREE.Light[] = [];
  level.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
      // dinamik panellerin malzemesine level kodu da erişiyor: aynı nesne kalsın diye referansları güncelle
    }
    if ((o as THREE.SpotLight).isSpotLight && (o as THREE.SpotLight).intensity < 200) lights.push(o as THREE.Light);
  });
  // lamba panelleri (emissiveIntensity güncellenen) yeni malzemeyi göstersin
  for (const f of level.fixtures) { const n = cache.get(f.panel as unknown as THREE.Material); if (n) f.panel = n as unknown as typeof f.panel; }
  for (const e of level.emergency) { const n = cache.get(e.mat as unknown as THREE.Material); if (n) e.mat = n as unknown as typeof e.mat; }
  lights.forEach((l) => l.removeFromParent());   // avlu projektörü
}
