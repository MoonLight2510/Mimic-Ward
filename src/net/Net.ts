// PeerJS (WebRTC) tabanlı host-client oturumu.
// Vercel statik barındırmada sunucu gerektirmez: sinyalleşme için PeerJS cloud
// (veya VITE_SIGNAL_SERVER ile kendi sunucunuz) kullanılır, oyun verisi P2P akar.
import Peer, { type DataConnection, type MediaConnection, type PeerOptions } from 'peerjs';
import type { ToClient, ToHost } from '../game/types';

const PREFIX = 'mimicward-';

function peerOptions(): PeerOptions {
  const opts: PeerOptions = { debug: 1 };
  const sig = (import.meta.env.VITE_SIGNAL_SERVER as string | undefined)?.trim();
  if (sig) {
    try {
      const u = new URL(sig);
      opts.host = u.hostname;
      opts.port = u.port ? Number(u.port) : (u.protocol === 'wss:' || u.protocol === 'https:' ? 443 : 80);
      opts.secure = u.protocol === 'wss:' || u.protocol === 'https:';
      opts.path = u.pathname || '/';
    } catch { console.warn('VITE_SIGNAL_SERVER geçersiz, PeerJS cloud kullanılıyor'); }
  }
  const ice = (import.meta.env.VITE_ICE_SERVERS as string | undefined)?.trim();
  const iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  if (ice) { try { iceServers.push(...JSON.parse(ice)); } catch { console.warn('VITE_ICE_SERVERS JSON değil'); } }
  opts.config = { iceServers };
  return opts;
}

export function makeRoomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

type Handler<T> = (from: string, msg: T) => void;

export class HostNet {
  peer!: Peer;
  conns = new Map<string, DataConnection>();
  onMessage: Handler<ToHost> = () => {};
  onJoin: (id: string) => void = () => {};
  onLeave: (id: string) => void = () => {};
  onCall: (call: MediaConnection) => void = () => {};

  open(code: string): Promise<string> {
    return new Promise((res, rej) => {
      this.peer = new Peer(PREFIX + code, peerOptions());
      const to = setTimeout(() => rej(new Error('Sinyal sunucusuna bağlanılamadı (zaman aşımı).')), 12000);
      this.peer.on('open', (id) => {
        clearTimeout(to); res(id);
        // oyuncular odanın hâlâ açık olduğunu anlasın
        this.hb = window.setInterval(() => this.broadcast({ t: 'ping' }), 2000);
        window.addEventListener('pagehide', this.bye);
      });
      this.peer.on('error', (e) => { clearTimeout(to); rej(e); });
      this.peer.on('call', (c) => this.onCall(c));
      this.peer.on('connection', (c) => {
        c.on('open', () => { this.conns.set(c.peer, c); this.onJoin(c.peer); });
        c.on('data', (d) => this.onMessage(c.peer, d as ToHost));
        const leave = () => { if (this.conns.delete(c.peer)) this.onLeave(c.peer); };
        c.on('close', leave); c.on('error', leave);
      });
    });
  }
  send(id: string, m: ToClient) { const c = this.conns.get(id); if (c?.open) c.send(m); }
  broadcast(m: ToClient) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  private hb = 0;
  /** oda sahibi çıkıyor: herkese haber ver */
  private bye = () => { try { this.broadcast({ t: 'bye' }); } catch { /* */ } };
  close() {
    clearInterval(this.hb); window.removeEventListener('pagehide', this.bye);
    this.bye();
    const p = this.peer; setTimeout(() => p?.destroy(), 250);   // mesaj gitsin
  }
}

export class ClientNet {
  peer!: Peer;
  conn!: DataConnection;
  onMessage: (m: ToClient) => void = () => {};
  onClose: () => void = () => {};
  onCall: (call: MediaConnection) => void = () => {};

  join(code: string): Promise<string> {
    return new Promise((res, rej) => {
      this.peer = new Peer(peerOptions());
      const to = setTimeout(() => rej(new Error('Odaya bağlanılamadı. Kodu kontrol et.')), 15000);
      this.peer.on('error', (e: any) => {
        clearTimeout(to);
        rej(new Error(e?.type === 'peer-unavailable' ? 'Bu kodla bir oda bulunamadı.' : String(e?.message ?? e)));
      });
      this.peer.on('call', (c) => this.onCall(c));
      this.peer.on('open', (myId) => {
        this.conn = this.peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
        this.conn.on('open', () => {
          clearTimeout(to); res(myId);
          this.last = performance.now();
          // oda sahibinden 7 sn ses çıkmazsa oda kapanmış say
          this.wd = window.setInterval(() => { if (performance.now() - this.last > 7000) this.lost(); }, 1000);
        });
        this.conn.on('data', (d) => {
          this.last = performance.now();
          const m = d as ToClient;
          if (m.t === 'bye') { this.lost(); return; }
          if (m.t === 'ping') return;
          this.onMessage(m);
        });
        this.conn.on('close', () => this.lost());
      });
    });
  }
  send(m: ToHost) { if (this.conn?.open) this.conn.send(m); }
  private last = 0; private wd = 0; private done = false;
  private lost() { if (this.done) return; this.done = true; clearInterval(this.wd); this.onClose(); }
  close() { this.done = true; clearInterval(this.wd); this.peer?.destroy(); }
}

/** Basit telsiz (sesli sohbet): herkes herkese medya çağrısı açar. */
export class Voice {
  stream: MediaStream | null = null;
  private audios = new Map<string, HTMLAudioElement>();
  constructor(private peer: Peer) {}
  async enable() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.setTalking(false);
  }
  setTalking(on: boolean) { this.stream?.getAudioTracks().forEach((t) => (t.enabled = on)); }
  call(peerId: string) {
    if (!this.stream) return;
    const c = this.peer.call(peerId, this.stream);
    this.attach(c);
  }
  answer(c: MediaConnection) {
    c.answer(this.stream ?? undefined);
    this.attach(c);
  }
  private attach(c: MediaConnection) {
    c.on('stream', (s) => {
      let a = this.audios.get(c.peer);
      if (!a) { a = new Audio(); a.autoplay = true; this.audios.set(c.peer, a); }
      a.srcObject = s;
      a.play().catch(() => {});
    });
  }
  setVolume(v: number) { this.audios.forEach((a) => (a.volume = v)); }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.audios.forEach((a) => a.pause()); }
}
