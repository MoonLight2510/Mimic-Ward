/** ölüm sonu senaryoları: morg fırını, testere, benzin, yüzler */
export type DeathVariant = 'morgue' | 'saw' | 'fuel' | 'faces';
// Ortak durum tipleri + ağ protokolü

export const PLAYER_COLORS = ['#7fa7c9', '#c98f7f', '#8fc97f', '#c9b97f'];

export interface PlayerNet {
  id: string;
  name: string;
  color: number;
  char: number;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  fl: boolean;
  run: boolean;
  crouch: boolean;
  moving: boolean;
  holding: boolean;   // dolapta nefes tutuyor
  downed: boolean;
  downedAt: number;
  dead: boolean;      // kanayarak öldü — oyun sonuna kadar izler
  escaped: boolean;
  bot?: boolean;
}

export type MonsterMode = 'patrol' | 'search' | 'investigate' | 'chase' | 'retreat' | 'hunt' | 'idle' | 'stunned';
export interface MonsterNet { x: number; z: number; yaw: number; mode: MonsterMode; speed: number }

export type ItemType = 'flashlight' | 'fuse' | 'fuel' | 'gun' | 'ammo' | 'battery' | 'pill' | 'note' | 'cutter' | 'key' | 'crowbar' | '';

export interface WorldState {
  stage: number;               // 1 koğuş · 2 sigortalar · 3 kazan dairesi · 4 doğu kanadı/kaçış · 5 bitti
  doors: Record<string, boolean>;
  flashlights: Record<string, boolean>;
  fileRead: boolean;
  breaker: boolean;
  opened: Record<string, ItemType>;   // açılmış kaplar → içindeki (herkes görür)
  taken: Record<string, boolean>;     // içinden alınmış kaplar
  key: number;                        // güvenlik odası anahtarı
  crowbar: number;                    // levye (kanalizasyon ızgarası)
  sewerOpen: boolean;                 // ızgara söküldü → kanalizasyondan kaçış
  escapeRoute?: 'gate' | 'sewer';
  fuses: number;
  fuel: number;
  fuelPoured: number;
  fusesInstalled: boolean;
  generator: boolean;
  gunOwner: string;
  ammo: number;
  pills: number;
  notes: number[];
  hidden: Record<string, string>;     // oyuncu → dolap
  roomTimers: Record<string, number>;
  alarmRoom: string;
  alarmUntil: number;
  cutter: number;              // zincir makası
  chainCut: boolean;
  gateOpenAt: number;          // ana kapı motoru bitince açılır
  stunUntil: number;
  /** elektrik kesintisi bu zamana kadar sürer */
  powerOutUntil: number;
  monsterKind: MonsterKind;
  ended: null | { reason: 'escape' | 'wipe'; escaped: string[]; left: string[]; time: number; variant?: DeathVariant };
  time: number;
}

export interface LobbyPlayer { id: string; name: string; color: number; char: number; bot?: boolean; ready?: boolean; outfit?: string }
export type Difficulty = 'easy' | 'normal' | 'hard';
/** canavar türü: dengeli · sağır ama keskin gözlü · kör ama keskin kulaklı */
export type MonsterKind = 'normal' | 'deaf' | 'blind';
export interface RoomInfo { name: string; diff: Difficulty; monster?: MonsterKind }
export const MONSTER_KINDS: [MonsterKind, string, string, string][] = [
  ['normal', 'Nöbetçi', '👁👂', 'Dengeli: görür ve duyar.'],
  ['deaf', 'Sağır Gözcü', '👁', 'Hiçbir sesi duymaz ama çok uzağı, karanlıkta bile görür. Fenerini kapat, gölgede kal. Dolapta nefes tutmana gerek yok.'],
  ['blind', 'Kör Dinleyici', '👂', 'Hiç göremez ama adımını, nefesini ve sesini duvar arkasından duyar. Koşma, konuşma; çömelip yavaş yürü.'],
];
export interface ChatMsg { id: string; name: string; color: number; text: string; sys?: boolean }

export type GameEvent =
  | { e: 'jumpscare'; pid: string }
  | { e: 'opened'; pid: string; id: string; item: ItemType }
  | { e: 'stairs'; pid: string; x: number; z: number; yaw: number; down: boolean }
  | { e: 'revived'; pid: string; by: string }
  | { e: 'respawn'; pid: string; x: number; z: number }
  | { e: 'msg'; text: string; tone?: 'info' | 'warn' | 'radio' }
  | { e: 'sound'; s: 'door' | 'pickup' | 'breaker' | 'generator' | 'elevator' | 'fusebox' | 'locked' | 'pour' | 'locker' | 'open' | 'vent' | 'chain' | 'stairs' | 'grate'; x: number; z: number }
  | { e: 'mimic'; x: number; z: number; name: string; text: string; target: string; pa: boolean; who?: string }
  | { e: 'file'; pid: string }
  | { e: 'found'; pid: string; id: string; item: ItemType; note?: number }
  | { e: 'hide'; pid: string; locker: string; x: number; z: number; yaw: number }
  | { e: 'unhide'; pid: string; x: number; z: number; yaw: number }
  | { e: 'shot'; pid: string; x: number; z: number; hit: boolean }
  | { e: 'alarm'; room: string; x: number; z: number }
  | { e: 'pill'; pid: string }
  | { e: 'died'; pid: string }
  | { e: 'escaped'; pid: string }
  | { e: 'vent'; pid: string; x: number; z: number; yaw: number }
  | { e: 'gate'; x: number; z: number }
  | { e: 'power'; on: boolean }
  | { e: 'thunder'; power: number; delay: number };

export type ToHost =
  | { t: 'hello'; name: string; char: number; outfit?: string }
  | { t: 'char'; char: number; outfit?: string }
  | { t: 'state'; p: Pick<PlayerNet, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'fl' | 'run' | 'crouch' | 'moving' | 'holding'> }
  | { t: 'interact'; id: string }
  | { t: 'revive'; target: string }
  | { t: 'shoot'; yaw: number; pitch: number }
  | { t: 'pill' }
  | { t: 'chat'; text: string }
  | { t: 'ready'; on: boolean }
  /** mikrofonla konuşuldu (canavar duyar); 0..1 ses yüksekliği */
  | { t: 'voice'; level: number };

export type ToClient =
  | { t: 'welcome'; you: string; color: number }
  | { t: 'lobby'; players: LobbyPlayer[] }
  | { t: 'start'; players: LobbyPlayer[]; room?: RoomInfo }
  | { t: 'chat'; msg: ChatMsg }
  | { t: 'room'; room: RoomInfo }
  | { t: 'snap'; players: PlayerNet[]; monster: MonsterNet; world: WorldState }
  | { t: 'ev'; ev: GameEvent }
  | { t: 'full' }
  | { t: 'restart' }
  | { t: 'bye' }
  | { t: 'ping' };
