// Ana menü arka planı: gerçek hastane sahnesinde yavaş kamera gezintisi
import * as THREE from 'three';
import { buildLevel, liteLevel } from './level';
import { buildMonster, buildCharacter } from './models';
import { charsReady, preloadCharacters, preloadMonster } from './skinned';
import { preloadLoadout } from './cosmetics3d';
import { PostFX } from './postfx';
import { dotTexture } from './textures';
import { buildInteractables } from '../game/interactables';
import { WALL_H, wp } from '../game/map';

type V3 = [number, number, number];
const c = (cx: number, cz: number, y = 1.6): V3 => wp(cx, cz, y);
/** Uzun, yavaş "elde kamera" çekimleri; canavar bazen ışık titreyince belirir */
const SHOTS: { from: V3; to: V3; lookFrom: V3; lookTo: V3; dur: number; monster?: [number, number] }[] = [
  { from: c(28, 8, 1.62), to: c(15, 8, 1.6), lookFrom: c(6, 8, 1.45), lookTo: c(2, 8, 1.4), dur: 26, monster: [3, 8] },
  { from: c(1.2, 1.2, 1.7), to: c(4.6, 4.6, 1.62), lookFrom: c(5, 3, 0.8), lookTo: c(3, 7, 1.3), dur: 20 },
  { from: c(2, 15, 1.6), to: c(10, 15, 1.58), lookFrom: c(20, 15, 1.4), lookTo: c(26, 15, 1.4), dur: 22, monster: [24, 15] },
  { from: c(8, 18, 1.7), to: c(19, 20, 1.6), lookFrom: c(14, 19, 0.9), lookTo: c(22, 18, 1.2), dur: 22 },
];

export class MenuScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(52, 1, 0.05, 120);
  private fx: PostFX;
  private raf = 0;
  private t = 0;
  private lights: THREE.PointLight[] = [];
  private fixtures: ReturnType<typeof buildLevel>['fixtures'];
  private monster = buildMonster();
  private clock = new THREE.Clock();
  private torch: THREE.SpotLight;
  private dust: THREE.Points;
  private shotStart = 0; private shot = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    const touch = matchMedia('(pointer: coarse)').matches;
    this.maxPr = Math.min(window.devicePixelRatio, touch ? 1 : 1.5); this.pr = this.maxPr;
    this.renderer.setPixelRatio(this.pr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#050607');
    this.scene.fog = new THREE.FogExp2('#07090a', 0.06);
    this.scene.add(new THREE.HemisphereLight('#5d6f76', '#1a1512', 0.22));
    const lvl = buildLevel(buildInteractables());
    this.fixtures = lvl.fixtures;
    this.scene.add(lvl.root);
    if (matchMedia('(pointer: coarse)').matches) liteLevel(lvl);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#d8efe2', 0, 14, 1.5); this.scene.add(l); this.lights.push(l); }
    this.scene.add(this.monster.group);
    preloadMonster().then(() => { const m = buildMonster(); if (m.faceY === undefined || !this.raf) return; this.scene.remove(this.monster.group); this.monster = m; this.scene.add(m.group); this.precompile(); });
    this.scene.add(this.camera);
    // elde tutulan fener
    this.torch = new THREE.SpotLight('#ffe6c2', 22, 26, 0.42, 0.65, 1.5);
    this.torch.position.set(0.25, -0.25, 0.1); this.camera.add(this.torch);
    const tt = new THREE.Object3D(); tt.position.set(0.05, -0.15, -6); this.camera.add(tt); this.torch.target = tt;
    // toz
    const N = 380; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) pos[i] = (Math.random() - 0.5) * 10;
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dotTexture(), size: 0.016, color: '#e8e0d0', transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.fx = new PostFX(this.renderer, this.scene, this.camera, 0, !matchMedia('(pointer: coarse)').matches);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.precompile();
    this.loop();
  }
  /** gölgelendiricileri önceden derle: canavar ilk kez görünürken takılmasın */
  private precompile() {
    const v = this.monster.group.visible; this.monster.group.visible = true;
    this.renderer.compileAsync(this.scene, this.camera).catch(() => {}).finally(() => { this.monster.group.visible = v; });
  }
  // uyarlanabilir çözünürlük
  private pr = 1; private maxPr = 1; private fpsT = 0; private fpsN = 0; private sortT = 0;
  private sorted: { f: ReturnType<typeof buildLevel>['fixtures'][number]; d: number }[] = [];

  private resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h); this.fx.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };

  /** üstünü tam ekran bir panel kapatıyorsa çizme; arka plan olduğu için en fazla ~30 kare/sn */
  paused = false; private acc = 0; private prT = 0;
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || this.paused) { this.clock.getDelta(); return; }
    this.acc += this.clock.getDelta();
    if (this.acc < 1 / 31) return;
    const raw = Math.min(0.1, this.acc); this.acc = 0;
    const dt = Math.min(0.05, raw);
    this.t += dt;
    // menü ağır gelirse çözünürlüğü düşür
    this.fpsT += raw; this.fpsN++;
    if (this.fpsT > 1.5) {
      const fps = this.fpsN / this.fpsT; this.fpsT = 0; this.fpsN = 0;
      const np = fps < 22 ? Math.max(0.6, this.pr - 0.15) : fps > 29.5 && performance.now() - this.prT > 8000 ? Math.min(this.maxPr, this.pr + 0.1) : this.pr;
      if (np !== this.pr) { this.pr = np; this.prT = performance.now(); this.resize(); }
    }
    let s = SHOTS[this.shot];
    let k = (this.t - this.shotStart) / s.dur;
    if (k >= 1) { this.shot = (this.shot + 1) % SHOTS.length; this.shotStart = this.t; s = SHOTS[this.shot]; k = 0; }
    const e = k * k * (3 - 2 * k) * 0.6 + k * 0.4;
    const L = (a: V3, b: V3) => a.map((v, j) => v + (b[j] - v) * e) as V3;
    const p = L(s.from, s.to), look = L(s.lookFrom, s.lookTo);
    // elde kamera: birkaç sinüsün toplamı + adım
    const t = this.t;
    const hx = Math.sin(t * 0.9) * 0.025 + Math.sin(t * 2.3) * 0.008, hy = Math.sin(t * 1.7) * 0.015 + Math.abs(Math.sin(t * 3.2)) * 0.012;
    this.camera.position.set(p[0] + hx, p[1] + hy, p[2]);
    this.camera.lookAt(look[0] + Math.sin(t * 0.5) * 0.25, look[1] + Math.sin(t * 0.7) * 0.08, look[2]);
    this.camera.rotateZ(Math.sin(t * 0.6) * 0.012);
    const fade = Math.min(1, k * s.dur / 1.8, (1 - k) * s.dur / 1.8);
    this.fx.set('uBlack', 1 - fade);
    this.fx.set('uTime', t);
    // lambalar + canavar silueti (yalnızca yakın lamba söndüğünde)
    let flick = false;
    for (const f of this.fixtures) {
      if (f.kind === 2) continue;
      const n = Math.sin(t * 13 + f.phase) * Math.sin(t * 7.3 + f.phase * 2);
      f.level = f.kind === 1 && n > 0.5 ? 0.06 : 1;
      if (s.monster && f.kind === 1 && f.level < 0.5 && Math.hypot(f.x - wp(s.monster[0], s.monster[1])[0], f.z - wp(s.monster[0], s.monster[1])[2]) < 9) flick = true;
      f.panel.emissiveIntensity = f.level * 2.2; if (f.cone) f.cone.opacity = 0.05 * f.level;
    }
    const showM = !!s.monster && k > 0.45 && k < 0.85 && (flick || Math.sin(t * 0.7) > 0.6);
    this.monster.group.visible = showM;
    if (s.monster) { const mp = wp(s.monster[0], s.monster[1]); this.monster.group.position.set(mp[0], 0, mp[2]); this.monster.group.rotation.y = Math.atan2(p[0] - mp[0], p[2] - mp[2]); this.monster.update(t, dt, 0, false); }
    this.fx.set('uFear', showM ? 0.35 : 0.06);
    this.torch.intensity = (Math.random() < 0.01 ? 4 : 22) * (0.92 + Math.sin(t * 9) * 0.04);
    this.sortT -= dt;
    if (this.sortT <= 0) { this.sortT = 0.3; this.sorted = this.fixtures.filter((f) => f.kind !== 2).map((f) => ({ f, d: Math.hypot(f.x - p[0], f.z - p[2]) })).sort((a, b) => a.d - b.d); }
    const sorted = this.sorted;
    this.lights.forEach((l, j) => { const s2 = sorted[j]; if (s2) { l.position.set(s2.f.x, WALL_H - 0.35, s2.f.z); l.intensity = s2.f.level * 10; } });
    // toz
    const arr = (this.dust.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += Math.sin(i + t * 0.3) * dt * 0.04; arr[i + 1] -= dt * 0.025;
      for (let q = 0; q < 3; q++) { const cc = q === 0 ? p[0] : q === 1 ? p[1] : p[2]; if (arr[i + q] - cc > 5) arr[i + q] -= 10; else if (arr[i + q] - cc < -5) arr[i + q] += 10; }
    }
    (this.dust.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.fx.render();
  };

  dispose() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Karakter seçim ekranındaki dönen 3D önizleme */
export class CharPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  private model: THREE.Group | null = null;
  private update: ((dt: number) => void) | null = null;
  private raf = 0;
  private clock = new THREE.Clock();
  private rot = 0.4; private tAcc = 0;

  constructor(private host: HTMLElement) {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: !touch, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1.25 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 1.25, 4.6); this.camera.lookAt(0, 0.95, 0);
    this.scene.add(new THREE.HemisphereLight('#8aa0aa', '#1a1412', 0.7));
    const key = new THREE.SpotLight('#ffe8cc', 22, 12, 0.5, 0.6, 1.2); key.position.set(1.5, 3.5, 2.5); key.target.position.set(0, 1, 0); this.scene.add(key, key.target);
    const rim = new THREE.PointLight('#5a9aff', 8, 6); rim.position.set(-1.5, 2, -1.5); this.scene.add(rim);
    const red = new THREE.PointLight('#ff3020', 4, 5); red.position.set(1.5, 0.5, -1); this.scene.add(red);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshStandardMaterial({ color: '#1a1d1e', roughness: 0.3, metalness: 0.3 }));
    floor.rotation.x = -Math.PI / 2; this.scene.add(floor);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop();
  }
  setChar(id: number, outfit?: string) {
    if (!charsReady()) preloadCharacters().then(() => { if (charsReady() && this.cur === id && !this.disposed) this.setChar(id, outfit); });
    this.cur = id;
    if (this.model) this.scene.remove(this.model);
    const m = buildCharacter(id, { outfit });
    m.flash.intensity = 0;
    if (m.cosReady === false) preloadLoadout(id, outfit).then(() => { if (this.cur === id && this.curOut === outfit && !this.disposed) this.setChar(id, outfit); });
    this.curOut = outfit;
    this.model = m.group; this.update = (dt) => m.update(dt, false, false, false, false, -0.3);
    this.model.rotation.y = this.rot;
    this.scene.add(this.model);
  }
  private resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.tAcc += dt; this.rot = Math.sin(this.tAcc * 0.45) * 0.7;   // önü görünsün diye hafifçe salınır
    if (this.model) { this.model.rotation.y = this.rot + Math.PI; this.update?.(dt); }
    this.renderer.render(this.scene, this.camera);
  };
  private cur = -1; private curOut: string | undefined; private disposed = false;
  dispose() { this.disposed = true; cancelAnimationFrame(this.raf); window.removeEventListener('resize', this.resize); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
