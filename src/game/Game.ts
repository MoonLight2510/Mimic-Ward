import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AudioEngine } from '../audio/AudioEngine';
import { buildLevel, liteLevel, type Level } from '../engine/level';
import { attachAura, type Aura } from '../engine/xray';
import { FOG_TIME } from '../engine/volFog';
import { drips, flashBeam, groundMist, halos, setParticlePixelRatio, sparks } from '../engine/particles';
import { buildMonster, buildPlayer, buildViewGun, buildViewHands, type MonsterModel, type PlayerModel } from '../engine/models';
import { PostFX } from '../engine/postfx';
import { preloadMonster } from '../engine/skinned';
import { preloadLoadout } from '../engine/cosmetics3d';
import { beamTexture, bloodTextTexture, dotTexture } from '../engine/textures';
import { MONSTER_KINDS } from './types';
import type { ClientNet, HostNet, Voice } from '../net/Net';
import { charOf, type CharacterDef } from './characters';
import { CinematicPlayer, INTRO, TRAILER, type Shot } from './cinematic';
import { deathShots } from './deathEndings';
import { keysOf, type Bind } from './keys';
import { addPoints, scoreNight } from './profile';
import { recordNight } from './stats';
import { pushBoard } from '../net/account';
import { BLEED_OUT, GATE_TIME, HostSim, initialWorld, setDifficulty } from './HostSim';
import { buildInteractables, promptFor, type Interactable } from './interactables';
import { buildItemModel } from '../engine/itemModels';
import { CELL, STAIR_LAND, WALL_H, cellAt, cellCenter, findAll, isSolid, roomAt, stairAt, stairOther, toCell, wp, zoneAt, FIXTURES, ROOMS } from './map';
import { lineOfSight } from './pathfinding';
import { FAKE_OBJECTIVES, FILE_TEXT, NOTES, WALL_WRITINGS, WHISPERS } from './story';
import { PLAYER_COLORS, type ChatMsg, type RoomInfo, type GameEvent, type ItemType, type LobbyPlayer, type MonsterNet, type PlayerNet, type ToClient, type ToHost, type WorldState } from './types';

export interface Settings {
  sens: number; touchSens: number; invertY: boolean; vibration: boolean;
  volume: number; musicVol: number; sfxVol: number;
  mic: boolean; voiceMode?: 'open' | 'ptt'; shadows: boolean; quality: number; brightness: number; fov: number; headBob: boolean;
  name: string; char: number; guide: boolean; tutorial: boolean; intro: boolean;
  /** tuş atamaları (eksikler varsayılan) */
  keys?: Partial<Record<Bind, string>>;
  /** tek kişilik / bot oyunlarında canavar türü (odada oda sahibi seçer) */
  monster?: import('./types').MonsterKind;
}

export const isTouchDevice = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

export interface HudMsg { id: number; text: string; tone: 'info' | 'warn' | 'radio'; until: number }
export interface HudState {
  prompt: string | null;
  progress: number;
  battery: number; stamina: number; hasFl: boolean; flOn: boolean; charging: boolean;
  zone: string;
  journal: boolean;
  objectives: { text: string; done: boolean; tip?: boolean; head?: boolean }[];
  objective: { title: string; hint: string; stage: number; glitch: boolean } | null;
  marker: { x: number; y: number; on: boolean; angle: number; dist: number; label: string } | null;
  tutorial: { text: string; keys: string[]; step: number; total: number } | null;
  cine: { caption: string | null; title: string | null; sub: string | null; skippable: boolean; splat?: number } | null;
  messages: HudMsg[];
  voiceMode: 'open' | 'ptt'; talkers: string[]; micLevel: number;
  chat: (ChatMsg & { at: number })[]; chatOpen: boolean;
  subtitle: string | null;
  downed: { bleed: number; max: number } | null;
  jumpscare: boolean;
  jsBlood: boolean;
  file: string | null;
  note: { title: string; body: string } | null;
  found: { item: ItemType; label: string; id: number } | null;
  ended: null | { route?: string; score: { parts: [string, number][]; mul: number; sum: number } | null; escaped: boolean; reason: 'escape' | 'wipe'; escapedNames: string[]; leftNames: string[]; all: boolean; time: number; notes: number; canRestart: boolean; restarting: boolean; badges: string[]; myId: string };
  dead: boolean;
  escapedWait: boolean;
  gate: number | null;
  spectate: string | null;
  locked: boolean;
  talking: boolean;
  voice: boolean;
  players: { name: string; color: number; char: number; downed: boolean; dead: boolean; escaped: boolean; me: boolean; hidden: boolean }[];
  fear: number;
  sanity: number;
  charName: string;
  inv: { fuses: number; fuel: number; fuelPoured: number; ammo: number; gun: boolean; pills: number; notes: number[]; cutter: number; key: number; crowbar: number };
  room: { name: string; time: number; max: number } | null;
  alarm: boolean;
  hidden: { breath: number; holding: boolean; danger: number } | null;
  touch: boolean;
  stage: number;
  nearby: { x: number; y: number; active: boolean }[];
  action: string | null;
}

type Role = 'host' | 'client' | 'solo';
export type GameMode = 'play' | 'trailer';
export type Action = 'interact' | 'flash' | 'shoot' | 'crouch' | 'charge' | 'journal' | 'breath' | 'pill' | 'talk';

const EYE = 1.62, CROUCH_EYE = 1.0, RADIUS = 0.3;
const ITEM_LABEL: Record<string, string> = {
  flashlight: 'El feneri', crowbar: 'Levye', key: 'Güvenlik anahtarı', cutter: 'Zincir makası', fuse: 'Sigorta', fuel: 'Benzin bidonu', gun: 'Kurusıkı tabanca', ammo: 'Kurusıkı fişeği ×2', battery: 'Pil', pill: 'Sakinleştirici', note: 'Not', '': 'Boş...',
};

interface TutStep { text: string; keys: string[]; done: (g: Game) => boolean; maxTime?: number }
const TUTORIAL: TutStep[] = [
  { text: 'Etrafına bak', keys: ['FARE'], done: (g) => g.tLook > 2.0 },
  { text: 'Yürü', keys: ['W', 'A', 'S', 'D'], done: (g) => g.tMoved > 3 },
  { text: 'Karanlıktasın. Koğuşun ortasındaki masadan el fenerini al', keys: ['E'], done: (g) => !!g.worldRef.flashlights[g.myIdRef] },
  { text: 'Feneri aç / kapa', keys: ['F'], done: (g) => g.flOnRef },
  { text: 'Metal dolaplara saklanabilirsin. O yaklaşınca nefesini tut', keys: ['E', 'BOŞLUK'], done: () => false, maxTime: 8 },
  { text: 'Kapının yanındaki acil şalteri indir', keys: ['E'], done: (g) => g.worldRef.breaker },
  { text: 'Odalarda süre işler. Süre dolarsa O gelir — ara ve çık', keys: ['⏱'], done: () => false, maxTime: 8 },
  { text: 'Koşmak gürültülüdür, çömelmek sessizdir', keys: ['SHIFT', 'C'], done: () => false, maxTime: 7 },
];

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private fx: PostFX;
  private level: Level;
  audio: AudioEngine;
  private clock = new THREE.Clock();
  private raf = 0;
  private disposed = false;
  private ch: CharacterDef;
  readonly touch = isTouchDevice();

  private sim: HostSim | null = null;
  private items: Interactable[] = buildInteractables();
  private world: WorldState;
  private snapPlayers = new Map<string, PlayerNet>();
  private monsterNet: MonsterNet = { x: 66, z: 30, yaw: 0, mode: 'patrol', speed: 0 };

  private pos = new THREE.Vector3();
  private yaw = Math.PI; private pitch = 0;
  private vel = new THREE.Vector2();
  private keys = new Set<string>();
  private held = new Set<Action>();
  private move = { x: 0, y: 0, run: false };
  private stamina = 100; private exhausted = false;
  private battery = 100; private flOn = false; private charging = false;
  private crouch = false; private eye = EYE;
  private stepAcc = 0; private bob = 0;
  private downed = false; private downedAt = 0; private dead = false;
  private vent: { t: number; to: { x: number; z: number; yaw: number }; done: boolean } | null = null;
  keepNet = false; private restartTimer = 0; private specPos = new THREE.Vector3(); private specIdx = 0;
  private escaped = false;
  private progress = 0; private progressTarget = '';
  private journal = false;
  private fileText: string | null = null;
  private noteOpen: { title: string; body: string } | null = null;
  private found: HudState['found'] = null; private foundUntil = 0; private foundId = 0;
  private subtitle: string | null = null; private subtitleUntil = 0;
  private messages: HudMsg[] = []; private msgId = 0;
  private sendTimer = 0; private hudTimer = 0;
  private locked = false;
  private talking = false;
  private hiddenIn: Interactable | null = null;
  private breath = 100; private holding = false; private gaspLock = 0;
  private hideYaw = 0;
  // kamera hissi
  private camYaw = Math.PI; private camPitch = 0; private lean = 0; private stepDip = 0; private swayX = 0; private swayY = 0; private strafeIn = 0;
  private curTargetId = '';
  private gunAnim = 0;
  private sanity = 100;
  private halluTimer = 20;
  private fakeObjUntil = 0; private fakeObj = '';
  private writings: { mesh: THREE.Mesh; until: number }[] = [];
  private phantom: MonsterModel; private phantomUntil = 0;
  private lastTick = 0;

  tLook = 0; tMoved = 0;
  private tutStep = 0; private tutTime = 0;
  get worldRef() { return this.world; }
  get myIdRef() { return this.myId; }
  get flOnRef() { return this.flOn; }

  private flash: THREE.SpotLight;
  private hands: ReturnType<typeof buildViewHands>;
  private gun: THREE.Group;
  private muzzle: THREE.PointLight;
  private remote = new Map<string, { m: PlayerModel; tx: number; tz: number; tyaw: number; stepAcc: number; lx: number; lz: number; animAcc?: number; buf: Snap[]; spd: number; aura?: Aura; auraOf?: PlayerModel }>();
  /** yıldırım parlaklığı (söner) ve gecikmeli gök gürültüsü */
  private lightning = 0; private lightningSeq: number[] = []; private lightningPow = 1;
  /** gece istatistikleri (sıralama tablosu) */
  timesDowned = 0;
  private halo: ReturnType<typeof halos> | null = null; private haloIdx = new Map<number, number>();
  private beam: ReturnType<typeof flashBeam> | null = null;
  private remoteBeams = new Map<string, ReturnType<typeof flashBeam>>(); private stairH = -1; private basementHint = false; private nightBadges: string[] = [];
  private monBuf: Snap[] = []; private monSpd = 0;
  private monster: MonsterModel;
  private jsMonster: MonsterModel;
  private lightPool: THREE.PointLight[] = [];
  /** telefon / düşük ayar: ağır efektler kapalı */
  private lowGfx = false;
  private scoreShown = false; private maxStage = 1; private revivesDone = 0; private nightScore: ReturnType<typeof scoreNight> | null = null;
  private stairFade = 0; private baseK = 0; private hemi: THREE.HemisphereLight | null = null; private amb: THREE.AmbientLight | null = null; private fogBase = 0.05;
  private itemMeshes = new Map<string, THREE.Object3D>();
  /**
   * Telefon: bina yüzeyleri fiziksel (Standard) yerine Lambert malzemeye geçer — piksel başına
   * ışık hesabı birkaç kat ucuz; avlu projektörü kalkar (ay ışığı kalır). Işık sayısı sabit kalır.
   */
  private liteLevel() { liteLevel(this.level); }
  private mAnimAcc = 0;
  private _frus = new THREE.Frustum(); private _pm = new THREE.Matrix4(); private _frusT = -1; private _sph = new THREE.Sphere(new THREE.Vector3(), 1.6);
  /** nokta kameranın görüş alanında mı (karede bir kez hesaplanır) */
  private inView(p: THREE.Vector3) {
    const now = this.clock.elapsedTime;
    if (this._frusT !== now) { this._frusT = now; this._pm.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse); this._frus.setFromProjectionMatrix(this._pm); }
    this._sph.center.set(p.x, 1.1, p.z);
    return this._frus.intersectsSphere(this._sph);
  }
  /** uzaktaki eşyaları gizle (telefonda çizim yükünü büyük ölçüde azaltır) */
  private cullList: { o: THREE.Object3D; x: number; z: number }[] | null = null; private cullT = 0;
  private cullFar(dt: number) {
    this.cullT -= dt; if (this.cullT > 0) return; this.cullT = 0.25;
    if (!this.cullList) {
      this.cullList = [];
      for (const c of this.level.root.children) if (c.type === 'Group' && (!c.name || /^vent/.test(c.name))) this.cullList.push({ o: c, x: c.position.x, z: c.position.z });
    }
    const R = this.lowGfx ? 17 : 32, cp = this.camera.position;
    for (const e of this.cullList) e.o.visible = Math.hypot(e.x - cp.x, e.z - cp.z) < R;
  }
  /** telefonda canavarın saç telleri gizlenir (~50 bin üçgen) */
  private liteMonster(m: MonsterModel) {
    if (!this.lowGfx) return;
    m.group.traverse((o) => { if (/^sac\d/.test(o.name)) o.visible = false; });
  }
  private poolTimer = 0;
  private fear = 0;
  private hbTimer = 0; private crackTimer = 3; private mStepAcc = 0;
  private js: { t: number; fake?: boolean } | null = null;
  private shake = 0;
  private doorOpen: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  private beacon: THREE.Group;
  private beaconMat: THREE.MeshBasicMaterial;
  private dust: THREE.Points;
  private lastMode = 'patrol'; private stingerCd = 0;
  private lastObjective = '';
  private lockerAnim = new Map<string, number>();
  private alarmRoomLocal = ''; private alarmUntilLocal = 0;

  private cine: CinematicPlayer | null = null;
  private pr = 1; private maxPr = 1; private fpsFrames = 0; private fpsTime = 0; private lowFps = 0; private highFps = 0; private prChanged = 0; private prDowns = 0;
  private endingStarted = false; private endingCine = false; private endingDone = false;
  private spawnPos = { x: 0, z: 0 };
  private cineHud: HudState['cine'] = null;

  constructor(
    private container: HTMLElement,
    private role: Role,
    private myId: string,
    private lobby: LobbyPlayer[],
    private settings: Settings,
    private net: HostNet | ClientNet | null,
    private voice: Voice | null,
    private onHud: (s: HudState) => void,
    private mode: GameMode = 'play',
    private onCineEnd: (reason?: string) => void = () => {},
    private onRestart: () => void = () => {},
    private room: RoomInfo = { name: '', diff: 'normal' },
    initialChat: ChatMsg[] = [],
  ) {
    setDifficulty(room.diff);
    this.chat = initialChat.slice(-20).map((m) => ({ ...m, at: performance.now() - 30000 }));
    this.world = initialWorld(lobby.length);
    const me = lobby.find((p) => p.id === myId);
    this.ch = charOf(me?.char ?? settings.char);
    this.buildKeymap();
    this.lowGfx = this.touch || settings.quality < 1;
    if (this.touch) this.locked = true;

    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.maxPr = Math.min(window.devicePixelRatio || 1, this.touch ? Math.min(1.35, Math.max(0.75, settings.quality)) : Math.max(1, settings.quality));
    this.pr = Math.min(this.maxPr, this.touch ? 0.9 : this.maxPr);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2 * settings.brightness;
    const shadows = settings.shadows && !this.touch;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#080a0b');
    this.scene.fog = new THREE.FogExp2('#090b0c', 0.05 / Math.max(0.6, settings.brightness));
    this.camera = new THREE.PerspectiveCamera(72, container.clientWidth / container.clientHeight, 0.02, 120);
    this.scene.add(this.camera);
    this.hemi = new THREE.HemisphereLight('#7d8f96', '#2a2420', 0.3 * settings.brightness); this.scene.add(this.hemi);
    this.amb = new THREE.AmbientLight('#a0b0b0', 0.07 * settings.brightness); this.scene.add(this.amb);
    this.fogBase = (this.scene.fog as THREE.FogExp2).density;
    // hafif ortam yansıması: ıslak zemin, ten ve metal daha gerçekçi parlar
    if (!this.lowGfx) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
      this.scene.environmentIntensity = 0.022 * settings.brightness;
    }

    this.level = buildLevel(this.items);
    if (shadows) this.level.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mat = m.material as THREE.Material; m.castShadow = !mat.transparent; m.receiveShadow = true; } });
    this.scene.add(this.level.root);
    if (this.lowGfx) this.liteLevel();

    for (let i = 0; i < (this.lowGfx ? 4 : 8); i++) { const l = new THREE.PointLight('#d8efe2', 0, 14, 1.5); l.position.set(0, -10, 0); this.scene.add(l); this.lightPool.push(l); }

    this.flash = new THREE.SpotLight('#ffecc8', 0, 30, 0.48, 0.5, 1.4);
    this.flash.position.set(0.2, -0.2, -0.6);
    this.flash.castShadow = shadows;
    this.flash.shadow.mapSize.set(2048, 2048); this.flash.shadow.camera.near = 0.2; this.flash.shadow.bias = -0.0008;
    this.camera.add(this.flash);
    const ft = new THREE.Object3D(); ft.position.set(0.1, -0.1, -6); this.camera.add(ft); this.flash.target = ft;
    this.hands = buildViewHands(this.ch.skin, this.ch.outfit === 'patient' || this.ch.outfit === 'nurse' ? this.ch.skin : this.ch.cloth);
    this.hands.group.position.set(0.2, -0.2, -0.38); this.hands.group.visible = false;
    this.camera.add(this.hands.group);
    this.gun = buildViewGun(this.ch.skin); this.gun.position.set(-0.2, -0.22, -0.4); this.gun.visible = false;
    this.camera.add(this.gun);
    this.muzzle = new THREE.PointLight('#ffb060', 0, 8, 2); this.muzzle.position.set(-0.2, -0.18, -0.6); this.camera.add(this.muzzle);

    this.monster = buildMonster(); this.liteMonster(this.monster);
    if (shadows) this.monster.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    this.scene.add(this.monster.group);
    this.jsMonster = buildMonster(); this.jsMonster.group.visible = false; this.jsMonster.eyeLight.distance = 2.5;
    this.scene.add(this.jsMonster.group);   // dünyada, ayakları yerde
    this.phantom = buildMonster(); this.phantom.group.visible = false; this.scene.add(this.phantom.group);
    // gerçekçi canavar modeli henüz yüklenmediyse yüklenince değiştir
    if (this.monster.faceY === undefined) preloadMonster().then(() => {
      if (this.disposed) return;
      const m = buildMonster(); if (m.faceY === undefined) return;
      const swap = (old: MonsterModel, parent: THREE.Object3D) => { old.group.removeFromParent(); m.group.visible = old.group.visible; parent.add(m.group); };
      swap(this.monster, this.scene); m.group.position.copy(this.monster.group.position); this.monster = m; this.liteMonster(m);
      const ph0 = this.phantom; void ph0;
      const j = buildMonster(); this.jsMonster.group.removeFromParent(); j.group.visible = false; this.scene.add(j.group); this.jsMonster = j;
      const ph = buildMonster(); this.liteMonster(ph); this.phantom.group.removeFromParent(); ph.group.visible = false; this.scene.add(ph.group); this.phantom = ph;
    });
    const jsLight = new THREE.PointLight('#ff4a30', 0, 4, 1.6); jsLight.position.set(0, 0.3, -0.3); this.camera.add(jsLight); jsLight.name = 'jsLight';

    this.beaconMat = new THREE.MeshBasicMaterial({ map: beamTexture(), color: '#ffd36a', transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.beacon = new THREE.Group();
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.5, 16, 1, true), this.beaconMat); bm.position.y = 1.75; bm.rotation.x = Math.PI; this.beacon.add(bm);
    this.beacon.visible = false; this.scene.add(this.beacon);

    // ---- parçacıklar ve hacim ışıkları (GPU'da hareket eder) ----
    {
      const R = Math.random;
      const cellsWhere = (f: (cx: number, cz: number) => boolean) => { const o: { cx: number; cz: number }[] = []; for (let z = 0; z < 40; z++) for (let x = 0; x < 49; x++) if (cellAt(x, z) === '.' && f(x, z)) o.push({ cx: x, cz: z }); return o; };
      const pick = <T,>(a: T[], n: number) => { const c = [...a]; const o: T[] = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(R() * c.length), 1)[0]); return o; };
      const base = cellsWhere((_x, z) => z >= 25), upper = cellsWhere((_x, z) => z < 24);
      const dspots = [...pick(base, this.lowGfx ? 12 : 30), ...pick(upper, this.lowGfx ? 4 : 12)].map((c) => { const p = cellCenter(c.cx, c.cz); return { x: p.x + (R() - 0.5) * 1.5, z: p.z + (R() - 0.5) * 1.5, top: WALL_H - 0.02, floor: 0.01 }; });
      this.scene.add(drips(dspots, this.lowGfx ? 2 : 3));
      const broken = FIXTURES.filter((f) => f.kind === 1).slice(0, this.lowGfx ? 2 : 7).map((f) => { const p = cellCenter(f.cx, f.cz); return { x: p.x + (R() - 0.5) * 0.6, y: WALL_H - 0.1, z: p.z }; });
      if (broken.length) this.scene.add(sparks(broken, this.lowGfx ? 10 : 22));
      if (!this.lowGfx) {
        const rooms = ROOMS.filter((r) => r.id.startsWith('b_')).map((r) => ({ x0: r.x0 * CELL, z0: r.z0 * CELL, x1: (r.x1 + 1) * CELL, z1: (r.z1 + 1) * CELL }));
        this.scene.add(groundMist([...rooms, { x0: CELL, z0: 29 * CELL, x1: 41 * CELL, z1: 32 * CELL }], 110, '#7d8c8a'));
        this.scene.add(groundMist([{ x0: CELL, z0: 8 * CELL, x1: 41 * CELL, z1: 9 * CELL }, { x0: CELL, z0: 15 * CELL, x1: 41 * CELL, z1: 16 * CELL }], 50, '#8d9c98'));
      }
      const lit = this.level.fixtures.map((f, i) => ({ f, i })).filter((o) => o.f.kind !== 2);
      this.halo = halos(lit.map((o) => ({ x: o.f.x, y: WALL_H - 0.12, z: o.f.z })));
      this.haloIdx = new Map(lit.map((o, k) => [o.i, k]));
      this.scene.add(this.halo.points);
      // el feneri ışını (kendi fenerin + arkadaşlarınki)
      this.beam = flashBeam(); this.beam.mesh.position.set(0.2, -0.2, -0.45); this.camera.add(this.beam.mesh);
    }

    const N = this.touch ? 120 : 450; const dp = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) dp[i] = (Math.random() - 0.5) * 12;
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dotTexture(), size: 0.014, color: '#d8d0c0', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);

    this.fx = new PostFX(this.renderer, this.scene, this.camera, this.lowGfx ? 0 : 4, !this.lowGfx, !this.lowGfx, !this.lowGfx && settings.quality >= 1.5);
    this.fx.setSize(container.clientWidth, container.clientHeight);
    if (this.touch) this.fx.bloom.enabled = false;

    this.audio = new AudioEngine();
    this.audio.setVolume(settings.volume);
    this.audio.setMix(settings.musicVol ?? 0.8, settings.sfxVol ?? 1);
    this.audio.startAmbience(); this.audio.startRain();
    this.audio.startTension();

    const idx = Math.max(0, lobby.findIndex((p) => p.id === myId));
    const spawns = findAll('S');
    const sc = cellCenter(spawns[idx % spawns.length].cx, spawns[idx % spawns.length].cz);
    this.pos.set(sc.x, 0, sc.z);
    this.spawnPos = { x: sc.x, z: sc.z };

    if (role === 'host' || role === 'solo') {
      const hostNet = net as HostNet | null;
      this.sim = new HostSim(lobby, (m) => { this.onServer(m); hostNet?.broadcast(m); }, room.diff, room.monster ?? 'normal');
      if (hostNet) {
        hostNet.onMessage = (from, m) => { if (m.t === 'chat') this.relayChat(from, m.text); else this.sim?.handle(from, m); };
        hostNet.onLeave = (id) => this.sim?.removePlayer(id);
        hostNet.onJoin = (id) => hostNet.send(id, { t: 'full' });
      }
    } else {
      const c = net as ClientNet;
      c.onMessage = (m) => this.onServer(m);
      c.onClose = () => this.onCineEnd('Oda sahibi oyundan çıktı. Oda kapandı.');
    }
    if (voice) { voice.setMode(settings.voiceMode ?? 'open'); voice.ensure(myId, lobby.filter((p) => !p.bot).map((p) => p.id)); }

    this.bindInput();
    if (mode === 'trailer') this.cine = new CinematicPlayer(TRAILER);
    else if (settings.intro) {
      const shots: Shot[] = INTRO.map((s) => ({ ...s }));
      const last = shots[shots.length - 1];
      last.cam = { from: [sc.x, 0.45, sc.z - 0.3], to: [sc.x, EYE, sc.z], lookFrom: [sc.x, 3.0, sc.z - 0.9], lookTo: [sc.x, 1.55, sc.z + 2], fov: 72, roll: 0.25 };
      this.cine = new CinematicPlayer(shots);
    } else this.startPlayMessages();
    this.renderer.compileAsync(this.scene, this.camera).catch(() => {});   // ilk karelerde takılma olmasın
    this.loop();
  }

  private startPlayMessages() {
    this.pushMsg(`${this.ch.name} — ${this.ch.perk}`, 'info', 7);
    { const mk = MONSTER_KINDS.find((k) => k[0] === (this.room.monster ?? 'normal')); if (mk && mk[0] !== 'normal') this.pushMsg(`Bu gece: ${mk[1]} ${mk[2]} — ${mk[3]}`, 'warn', 10); }
    this.pushMsg('...yine bu yatak. Karanlık. Ortadaki masada fenerler olmalı.', 'radio', 6);
  }
  skipCinematic() { this.cine?.skip(); }

  private sendHost(m: ToHost) {
    if (this.sim) this.sim.handle(this.myId, m);
    else (this.net as ClientNet | null)?.send(m);
  }

  private onServer(m: ToClient) {
    if (m.t === 'restart') { this.keepNet = true; this.onRestart(); return; }
    if (m.t === 'chat') { if (m.msg.id !== this.myId || this.role !== 'client') this.addChat(m.msg); return; }
    if (m.t === 'snap') {
      this.world = m.world;
      this.monsterNet = m.monster;
      const seen = new Set<string>();
      for (const p of m.players) {
        seen.add(p.id);
        this.snapPlayers.set(p.id, p);
        if (p.id === this.myId) {
          if (p.downed && !this.downed) { this.downed = true; this.downedAt = performance.now() - Math.max(0, (m.world.time - p.downedAt) * 1000); }
          if (!p.downed && this.downed && !this.js) this.downed = false;
          if (p.dead && !this.dead) { this.dead = true; this.leaveHide(); }
          this.escaped = p.escaped;
          continue;
        }
        let r = this.remote.get(p.id);
        if (!r) {
          const enc = this.lobby.find((l) => l.id === p.id)?.outfit;
          const m2 = buildPlayer(p.char ?? 0, p.name, PLAYER_COLORS[p.color % 4], enc);
          if (m2.cosReady === false) preloadLoadout(p.char ?? 0, enc).then(() => {
            const rr = this.remote.get(p.id); if (!rr || this.disposed) return;
            const nm = buildPlayer(p.char ?? 0, p.name, PLAYER_COLORS[p.color % 4], enc);
            nm.group.position.copy(rr.m.group.position); nm.group.rotation.copy(rr.m.group.rotation);
            this.scene.remove(rr.m.group); this.scene.add(nm.group); rr.m = nm;
          });
          this.scene.add(m2.group);
          r = { m: m2, tx: p.x, tz: p.z, tyaw: p.yaw, stepAcc: 0, lx: p.x, lz: p.z, buf: [], spd: 0 };
          m2.group.position.set(p.x, 0, p.z);
          this.remote.set(p.id, r);
        }
        r.tx = p.x; r.tz = p.z; r.tyaw = p.yaw;
        if (Math.hypot(p.x - (r.buf[r.buf.length - 1]?.x ?? p.x), p.z - (r.buf[r.buf.length - 1]?.z ?? p.z)) > 6) { r.buf.length = 0; r.m.group.position.set(p.x, r.m.group.position.y, p.z); }   // merdiven sahanlığında öbür uca geçti
        pushSnap(r.buf, p.x, p.z, p.yaw);
      }
      pushSnap(this.monBuf, m.monster.x, m.monster.z, m.monster.yaw);
      for (const [id, r] of this.remote) if (!seen.has(id)) { this.scene.remove(r.m.group); this.remote.delete(id); this.snapPlayers.delete(id); }
    } else if (m.t === 'ev') this.onEvent(m.ev);
  }

  private nameStr(s: string) {
    const n = this.lobby.find((p) => p.id === this.myId)?.name ?? 'sen';
    return s.replace(/\{NAME\}/g, n.toLocaleUpperCase('tr-TR')).replace(/\{name\}/g, n);
  }

  private onEvent(ev: GameEvent) {
    const a = this.audio;
    if (this.mode === 'trailer') return;
    switch (ev.e) {
      case 'msg': if (ev.text) { this.pushMsg(ev.text, ev.tone ?? 'info', ev.tone === 'warn' ? 7 : 6); if (ev.tone === 'radio') a.static(0.3); } break;
      case 'jumpscare':
        if (ev.pid === this.myId) this.startJumpscare();
        else { const p = this.snapPlayers.get(ev.pid); if (p) a.distantScream(p.x, p.z); this.pushMsg(`${p?.name ?? 'Biri'} yakalandı! Yanına gidip E'ye basılı tut.`, 'warn', 6); }
        break;
      case 'revived':
        if (ev.by === this.myId && ev.pid !== this.myId) { this.revivesDone++; this.pushMsg('+15 Mimic puanı — arkadaşını kurtardın', 'info', 3); }
        if (ev.pid === this.myId) { this.downed = false; this.pushMsg('Biri seni sarstı. Ayağa kalktın.', 'info', 4); }
        break;
      case 'died':
        if (ev.pid === this.myId) { this.dead = true; a.death(); this.vib([200, 100, 400]); this.pushMsg('Öldün. Arkadaşlarını izliyorsun — onlar kaçarsa gece biter.', 'warn', 8); }
        else { const p = this.snapPlayers.get(ev.pid); if (p) a.distantScream(p.x, p.z); }
        break;
      case 'escaped':
        if (ev.pid === this.myId) { this.escaped = true; a.outdoor(); this.pushMsg('Dışarıdasın! Soğuk hava... Diğerlerini bekle.', 'info', 7); }
        break;
      case 'stairs':
        if (ev.pid === this.myId) {
          this.leaveHide();
          this.stairFade = 1; this.pos.set(ev.x, 0, ev.z); this.yaw = ev.yaw; this.pitch = 0;
          for (let i = 0; i < 6; i++) setTimeout(() => a.footstep(false, false), 90 + i * 140);
          if (ev.down) this.pushMsg('Bodrum. Rutubet ve çürük et kokusu. Fenerin olmadan hiçbir şey göremezsin.', 'warn', 6);
        }
        break;
      case 'vent':
        if (ev.pid === this.myId && !this.vent) { this.vent = { t: 0, to: { x: ev.x, z: ev.z, yaw: ev.yaw }, done: false }; this.flOn = false; a.ventCrawl(); }
        break;
      case 'power':
        a.power(ev.on); if (!ev.on) { this.shake = 0.25; this.vib(80); }
        break;
      case 'thunder': {
        // şimşek: 2-4 hızlı çakma; ses ışıktan sonra (uzaklık hissi)
        const now = performance.now(); this.lightningSeq = [];
        const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) this.lightningSeq.push(now + i * (60 + Math.random() * 110));
        this.lightningPow = ev.power;
        setTimeout(() => { if (!this.disposed) { a.thunder(ev.power); if (ev.power > 0.85) this.shake = Math.max(this.shake, 0.12); } }, ev.delay * 1000);
        break;
      }
      case 'gate':
        a.chainCut(ev.x, ev.z); a.gateMotor(ev.x, ev.z, GATE_TIME); this.shake = 0.5; a.stinger(0.6);
        break;
      case 'sound':
        if (ev.s === 'door') a.creak(ev.x, ev.z);
        else if (ev.s === 'pickup') a.pickup();
        else if (ev.s === 'breaker' || ev.s === 'fusebox') a.clunk(ev.x, ev.z, true);
        else if (ev.s === 'generator') a.generator(ev.x, ev.z);
        else if (ev.s === 'elevator') a.elevator(ev.x, ev.z);
        else if (ev.s === 'locked') a.locked(ev.x, ev.z);
        else if (ev.s === 'pour') a.pour(ev.x, ev.z);
        else if (ev.s === 'locker') {
          a.lockerDoor(ev.x, ev.z);
          const l = this.items.find((i) => i.kind === 'locker' && Math.hypot(i.x - ev.x, i.z - ev.z) < 0.2);
          if (l) this.lockerAnim.set(l.id, performance.now() + 700);
        } else if (ev.s === 'open') a.drawer(ev.x, ev.z, false);
        else if (ev.s === 'vent') a.vent(ev.x, ev.z);
        else if (ev.s === 'stairs') { a.creak(ev.x, ev.z); a.monsterStep(ev.x, ev.z, 0.6); }
        else if (ev.s === 'grate') { a.metalBang(ev.x, ev.z); a.chainCut(ev.x, ev.z); this.shake = 0.3; }
        else if (ev.s === 'chain') a.chains(ev.x, ev.z);
        break;
      case 'mimic': {
        const d = Math.hypot(ev.x - this.pos.x, ev.z - this.pos.z);
        if (ev.target !== this.myId && d > 28) break;
        const tag = this.ch.sensesMimic ? '[TAKLİT] ' : '';
        if (ev.pa) { a.static(0.5, 0.15); a.speak(ev.text, 0.1, 0.7); this.showSubtitle(`${tag}[ANONS] ${ev.text}`, 6); }
        else {
          // gerçek taklit: o oyuncunun kayıtlı sesi, sesin geldiği yönden
          const dx = ev.x - this.pos.x, dz = ev.z - this.pos.z;
          const right = dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw);
          const pan = Math.max(-1, Math.min(1, right / Math.max(1, Math.hypot(dx, dz)))) * 0.85;
          const vol = Math.max(0.25, Math.min(1, 1.2 - d / 22));
          const real = !!ev.who && !!this.voice && this.voice.playMimic(ev.who, pan, vol);
          if (real) { a.whisper(ev.x, ev.z, 1.2); if (this.ch.sensesMimic) this.pushMsg(`${tag}Bir ses... ${ev.name}?`, 'radio', 5); }
          else { a.static(0.4, 0.1); a.whisper(ev.x, ev.z, 2.4); a.speak(ev.text, 0.6, 0.8, 0.5); this.pushMsg(`${tag}📻 ${ev.name}: ...${ev.text}`, 'radio', 7); }
        }
        this.sanity -= 4 * this.ch.sanityMul;
        break;
      }
      case 'file':
        if (ev.pid === this.myId) {
          const me = this.lobby.find((p) => p.id === this.myId);
          this.fileText = FILE_TEXT((me?.name ?? '?').toLocaleUpperCase('tr-TR'), this.ch.role, 9800 + Math.floor(Math.random() * 199)); a.pickup();
        }
        break;
      case 'opened': {
        const it = this.items.find((i) => i.id === ev.id);
        if (it) a.drawer(it.x, it.z, it.sub === 'chest' || it.sub === 'cabinet');
        if (ev.pid === this.myId && !ev.item) { this.found = { item: '', label: ITEM_LABEL[''] ?? '', id: this.foundId++ }; this.foundUntil = performance.now() + 1400; }
        break;
      }
      case 'found': {
        if (ev.pid !== this.myId) break;
        this.found = { item: ev.item, label: ITEM_LABEL[ev.item] ?? '', id: this.foundId++ }; this.foundUntil = performance.now() + 2600;
        if (ev.item) { a.pickup(); this.vib(25); }
        if (ev.item === 'battery') this.battery = Math.min(100, this.battery + 60);
        if (ev.item === 'flashlight') this.pushMsg('El fenerini buldun. [F] ile aç.', 'info', 5);
        if (ev.item === 'note' && ev.note !== undefined) { const n = NOTES[ev.note]; this.noteOpen = { title: this.nameStr(n.title), body: this.nameStr(n.body) }; this.sanity -= 3; }
        if (ev.item === 'pill') this.pushMsg('Sakinleştirici aldın. [H] ile kullan — aklını toparlar.', 'info', 5);
        if (ev.item === 'crowbar') this.pushMsg('Levye! Jeneratör çalışınca bodrumdaki kanalizasyon ızgarasını sökebilirsin — ikinci kaçış yolu.', 'warn', 8);
        if (ev.item === 'key') this.pushMsg('Güvenlik odasının anahtarı. Güvenlik odası ana koridorda — kurusıkı orada.', 'warn', 7);
        if (ev.item === 'gun') this.pushMsg('Kurusıkı! [G] / sağ tık ile ateş et — Nöbetçi\'yi 18 sn bayıltır. Iskalarsan O gelir.', 'warn', 8);
        break;
      }
      case 'hide':
        if (ev.pid === this.myId) {
          this.hiddenIn = this.items.find((i) => i.id === ev.locker) ?? null;
          this.hideYaw = ev.yaw + Math.PI; this.yaw = this.hideYaw; this.pitch = 0; this.flOn = false; this.breath = 100;
          a.muffle(true);
        }
        break;
      case 'unhide':
        if (ev.pid === this.myId) { this.leaveHide(); this.pos.set(ev.x, 0, ev.z); this.yaw = ev.yaw; }
        break;
      case 'shot':
        if (ev.pid !== this.myId) a.remoteShot(ev.x, ev.z);
        if (ev.hit) setTimeout(() => a.monsterShriek(this.monsterNet.x, this.monsterNet.z), 120);
        break;
      case 'alarm':
        this.alarmRoomLocal = ev.room; this.alarmUntilLocal = performance.now() + 12000;
        a.alarm(ev.x, ev.z);
        if (roomAt(this.pos.x, this.pos.z)?.id === ev.room) { this.sanity -= 12; this.shake = 0.4; a.stinger(0.4); }
        break;
      case 'pill':
        if (ev.pid === this.myId) { this.sanity = Math.min(100, this.sanity + 45); this.pushMsg('Hapı yuttun. Sesler biraz uzaklaştı.', 'info', 4); }
        break;
    }
  }

  private leaveHide() { if (this.hiddenIn) { this.hiddenIn = null; this.audio.muffle(false); this.holding = false; } }

  private showSubtitle(t: string, sec: number) { this.subtitle = t; this.subtitleUntil = performance.now() + sec * 1000; }
  private pushMsg(text: string, tone: HudMsg['tone'], sec: number) {
    this.messages.push({ id: this.msgId++, text, tone, until: performance.now() + sec * 1000 });
    if (this.messages.length > 5) this.messages.shift();
  }

  // ---------------------------------------------------------------- girdi (klavye + dokunmatik)
  press(a: Action) {
    this.audio.resume();
    if (this.cine) { this.skipCinematic(); return; }
    if (this.noteOpen || this.fileText) { if (a === 'interact' || a === 'journal') { this.noteOpen = null; this.fileText = null; } return; }
    this.held.add(a);
    if (a === 'journal') { this.journal = !this.journal; return; }
    if (this.downed || this.dead || this.js || this.vent) return;
    if (this.escaped && a !== 'flash' && a !== 'crouch') return;
    switch (a) {
      case 'flash':
        if (this.hiddenIn) return;
        if (!this.world.flashlights[this.myId]) { this.pushMsg('Fenerin yok — koğuştaki masadan al.', 'info', 3); break; }
        if (this.battery <= 0) { this.audio.click(); break; }
        this.flOn = !this.flOn; this.audio.click(); break;
      case 'interact': this.tryInteract(); break;
      case 'crouch': this.crouch = !this.crouch; break;
      case 'shoot': this.shoot(); break;
      case 'pill': if (this.world.pills > 0) this.sendHost({ t: 'pill' }); else this.pushMsg('Sakinleştiricin yok.', 'info', 2); break;
      case 'talk': if (this.voice?.stream && this.voice.mode === 'ptt') { this.talking = true; this.voice.setTalking(true); this.audio.static(0.1, 0.06); } break;
    }
  }
  release(a: Action) {
    this.held.delete(a);
    if (a === 'talk' && this.talking) { this.talking = false; this.voice?.setTalking(false); this.audio.static(0.08, 0.05); }
  }
  setMove(x: number, y: number, run: boolean) { this.move.x = x; this.move.y = y; this.move.run = run; }
  look(dx: number, dy: number) {
    if (this.js || this.cine) return;
    const s = 0.0022 * (this.touch ? this.settings.touchSens ?? 1 : this.settings.sens);
    if (this.settings.invertY) dy = -dy;
    this.yaw -= dx * s;
    this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch - dy * s));
    if (this.hiddenIn) { let d = this.yaw - this.hideYaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw = this.hideYaw + Math.max(-0.5, Math.min(0.5, d)); this.pitch = Math.max(-0.4, Math.min(0.3, this.pitch)); }
    this.tLook += (Math.abs(dx) + Math.abs(dy)) * s;
  }

  /** kod → eylem (ayarlardan kurulur) */
  private keymap: Record<string, Action> = {};
  private kb = keysOf();
  private buildKeymap() {
    this.kb = keysOf(this.settings.keys);
    const acts: Action[] = ['interact', 'flash', 'shoot', 'crouch', 'charge', 'journal', 'breath', 'pill', 'talk'];
    this.keymap = {};
    for (const a of acts) this.keymap[this.kb[a as Bind]] = a;
  }
  /** sohbet kutusu açılsın diye dışarıya bildirilen geri çağrı */
  onChatKey: () => void = () => {};
  private bound(b: Bind) { const c = this.kb[b]; return this.keys.has(c) || (b === 'run' && c === 'ShiftLeft' && this.keys.has('ShiftRight')); }
  private onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;   // sohbet yazarken oyun tuşları çalışmaz
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (e.code === this.kb.chat && !this.cine) { e.preventDefault(); this.onChatKey(); return; }
    this.keys.add(e.code);
    if (e.code === 'Escape' && (this.noteOpen || this.fileText)) { this.noteOpen = null; this.fileText = null; return; }
    if (this.cine && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) { this.skipCinematic(); return; }
    const act = this.keymap[e.code]; if (act) this.press(act);
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); const act = this.keymap[e.code]; if (act) this.release(act); };
  private onMouseMove = (e: MouseEvent) => { if (!this.locked || this.touch) return; this.look(e.movementX, e.movementY); };
  private onMouseDown = (e: MouseEvent) => {
    if (this.touch || !this.locked) return;
    const code = 'Mouse' + e.button;
    if (e.button === 2 && this.kb.shoot === 'KeyG') { this.press('shoot'); return; }
    this.keys.add(code); const act = this.keymap[code]; if (act) this.press(act);
  };
  private onMouseUp = (e: MouseEvent) => { const code = 'Mouse' + e.button; this.keys.delete(code); const act = this.keymap[code]; if (act) this.release(act); };
  private onLockChange = () => { if (this.touch) return; this.locked = document.pointerLockElement === this.renderer.domElement; if (!this.locked) { this.keys.clear(); this.held.clear(); } };
  private onResize = () => {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h); this.fx.setSize(w, h);
  };
  requestLock = () => { this.audio.resume(); if (this.mode === 'play' && !this.touch) this.renderer.domElement.requestPointerLock?.(); };
  private preventCtx = (e: Event) => e.preventDefault();

  private bindInput() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown); window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('contextmenu', this.preventCtx);
    document.addEventListener('pointerlockchange', this.onLockChange);
    this.renderer.domElement.addEventListener('click', this.requestLock);
  }

  // ---------------------------------------------------------------- etkileşim
  private lookDir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }

  private findTarget(): { kind: 'item' | 'revive'; id: string; text: string; it?: Interactable } | null {
    if (this.hiddenIn) return { kind: 'item', id: this.hiddenIn.id, text: '[E] Dolaptan çık', it: this.hiddenIn };
    const ld = this.lookDir();
    let best: { kind: 'item' | 'revive'; id: string; text: string; it?: Interactable } | null = null, bestS = -1;
    for (const it of this.items) {
      const p = promptFor(it, this.world, this.myId);
      if (!p) continue;
      const dx = it.x - this.pos.x, dy = it.y - (this.pos.y + this.eye), dz = it.z - this.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 2.3) continue;
      const dot = (dx * ld.x + dy * ld.y + dz * ld.z) / d;
      if (dot < 0.5 && d > 1.1) continue;
      const s = dot - d * 0.25;
      if (s > bestS) { bestS = s; best = { kind: 'item', id: it.id, text: p, it }; }
    }
    for (const p of this.snapPlayers.values()) {
      if (p.id === this.myId || !p.downed) continue;
      if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 2.3) return { kind: 'revive', id: p.id, text: `[E basılı] ${p.name} adlı kişiyi kaldır` };
    }
    return best;
  }

  private holdTime(t: ReturnType<Game['findTarget']>): number {
    if (!t) return 0;
    if (t.kind === 'revive') return 3 * this.ch.revive;
    const it = t.it!;
    if (it.kind === 'generator' && this.world.fuelPoured >= 2) return 2.2;
    if (it.kind === 'grate' && !this.world.sewerOpen && this.world.crowbar > 0 && this.world.stage >= 4) return 3.5;
    return 0;
  }

  private tryInteract() {
    const t = this.findTarget();
    if (!t || t.kind !== 'item') return;
    if (this.holdTime(t) > 0) return;
    this.sendHost({ t: 'interact', id: t.id });
  }

  private shoot() {
    const w = this.world;
    if (w.gunOwner !== this.myId) { if (w.gunOwner) this.pushMsg('Tabanca başkasında.', 'info', 2); return; }
    if (this.hiddenIn) return;
    if (w.ammo <= 0) { this.audio.click(); this.pushMsg('Fişek kalmadı.', 'info', 2); return; }
    this.gunAnim = 1; this.audio.gunshot(); this.shake = 0.35; this.vib(70);
    this.muzzle.intensity = 30;
    this.sendHost({ t: 'shoot', yaw: this.yaw, pitch: this.pitch });
  }

  /** merdiven boşluğu kapıları: bu uçtaki kapı, yakınında biri varsa kendiliğinden açılır */
  private updateStairDoors(dt: number) {
    const who: { x: number; z: number }[] = [{ x: this.pos.x, z: this.pos.z }];
    for (const r of this.remote.values()) who.push({ x: r.m.group.position.x, z: r.m.group.position.z });
    who.push({ x: this.monster.group.position.x, z: this.monster.group.position.z });
    for (const s of this.level.stairwells) {
      const d = s.top ? s.model.doorA : s.model.doorB;
      const dx = s.cx * CELL + CELL, dz = s.cz * CELL + (s.top ? 0.63 : 1.87);
      const near = who.some((p) => Math.hypot(p.x - dx, p.z - dz) < 1.8);
      const tgt = near ? 1.5 : 0, prev = d.rotation.y;
      d.rotation.y += (tgt - d.rotation.y) * Math.min(1, dt * (near ? 5 : 2.5));
      if (prev < 0.05 && d.rotation.y >= 0.05) this.audio.creak(dx, dz);
      if (prev > 0.12 && d.rotation.y <= 0.12 && !near) this.audio.clunk(dx, dz, false);
    }
  }

  /** ızgara üzerinde ışın: ilk duvara kadar mesafe (ucuz) */
  private rayLen(x: number, z: number, dx: number, dz: number, max: number) {
    const doors = this.world.doors;
    for (let d = 0.3; d < max; d += 0.25) { const c = toCell(x + dx * d, z + dz * d); if (isSolid(c.cx, c.cz, doors)) return Math.max(0.4, d); }
    return max;
  }

  private startJumpscare(fake = false) {
    this.js = { t: 0, fake };
    if (!fake) this.timesDowned++;
    if (!fake) { this.downed = true; this.downedAt = performance.now(); this.flOn = false; this.crouch = false; this.leaveHide(); this.audio.scream(); this.sanity -= 15; this.vib([90, 40, 220, 60, 400]); }
    else this.audio.stinger(0.5);
    this.jsMonster.group.visible = true;
    this.fileText = null; this.noteOpen = null; this.journal = false;
  }

  private collide() {
    const doors = this.world.doors;
    for (let iter = 0; iter < 2; iter++) {
      const { cx, cz } = toCell(this.pos.x, this.pos.z);
      for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
        if (!isSolid(x, z, doors) && !(this.escaped && cellAt(x, z) !== 'X')) continue;
        this.pushOut(x * CELL, x * CELL + CELL, z * CELL, z * CELL + CELL);
      }
      for (const b of this.level.colliders) {
        if (Math.abs(b.minX - this.pos.x) > 3.5 || Math.abs(b.minZ - this.pos.z) > 3.5) continue;
        this.pushOut(b.minX, b.maxX, b.minZ, b.maxZ);
      }
    }
  }
  private pushOut(minX: number, maxX: number, minZ: number, maxZ: number) {
    const px = this.pos.x, pz = this.pos.z;
    const qx = Math.max(minX, Math.min(px, maxX)), qz = Math.max(minZ, Math.min(pz, maxZ));
    const dx = px - qx, dz = pz - qz, d2 = dx * dx + dz * dz;
    if (d2 > RADIUS * RADIUS) return;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; this.pos.x += dx * k; this.pos.z += dz * k; }
    else {
      const l = px - minX, r = maxX - px, t = pz - minZ, b = maxZ - pz, m = Math.min(l, r, t, b);
      if (m === l) this.pos.x = minX - RADIUS; else if (m === r) this.pos.x = maxX + RADIUS;
      else if (m === t) this.pos.z = minZ - RADIUS; else this.pos.z = maxZ + RADIUS;
    }
  }

  private objectiveInfo(): { title: string; hint: string; target: { x: number; y: number; z: number; label: string } | null } {
    const w = this.world;
    const it = (k: string) => this.items.find((i) => i.kind === k)!;
    const T = (i: Interactable, label: string) => ({ x: i.x, y: i.y + 0.4, z: i.z, label });
    if (w.ended) return { title: '', hint: '', target: null };
    if (this.dead) return { title: 'Öldün', hint: 'Arkadaşlarını izliyorsun. Onlar kaçarsa gece biter.', target: null };
    if (this.escaped) return { title: 'Kaçtın!', hint: 'Avludasın. Diğerlerini bekle — içeride ayakta kimse kalmayınca gece biter.', target: null };
    if (w.stage === 1) {
      if (!w.flashlights[this.myId]) return { title: 'El fenerini al', hint: 'Koğuşun ortasındaki masada fenerler var. Herkese yetecek kadar.', target: T(it('fltable'), 'FENER') };
      if (!w.fileRead) return { title: 'Koğuştan çıkış yolu ara', hint: 'Duvardaki panoda bir dosya var... ve kapının yanında acil şalter olmalı.', target: null };
      return { title: 'Acil şalteri indir', hint: 'Koğuş kapısının yanındaki kırmızı şeritli kutu.', target: null };
    }
    if (w.stage === 2) {
      if (w.fuses >= 3) return { title: 'Sigortaları kutuya tak', hint: 'Alt koridordaki sarı şeritli sigorta kutusu — kazan dairesi kapısının yanında.', target: T(it('fusebox'), 'SİGORTA KUTUSU') };
      return { title: `Sigortaları bul (${w.fuses}/3)`, hint: 'Batı kanadındaki odaları ara: çekmeceler, sandıklar, dosya dolapları. Odada süre dolarsa O gelir.', target: null };
    }
    if (w.stage === 3) {
      if (w.fuelPoured < 2) {
        if (w.fuel > 0) return { title: `Benzini jeneratöre dök (${w.fuelPoured}/2)`, hint: 'Kazan dairesinin ortasındaki jeneratör.', target: T(it('generator'), 'JENERATÖR') };
        return { title: `Benzin bidonu bul (${w.fuelPoured}/2 dökülü)`, hint: 'Bir bidon kazan dairesinin sandık ya da dolaplarında. Diğeri batı kanadındaki bir odada...', target: null };
      }
      return { title: 'Jeneratörü çalıştır', hint: 'Basılı tut. Çok gürültülü — O hemen gelir. Doğu kanadının kapıları açılacak.', target: T(it('generator'), 'JENERATÖR') };
    }
    if (w.stage === 4) {
      const g = it('gate');
      if (w.sewerOpen) { const gi = it('grate'); return { title: 'Kanalizasyondan kaç!', hint: 'Bodrum — kanalizasyon odasındaki açık ızgara.', target: gi ? T(gi, 'KANALİZASYON') : null }; }
      if (!w.chainCut && w.cutter <= 0) return { title: 'Bir kaçış yolu bul', hint: 'Ya doğu kanadında zincir makasını bul (ana kapı) ya da bodrumda levye bulup kanalizasyon ızgarasını sök.', target: null };
      if (!w.chainCut) return { title: 'Ana kapının zincirini kes', hint: 'Giriş holündeki kapı motoru. Basılı tut — bütün bina duyar!', target: T(g, 'ANA KAPI') };
      const c = cellCenter(44, 19);
      if (!w.doors['5']) return { title: `Kapı açılıyor... (${Math.ceil(Math.max(0, w.gateOpenAt - w.time))} sn)`, hint: 'O sizi avlıyor. Saklan, kaç, kurusıkıyı kullan. Düşeni kaldır.', target: { x: g.x, y: 1.4, z: g.z, label: 'ANA KAPI' } };
      return { title: 'AVLUYA KOŞ!', hint: 'Ana kapıdan dışarı çık. Yerdekileri kaldırmadan gitme.', target: { x: c.x, y: 1.2, z: c.z, label: 'ÇIKIŞ' } };
    }
    return { title: '', hint: '', target: null };
  }

  private objectives(): { text: string; done: boolean; tip?: boolean; head?: boolean }[] {
    const w = this.world;
    const coop = this.lobby.length > 1;
    type O = { text: string; done: boolean; tip?: boolean; head?: boolean };
    const o: O[] = [];
    const H = (text: string, done: boolean) => o.push({ text, done, head: true });
    const S = (text: string, done: boolean) => o.push({ text, done });
    const T = (text: string) => o.push({ text, done: false, tip: true });
    H('I. UYANIŞ — Karantina Koğuşu', w.stage > 1);
    if (w.stage === 1) {
      S('Koğuşun ortasındaki masadan el fenerini al (E)', !!w.flashlights[this.myId]);
      S('Feneri aç (F)', this.flOn || w.breaker);
      S('Duvardaki panodaki hasta dosyasını oku', w.fileRead);
      S('Koğuş kapısının yanındaki acil şalteri indir (E)', w.breaker);
      T('Karanlıkta aklın azalır — fenerini açık tut.');
    }
    H('II. SİGORTALAR — Batı kanadı', w.stage > 2);
    if (w.stage === 2) {
      S('Odalara gir: çekmeceleri, masaları, sandıkları ve dolapları aç (E), içindekini al (E)', w.fuses >= 3);
      S(`Sigortaları topla (${w.fuses}/3)`, w.fuses >= 3);
      S('Sigortaları alt koridordaki sarı şeritli sigorta kutusuna tak (E)', w.fusesInstalled);
      S(`İleride lazım: benzin bidonu (${w.fuel}/2)`, w.fuel >= 2);
      S('Güvenlik odasındaki kurusıkıyı bul', !!w.gunOwner);
      T('Odada süre işler — süre dolmadan çık, yoksa O gelir.');
      T('Duvarlardaki havalandırma ızgaralarından başka odaya sürünebilirsin.');
      T(coop ? 'O yaklaşırsa metal dolaba saklan — her odada herkese yetecek dolap var. BOŞLUK ile nefesini tut.' : 'O yaklaşırsa metal dolaba saklan, BOŞLUK ile nefesini tut.');
    }
    H('III. JENERATÖR — Kazan Dairesi', w.stage > 3);
    if (w.stage === 3) {
      S(`Benzin bidonlarını bul — biri kazan dairesinde (${w.fuel + w.fuelPoured}/2)`, w.fuel + w.fuelPoured >= 2);
      S(`Benzini jeneratöre dök (${w.fuelPoured}/2)`, w.fuelPoured >= 2);
      S('Jeneratörü çalıştır (E basılı — çok gürültülü!)', w.generator);
      T('Jeneratör doğu kanadının kapılarını açar.');
    }
    H('IV. KAÇIŞ — Doğu kanadı & Ana kapı', !!w.ended && w.ended.reason === 'escape');
    if (w.stage === 4) {
      S('Doğu kanadındaki odalarda zincir makasını bul', w.cutter > 0 || w.chainCut);
      S('Giriş holündeki ana kapının zincirini kes (E basılı)', w.chainCut);
      S(`Kapı motoru açılana kadar hayatta kal (${GATE_TIME} sn)`, !!w.doors['5']);
      S(coop ? 'Avluya çık — yerdekileri kaldırmadan gitme' : 'Avluya çık', this.escaped);
      T('Yerde kalan 30 saniye içinde kaldırılmazsa ölür. Ayakta kimse kalmazsa gece baştan başlar.');
      T('Kurusıkı Nöbetçi\'yi 15 saniye yere serer. Iskalarsan O sana gelir.');
    }
    return o;
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    const t = this.clock.elapsedTime;
    // uyarlanabilir çözünürlük: FPS düşerse netliği biraz azalt, yükselirse geri artır
    this.fpsFrames++; this.fpsTime += rawDt;
    if (this.fpsTime > 2) {
      const fps = this.fpsFrames / this.fpsTime; this.fpsFrames = 0; this.fpsTime = 0;
      let np = this.pr;
      const floor = this.touch ? 0.55 : 0.7;
      const now = performance.now();
      // iki ölçüm üst üste düşükse küçült; büyütme ancak uzun süre rahat çalıştıysa ve en fazla birkaç kez (ileri-geri titreme olmasın)
      this.lowFps = fps < (this.touch ? 38 : 30) ? this.lowFps + 1 : 0;
      this.highFps = fps > 58 ? this.highFps + 1 : 0;
      if (this.lowFps >= 2 && this.pr > floor && now - this.prChanged > 6000) { np = Math.max(floor, this.pr - (fps < 24 ? 0.2 : 0.1)); this.lowFps = 0; this.prDowns++; }
      else if (this.highFps >= 5 && this.pr < this.maxPr && this.prDowns < 3 && now - this.prChanged > 20000) { np = Math.min(this.maxPr, this.pr + 0.1); this.highFps = 0; }
      if (np !== this.pr) { this.pr = np; this.prChanged = now; this.renderer.setPixelRatio(np); this.fx.setSize(this.container.clientWidth, this.container.clientHeight); }
    }
    this.sim?.tick(dt);
    FOG_TIME.value = t; setParticlePixelRatio(this.pr * this.container.clientHeight / 900);
    this.update(dt, t);
    this.cullFar(dt);
    if (!this.world.ended && this.world.stage > this.maxStage && this.world.stage <= 4 && this.mode === 'play') { this.maxStage = this.world.stage; this.pushMsg(`+15 Mimic puanı — ilerleme`, 'info', 3); }
    // bodrum: neredeyse zifiri karanlık, yoğun sis; merdivende kararma
    // merdivende: aşağı indikçe bodrum karanlığı (iki uçta aynı → geçiş fark edilmez)
    const inB = this.stairH >= 0 ? Math.max(0, Math.min(1, 1 - this.stairH / 3)) : this.camera.position.z > 25 * CELL ? 1 : 0;
    this.updateStairDoors(dt);
    this.baseK += (inB - this.baseK) * Math.min(1, dt * 3);
    // şimşek: bina boyunca soğuk mavi bir an aydınlanma (bodrumda çok az)
    { const nowL = performance.now(); while (this.lightningSeq.length && nowL >= this.lightningSeq[0]) { this.lightningSeq.shift(); this.lightning = this.lightningPow * (0.7 + Math.random() * 0.3); } this.lightning = Math.max(0, this.lightning - dt * 7); }
    const lk = this.lightning * (1 - this.baseK * 0.85);
    if (this.hemi) { this.hemi.intensity = 0.3 * this.settings.brightness * (1 - this.baseK * 0.85) + lk * 3.2; this.hemi.color.setRGB(0.49 + lk * 0.2, 0.56 + lk * 0.25, 0.59 + lk * 0.4); }
    if (this.amb) this.amb.intensity = 0.07 * this.settings.brightness * (1 - this.baseK * 0.8);
    (this.scene.fog as THREE.FogExp2).density = this.fogBase * (1 + this.baseK * 0.9);
    if (this.stairFade > 0) { this.stairFade = Math.max(0, this.stairFade - dt * 1.3); if (!this.cine && !this.js) this.fx.set('uBlack', this.stairFade); }
    this.updateVoice(dt);
    this.fx.render();
  };

  private updateCinematic(dt: number, t: number) {
    const f = this.cine!.update(dt);
    if (!f) {
      this.cine = null; this.cineHud = null;
      this.fx.set('uBlack', 0); this.fx.set('uLids', 0); this.fx.set('uGlitch', 0); this.fx.set('uFlash', 0);
      this.audio.drone(false);
      if (this.mode === 'trailer') { this.onCineEnd(); return; }
      if (this.endingCine) { this.endingCine = false; this.endingDone = true; this.fx.set('uBlack', 0.55); this.emitHud(null, 0); return; }
      this.camera.fov = this.settings.fov ?? 72; this.camera.updateProjectionMatrix();
      this.startPlayMessages();
      this.requestLock();
      return;
    }
    const a = this.audio;
    if (f.started) for (const s of f.shot.sfx ?? []) {
      if (s === 'drone') a.drone(true); else if (s === 'droneOff') a.drone(false);
      else if (s === 'stinger') a.stinger(0.6); else if (s === 'boom') a.boom(1);
      else if (s === 'riser') a.riser(1.4); else if (s === 'scream') a.scream();
      else if (s === 'static') a.static(0.8, 0.1); else if (s === 'moan') a.moan(this.camera.position.x + 3, this.camera.position.z - 3);
      else if (s === 'lullaby') a.lullaby(this.camera.position.x + 8, this.camera.position.z);
      else if (s === 'heartbeat') { a.heartbeat(0.5); setTimeout(() => a.heartbeat(0.4), 900); setTimeout(() => a.heartbeat(0.3), 1800); }
      else if (s === 'creak') a.creak(this.camera.position.x, this.camera.position.z);
      else if (s === 'slam') a.doorSlam(this.camera.position.x, this.camera.position.z - 2);
      else if (s === 'rumble') a.rumble(f.shot.dur);
      else if (s === 'ding') a.elevator(this.camera.position.x, this.camera.position.z);
    }
    if (f.shot.type && f.title && Math.random() < 0.25) a.typeKey();
    if (f.cam) {
      const sh = f.cam.shake;
      this.camera.position.set(f.cam.pos[0] + (Math.random() - 0.5) * sh * 0.06, f.cam.pos[1] + (Math.random() - 0.5) * sh * 0.06, f.cam.pos[2]);
      this.camera.up.set(Math.sin(f.cam.roll), Math.cos(f.cam.roll), 0);
      this.camera.lookAt(f.cam.look[0], f.cam.look[1], f.cam.look[2]);
      this.camera.up.set(0, 1, 0);
      this.camera.fov = f.cam.fov; this.camera.updateProjectionMatrix();
    }
    const mg = this.monster.group;
    if (f.monster) {
      mg.visible = true; mg.position.set(f.monster.x, 0, f.monster.z); mg.rotation.y = f.monster.yaw;
      this.monster.update(t, dt, f.monster.speed, f.monster.agitated, f.monster.scare);
      a.setMonster(f.monster.x, f.monster.z, 1, f.monster.agitated);
      if (f.monster.speed > 0.3) { this.mStepAcc += f.monster.speed * dt; if (this.mStepAcc > 1.1) { this.mStepAcc = 0; a.monsterStep(f.monster.x, f.monster.z, 1); } }
    } else { mg.visible = false; a.setMonster(0, 0, 0, false); }
    this.flash.intensity = 0; this.hands.group.visible = false; this.gun.visible = false;
    if (this.endingCine && f.shot.hidePlayers) for (const r of this.remote.values()) r.m.group.visible = false;
    if (this.endingCine) for (const [id, r] of this.remote) { const p = this.snapPlayers.get(id); if (!f.shot.hidePlayers) r.m.group.visible = !!p && !p.escaped; r.m.update(dt, false, false, false, !!p && (p.downed || p.dead), 0); r.m.flash.intensity = 0; }
    this.fx.set('uBlack', f.black); this.fx.set('uLids', f.lids); this.fx.set('uGlitch', f.glitch);
    this.fx.flashColor(1, 0.25, 0.15); this.fx.set('uFlash', f.flash);
    this.fx.set('uTime', t); this.fx.set('uFear', f.monster ? 0.6 : 0.15); this.fx.set('uDown', 0);
    this.updateLights(dt, t, mg.position, f.monster ? 1 : 0);
    this.updateDust(dt);
    const ld = new THREE.Vector3(); this.camera.getWorldDirection(ld);
    a.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, ld.x, ld.y, ld.z);
    a.setListenerPos(this.camera.position.x, this.camera.position.z);
    if (f.started) this.splat = 0;
    f.shot.act?.(f.t, dt, t, f.started);
    this.cineHud = { caption: f.caption, title: f.title, sub: f.sub, skippable: true, splat: this.splat };
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = 0.05; this.emitHud(null, 0); }
  }
  // ---------- sohbet & ses ----------
  private chat: (ChatMsg & { at: number })[] = [];
  chatOpen = false;
  private talkers: string[] = []; private micLevel = 0; private voiceT = 0; private voiceSendT = 0;
  private addChat(m: ChatMsg) {
    this.chat.push({ ...m, at: performance.now() }); if (this.chat.length > 40) this.chat.shift();
    if (!m.sys && m.id !== this.myId) this.audio.typeKey();
    this.hudTimer = 0;
  }
  /** oda sahibi: gelen mesajı herkese dağıt */
  private relayChat(from: string, text: string) {
    const lp = this.lobby.find((p) => p.id === from);
    const msg: ChatMsg = { id: from, name: lp?.name ?? '?', color: lp?.color ?? 0, text: text.slice(0, 160) };
    (this.net as HostNet | null)?.broadcast({ t: 'chat', msg }); this.addChat(msg);
  }
  sendChat(text: string) {
    const t = text.trim(); if (!t) return;
    if (this.role === 'client') {
      const me = this.lobby.find((p) => p.id === this.myId);
      this.addChat({ id: this.myId, name: me?.name ?? '?', color: me?.color ?? 0, text: t.slice(0, 160) });
      (this.net as ClientNet).send({ t: 'chat', text: t });
    }
    else this.relayChat(this.myId, t);
  }
  setChatOpen(on: boolean) { this.chatOpen = on; this.keys.clear(); this.held.clear(); this.hudTimer = 0; if (!on && !this.touch) this.requestLock(); }
  /** konuşanlar, mesafeye göre ses, canavarın duyması */
  private updateVoice(dt: number) {
    const v = this.voice; if (!v) return;
    v.resume();
    this.voiceT -= dt; if (this.voiceT > 0) return; this.voiceT = 0.1;
    const lv = v.levels();
    this.talkers = [];
    for (const [id, l] of lv) {
      const r = this.remote.get(id), p = this.snapPlayers.get(id);
      if (l > 0.08) this.talkers.push(p?.name ?? this.lobby.find((q) => q.id === id)?.name ?? '?');
      // yakınsan net, uzaktaysan kısık (telsiz gibi hiç kesilmez); ölüler herkesi duyar
      const d = r ? Math.hypot(r.m.group.position.x - this.pos.x, r.m.group.position.z - this.pos.z) : 0;
      v.setPeerVolume(id, this.dead || p?.dead ? 0.9 : Math.max(0.12, Math.min(1, 1.15 - d / 22)));
    }
    this.micLevel = v.myLevel();
    // konuşma sesi canavarı çeker (eşik üstü, saniyede ~2 kez)
    this.voiceSendT -= 0.1;
    if (this.micLevel > 0.12 && !this.dead && this.voiceSendT <= 0 && this.mode === 'play' && !this.world.ended) {
      this.voiceSendT = 0.5;
      const msg = { t: 'voice' as const, level: this.micLevel };
      if (this.role === 'client') (this.net as ClientNet).send(msg); else this.sim?.handle(this.myId, msg);
    }
  }
  private splat = 0; private chestLight: THREE.PointLight | null = null;
  /** sinematikler ışık havuzunun sonundan ödünç alır; ışık sayısı sabit kalır (donma olmaz) */
  private reservedLights = 0;
  private lightBank = {
    take: (color: string, distance: number, decay: number): THREE.PointLight => {
      const pool = this.lightPool;
      if (this.reservedLights >= pool.length - 1) return new THREE.PointLight();   // sahneye eklenmez
      const l = pool[pool.length - 1 - this.reservedLights++];
      l.userData.c = null; l.color.set(color); l.distance = distance; l.decay = decay; l.intensity = 0;
      return l;
    },
  };

  private update(dt: number, t: number) {
    // jumpscare bitmeden bitiş sinematiği başlamasın
    if (this.world.ended && this.mode === 'play' && !this.endingStarted && !this.cine && !(this.js && !this.js.fake)) {
      this.endingStarted = true; this.endingCine = true;
      // gece sonu: Mimic puanı
      if (!this.nightScore) {
        const e = this.world.ended!;
        this.nightScore = scoreNight({ stage: e.escaped.includes(this.myId) ? 4 : this.maxStage, notes: this.world.notes.length, escaped: e.escaped.includes(this.myId), teamEscaped: e.escaped.length > 0,
          revives: this.revivesDone, diff: this.room.diff, route: this.world.escapeRoute });
        if (this.nightScore.sum > 0) addPoints(this.nightScore.sum);
        // istatistik + rozet + sıralama tablosu
        const humans = this.lobby.filter((l) => !l.bot).length;
        const res = recordNight({ downs: this.timesDowned, revives: this.revivesDone, escaped: e.escaped.includes(this.myId), diff: this.room.diff, route: this.world.escapeRoute,
          kind: this.room.monster ?? 'normal', teamAll: humans >= 2 && e.left.length === 0 });
        this.nightBadges = res.fresh;
        void pushBoard(res.store, this.settings.name);
      }
      this.leaveHide(); this.flOn = false; this.js = null; this.jsMonster.group.visible = false;
      this.fx.set('uDown', 0); this.fx.set('uFlash', 0); this.fx.set('uGlitch', 0);
      if (document.pointerLockElement) document.exitPointerLock();
      this.cine = new CinematicPlayer(this.endingShots());
      // yeni dekorun gölgelendiricilerini arka planda derle (siyah ekrandayken)
      this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    }
    if (this.cine) { this.updateCinematic(dt, t); return; }
    if (this.endingDone) {
      if (this.world.ended?.reason === 'wipe' && this.nightScore && !this.scoreShown) { this.scoreShown = true; if (this.nightScore.sum > 0) this.pushMsg(`+${this.nightScore.sum} Mimic puanı`, 'info', 4); }
      this.fx.set('uTime', t); this.updateDust(dt);
      this.hudTimer -= dt; if (this.hudTimer <= 0) { this.hudTimer = 0.2; this.emitHud(null, 0); }
      return;
    }
    const a = this.audio;
    const w = this.world;
    const ch = this.ch;
    const hasFl = !!w.flashlights[this.myId];
    if (!hasFl) this.flOn = false;
    const now = performance.now();

    let moving = false, running = false;
    const canMove = !this.downed && !this.dead && !this.js && !this.vent && !w.ended && !this.fileText && !this.noteOpen && !this.hiddenIn;
    // yakalanınca: Devour gibi yerde sürün (etkileşim yok, yavaş)
    const crawling = this.downed && !this.dead && !this.js && !this.escaped && !w.ended;
    this.charging = canMove && hasFl && this.held.has('charge');
    if (canMove || crawling) {
      let f = (this.bound('forward') ? 1 : 0) - (this.bound('back') ? 1 : 0) - this.move.y;
      let s = (this.bound('right') ? 1 : 0) - (this.bound('left') ? 1 : 0) + this.move.x;
      f = Math.max(-1, Math.min(1, f)); s = Math.max(-1, Math.min(1, s));
      const mag = Math.min(1, Math.hypot(f, s));
      moving = mag > 0.1;
      this.strafeIn = moving ? s : 0;
      const wantRun = this.bound('run') || this.move.run;
      running = !crawling && moving && wantRun && !this.exhausted && !this.crouch && !this.charging && f > 0.3;
      let speed = crawling ? 0.62 * Math.max(0.5, mag) * (0.75 + Math.max(0, Math.sin(this.bob * 2)) * 0.6) : (this.crouch ? 1.3 : running ? ch.runSpeed : 2.5) * (this.touch && !running ? Math.max(0.4, mag) : 1);
      if (this.charging) speed *= 0.55;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      let mx = fx * f + rx * s, mz = fz * f + rz * s;
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = Math.min(1, dt * (moving ? 7 : 11));
      this.vel.x += (mx * speed * (moving ? 1 : 0) - this.vel.x) * k;
      this.vel.y += (mz * speed * (moving ? 1 : 0) - this.vel.y) * k;
    } else this.vel.multiplyScalar(0.7);
    const ox = this.pos.x, oz = this.pos.z;
    if (!this.hiddenIn && !this.dead && !this.vent) { this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt; this.collide(); }
    else if (this.hiddenIn) { this.pos.x = this.hiddenIn.x; this.pos.z = this.hiddenIn.z; }
    this.tMoved += Math.hypot(this.pos.x - ox, this.pos.z - oz);
    // gerçek merdiven: basamak yüksekliği; sahanlıkta iki uç birebir aynı olduğu için öbür uca sessizce geçilir
    {
      let sh = stairAt(this.pos.x, this.pos.z);
      if (sh && sh.u < STAIR_LAND && ((sh.top && sh.v > CELL / 2 + 0.12) || (!sh.top && sh.v < CELL / 2 - 0.12))) {
        const o = stairOther(sh); this.pos.x = o.x; this.pos.z = o.z; sh = stairAt(this.pos.x, this.pos.z);
        if (sh && !sh.top && !this.basementHint) { this.basementHint = true; this.pushMsg('Bodrum. Rutubet ve çürük et kokusu. Fenerin olmadan hiçbir şey göremezsin.', 'warn', 6); }
      }
      const ty = sh ? sh.y : 0;
      this.pos.y = Math.abs(ty - this.pos.y) > 0.6 ? ty : this.pos.y + (ty - this.pos.y) * Math.min(1, dt * 14);
      this.stairH = sh ? sh.h : -1;
    }

    if (running) { this.stamina -= (15 / ch.staminaMul) * dt; if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; a.gasp(); } }
    else { this.stamina = Math.min(100, this.stamina + (moving ? 10 : 17) * dt); if (this.stamina > 30) this.exhausted = false; }

    if (this.flOn) { this.battery -= 0.55 * ch.batteryDrain * dt; if (this.battery <= 0) { this.battery = 0; this.flOn = false; a.click(); this.pushMsg('Fenerin pili bitti. [R] basılı tutarak şarj et.', 'info', 4); } }
    if (this.charging) this.battery = Math.min(100, this.battery + (ch.batteryDrain < 1 ? 12 : 8) * dt);
    a.setCrank(this.charging);

    const spd = Math.hypot(this.vel.x, this.vel.y);
    if (crawling && spd > 0.12) {
      this.stepAcc += spd * dt; this.bob += spd * dt * 4.2;
      if (this.stepAcc > 0.45) { this.stepAcc = 0; a.drag(); this.stepDip = 0.03; }
    } else if (spd > 0.4) {
      this.stepAcc += spd * dt; this.bob += spd * dt * 2.4;
      if (this.stepAcc > (running ? 1.2 : this.crouch ? 0.7 : 0.8)) { this.stepAcc = 0; a.footstep(running, this.crouch); this.stepDip = running ? 0.032 : this.crouch ? 0.01 : 0.018; }
    }
    const targetEye = this.downed ? 0.32 : this.crouch ? CROUCH_EYE : this.hiddenIn ? 1.55 : EYE;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 8);

    // saklanma — nefes
    let danger = 0;
    if (this.hiddenIn) {
      const md0 = Math.hypot(this.monsterNet.x - this.pos.x, this.monsterNet.z - this.pos.z);
      danger = Math.max(0, 1 - md0 / 6);
      this.gaspLock = Math.max(0, this.gaspLock - dt);
      const want = this.held.has('breath') && this.gaspLock <= 0;
      if (want && this.breath > 0) { this.holding = true; this.breath -= 20 * dt; if (this.breath <= 0) { this.breath = 0; this.holding = false; this.gaspLock = 2; a.gasp(); } }
      else { this.holding = false; this.breath = Math.min(100, this.breath + 14 * dt); if (danger > 0.3 && Math.random() < dt * 0.8) a.ownBreath(danger); }
    } else this.holding = false;

    // etkileşim — basılı tutma
    const tgt = (canMove || this.hiddenIn) ? this.findTarget() : null;
    this.curTargetId = tgt?.id ?? '';
    const ht = this.holdTime(tgt);
    if (tgt && ht > 0 && this.held.has('interact')) {
      if (this.progressTarget !== tgt.id) { this.progressTarget = tgt.id; this.progress = 0; }
      this.progress += dt / ht;
      if (Math.random() < dt * 8) a.searchRustle();
      if (this.progress >= 1) {
        if (tgt.kind === 'revive') this.sendHost({ t: 'revive', target: tgt.id });
        else this.sendHost({ t: 'interact', id: tgt.id });
        this.progress = 0; this.progressTarget = '';
      }
    } else { this.progress = 0; this.progressTarget = ''; }

    this.sendTimer -= dt;
    if (this.sendTimer <= 0) {
      this.sendTimer = 1 / 20;
      this.sendHost({ t: 'state', p: { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, pitch: this.pitch, fl: this.flOn, run: running, crouch: this.crouch, moving: spd > 0.2, holding: this.holding } });
    }

    // kamera
    const jsLight = this.camera.getObjectByName('jsLight') as THREE.PointLight;
    if (this.js) this.updateJumpscare(dt, t);
    else if (this.vent) this.updateVent(dt);
    else if (this.dead) this.updateSpectate(dt, t);
    else {
      jsLight.intensity = 0; this.jsMonster.group.visible = false;
      this.fx.set('uFlash', 0); this.fx.set('uGlitch', this.sanity < 25 && Math.random() < 0.03 ? 0.4 : 0); this.fx.set('uBlack', 0);
      const sp01 = Math.min(1, spd / 3);
      this.stepDip = Math.max(0, this.stepDip - dt * 0.2);
      const hbk = this.settings.headBob === false ? 0.25 : 1;
      const bobY = (Math.sin(this.bob * 2) * 0.02 * sp01 - this.stepDip) * hbk;
      const bobX = Math.cos(this.bob) * 0.014 * sp01 * hbk;
      const breathe = Math.sin(t * 1.4) * 0.004 * (1 - sp01) + (this.exhausted ? Math.sin(t * 5) * 0.006 : 0);
      // yumuşak bakış (fare/dokunmatik titremesini süzer)
      let dyaw = this.yaw - this.camYaw; while (dyaw > Math.PI) dyaw -= Math.PI * 2; while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const sk = Math.min(1, dt * (this.touch ? 16 : 26));
      if (Math.abs(dyaw) > 1.4) this.camYaw = this.yaw; else this.camYaw += dyaw * sk;
      const dp = this.pitch - this.camPitch; this.camPitch += dp * sk;
      this.swayX += (Math.max(-0.5, Math.min(0.5, dyaw)) - this.swayX) * Math.min(1, dt * 9);
      this.swayY += (Math.max(-0.5, Math.min(0.5, dp)) - this.swayY) * Math.min(1, dt * 9);
      this.lean += (-this.strafeIn * (running ? 0.03 : 0.018) - this.lean) * Math.min(1, dt * 6);
      let cx = this.pos.x + bobX, cz = this.pos.z;
      if (this.hiddenIn) { cx = this.hiddenIn.x + Math.sin(this.hiddenIn.face) * 0.12; cz = this.hiddenIn.z + Math.cos(this.hiddenIn.face) * 0.12; }
      this.camera.position.set(cx, this.pos.y + this.eye + bobY + breathe, cz);
      const sanRoll = this.sanity < 30 ? Math.sin(t * 0.7) * (30 - this.sanity) * 0.002 : 0;
      this.camera.rotation.set(this.camPitch, this.camYaw, this.downed ? 0.1 + Math.sin(this.bob) * 0.06 : sanRoll + this.lean + bobX * 0.5, 'YXZ');
      const F = this.settings.fov ?? 72;
      this.camera.fov += ((running ? F + 8 : this.hiddenIn ? F - 10 : this.crouch ? F - 3 : F) - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
      if (this.shake > 0) { this.shake -= dt; this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.1; this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.1; }
    }

    // fener & silah
    let flick = 1;
    if (this.flOn && this.battery < 15) flick = Math.random() < 0.03 + (15 - this.battery) * 0.004 ? 0.1 : 1;
    const md = Math.hypot(this.monsterNet.x - this.pos.x, this.monsterNet.z - this.pos.z);
    if (this.flOn && md < 7) flick *= Math.random() < (7 - md) * 0.04 ? 0.15 : 1;
    const batK = 0.55 + 0.45 * Math.min(1, this.battery / 30);
    // yakın duvarda göz alan beyaz lekeyi önle: öndeki duvar yaklaştıkça feneri kıs
    let wallD = 4;
    if (this.flOn) {
      const ld0 = this.lookDir();
      for (let d = 0.3; d < 4; d += 0.2) { const c = toCell(this.pos.x + ld0.x * d, this.pos.z + ld0.z * d); if (isSolid(c.cx, c.cz, w.doors)) { wallD = d; break; } }
      const floorD = ld0.y < -0.05 ? this.eye / -ld0.y : 99;
      wallD = Math.min(wallD, floorD);
    }
    const nearK = Math.max(0.16, Math.min(1, (wallD / 3.4) ** 1.3));
    this.flash.intensity = this.flOn ? 30 * flick * batK * nearK : 0;
    if (this.beam) {
      const dirx = -Math.sin(this.camYaw), dirz = -Math.cos(this.camYaw);
      const L = this.rayLen(this.camera.position.x, this.camera.position.z, dirx, dirz, 8);
      this.beam.mesh.scale.set(L / 8 * 1.0 + 0.4, L / 8 * 1.0 + 0.4, L);
      this.beam.uI.value = this.flOn && !this.hiddenIn ? flick * batK * (0.55 + this.baseK * 0.8) : 0;
    }
    this.flash.distance = 30 * batK;
    this.hands.group.visible = hasFl && !this.downed && !this.dead && !this.js && !this.hiddenIn && !this.vent;
    const hb2 = Math.sin(t * 1.4) * 0.004;
    this.hands.group.position.set(0.2 + Math.cos(this.bob) * 0.009 - this.swayX * 0.08, -0.2 + Math.sin(this.bob * 2) * 0.011 + this.swayY * 0.06 + hb2 - (this.charging ? 0.05 : 0) - this.stepDip * 0.6, -0.38);
    this.hands.group.rotation.set(-this.swayY * 0.35, this.swayX * 0.45, this.charging ? Math.sin(t * 25) * 0.08 : -this.lean * 2);
    this.hands.lens.color.setScalar(this.flOn ? flick : 0.08);
    this.gun.visible = w.gunOwner === this.myId && !this.downed && !this.dead && !this.js && !this.hiddenIn && !this.vent;
    this.gunAnim = Math.max(0, this.gunAnim - dt * 4);
    this.gun.position.set(-0.2 - this.swayX * 0.08, -0.22 + this.gunAnim * 0.05 + this.swayY * 0.06 + hb2, -0.4 + this.gunAnim * 0.08);
    this.gun.rotation.x = this.gunAnim * 0.5;
    this.muzzle.intensity = Math.max(0, this.muzzle.intensity - dt * 300);

    // uzak oyuncular
    for (const [id, r] of this.remote) {
      const p = this.snapPlayers.get(id); if (!p) continue;
      const g = r.m.group;
      const px0 = g.position.x, pz0 = g.position.z;
      const ip = sampleSnap(r.buf);
      if (ip) { g.position.x = ip.x; g.position.z = ip.z; }
      { const sy = stairAt(g.position.x, g.position.z)?.y ?? 0; g.position.y += (sy - g.position.y) * Math.min(1, dt * 12); if (Math.abs(sy - g.position.y) > 0.8) g.position.y = sy; }
      let dy = (ip ? ip.yaw : r.tyaw) - g.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      g.rotation.y += dy * Math.min(1, dt * 14);
      // yürüme/koşma animasyonu gerçek hıza göre (ağ titremesinde yürü-dur yapmaz)
      const v = dt > 0 ? Math.hypot(g.position.x - px0, g.position.z - pz0) / dt : 0;
      r.spd += (Math.min(8, v) - r.spd) * Math.min(1, dt * 6);
      g.visible = (!p.escaped || !!w.ended) && !w.hidden[p.id];
      const rd = Math.hypot(g.position.x - this.camera.position.x, g.position.z - this.camera.position.z);
      // yerdeki arkadaş: duvar arkasından kırmızı siluet (uzakta da)
      const needHelp = p.downed && !p.dead && !w.ended && !this.endingCine;
      if (needHelp && (!r.aura || r.auraOf !== r.m)) { r.aura?.dispose(); r.aura = attachAura(r.m.group); r.auraOf = r.m; g.add(r.aura.root); }
      if (r.aura) r.aura.set(needHelp, t, Math.min(1, (w.time - p.downedAt) / BLEED_OUT));
      if (rd > (this.lowGfx ? 26 : 40) && !needHelp) g.visible = false;
      r.animAcc = (r.animAcc ?? 0) + dt;
      const every = !g.visible ? 0.5 : needHelp ? 0.05 : !this.inView(g.position) ? 0.1 : 0;
      const mv = r.spd > 0.45 && !p.dead;
      if (r.animAcc >= every) { r.m.update(r.animAcc, mv, mv && (p.run || r.spd > 3.4), p.crouch, p.downed || p.dead, p.pitch); r.animAcc = 0; }
      r.m.flash.intensity = p.fl && !p.downed ? 45 : 0;
      {
        let b = this.remoteBeams.get(id);
        if (!b && r.m.flash.parent) { b = flashBeam(); b.mesh.position.z = -0.12; r.m.flash.parent.add(b.mesh); this.remoteBeams.set(id, b); }
        if (b && b.mesh.parent !== r.m.flash.parent && r.m.flash.parent) r.m.flash.parent.add(b.mesh);
        if (b) { const on = p.fl && !p.downed && g.visible; const L = on ? this.rayLen(g.position.x, g.position.z, -Math.sin(g.rotation.y), -Math.cos(g.rotation.y), 7) : 1; b.mesh.scale.set(1.4, 1.4, L); b.uI.value = on ? 1.6 : 0; }
      }
      (r.m.flashLens.material as THREE.MeshBasicMaterial).color.setScalar(p.fl ? 1 : 0.1);
      const moved = Math.hypot(g.position.x - r.lx, g.position.z - r.lz);
      r.lx = g.position.x; r.lz = g.position.z; r.stepAcc += moved;
      if (r.stepAcc > (p.run ? 1.2 : 0.8) && !p.crouch) { r.stepAcc = 0; a.remoteStep(g.position.x, g.position.z, p.run); }
    }

    // canavar
    const mg = this.monster.group;
    const mi = sampleSnap(this.monBuf);
    const mx0 = mg.position.x, mz0 = mg.position.z;
    if (mi) { mg.position.x = mi.x; mg.position.z = mi.z; }
    else { const mk = Math.min(1, dt * 8); mg.position.x += (this.monsterNet.x - mg.position.x) * mk; mg.position.z += (this.monsterNet.z - mg.position.z) * mk; }
    mg.position.y = stairAt(mg.position.x, mg.position.z)?.y ?? 0;
    let my = (mi ? mi.yaw : this.monsterNet.yaw) - mg.rotation.y; while (my > Math.PI) my -= Math.PI * 2; while (my < -Math.PI) my += Math.PI * 2;
    mg.rotation.y += my * Math.min(1, dt * 12);
    const mv2 = dt > 0 ? Math.hypot(mg.position.x - mx0, mg.position.z - mz0) / dt : 0;
    this.monSpd += (Math.min(9, mv2) - this.monSpd) * Math.min(1, dt * 5);
    const stunned = this.monsterNet.mode === 'stunned';
    const agitated = this.monsterNet.mode === 'chase' || this.monsterNet.mode === 'hunt';
    const mDist = Math.hypot(mg.position.x - this.camera.position.x, mg.position.z - this.camera.position.z);
    this.mAnimAcc += dt;
    const mEvery = !this.inView(mg.position) ? (mDist > 24 ? 0.25 : 0.1) : 0;
    if (this.mAnimAcc >= mEvery) { this.monster.update(t, this.mAnimAcc, this.monSpd, agitated, false, stunned); this.mAnimAcc = 0; }
    mg.visible = !this.js && mDist < (this.lowGfx ? 26 : 40);

    const mdist = Math.hypot(mg.position.x - this.pos.x, mg.position.z - this.pos.z);
    const los = mdist < 26 && lineOfSight(this.pos.x, this.pos.z, mg.position.x, mg.position.z, w.doors);
    const targetFear = w.ended || stunned ? 0 : Math.max(0, 1 - mdist / 18) * (los ? 1 : 0.55) * (agitated ? 1.25 : 0.8);
    this.fear += (Math.min(1, targetFear) - this.fear) * Math.min(1, dt * 2);
    a.setMonster(mg.position.x, mg.position.z, stunned ? 0.2 : Math.max(0, 1 - mdist / 15), agitated);
    a.setTension(Math.max(this.fear, (100 - this.sanity) / 130));
    this.stingerCd -= dt;
    if (agitated && this.lastMode !== this.monsterNet.mode && mdist < 22 && this.stingerCd <= 0 && !this.downed) { a.stinger(0.55); this.stingerCd = 14; this.shake = 0.3; }
    this.lastMode = this.monsterNet.mode;
    if (this.monsterNet.speed > 0.3) { this.mStepAcc += this.monsterNet.speed * dt; if (this.mStepAcc > 1.0) { this.mStepAcc = 0; a.monsterStep(mg.position.x, mg.position.z, agitated ? 1 : 0.6); } }
    this.crackTimer -= dt;
    if (this.crackTimer <= 0 && mdist < 15 && !stunned) { a.jointCrack(mg.position.x, mg.position.z); this.crackTimer = 1 + (mdist / 15) * 5 + Math.random() * 2; }
    this.hbTimer -= dt;
    const hb = Math.max(this.fear, this.sanity < 40 ? (40 - this.sanity) / 60 : 0);
    if (hb > 0.12 && this.hbTimer <= 0 && !w.ended) { a.heartbeat(0.15 + hb * 0.55); this.hbTimer = 1.15 - hb * 0.8; if (hb > 0.5) this.vib(14); }

    this.updateLights(dt, t, mg.position, stunned ? 0 : 1);
    this.updateDust(dt);
    this.updateSanity(dt, t, mdist, los, agitated);

    // kapılar, kaplar, dolaplar
    for (const id of ['1', '2', '3', '4', '5'] as const) {
      const d = this.level.doors[id]; if (!d) continue;
      this.doorOpen[id] += ((w.doors[id] ? 1 : 0) - this.doorOpen[id]) * Math.min(1, dt * (id === '5' ? 0.5 : 1.5));
      const o = this.doorOpen[id];
      const p = d.mesh.getObjectByName('P'); if (p) p.position.y = WALL_H / 2 + o * (WALL_H - 0.25);
      if (id === '5') { const ch = d.mesh.getObjectByName('chain'); if (ch) ch.visible = !w.chainCut; }
    }
    for (const [id, c] of this.level.containers) {
      const item = w.opened[id];
      if (item && !this.itemMeshes.has(id)) {
        const m = buildItemModel(item);
        if (m) {
          const chest = c.sub === 'chest';
          const host = chest ? c.part.parent! : c.part;
          const pos: Record<string, [number, number, number]> = { nightstand: [0, 0.055, 0.06], desk: [0, 0.035, 0.12], cabinet: [0.02, 0.13, 0.12], chest: [0, 0.43, 0.02] };
          m.position.set(...pos[c.sub]);
          m.rotation.y += (id.length % 5) * 0.3 - 0.6;
          host.add(m); this.itemMeshes.set(id, m);
        }
      }
      const im = this.itemMeshes.get(id); if (im) im.visible = !!item && !w.taken[id];
      const target = w.opened[id] !== undefined ? 1 : 0;
      if (c.open === target) continue;
      c.open += (target - c.open) * Math.min(1, dt * 6); if (Math.abs(target - c.open) < 0.01) c.open = target;
      if (c.sub === 'chest') c.part.rotation.x = -1.2 * c.open;
      else c.part.position.z = (c.sub === 'cabinet' ? 0.42 : c.sub === 'desk' ? 0.4 : 0.32) * c.open;
    }
    for (const [id, l] of this.level.lockers) {
      const target = now < (this.lockerAnim.get(id) ?? 0) ? 1 : 0;
      l.open += (target - l.open) * Math.min(1, dt * 10);
      l.door.rotation.y = -1.6 * l.open;
      l.door.visible = this.hiddenIn?.id !== id;
    }
    const breakerIt = this.items.find((i) => i.kind === 'breaker');
    const lever = breakerIt && this.level.root.getObjectByName(breakerIt.id)?.getObjectByName('lever');
    if (lever) lever.rotation.x += ((w.breaker ? 2.6 : 0) - lever.rotation.x) * Math.min(1, dt * 8);
    const genIt = this.items.find((i) => i.kind === 'generator');
    const genG = genIt && this.level.root.getObjectByName(genIt.id);
    if (genG && genIt) { const panel = genG.getObjectByName('panel') as THREE.Mesh; (panel.material as THREE.MeshStandardMaterial).emissiveIntensity = w.generator ? 2 : 0.15; genG.position.x = genIt.x + (w.generator ? Math.sin(t * 60) * 0.004 : 0); }
    const gateIt = this.items.find((i) => i.kind === 'gate');
    const gateG = gateIt && this.level.root.getObjectByName(gateIt.id);
    if (gateG) {
      const ch = gateG.getObjectByName('chain'); if (ch) ch.visible = !w.chainCut;
      const lamp = gateG.getObjectByName('lamp') as THREE.Mesh | undefined;
      if (lamp) { const m = lamp.material as THREE.MeshStandardMaterial; const c = w.doors['5'] ? '#30ff40' : w.chainCut ? (Math.sin(t * 10) > 0 ? '#ffb020' : '#402000') : w.generator ? '#ff2010' : '#300800'; m.emissive.set(c); }
    }
    const tbIt = this.items.find((i) => i.kind === 'fltable');
    const tbG = tbIt && this.level.root.getObjectByName(tbIt.id);
    if (tbG) { const taken = this.lobby.filter((p) => !p.bot && w.flashlights[p.id]).length; for (let i = 0; i < 4; i++) { const f = tbG.getObjectByName(`fl${i}`); if (f) f.visible = i >= taken; } }
    const pulse = 0.5 + Math.sin(t * 3) * 0.3;
    this.level.glowMats.forEach((m) => (m.emissiveIntensity = pulse));

    // görev & işaretçi
    const obj = this.objectiveInfo();
    const key = obj.title.split('(')[0];
    if (obj.title && key !== this.lastObjective) { if (this.lastObjective) a.objective(); this.lastObjective = key; }
    this.beacon.visible = this.settings.guide && !!obj.target && !w.ended;
    if (obj.target) {
      this.beacon.position.set(obj.target.x, 0, obj.target.z);
      const d = Math.hypot(obj.target.x - this.pos.x, obj.target.z - this.pos.z);
      this.beaconMat.opacity = (0.18 + Math.sin(t * 3) * 0.07) * Math.min(1, d / 3);
    }

    // oda süresi
    const room = roomAt(this.pos.x, this.pos.z);
    if (room?.timed && !this.hiddenIn) {
      const tm = w.roomTimers[room.id] ?? 40;
      const sec = Math.ceil(tm);
      if (sec !== this.lastTick) { this.lastTick = sec; if (tm < 15) a.tick(tm < 6); }
    }

    if (this.settings.tutorial && this.tutStep < TUTORIAL.length && !this.downed) {
      const st = TUTORIAL[this.tutStep];
      this.tutTime += dt;
      if ((st.done(this) && this.tutTime > 0.8) || (st.maxTime && this.tutTime > st.maxTime)) { this.tutStep++; this.tutTime = 0; a.uiHover(); }
    }

    const ld = this.lookDir();
    a.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, ld.x, ld.y, ld.z);
    a.setListenerPos(this.pos.x, this.pos.z);

    this.fx.set('uTime', t);
    this.fx.set('uFear', Math.min(1, this.fear + Math.max(0, 50 - this.sanity) / 80));
    this.fx.set('uDown', this.dead ? 0.35 : this.downed && !this.js ? 0.55 + Math.min(0.4, (now - this.downedAt) / 1000 / BLEED_OUT * 0.4) : 0);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = this.touch ? 0.15 : 0.066; this.emitHud(tgt?.text ?? null, danger, obj); }
  }

  // ---------------------------------------------------------------- akıl & halüsinasyonlar
  private updateSanity(dt: number, t: number, mdist: number, los: boolean, agitated: boolean) {
    const w = this.world;
    for (const wr of this.writings) {
      const mat = wr.mesh.material as THREE.MeshBasicMaterial;
      const left = (wr.until - performance.now()) / 1000;
      mat.opacity = Math.min(0.9, Math.max(0, left / 3));
      if (left <= 0) { this.scene.remove(wr.mesh); mat.map?.dispose(); mat.dispose(); }
    }
    this.writings = this.writings.filter((wr) => wr.until > performance.now());
    if (this.phantom.group.visible) {
      this.phantom.update(t, dt, 0, true);
      const pd = Math.hypot(this.phantom.group.position.x - this.pos.x, this.phantom.group.position.z - this.pos.z);
      const toP = new THREE.Vector3(this.phantom.group.position.x - this.pos.x, 0, this.phantom.group.position.z - this.pos.z).normalize();
      const ld = this.lookDir();
      const lookedAt = toP.x * ld.x + toP.z * ld.z > 0.95;
      if (performance.now() > this.phantomUntil || pd < 3 || (lookedAt && this.flOn && pd < 10)) { this.phantom.group.visible = false; this.audio.static(0.2, 0.1); }
    }
    if (w.ended || this.downed) return;
    let lit = this.flOn ? 0.6 : 0;
    for (const f of this.level.fixtures) if (f.level > 0.5 && Math.hypot(f.x - this.pos.x, f.z - this.pos.z) < 4.5) { lit = 1; break; }
    let drain = 0;
    if (lit < 0.5) drain += 0.55;
    if (los && mdist < 14 && this.monsterNet.mode !== 'stunned') drain += 2.5 + (agitated ? 1.5 : 0);
    if (this.hiddenIn) drain += 0.25;
    if (w.stage === 1 && !w.flashlights[this.myId]) drain *= 0.4;
    const regen = lit >= 1 && mdist > 12 ? 0.5 : 0;
    this.sanity = Math.max(0, Math.min(100, this.sanity - drain * this.ch.sanityMul * dt + regen * dt));

    if (this.sanity > 70 || w.stage === 1) return;
    this.halluTimer -= dt * (this.sanity < 30 ? 2.2 : this.sanity < 50 ? 1.4 : 1);
    if (this.halluTimer > 0) return;
    this.halluTimer = 14 + Math.random() * 18;
    const roll = Math.random();
    const lvl = this.sanity < 30 ? 3 : this.sanity < 50 ? 2 : 1;
    if (roll < 0.3) this.audio.whisperName(this.nameStr(WHISPERS[Math.floor(Math.random() * WHISPERS.length)]));
    else if (roll < 0.45) this.audio.fakeSteps(true);
    else if (roll < 0.65 && lvl >= 2) this.spawnWriting();
    else if (roll < 0.8 && lvl >= 2) this.spawnPhantom();
    else if (roll < 0.9 && lvl >= 2) { this.fakeObj = FAKE_OBJECTIVES[Math.floor(Math.random() * FAKE_OBJECTIVES.length)]; this.fakeObjUntil = performance.now() + 2500; }
    else if (lvl >= 3) {
      if (Math.random() < 0.5) this.startJumpscare(true);
      else { const others = this.lobby.filter((p) => p.id !== this.myId); const who = others.length ? others[Math.floor(Math.random() * others.length)].name : 'Sen'; this.pushMsg(`📻 ${who}: ...arkandayım ${this.nameStr('{name}')}`, 'radio', 5); this.audio.static(0.4, 0.1); }
    } else this.audio.whisperName(this.nameStr('{name}...'));
  }

  private spawnWriting() {
    const ld = this.lookDir();
    for (let d = 1.5; d < 7; d += 0.25) {
      const x = this.pos.x + ld.x * d, z = this.pos.z + ld.z * d;
      const { cx, cz } = toCell(x, z);
      if (cellAt(cx, cz) !== '#') continue;
      const px = this.pos.x + ld.x * (d - 0.25), pz = this.pos.z + ld.z * (d - 0.25);
      const pc = toCell(px, pz);
      const nx = cx - pc.cx, nz = cz - pc.cz;
      if (Math.abs(nx) + Math.abs(nz) !== 1) return;
      const text = this.nameStr(WALL_WRITINGS[Math.floor(Math.random() * WALL_WRITINGS.length)]);
      const mat = new THREE.MeshBasicMaterial({ map: bloodTextTexture(text), transparent: true, opacity: 0, depthWrite: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), mat);
      const c = cellCenter(pc.cx, pc.cz);
      m.position.set(nx !== 0 ? c.x + nx * (CELL / 2 - 0.02) : px, 1.55 + (Math.random() - 0.5) * 0.3, nz !== 0 ? c.z + nz * (CELL / 2 - 0.02) : pz);
      m.rotation.y = nx === 1 ? -Math.PI / 2 : nx === -1 ? Math.PI / 2 : nz === 1 ? Math.PI : 0;
      this.scene.add(m);
      this.writings.push({ mesh: m, until: performance.now() + 9000 });
      this.audio.static(0.3, 0.06);
      return;
    }
  }

  private spawnPhantom() {
    const ld = this.lookDir();
    let best = 0;
    for (let d = 2; d < 16; d += 0.5) { const { cx, cz } = toCell(this.pos.x + ld.x * d, this.pos.z + ld.z * d); if (isSolid(cx, cz, this.world.doors)) break; best = d; }
    if (best < 7) { this.audio.fakeSteps(false); return; }
    const x = this.pos.x + ld.x * (best - 0.5), z = this.pos.z + ld.z * (best - 0.5);
    this.phantom.group.position.set(x, 0, z);
    this.phantom.group.rotation.y = Math.atan2(this.pos.x - x, this.pos.z - z);
    this.phantom.group.visible = true; this.phantomUntil = performance.now() + 1800;
    this.audio.jointCrack(x, z);
  }

  private updateDust(dt: number) {
    const p = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    const cp = this.camera.position;
    const arr = p.array as Float32Array;
    const tt = performance.now() * 0.0003;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += Math.sin(i + tt) * dt * 0.05; arr[i + 1] -= dt * 0.03;
      for (let k = 0; k < 3; k++) { const c = k === 0 ? cp.x : k === 1 ? cp.y : cp.z; if (arr[i + k] - c > 6) arr[i + k] -= 12; else if (arr[i + k] - c < -6) arr[i + k] += 12; }
      if (arr[i + 1] < 0.05) arr[i + 1] += WALL_H - 0.1;
      if (arr[i + 1] > WALL_H) arr[i + 1] -= WALL_H - 0.1;
    }
    p.needsUpdate = true;
  }

  /**
   * Jumpscare: kamera zorla ona döner → sessizlikte karanlık → yüzüne atılır, seni tutup sarsar
   * → bir anlık karanlık → çok yakından ikinci atak + beyaz flaş → yere fırlatılırsın.
   */
  private updateJumpscare(dt: number, t: number) {
    const js = this.js!;
    const prev = js.t;
    js.t += dt;
    const jm = this.jsMonster;
    const jsLight = this.camera.getObjectByName('jsLight') as THREE.PointLight;
    const a = this.audio;
    const crossed = (x: number) => prev < x && js.t >= x;
    const R = Math.random;
    const EYE = 1.6;   // yakalandığın an ayaktasın (yere düşüş sona doğru)

    if (js.fake) {
      jm.group.visible = js.t < 0.3;
      jm.update(t, dt, 0, true, true);
      this.frameFace(jm, 0, 0, -1.4);
      this.fx.set('uGlitch', 0.7); this.fx.set('uBlack', 0);
      if (js.t > 0.35) { this.js = null; jm.group.visible = false; this.fx.set('uGlitch', 0); jsLight.intensity = 0; }
      return;
    }
    // canavarın yönüne zorla dön
    if (js.t < 0.2) {
      const tgt = Math.atan2(-(this.monsterNet.x - this.pos.x), -(this.monsterNet.z - this.pos.z));
      let d = tgt - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * Math.min(1, dt * 22);
    }
    let camRoll = 0, eyeY = EYE, shake = 0.2, fov = 72, pitch = 0;
    // zaman çizelgesi: karanlık → yüzü burnunun dibinde, sessizce ağzını açar → atılır ve seni tutar
    // → sessiz karanlık → ikinci atak → yere düşüş
    // zaman çizelgesi (sürpriz önce gelir):
    //  0) bir anlık karanlık → 1) karanlıkta yüzü belli belirsiz → 2) ATILIŞ: çığlık, yakınlaşma, negatif flaş, seni tutup sarsar
    //  → 3) ölüm sessizliği, sadece kalp → 4) burnunun dibinde ikinci atak, beyaz flaş, kan → 5) yere düşüş
    const T0 = 0.08, T1 = 0.2, T2 = 0.2, T3 = 1.45, T4 = 1.78, T5 = 2.55, TE = 3.35;
    this.fx.set('uZoom', 0);
    if (js.t < T0) {
      if (crossed(0)) { a.duck(0.18); a.wetBreath(); }
      jm.group.visible = false;
      this.fx.set('uBlack', 0.97); this.fx.set('uFlash', 0); this.fx.set('uGlitch', 0);
      jsLight.intensity = 0; shake = 0.02; fov = 70;
    } else if (js.t < T1) {
      // 1) karanlıktan beliren yüz (bilinçaltı: 0.12 sn)
      if (crossed(T0)) a.reverseRise(T1 - T0 + 0.02);
      const k = (js.t - T0) / (T1 - T0);
      jm.group.visible = true;
      jm.group.rotation.set(0, 0, 0.15);
      jm.update(t, dt, 0, false, false, false, { name: 'loom', jaw: 0.2 + k * 0.5 });
      this.frameFace(jm, 0, 0.04, -1.35);
      jsLight.color.set('#bcd0ff'); jsLight.intensity = 0.6 + k * 0.8;
      this.fx.set('uBlack', 0.55 - k * 0.3); this.fx.set('uFlash', 0); this.fx.set('uGlitch', 0.05);
      shake = 0.01; fov = 68;
    } else if (js.t < T3) {
      // 2) ATILIŞ
      if (crossed(T2)) { a.megaScream(1.3, 1); a.scream(); a.monsterHowl(0.8); this.shake = 1; this.vib([200, 30, 300, 30, 200]); }
      const e = js.t - T2;
      const k = Math.min(1, e / 0.09);                     // 0.09 sn'de 1.35 m → 0.32 m
      const grab = Math.max(0, (e - 0.3) / 0.7);
      jm.group.visible = true;
      jm.group.rotation.set((R() - 0.5) * 0.06, (R() - 0.5) * 0.1, (R() - 0.5) * 0.16 + Math.sin(e * 23) * 0.05);
      jm.update(t, dt, 0, true, true, false, { name: 'loom', jaw: 1 });
      this.frameFace(jm, (R() - 0.5) * 0.05, 0.07 + Math.sin(e * 47) * 0.025 - grab * 0.02, -(1.35 - k * 0.93 - grab * 0.05));
      this.fx.set('uZoom', e < 0.16 ? 1 - e / 0.16 : 0);
      shake = 0.42 + grab * 0.25 - (e < 0.1 ? 0 : 0.1); fov = 78 - Math.min(1, e / 0.12) * 38;
      eyeY = EYE + grab * 0.25;
      pitch = grab * 0.12 + Math.sin(e * 31) * 0.06 * grab;
      // ilk kareler: negatif + kırmızı/beyaz flaş, sonra kırmızı çakmalar ve bilinçaltı negatif kareler
      const strobe = Math.floor(e * 16) % 2 === 0;
      if (e < 0.05) { this.fx.flashColor(1, 1, 1); this.fx.set('uFlash', 0.85); this.fx.set('uGlitch', 1); }
      else if (e < 0.14) { this.fx.flashColor(1, 0.02, 0.02); this.fx.set('uFlash', 0.45); this.fx.set('uGlitch', 0.9); }
      else { this.fx.flashColor(0.9, 0.02, 0.02); this.fx.set('uFlash', strobe ? 0.12 : 0.03); this.fx.set('uGlitch', R() < 0.12 ? 0.85 : 0.15); }
      this.fx.set('uBlack', 0);
      jsLight.color.set('#ffd0b0'); jsLight.intensity = R() < 0.7 ? 4.5 : 0.8;
    } else if (js.t < T4) {
      // 3) ani sessizlik ve karanlık
      if (crossed(T3)) a.duck(0.33);
      if (crossed(T3 + 0.1)) a.heartbeat(1);
      jm.group.visible = false;
      this.fx.set('uFlash', 0); this.fx.set('uGlitch', 0); this.fx.set('uBlack', 1);
      jsLight.intensity = 0; shake = 0.012; fov = 44; eyeY = EYE + 0.22;
    } else if (js.t < T5) {
      // 4) burnunun dibinde ikinci atak
      if (crossed(T4)) { a.megaScream(0.9, 0.78); a.secondShriek(); this.shake = 1.2; this.vib([80, 20, 400, 40, 600]); }
      const e = js.t - T4;
      const k = Math.min(1, e / 0.06);
      jm.group.visible = true;
      jm.group.rotation.set(0.08, 0, 0.3 + (R() - 0.5) * 0.12);
      jm.update(t, dt, 0, true, true, false, { name: 'loom', jaw: 1 });
      this.frameFace(jm, (R() - 0.5) * 0.07, 0.07, -(0.9 - k * 0.55));
      this.fx.set('uZoom', e < 0.12 ? 1 - e / 0.12 : 0);
      shake = 0.45; fov = 38;
      this.fx.flashColor(1, 1, 1);
      this.fx.set('uFlash', e < 0.07 ? 1 : e < 0.15 ? 0.35 : 0);
      this.fx.set('uBlack', 0); this.fx.set('uGlitch', e < 0.1 ? 1 : 0.15 + (R() < 0.15 ? 0.6 : 0));
      jsLight.intensity = 4;
      const f = Math.min(1, (e - 0.3) / 0.4);
      if (f > 0) { camRoll = 1.3 * f; eyeY = EYE + 0.22 - (EYE + 0.22 - 0.3) * f; pitch = -0.3 * f; }
    } else {
      // 5) yerde — kararma; sadece nefes
      jm.group.visible = false;
      camRoll = 1.3; eyeY = 0.3; shake = 0.03; fov = 50;
      this.fx.set('uFlash', 0); this.fx.set('uGlitch', R() < 0.06 ? 0.4 : 0);
      this.fx.set('uBlack', Math.min(0.85, (js.t - T5) / 0.8));
      jsLight.intensity = 0;
    }
    this.camera.position.set(this.pos.x + (R() - 0.5) * shake, eyeY + (R() - 0.5) * shake, this.pos.z);
    if (jm.group.visible) pitch += Math.atan2(this.jsFace.y - eyeY, this.jsDist) - Math.atan2(this.jsYOff, this.jsDist);
    this.camera.rotation.set(pitch + (R() - 0.5) * 0.05 * shake * 4, this.yaw + (R() - 0.5) * 0.05 * shake * 2, camRoll + (R() - 0.5) * shake * 0.3, 'YXZ');
    this.camera.fov = fov; this.camera.updateProjectionMatrix();
    this.flash.intensity = js.t > T2 && js.t < T3 && R() < 0.5 ? 30 : 0;
    if (js.t > TE) {
      this.js = null; jm.group.visible = false; this.pitch = 0;
      this.fx.set('uFlash', 0); this.fx.set('uGlitch', 0); this.fx.set('uBlack', 0); this.fx.set('uZoom', 0); jsLight.intensity = 0;
    }
  }

  /**
   * Canavarı oyuncunun önüne, ayakları yerde olacak şekilde yerleştir; yüzü -z metre önde, x kadar yanda.
   * Kamera, yüzü kadrajın ortasında (y kaydırmasıyla) tutacak şekilde yukarı bakar → yere gömülme yok.
   */
  private jsFace = new THREE.Vector3(); private jsDist = 1; private jsYOff = 0;
  private frameFace(jm: MonsterModel, x: number, y: number, z: number) {
    const d = Math.max(0.3, -z);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const jitter = jm.group.rotation.y;
    jm.group.rotation.y = Math.atan2(-fx, -fz) + jitter;
    jm.group.position.set(this.pos.x + fx * d + rx * x, 0, this.pos.z + fz * d + rz * x);
    jm.group.updateMatrixWorld(true);
    const f = (jm.face ?? jm.group).getWorldPosition(this.jsFace);
    // yüz tam hedefte olsun (yatay düzlemde kaydır)
    jm.group.position.x += this.pos.x + fx * d + rx * x - f.x; jm.group.position.z += this.pos.z + fz * d + rz * x - f.z;
    jm.group.updateMatrixWorld(true);
    (jm.face ?? jm.group).getWorldPosition(this.jsFace);
    this.jsDist = d; this.jsYOff = y;
  }

  /** Havalandırma: eğil, karanlıkta sürün, öbür uçtan çık */
  private updateVent(dt: number) {
    const v = this.vent!;
    v.t += dt;
    const DUR = 2.3;
    if (v.t < 0.45) {
      const k = v.t / 0.45;
      this.eye += (0.45 - this.eye) * Math.min(1, dt * 8);
      this.fx.set('uBlack', k * 0.95);
    } else if (v.t < 1.85) {
      this.fx.set('uBlack', 0.95 + Math.sin(v.t * 9) * 0.03);
      this.eye = 0.4;
      if (!v.done) { v.done = true; this.pos.set(v.to.x, 0, v.to.z); this.yaw = v.to.yaw; this.camYaw = v.to.yaw; this.pitch = -0.1; this.vel.set(0, 0); }
    } else {
      const k = Math.min(1, (v.t - 1.85) / (DUR - 1.85));
      this.fx.set('uBlack', 0.95 * (1 - k));
      this.eye += (EYE - this.eye) * Math.min(1, dt * 5);
    }
    this.camera.position.set(this.pos.x + Math.sin(v.t * 7) * 0.03, this.eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(v.t * 5) * 0.05, 'YXZ');
    if (v.t >= DUR) { this.vent = null; this.fx.set('uBlack', 0); }
  }

  /** Ölüyken: ayakta kalan bir arkadaşı omzunun üstünden izle */
  private updateSpectate(dt: number, t: number) {
    const alive = [...this.snapPlayers.values()].filter((p) => p.id !== this.myId && !p.dead && !p.escaped);
    const tgt = alive.length ? alive[this.specIdx % alive.length] : null;
    let tx = this.pos.x, tz = this.pos.z, tyaw = this.yaw;
    if (tgt) { const r = this.remote.get(tgt.id); tx = r ? r.m.group.position.x : tgt.x; tz = r ? r.m.group.position.z : tgt.z; tyaw = tgt.yaw; }
    // arkadan, duvara girmeyecek kadar uzakta
    let dist = 2.6;
    for (let d = 0.4; d <= 2.6; d += 0.2) { const c = toCell(tx + Math.sin(tyaw) * d, tz + Math.cos(tyaw) * d); if (isSolid(c.cx, c.cz, this.world.doors)) { dist = Math.max(0.4, d - 0.35); break; } }
    const want = new THREE.Vector3(tx + Math.sin(tyaw) * dist, tgt ? 1.95 : 2.4, tz + Math.cos(tyaw) * dist);
    if (this.specPos.lengthSq() === 0) this.specPos.copy(want);
    this.specPos.lerp(want, Math.min(1, dt * 4));
    this.camera.position.copy(this.specPos);
    this.camera.lookAt(tx, tgt ? 1.35 : 0.2, tz);
    this.camera.fov += (70 - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix();
    void t;
  }

  /** Yeni gece: herkesle birlikte baştan başla (oda sahibi / tek kişilik) */
  restart() {
    if (this.role === 'client') return;
    this.keepNet = true;
    (this.net as HostNet | null)?.broadcast({ t: 'restart' });
    this.onRestart();
  }
  get canRestart() { return this.role !== 'client'; }

  private updateLights(dt: number, t: number, mpos: THREE.Vector3, monsterActive: number) {
    const fixtures = this.level.fixtures;
    const cp = this.camera.position;
    const alarmOn = performance.now() < this.alarmUntilLocal;
    const alarmRoom = alarmOn ? this.alarmRoomLocal : '';
    const out = this.world.time < (this.world.powerOutUntil ?? 0);
    const outLeft = (this.world.powerOutUntil ?? 0) - this.world.time;
    for (const f of fixtures) {
      if (f.kind === 2) { f.level = 0; continue; }
      if (out) { const back = outLeft < 1.2 && Math.sin(t * 40 + f.phase * 5) > 0.3; f.level = back ? 0.7 : 0.14 + 0.06 * Math.sin(t * 1.7 + f.phase); { const hi = this.haloIdx.get(fixtures.indexOf(f)); if (hi !== undefined) this.halo?.set(hi, f.level); } f.panel.emissiveIntensity = f.level * 2.2; if (f.cone) f.cone.opacity = 0.055 * f.level; continue; }
      const nearMonster = monsterActive > 0 && Math.hypot(f.x - mpos.x, f.z - mpos.z) < 7;
      let lv = 1;
      if (f.kind === 1 || nearMonster) {
        const n = Math.sin(t * 4.2 + f.phase) * Math.sin(t * 2.3 + f.phase * 2) + Math.sin(t * 9 + f.phase * 3) * 0.15;
        lv = n > (nearMonster ? 0.1 : 0.55) ? 0.06 : 1;
        if (!nearMonster && Math.sin(t * 0.3 + f.phase) > 0.85) lv = 0.12;
      } else if (Math.random() < 0.003) lv = 0.4;
      if (alarmRoom && roomAt(f.x, f.z)?.id === alarmRoom) lv = 0.15;
      f.level = lv;
      { const hi = this.haloIdx.get(fixtures.indexOf(f)); if (hi !== undefined) this.halo?.set(hi, lv); }
      f.panel.emissiveIntensity = lv * 2.2;
      if (f.cone) f.cone.opacity = 0.055 * lv;
    }
    this.halo?.commit();
    const emerOn = this.world.breaker;
    const ePulse = 0.6 + Math.sin(t * 2.5) * 0.4;
    for (const e of this.level.emergency) e.mat.emissiveIntensity = emerOn ? 2.5 * ePulse : 0;
    this.poolTimer -= dt;
    if (this.poolTimer <= 0) {
      this.poolTimer = 0.25;
      type Cand = { x: number; z: number; d: number; f?: (typeof fixtures)[number]; red?: boolean; alarm?: boolean };
      const cands: Cand[] = fixtures.filter((f) => f.kind !== 2).map((f) => ({ x: f.x, z: f.z, d: Math.hypot(f.x - cp.x, f.z - cp.z), f, alarm: !!alarmRoom && roomAt(f.x, f.z)?.id === alarmRoom }));
      if (emerOn) for (const e of this.level.emergency) cands.push({ x: e.x, z: e.z, d: Math.hypot(e.x - cp.x, e.z - cp.z) + 2, red: true });
      cands.sort((a, b) => a.d - b.d);
      this.lightPool.forEach((l, i) => {
        if (i >= this.lightPool.length - this.reservedLights) return;
        const s = cands[i];
        if (s) { l.position.set(s.x, WALL_H - 0.35, s.z); l.userData.c = s; l.color.set(s.red || s.alarm ? '#ff2a18' : '#d8efe2'); } else l.userData.c = null;
      });
      const nearest = cands.find((c) => c.f);
      this.audio.setBuzz(nearest?.f ? Math.max(0, 1 - nearest.d / 6) * nearest.f.level : 0);
    }
    for (let li = 0; li < this.lightPool.length - this.reservedLights; li++) {
      const l = this.lightPool[li];
      const c = l.userData.c as { f?: { level: number }; red?: boolean; alarm?: boolean } | null;
      l.intensity = !c ? 0 : c.alarm ? (Math.sin(t * 12) > 0 ? 14 : 2) : c.red ? 6 * ePulse : c.f!.level * 11 * this.settings.brightness;
    }
  }

  private emitHud(prompt: string | null, danger: number, obj?: ReturnType<Game['objectiveInfo']>) {
    const now = performance.now();
    this.messages = this.messages.filter((m) => m.until > now);
    if (this.subtitle && now > this.subtitleUntil) this.subtitle = null;
    if (this.found && now > this.foundUntil) this.found = null;
    const w = this.world;
    let marker: HudState['marker'] = null;
    if (this.settings.guide && obj?.target && !this.cine && !w.ended && !this.downed && !this.hiddenIn) {
      const v = new THREE.Vector3(obj.target.x, obj.target.y, obj.target.z).project(this.camera);
      const behind = v.z > 1;
      let x = v.x, y = v.y;
      if (behind) { x = -x; y = -y; }
      const on = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
      let angle = 0;
      if (!on) { const m = Math.max(Math.abs(x), Math.abs(y)) || 1; angle = Math.atan2(y, x); x = (x / m) * 0.92; y = (y / m) * 0.86; }
      marker = { x: (x + 1) / 2, y: (1 - y) / 2, on, angle, dist: Math.hypot(obj.target.x - this.pos.x, obj.target.z - this.pos.z), label: obj.target.label };
    }
    let tutorial: HudState['tutorial'] = null;
    if (this.settings.tutorial && this.tutStep < TUTORIAL.length && !this.cine && !w.ended && w.stage <= 2) {
      const st = TUTORIAL[this.tutStep];
      tutorial = { text: st.text, keys: st.keys, step: this.tutStep + 1, total: TUTORIAL.length };
    }
    const nameOf = (id: string) => this.snapPlayers.get(id)?.name ?? this.lobby.find((p) => p.id === id)?.name ?? '?';
    const inCine = !!this.cine;
    const room = roomAt(this.pos.x, this.pos.z);
    const glitchObj = now < this.fakeObjUntil;
    this.onHud({
      prompt: this.fileText || this.noteOpen || inCine ? null : prompt,
      progress: this.progress,
      battery: this.battery, stamina: this.stamina, hasFl: !!w.flashlights[this.myId], flOn: this.flOn, charging: this.charging,
      zone: inCine ? '' : zoneAt(this.pos.x, this.pos.z),
      journal: this.journal && !inCine,
      objectives: this.objectives(),
      objective: !inCine && obj?.title ? { title: glitchObj ? this.fakeObj : obj.title, hint: glitchObj ? '...' : obj.hint, stage: w.stage, glitch: glitchObj } : null,
      marker, tutorial,
      cine: this.cineHud,
      messages: inCine ? [] : [...this.messages],
      subtitle: inCine ? null : this.subtitle,
      downed: this.downed && !this.dead && !this.js && !w.ended ? { bleed: Math.max(0, BLEED_OUT - (now - this.downedAt) / 1000), max: BLEED_OUT } : null,
      jumpscare: !!this.js && !this.js.fake,
      jsBlood: !!this.js && !this.js.fake && this.js.t > 1.78,
      file: this.fileText,
      note: this.noteOpen,
      found: this.found,
      ended: w.ended && this.mode === 'play' ? {
        escaped: w.ended.escaped.includes(this.myId), reason: w.ended.reason, score: this.nightScore, route: w.escapeRoute,
        escapedNames: w.ended.escaped.map(nameOf), leftNames: w.ended.left.map(nameOf), all: w.ended.left.length === 0 && w.ended.escaped.length > 0,
        time: w.ended.time, notes: w.notes.length, canRestart: this.role !== 'client', restarting: false, badges: this.nightBadges, myId: this.myId,
      } : null,
      dead: this.dead && !w.ended,
      escapedWait: this.escaped && !w.ended,
      gate: w.chainCut && !w.doors['5'] ? Math.max(0, w.gateOpenAt - w.time) : null,
      spectate: this.dead && !w.ended ? ([...this.snapPlayers.values()].filter((p) => p.id !== this.myId && !p.dead && !p.escaped)[0]?.name ?? null) : null,
      locked: this.locked || inCine,
      talking: this.talking,
      voice: !!this.voice?.stream,
      voiceMode: this.voice?.mode ?? 'open',
      talkers: this.talkers,
      micLevel: this.micLevel,
      chat: this.chat.filter((c) => now - c.at < 12000 || this.chatOpen).slice(-7),
      chatOpen: this.chatOpen,
      players: [...this.snapPlayers.values()].map((p) => ({ name: p.name, color: p.color, char: p.char ?? 0, downed: p.downed, dead: !!p.dead, escaped: p.escaped, me: p.id === this.myId, hidden: !!w.hidden[p.id] })),
      fear: this.fear,
      sanity: this.sanity,
      charName: this.lobby.find((p) => p.id === this.myId)?.name ?? this.ch.name,
      inv: { fuses: w.fuses, fuel: w.fuel, fuelPoured: w.fuelPoured, ammo: w.ammo, gun: w.gunOwner === this.myId, pills: w.pills, notes: [...w.notes], cutter: w.cutter, key: w.key, crowbar: w.crowbar },
      room: room?.timed && !inCine ? { name: room.name, time: w.roomTimers[room.id] ?? 35, max: 35 } : null,
      alarm: now < this.alarmUntilLocal && room?.id === this.alarmRoomLocal,
      hidden: this.hiddenIn ? { breath: this.breath, holding: this.holding, danger } : null,
      touch: this.touch,
      stage: w.stage,
      nearby: this.nearbyPoints(inCine || !!this.hiddenIn || this.downed || this.dead || !!this.vent),
      action: this.fileText || this.noteOpen || inCine ? null : Game.actionOf(prompt),
    });
  }

  /** Sonuca göre bitiş sinematiği */
  private endingShots(): Shot[] {
    const e = this.world.ended!;
    const nameOf = (id: string) => this.snapPlayers.get(id)?.name ?? this.lobby.find((p) => p.id === id)?.name ?? '?';
    const meEsc = e.escaped.includes(this.myId);
    const leftNames = e.left.map(nameOf);
    const escNames = e.escaped.map(nameOf);
    const solo = this.lobby.length === 1;
    const c = (cx: number, cz: number, y = 1.6) => wp(cx, cz, y);
    if (e.reason === 'wipe' && e.variant && e.variant !== 'faces') {
      const victims = this.lobby.filter((p) => e.left.includes(p.id)).map((p) => ({ id: p.id, name: nameOf(p.id), char: p.char }));
      const gen = this.items.find((i) => i.kind === 'generator');
      const fc = new THREE.Vector3(gen ? gen.x : 30, 0, gen ? gen.z : 48);
      // jeneratörün yanında açık bir nokta
      let best = fc.clone(), bd = -1;
      for (let a = 0; a < 8; a++) {
        const p = fc.clone().add(new THREE.Vector3(Math.cos(a * Math.PI / 4) * 2.6, 0, Math.sin(a * Math.PI / 4) * 2.6));
        let free = 0; for (let r = 0.5; r < 3; r += 0.5) for (let b = 0; b < 8; b++) { const cc = toCell(p.x + Math.cos(b * 0.785) * r, p.z + Math.sin(b * 0.785) * r); if (!isSolid(cc.cx, cc.cz, this.world.doors)) free++; }
        const c0 = toCell(p.x, p.z); if (isSolid(c0.cx, c0.cz, this.world.doors)) continue;
        if (free > bd) { bd = free; best = p; }
      }
      return deathShots(e.variant, {
        scene: this.scene, camera: this.camera, monster: this.monster, audio: this.audio, fx: this.fx,
        victims, myId: this.myId, fuelCenter: best, setSplat: (v) => { this.splat = v; }, bank: this.lightBank,
      });
    }
    if (e.reason === 'wipe') {
      // Nöbetçi yerdekilerin arasında dolaşır, sonra kameraya (sana) eğilir
      const px = this.pos.x, pz = this.pos.z;
      let best: [number, number] = [1, 0], bestD = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        let d = 0; for (let k = 0.5; k < 9; k += 0.5) { const cc = toCell(px + dx * k, pz + dz * k); if (isSolid(cc.cx, cc.cz, this.world.doors)) break; d = k; }
        if (d > bestD) { bestD = d; best = [dx, dz]; }
      }
      const far = Math.max(2.5, bestD - 0.5);
      const mx = (k: number) => (px + best[0] * k) / CELL - 0.5, mz = (k: number) => (pz + best[1] * k) / CELL - 0.5;
      const yaw = Math.atan2(-best[0], -best[1]);
      const cam = (h: number, look: number): Shot['cam'] => ({ from: [px - best[0] * 0.3, h, pz - best[1] * 0.3], to: [px - best[0] * 0.2, h + 0.05, pz - best[1] * 0.2], lookFrom: [px + best[0] * 4, look, pz + best[1] * 4], lookTo: [px + best[0] * 4, look + 0.1, pz + best[1] * 4], fov: 58, roll: 0.35 });
      void yaw;
      const shots: Shot[] = [
        { dur: 2.2, black: true, title: solo ? 'YERE DÜŞTÜN' : 'AYAKTA KİMSE KALMADI', type: true, sfx: ['drone', 'heartbeat'] },
        { dur: 5.2, cam: cam(0.35, 1.0), monster: { from: [mx(far), mz(far)], to: [mx(1.6), mz(1.6)], speed: 1.1, agitated: true }, caption: solo ? 'Fener elinden kayıp gitti. Ayak sesleri yaklaşıyor.' : 'Herkes yerde. Nöbetçi aranızda geziniyor... birini seçiyor.', sfx: ['moan'] },
        { dur: 1.7, cam: { from: [px, 0.4, pz], to: [px, 0.5, pz], lookFrom: [px + best[0] * 0.9, 1.75, pz + best[1] * 0.9], lookTo: [px + best[0] * 0.9, 1.9, pz + best[1] * 0.9], fov: 40, shake: 1, roll: 0.2 },
          monster: { from: [mx(1.05), mz(1.05)], to: [mx(0.95), mz(0.95)], speed: 0, agitated: true, scare: true, faceCam: true }, glitch: 0.85, flash: true, sfx: ['scream'] },
        { dur: 4.2, black: true, title: solo ? 'ÖLDÜN' : 'HEPİNİZ ÖLDÜNÜZ', sub: 'Gece yeniden başlıyor...', sfx: ['boom', 'droneOff'] },
      ];
      if (e.variant === 'faces') {
        // yüzler: göğsündeki kurban yüzlerine sizinkiler eklenir
        const all = e.left.map(nameOf);
        const mxw = px + best[0] * 1.15, mzw = pz + best[1] * 1.15;
        shots.splice(3, 1,
          { dur: 6.0, caption: 'Göğsündeki yüzler kıpırdıyordu. Aralarında yenileri vardı... sizinkiler.', sfx: ['moan'],
            act: (k, dt, t, started) => {
              const m = this.monster; m.group.visible = true; m.group.position.set(mxw, 0, mzw);
              m.group.rotation.set(0, Math.atan2(px - mxw, pz - mzw), 0); m.update(t, dt, 0, false, false);
              const d = 1.0 - k * 0.5;
              m.group.updateMatrixWorld(true);
              const fy = m.face ? m.face.getWorldPosition(new THREE.Vector3()).y : 2.2;
              const cy = fy - 0.38 - k * 0.1;   // göğüs hizası
              this.camera.position.set(mxw - best[0] * d + (Math.random() - 0.5) * 0.004, cy + 0.05, mzw - best[1] * d);
              this.camera.lookAt(mxw, cy, mzw);
              // yerde düşmüş fenerin titrek ışığı göğsü aydınlatır
              if (!this.chestLight) this.chestLight = this.lightBank.take('#ffe6c0', 4, 1.5);
              this.chestLight.position.set(mxw - best[0] * 0.5, cy - 0.5, mzw - best[1] * 0.5);
              this.chestLight.intensity = 5 + Math.random() * 1.5; this.camera.fov = 50; this.camera.updateProjectionMatrix();
              if (started) all.forEach((n, i) => setTimeout(() => this.audio.whisperName(n), 600 + i * 1300));
              this.fx.set('uBlack', k > 0.85 ? (k - 0.85) / 0.15 : 0.1);
            } },
          { dur: 4.2, black: true, title: solo ? 'ONA KATILDIN' : 'ONA KATILDINIZ', sub: 'Gece yeniden başlıyor...', sfx: ['boom', 'droneOff'] });
      }
      return shots;
    }
    // kaçış: avludan ana kapıya bakış — Nöbetçi eşikte durur
    const shots: Shot[] = [
      { dur: 4.2, hidePlayers: false, cam: { from: c(45.6, 19.2, 1.5), to: c(44.6, 19.1, 1.55), lookFrom: c(41, 19, 1.6), lookTo: c(41, 19, 1.5), fov: 55 },
        monster: { from: [37.5, 19], to: [40.3, 19], speed: 2.6, agitated: true }, caption: meEsc ? 'Arkandaki kapıdan bir şey koşarak geliyor...' : `${escNames.join(', ')} kapıdan çıktı...`, sfx: ['stinger'] },
      { dur: 4.0, cam: { from: c(43.2, 18.4, 1.3), to: c(43.0, 18.5, 1.35), lookFrom: c(41.2, 19, 2.0), lookTo: c(41.2, 19, 2.05), fov: 40, shake: 0.2 },
        monster: { from: [40.5, 19], to: [40.5, 19], speed: 0, agitated: true, faceCam: true }, caption: '...ama eşiği geçemedi. Ay ışığına dokunamıyor.', sfx: ['moan'] },
      { dur: 4.5, cam: { from: c(46.5, 21.5, 1.7), to: c(46.6, 21.6, 2.4), lookFrom: c(41, 19, 1.5), lookTo: c(41, 19, 2.2), fov: 60 },
        monster: { from: [40.4, 19], to: [37, 19], speed: 1.2, agitated: false }, caption: e.left.length ? `İçeride kalanlar: ${leftNames.join(', ')}. Ağzı onların adlarını tekrarlıyor.` : 'Sesler sustu. Arkanızda yalnızca karanlık bir bina var.', sfx: ['drone'] },
      { dur: 5.5, black: true, title: meEsc ? (e.left.length ? 'KAÇTIN' : solo ? 'KAÇTIN' : 'HEPİNİZ KAÇTINIZ') : 'GERİDE KALDIN', sub: meEsc ? (e.left.length ? 'Ama döngü kırılmadı. Birileri hâlâ içeride.' : 'Çamlıca Sanatoryumu arkanda kaldı... bu gece.') : 'Nöbetçi artık senin sesinle konuşuyor.', sfx: ['boom', 'droneOff'] },
    ];
    return shots;
  }

  /** Yakındaki etkileşimli nesnelerin ekran konumları (modern etkileşim noktaları) */
  private nearbyPoints(off: boolean): HudState['nearby'] {
    if (off || this.world.ended) return [];
    const out: HudState['nearby'] = [];
    const v = new THREE.Vector3();
    for (const it of this.items) {
      const d = Math.hypot(it.x - this.pos.x, it.z - this.pos.z);
      if (d > 3.4 || !promptFor(it, this.world, this.myId)) continue;
      v.set(it.x, it.y + 0.05, it.z).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) continue;
      out.push({ x: (v.x + 1) / 2, y: (1 - v.y) / 2, active: it.id === this.curTargetId });
      if (out.length >= 6) break;
    }
    return out;
  }

  /** İstemdeki eylemden kısa etiket (mobil ana buton) */
  static actionOf(p: string | null): string | null {
    if (!p) return null;
    const t = p.toLocaleLowerCase('tr-TR');
    if (t.includes('kaldır')) return 'KALDIR';
    if (t.includes('fenerini al')) return 'AL';
    if (t.includes('havalandırma')) return 'SÜRÜN';
    if (t.includes('zinciri kes')) return 'KES';
    if (t.includes('ara')) return 'ARA';
    if (t.includes('saklan')) return 'SAKLAN';
    if (t.includes('çık')) return 'ÇIK';
    if (t.includes('oku')) return 'OKU';
    if (t.includes('indir')) return 'İNDİR';
    if (t.includes('tak')) return 'TAK';
    if (t.includes('dök') || t.includes('doldur')) return 'DÖK';
    if (t.includes('çalıştır')) return 'ÇALIŞTIR';
    return 'BAK';
  }

  private vib(p: number | number[]) { if (this.touch && this.settings.vibration !== false) try { navigator.vibrate?.(p); } catch { /* yok */ } }

  /** Oyun sırasında ayarları anında uygula */
  applySettings(s: Settings) {
    this.settings = s; this.buildKeymap();
    this.voice?.setMode(s.voiceMode ?? 'open');
    this.audio.setVolume(s.volume);
    this.audio.setMix(s.musicVol ?? 0.8, s.sfxVol ?? 1);
    this.renderer.toneMappingExposure = 1.2 * s.brightness;
  }

  readNote(n: number) { const nt = NOTES[n]; if (nt) { this.noteOpen = { title: this.nameStr(nt.title), body: this.nameStr(nt.body) }; this.journal = false; } }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown); window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('contextmenu', this.preventCtx);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    if (document.pointerLockElement) document.exitPointerLock();
    this.audio.stopAll();
    if (!this.keepNet) { this.voice?.stop(); this.net?.close(); }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** ağ görüntüsü: alındığı yerel zaman + konum */
interface Snap { t: number; x: number; z: number; yaw: number }
const INTERP_DELAY = 110;   // ms — bir sonraki paket gelmeden önce bile akıcı
function pushSnap(buf: Snap[], x: number, z: number, yaw: number) {
  const t = performance.now();
  const last = buf[buf.length - 1];
  if (last && Math.hypot(x - last.x, z - last.z) > 4) buf.length = 0;   // ışınlanma (havalandırma, yeniden başlama)
  buf.push({ t, x, z, yaw });
  while (buf.length > 12) buf.shift();
}
function sampleSnap(buf: Snap[]): { x: number; z: number; yaw: number } | null {
  if (!buf.length) return null;
  const rt = performance.now() - INTERP_DELAY;
  if (buf.length === 1 || rt <= buf[0].t) return buf[0];
  for (let i = buf.length - 1; i > 0; i--) {
    const a = buf[i - 1], b = buf[i];
    if (rt >= a.t) {
      if (rt > b.t) {
        // paket gecikti: en fazla 150 ms ileri tahmin
        const dt = Math.min(150, rt - b.t) / Math.max(1, b.t - a.t);
        return { x: b.x + (b.x - a.x) * dt, z: b.z + (b.z - a.z) * dt, yaw: b.yaw };
      }
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      let dy = b.yaw - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + dy * k };
    }
  }
  return buf[0];
}
