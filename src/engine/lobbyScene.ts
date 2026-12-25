// Co-op lobi arka planı: karanlık hastane holünde, oyuncuların seçtiği karakterler yan yana durur
import * as THREE from 'three';
import { buildLevel, liteLevel } from './level';
import { buildCharacter, type PlayerModel } from './models';
import { charsReady, preloadCharacters } from './skinned';
import { preloadLoadout } from './cosmetics3d';
import { PostFX } from './postfx';
import { dotTexture } from './textures';
import { buildInteractables } from '../game/interactables';

/** Giriş holü (x 30-40, z 17-21 hücre) — açık, geniş bir alan */
const BASE = new THREE.Vector3(84.5, 0, 47.2);
const SLOT_X = [-1.75, -0.58, 0.58, 1.75];

export interface SlotInfo { x: number; y: number; visible: boolean }

export class LobbyScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  private fx: PostFX;
  private raf = 0;
  private clock = new THREE.Clock();
  private t = 0;
  private slots: { char: number; outfit?: string; m: PlayerModel | null; spot: THREE.SpotLight; seed: number }[] = [];
  private lamp: { mat: THREE.MeshStandardMaterial; light: THREE.PointLight };
  private dust: THREE.Points;
  private disposed = false;
  private labT = 0;
  onLabels: (s: SlotInfo[]) => void = () => {};

  constructor(private host: HTMLElement) {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1 : 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#040506');
    this.scene.fog = new THREE.FogExp2('#06080a', 0.045);
    this.scene.add(new THREE.HemisphereLight('#62747c', '#15110f', 0.32));
    const lvl = buildLevel(buildInteractables());
    for (const f of lvl.fixtures) { f.panel.emissiveIntensity = 0.08; if (f.cone) f.cone.opacity = 0; }
    this.scene.add(lvl.root);
    if (matchMedia('(pointer: coarse)').matches) liteLevel(lvl);
    // tepede titreyen floresan
    const lm = new THREE.MeshStandardMaterial({ color: '#e8f2ec', emissive: '#dff0e6', emissiveIntensity: 2.4 });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.2), lm); tube.position.copy(BASE).add(new THREE.Vector3(0, 2.8, 0.9)); this.scene.add(tube);
    const ll = new THREE.PointLight('#d6eee2', 9, 10, 1.5); ll.position.copy(BASE).add(new THREE.Vector3(0, 2.55, 1.2)); this.scene.add(ll);
    this.lamp = { mat: lm, light: ll };
    // arkada kırmızı acil ışığı (derinlik)
    const red = new THREE.PointLight('#ff2a1a', 6, 9, 1.6); red.position.copy(BASE).add(new THREE.Vector3(-3.5, 2.2, -3.5)); this.scene.add(red);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.SpotLight('#ffe7c8', 0, 8, 0.3, 0.6, 1.4);
      sp.position.copy(BASE).add(new THREE.Vector3(SLOT_X[i] * 0.9, 3.0, 2.6));
      sp.target.position.copy(BASE).add(new THREE.Vector3(SLOT_X[i], 0.9, 0));
      this.scene.add(sp, sp.target);
      this.slots.push({ char: -1, m: null, spot: sp, seed: Math.random() * 10 });
    }
    // toz
    const N = touch ? 140 : 320; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = BASE.x + (Math.random() - 0.5) * 9; pos[i * 3 + 1] = Math.random() * 3; pos[i * 3 + 2] = BASE.z + (Math.random() - 0.5) * 7; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dotTexture(), size: 0.016, color: '#e8e0d0', transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.camera.position.copy(BASE).add(new THREE.Vector3(0, 1.5, 6.4));
    this.camera.lookAt(BASE.x, 1.05, BASE.z);
    this.fx = new PostFX(this.renderer, this.scene, this.camera, 0, !touch, !touch);
    this.fx.set('uFear', 0.12);
    if (!charsReady()) preloadCharacters().then(() => { if (this.disposed) return; this.slots.forEach((s) => { const c = s.char, o = s.outfit; s.char = -1; this.setSlot(this.slots.indexOf(s), c, o); }); });
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop();
  }

  /** yuvaya karakter koy (-1: boş) */
  setSlot(i: number, char: number, outfit?: string) {
    const s = this.slots[i]; if (!s || (s.char === char && s.outfit === outfit)) return;
    s.outfit = outfit;
    if (s.m) { this.scene.remove(s.m.group); s.m = null; }
    s.char = char;
    s.spot.intensity = char >= 0 ? 34 : 0;
    if (char < 0) return;
    const m = buildCharacter(char, { outfit }); m.flash.intensity = 0;
    if (m.cosReady === false) preloadLoadout(char, outfit).then(() => { if (!this.disposed && s.char === char && s.outfit === outfit) { s.char = -1; this.setSlot(i, char, outfit); } });
    m.group.position.copy(BASE).add(new THREE.Vector3(SLOT_X[i], 0, (i === 1 || i === 2) ? 0.25 : 0));
    m.group.rotation.y = Math.PI + (i - 1.5) * -0.12;   // kameraya dönük, hafif içe
    for (let k = 0; k < 10; k++) m.update(0.1 + s.seed * 0.01, false, false, false, false, -0.55);
    this.scene.add(m.group); s.m = m;
  }
  setPlayers(chars: number[], outfits: (string | undefined)[] = []) { for (let i = 0; i < 4; i++) this.setSlot(i, chars[i] ?? -1, outfits[i]); }

  /** oda önizlemesi (sağ paneldeki küçük resim): kırmızı ışıklı koridor */
  snapshot(): string {
    const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.05, 60);
    cam.position.set(61, 1.6, 20.6); cam.lookAt(40, 1.4, 20.6);
    const red = new THREE.PointLight('#ff2a1a', 30, 18, 1.4); red.position.set(52, 2.4, 20.6); this.scene.add(red);
    const w = 320, h = 180, size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setSize(w, h, false); this.renderer.render(this.scene, cam);
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.8);
    this.scene.remove(red); this.renderer.setSize(size.x, size.y, false);
    return url;
  }

  private resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h); this.fx.setSize(w, h);
    this.camera.aspect = w / h;
    // dar ekranda karakterler sığsın
    this.camera.fov = w / h < 1.5 ? 48 : 38;
    this.camera.updateProjectionMatrix();
  };

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.t += dt; const t = this.t;
    // hafif elde kamera
    this.camera.position.set(BASE.x + Math.sin(t * 0.21) * 0.15, 1.45 + Math.sin(t * 0.37) * 0.03, BASE.z + 6.9);
    this.camera.lookAt(BASE.x + Math.sin(t * 0.17) * 0.1, 1.05, BASE.z);
    const fl = Math.sin(t * 5.1) * Math.sin(t * 2.3) > 0.82 || Math.random() < 0.006 ? 0.15 : 1;
    this.lamp.mat.emissiveIntensity = 2.4 * fl; this.lamp.light.intensity = 9 * fl;
    for (const s of this.slots) if (s.m) s.m.update(dt, false, false, false, false, -0.55);
    const arr = (this.dust.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) { arr[i + 1] -= dt * 0.03; if (arr[i + 1] < 0) arr[i + 1] += 3; }
    (this.dust.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.fx.set('uTime', t);
    this.fx.render();
    // isim etiketleri için baş üstü ekran konumları
    this.labT -= dt;
    if (this.labT <= 0) {
      this.labT = 0.1;
      const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3();
      this.onLabels(this.slots.map((s, i) => {
        v.copy(BASE).add(new THREE.Vector3(SLOT_X[i], 2.05, (i === 1 || i === 2) ? 0.25 : 0)).project(this.camera);
        return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, visible: v.z < 1 };
      }));
    }
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
