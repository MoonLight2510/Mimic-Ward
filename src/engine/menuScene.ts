// Ana menü arka planı: gerçek hastane sahnesinde yavaş kamera gezintisi
import * as THREE from 'three';
import { buildLevel } from './level';
import { buildMonster, buildCharacter } from './models';
import { PostFX } from './postfx';
import { buildInteractables } from '../game/interactables';
import { WALL_H, wp } from '../game/map';

type V3 = [number, number, number];
const c = (cx: number, cz: number, y = 1.6): V3 => wp(cx, cz, y);
const SHOTS: { from: V3; to: V3; look: V3; monster?: [number, number] }[] = [
  { from: c(28, 8), to: c(22, 8), look: c(10, 8, 1.4) },
  { from: c(1, 1, 2.2), to: c(1.6, 2.6, 1.9), look: c(4, 5, 0.7) },
  { from: c(2, 15), to: c(6, 15), look: c(18, 15, 1.4), monster: [17, 15] },
  { from: c(15, 1, 2.0), to: c(17, 1.6, 1.9), look: c(18, 5, 0.9) },
  { from: c(6, 18, 1.9), to: c(10, 18.6, 1.8), look: c(14, 20, 0.8) },
];

export class MenuScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.05, 120);
  private fx: PostFX;
  private raf = 0;
  private t = 2;
  private lights: THREE.PointLight[] = [];
  private fixtures: ReturnType<typeof buildLevel>['fixtures'];
  private monster = buildMonster();
  private clock = new THREE.Clock();

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#07090a');
    this.scene.fog = new THREE.FogExp2('#090c0d', 0.05);
    this.scene.add(new THREE.HemisphereLight('#6d7f86', '#201a16', 0.4));
    const lvl = buildLevel(buildInteractables());
    this.fixtures = lvl.fixtures;
    this.scene.add(lvl.root);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#d8efe2', 0, 16, 1.4); this.scene.add(l); this.lights.push(l); }
    this.scene.add(this.monster.group);
    this.scene.add(this.camera);
    this.fx = new PostFX(this.renderer, this.scene, this.camera);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop();
  }

  private resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h); this.fx.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.t += dt;
    const D = 9;
    const i = Math.floor(this.t / D) % SHOTS.length, k = (this.t % D) / D;
    const s = SHOTS[i];
    const p = s.from.map((v, j) => v + (s.to[j] - v) * k) as V3;
    this.camera.position.set(p[0], p[1], p[2]);
    this.camera.lookAt(s.look[0], s.look[1] + Math.sin(this.t * 0.4) * 0.1, s.look[2]);
    const fade = Math.min(1, k * D / 1.2, (1 - k) * D / 1.2);
    this.fx.set('uBlack', 1 - fade);
    this.fx.set('uTime', this.t);
    this.fx.set('uFear', s.monster ? 0.3 : 0.08);
    // canavar silueti — koridor sonunda
    this.monster.group.visible = !!s.monster && k > 0.35;
    if (s.monster) { const mp = wp(s.monster[0], s.monster[1]); this.monster.group.position.set(mp[0], 0, mp[2]); this.monster.group.rotation.y = -Math.PI / 2; this.monster.update(this.t, dt, 0, false); }
    // lambalar
    const sorted = this.fixtures.filter((f) => f.kind !== 2).map((f) => ({ f, d: Math.hypot(f.x - p[0], f.z - p[2]) })).sort((a, b) => a.d - b.d);
    for (const f of this.fixtures) {
      if (f.kind === 2) continue;
      const n = Math.sin(this.t * 13 + f.phase) * Math.sin(this.t * 7.3 + f.phase * 2);
      f.level = f.kind === 1 && n > 0.5 ? 0.08 : 1;
      f.panel.emissiveIntensity = f.level * 2.2; if (f.cone) f.cone.opacity = 0.06 * f.level;
    }
    this.lights.forEach((l, j) => { const s2 = sorted[j]; if (s2) { l.position.set(s2.f.x, WALL_H - 0.35, s2.f.z); l.intensity = s2.f.level * 14; } });
    this.fx.render();
  };

  dispose() {
    cancelAnimationFrame(this.raf);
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
  private rot = 0.4;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 1.25, 4.6); this.camera.lookAt(0, 0.95, 0);
    this.scene.add(new THREE.HemisphereLight('#8aa0aa', '#1a1412', 0.7));
    const key = new THREE.SpotLight('#ffe8cc', 40, 12, 0.5, 0.6, 1.2); key.position.set(1.5, 3.5, 2.5); key.target.position.set(0, 1, 0); this.scene.add(key, key.target);
    const rim = new THREE.PointLight('#5a9aff', 8, 6); rim.position.set(-1.5, 2, -1.5); this.scene.add(rim);
    const red = new THREE.PointLight('#ff3020', 4, 5); red.position.set(1.5, 0.5, -1); this.scene.add(red);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshStandardMaterial({ color: '#1a1d1e', roughness: 0.3, metalness: 0.3 }));
    floor.rotation.x = -Math.PI / 2; this.scene.add(floor);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop();
  }
  setChar(id: number) {
    if (this.model) this.scene.remove(this.model);
    const m = buildCharacter(id);
    m.flash.intensity = 0;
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
    this.rot += dt * 0.5;
    if (this.model) { this.model.rotation.y = this.rot + Math.PI; this.update?.(dt); }
    this.renderer.render(this.scene, this.camera);
  };
  dispose() { cancelAnimationFrame(this.raf); window.removeEventListener('resize', this.resize); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
