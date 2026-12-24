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
        this.conn = this.peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
        this.conn.on('open', () => {
          clearTimeout(to); res(myId);
          this.last = performance.now();
          // oda sahibinden 7 sn ses çıkmazsa oda kapanmış say
          let lastCheck = performance.now();
          this.wd = window.setInterval(() => {
            const now = performance.now();
            // sekme/işlemci donduysa (kontrol geç kaldıysa) bu kopma sayılmaz
            if (now - lastCheck > 2500) this.last = now;
            lastCheck = now;
            if (now - this.last > 7000) this.lost();
          }, 1000);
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

/**
 * Sesli sohbet: herkes herkese medya çağrısı açar.
 * - Açık mikrofon (konuşunca iletilir) ya da bas-konuş.
 * - Uzaktaki oyuncunun sesi mesafeye göre kısılır (oyun ayarlar).
 * - Konuşanlar ve kendi ses seviyen ölçülür (canavar duyar, ekranda gösterilir).
 */
export class Voice {
  stream: MediaStream | null = null;
  mode: 'open' | 'ptt' = 'open';
  private ptt = false;
  private ctx: AudioContext | null = null;
  private myAn: AnalyserNode | null = null;
  private peers = new Map<string, { a: HTMLAudioElement; g: GainNode; an: AnalyserNode; c: MediaConnection }>();
  private calling = new Set<string>();
  private buf = new Uint8Array(512);
  constructor(private peer: Peer) {}
  async enable(mode: 'open' | 'ptt' = 'open') {
    this.mode = mode;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.ctx ??= new AudioContext({ latencyHint: 'playback' });
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.myAn = this.ctx.createAnalyser(); this.myAn.fftSize = 512; src.connect(this.myAn);
    this.apply();
  }
  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {}); }
  /** bas-konuş tuşu */
  setTalking(on: boolean) { this.ptt = on; this.apply(); }
  setMode(m: 'open' | 'ptt') { this.mode = m; this.apply(); }
  private apply() {
    const on = this.mode === 'open' || this.ptt;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = on));
  }
  /** iletilen ses var mı (açık mikrofonda eşik) */
  get transmitting() { return this.mode === 'open' || this.ptt; }
  private rms(an: AnalyserNode) {
    an.getByteTimeDomainData(this.buf);
    let s = 0; for (let i = 0; i < this.buf.length; i++) { const v = (this.buf[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / this.buf.length);
  }
  /** kendi mikrofon seviyen 0..1 (iletmiyorsan 0) */
  myLevel() { if (!this.myAn || !this.transmitting) return 0; return Math.min(1, this.rms(this.myAn) * 6); }
  /** konuşan oyuncular: id → 0..1 */
  levels(): Map<string, number> {
    const m = new Map<string, number>();
    for (const [id, p] of this.peers) m.set(id, Math.min(1, this.rms(p.an) * 6));
    return m;
  }
  /** bu oyuncularla bağlantı kur (eksik olanları ara; çift arama olmasın diye küçük kimlik arar) */
  ensure(myId: string, ids: string[]) {
    if (!this.stream) return;
    for (const id of ids) if (id !== myId && !this.sent.has(id) && !this.calling.has(id)) this.call(id);
  }
  private sent = new Set<string>();
  call(peerId: string) {
    if (!this.stream) return;
    this.calling.add(peerId); this.sent.add(peerId);
    const c = this.peer.call(peerId, this.stream);
    this.attach(c);
  }
  answer(c: MediaConnection) {
    c.answer(this.stream ?? undefined);
    if (this.stream) this.sent.add(c.peer);
    this.attach(c);
  }
  private attach(c: MediaConnection) {
    c.on('stream', (s) => {
      if (!this.ctx) this.ctx = new AudioContext({ latencyHint: 'playback' });
      const old = this.peers.get(c.peer); if (old) { old.a.pause(); old.g.disconnect(); }
      // Chrome: uzak WebRTC sesinin akması için sessiz bir <audio> öğesine bağlı olmalı
      const a = new Audio(); a.muted = true; a.srcObject = s; a.play().catch(() => {});
      const src = this.ctx.createMediaStreamSource(s);
      const g = this.ctx.createGain(); g.gain.value = 1;
      const an = this.ctx.createAnalyser(); an.fftSize = 512;
      src.connect(an); src.connect(g).connect(this.ctx.destination);
      this.peers.set(c.peer, { a, g, an, c });
      this.calling.delete(c.peer);
    });
    c.on('close', () => { const p = this.peers.get(c.peer); if (p && p.c === c) { p.a.pause(); p.g.disconnect(); this.peers.delete(c.peer); } this.calling.delete(c.peer); });
    c.on('error', () => this.calling.delete(c.peer));
  }
  /** oyuncu başına ses (mesafe) */
  setPeerVolume(id: string, v: number) { const p = this.peers.get(id); if (p && this.ctx) p.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  setVolume(v: number) { this.peers.forEach((p) => p.g.gain.setValueAtTime(v, this.ctx!.currentTime)); }
  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.peers.forEach((p) => { p.a.pause(); p.c.close(); });
    this.peers.clear(); this.ctx?.close().catch(() => {});
  }
}
