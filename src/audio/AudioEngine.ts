// Tamamen Web Audio API ile sentezlenen ses motoru (harici dosya yok)

export class AudioEngine {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  amb: GainNode;
  private white: AudioBuffer;
  private brown: AudioBuffer;
  private buzzGain!: GainNode;
  private breathGain!: GainNode;
  private breathPanner!: PannerNode;
  private breathFilter!: BiquadFilterNode;
  private genGain: GainNode | null = null;
  private crankGain!: GainNode;
  private started = false;

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    // hafif kompresör: çığlık patlamasın
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4;
    this.sfx = this.ctx.createGain(); this.amb = this.ctx.createGain();
    this.sfx.connect(comp); this.amb.connect(comp); comp.connect(this.master);
    this.white = this.makeNoise(false);
    this.brown = this.makeNoise(true);
  }

  private makeNoise(brown: boolean) {
    const len = this.ctx.sampleRate * 3;
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }

  setVolume(v: number) { this.master.gain.value = v; }
  get now() { return this.ctx.currentTime; }
  resume() { if (this.ctx.state !== 'running') this.ctx.resume(); }

  private noiseSrc(brown = false, loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brown : this.white; s.loop = loop;
    s.loopStart = Math.random(); // farklı başlangıç
    return s;
  }

  panner(x: number, y: number, z: number, ref = 2) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
    p.refDistance = ref; p.rolloffFactor = 1.3; p.maxDistance = 80;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    p.connect(this.sfx);
    return p;
  }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.now;
      l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
    } else {
      (l as any).setPosition(x, y, z); (l as any).setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Ambiyans katmanlarını başlat */
  startAmbience() {
    if (this.started) return;
    this.started = true;
    const c = this.ctx;
    // uğultu
    const hum = this.noiseSrc(true); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140;
    const hg = c.createGain(); hg.gain.value = 0.35; hum.connect(lp).connect(hg).connect(this.amb); hum.start();
    for (const f of [50, 100, 150]) {
      const o = c.createOscillator(); o.frequency.value = f; const g = c.createGain(); g.gain.value = f === 50 ? 0.03 : 0.012;
      o.connect(g).connect(this.amb); o.start();
    }
    // rüzgâr
    const wind = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.8;
    const wg = c.createGain(); wg.gain.value = 0.04;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 0.035;
    lfo.connect(lg).connect(wg.gain);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.11; const lg2 = c.createGain(); lg2.gain.value = 250;
    lfo2.connect(lg2).connect(bp.frequency);
    wind.connect(bp).connect(wg).connect(this.amb); wind.start(); lfo.start(); lfo2.start();
    // floresan cızırtısı (yakındaki lambaya göre game ayarlar)
    const saw = c.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = 120;
    const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 2400; bf.Q.value = 3;
    this.buzzGain = c.createGain(); this.buzzGain.gain.value = 0;
    saw.connect(bf).connect(this.buzzGain).connect(this.amb); saw.start();
    // canavar nefesi (sürekli, konumsal)
    const br = this.noiseSrc(); this.breathFilter = c.createBiquadFilter(); this.breathFilter.type = 'bandpass';
    this.breathFilter.frequency.value = 700; this.breathFilter.Q.value = 2.5;
    const env = c.createGain(); env.gain.value = 0;
    const blfo = c.createOscillator(); blfo.frequency.value = 0.45; const blg = c.createGain(); blg.gain.value = 0.5;
    const bias = c.createConstantSource(); bias.offset.value = 0.5;
    blfo.connect(blg).connect(env.gain); bias.connect(env.gain); blfo.start(); bias.start();
    this.breathGain = c.createGain(); this.breathGain.gain.value = 0;
    this.breathPanner = this.panner(0, 1.6, 0, 3);
    br.connect(this.breathFilter).connect(env).connect(this.breathGain).connect(this.breathPanner); br.start();
    // şarj krank sesi
    const cr = c.createOscillator(); cr.type = 'square'; cr.frequency.value = 55;
    const crf = c.createBiquadFilter(); crf.type = 'bandpass'; crf.frequency.value = 900;
    this.crankGain = c.createGain(); this.crankGain.gain.value = 0;
    const crl = c.createOscillator(); crl.frequency.value = 9; const crlg = c.createGain(); crlg.gain.value = 40;
    crl.connect(crlg).connect(cr.frequency); crl.start();
    cr.connect(crf).connect(this.crankGain).connect(this.sfx); cr.start();
    this.scheduleDrips();
  }

  private scheduleDrips() {
    const drip = () => {
      const x = (Math.random() - 0.5) * 30, z = (Math.random() - 0.5) * 30;
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      const t = this.now; const f = 900 + Math.random() * 900;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.4, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, x / 15));
      o.connect(g).connect(p).connect(this.amb); o.start(t); o.stop(t + 0.2);
      void z;
      setTimeout(drip, 2500 + Math.random() * 7000);
    };
    setTimeout(drip, 2000);
  }

  setBuzz(v: number) { this.buzzGain?.gain.setTargetAtTime(v * 0.025, this.now, 0.05); }
  setCrank(on: boolean) { this.crankGain?.gain.setTargetAtTime(on ? 0.05 : 0, this.now, 0.05); }

  setMonster(x: number, z: number, intensity: number, agitated: boolean) {
    if (!this.breathPanner) return;
    const t = this.now;
    this.breathPanner.positionX.setTargetAtTime(x, t, 0.05);
    this.breathPanner.positionZ.setTargetAtTime(z, t, 0.05);
    this.breathGain.gain.setTargetAtTime(intensity * (agitated ? 0.9 : 0.5), t, 0.2);
    this.breathFilter.frequency.setTargetAtTime(agitated ? 1100 : 600, t, 0.3);
  }

  private env(g: GainNode, t: number, peak: number, a: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private burst(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, peak: number, q = 1) {
    const s = this.noiseSrc(false, true); const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); this.env(g, t, peak, 0.005, dur);
    s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }

  private tone(dest: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number) {
    const o = this.ctx.createOscillator(); o.type = type; const g = this.ctx.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    this.env(g, t, peak, 0.005, dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  footstep(run: boolean, crouch: boolean) {
    const t = this.now; const v = crouch ? 0.05 : run ? 0.32 : 0.16;
    this.burst(this.sfx, t, 0.07, 'bandpass', 1500 + Math.random() * 800, v, 1.2);
    this.tone(this.sfx, t, 'sine', 120, 60, 0.08, v * 0.8);
  }

  remoteStep(x: number, z: number, run: boolean) {
    const p = this.panner(x, 0.1, z, 2); const t = this.now;
    this.burst(p, t, 0.07, 'bandpass', 1400, run ? 0.4 : 0.2, 1.2);
    setTimeout(() => p.disconnect(), 400);
  }

  monsterStep(x: number, z: number, heavy: number) {
    const p = this.panner(x, 0.2, z, 3); const t = this.now;
    this.tone(p, t, 'sine', 90, 35, 0.25, 0.5 * heavy);
    this.burst(p, t, 0.12, 'lowpass', 600, 0.4 * heavy);
    setTimeout(() => p.disconnect(), 600);
  }

  jointCrack(x: number, z: number) {
    const p = this.panner(x, 1.6, z, 2); const t = this.now;
    const n = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) this.burst(p, t + i * (0.03 + Math.random() * 0.05), 0.02, 'highpass', 2500 + Math.random() * 3000, 0.5);
    setTimeout(() => p.disconnect(), 1000);
  }

  click() { const t = this.now; this.burst(this.sfx, t, 0.02, 'highpass', 3000, 0.4); this.tone(this.sfx, t, 'square', 1800, 900, 0.02, 0.08); }

  creak(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 3); const t = this.now;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    for (let i = 0; i < 12; i++) o.frequency.linearRampToValueAtTime(140 + Math.random() * 160, t + i * 0.1);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(f).connect(g).connect(p); o.start(t); o.stop(t + 1.4);
    this.tone(p, t + 1.2, 'sine', 70, 40, 0.3, 0.6);
    setTimeout(() => p.disconnect(), 2000);
  }

  clunk(x: number, z: number, big = false) {
    const p = this.panner(x, 1.2, z, 3); const t = this.now;
    this.tone(p, t, 'square', big ? 90 : 160, 40, big ? 0.4 : 0.15, 0.5);
    this.burst(p, t, 0.1, 'lowpass', 1200, 0.6);
    if (big) for (const f of [523, 811, 1307]) this.tone(p, t, 'sine', f, f * 0.98, 1.2, 0.06);
    setTimeout(() => p.disconnect(), 2000);
  }

  pickup() { const t = this.now; this.tone(this.sfx, t, 'triangle', 600, 900, 0.08, 0.15); this.burst(this.sfx, t, 0.05, 'highpass', 4000, 0.1); }

  locked(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 2); const t = this.now;
    for (let i = 0; i < 4; i++) this.burst(p, t + i * 0.07, 0.04, 'bandpass', 1800, 0.4, 3);
    setTimeout(() => p.disconnect(), 1000);
  }

  generator(x: number, z: number) {
    if (this.genGain) return;
    const p = this.panner(x, 0.6, z, 4); const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 38;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 76.5;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
    this.genGain = c.createGain(); this.genGain.gain.setValueAtTime(0.0001, this.now); this.genGain.gain.exponentialRampToValueAtTime(0.25, this.now + 2.5);
    o.connect(f); o2.connect(f); f.connect(this.genGain).connect(p); o.start(); o2.start();
    const n = this.noiseSrc(true); const ng = c.createGain(); ng.gain.value = 0.6; n.connect(ng).connect(this.genGain); n.start();
  }

  elevator(x: number, z: number) {
    const p = this.panner(x, 1.5, z, 5); const t = this.now;
    this.tone(p, t, 'sine', 1318, 1318, 0.6, 0.25); this.tone(p, t + 0.35, 'sine', 1046, 1046, 1.0, 0.25);
    this.burst(p, t, 2.5, 'lowpass', 200, 0.5);
    setTimeout(() => p.disconnect(), 4000);
  }

  static(dur = 0.6, vol = 0.12) {
    const t = this.now; const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(f).connect(g).connect(this.sfx); s.start(t); s.stop(t + dur + 0.1);
  }

  heartbeat(vol: number) {
    const t = this.now;
    this.tone(this.sfx, t, 'sine', 70, 40, 0.14, vol);
    this.tone(this.sfx, t + 0.18, 'sine', 60, 35, 0.16, vol * 0.75);
  }

  private distCurve(k: number) {
    const curve = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * k); }
    return curve;
  }

  /** Yakalanma: alt bas darbesi + formantlı insan-çığlığı + metal sürtünme + kulak çınlaması */
  scream() {
    const t = this.now; const c = this.ctx;
    const out = c.createGain(); out.gain.value = 1; out.connect(this.sfx);
    // 1) darbe: alt bas + gürültü patlaması
    this.tone(out, t, 'sine', 95, 22, 1.8, 1.0);
    this.tone(out, t, 'triangle', 60, 30, 0.9, 0.7);
    this.burst(out, t, 0.35, 'lowpass', 900, 1.0);
    // 2) çığlık: disonant testere küme → distorsiyon → "a" vokal formantları
    const dist = c.createWaveShaper(); dist.curve = this.distCurve(8);
    const pre = c.createGain(); pre.gain.value = 0.22; pre.connect(dist);
    const voice = c.createGain();
    voice.gain.setValueAtTime(0.0001, t); voice.gain.exponentialRampToValueAtTime(0.85, t + 0.02);
    voice.gain.setValueAtTime(0.85, t + 1.5); voice.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    for (const [f, q, gain] of [[850, 6, 1], [1250, 8, 0.8], [2900, 10, 0.6], [4200, 12, 0.35]] as const) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = c.createGain(); gg.gain.value = gain * 2.2;
      dist.connect(bp).connect(gg).connect(voice);
    }
    voice.connect(out);
    for (const [f, d] of [[311, 0], [329, 8], [466, -6], [622, 11], [987, 3], [1480, -14]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = d * 10;
      o.frequency.setValueAtTime(f * 0.5, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.18);
      o.frequency.exponentialRampToValueAtTime(f * 1.2, t + 1.2); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 2.3);
      const vib = c.createOscillator(); vib.frequency.value = 7 + Math.random() * 25; const vg = c.createGain(); vg.gain.value = f * 0.08;
      vib.connect(vg).connect(o.frequency); vib.start(t); vib.stop(t + 2.5);
      o.connect(pre); o.start(t); o.stop(t + 2.5);
    }
    // 3) metal sürtünme / tırmalama
    const sc = this.noiseSrc(); const sbp = c.createBiquadFilter(); sbp.type = 'bandpass'; sbp.Q.value = 25;
    sbp.frequency.setValueAtTime(2500, t); sbp.frequency.exponentialRampToValueAtTime(7000, t + 1.4);
    const sg = c.createGain(); sg.gain.setValueAtTime(0.0001, t); sg.gain.exponentialRampToValueAtTime(1.4, t + 0.05); sg.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    const trem = c.createOscillator(); trem.frequency.value = 31; const tg = c.createGain(); tg.gain.value = 0.7; trem.connect(tg).connect(sg.gain); trem.start(t); trem.stop(t + 1.7);
    sc.connect(sbp).connect(sg).connect(out); sc.start(t); sc.stop(t + 1.7);
    for (const f of [187, 431, 977, 1543, 2711, 3907]) this.tone(out, t, 'sine', f, f * 0.96, 2.4, 0.14);
    setTimeout(() => out.disconnect(), 6000);
  }

  tinnitus(at = this.now, dur = 3, vol = 0.015) {
    const o = this.ctx.createOscillator(); o.frequency.value = 3900 + Math.random() * 400;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.sfx); o.start(at); o.stop(at + dur + 0.1);
  }

  /** Kovalama başlarken: disonant yaylı küme + darbe */
  stinger(vol = 0.5) {
    const t = this.now; const c = this.ctx;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(6000, t); lp.frequency.exponentialRampToValueAtTime(800, t + 2);
    lp.connect(g).connect(this.sfx);
    for (const f of [233, 247, 349, 370, 494, 698, 740]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 30;
      const tr = c.createOscillator(); tr.frequency.value = 9 + Math.random() * 4; const tg = c.createGain(); tg.gain.value = f * 0.01; tr.connect(tg).connect(o.frequency);
      const og = c.createGain(); og.gain.value = 0.08; o.connect(og).connect(lp); o.start(t); o.stop(t + 2.3); tr.start(t); tr.stop(t + 2.3);
    }
    this.tone(this.sfx, t, 'sine', 70, 30, 1.2, vol * 1.2);
  }

  /** Sinematik: yükselen gürültü + alt bas vuruş */
  riser(dur = 2) {
    const t = this.now; const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(6000, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    s.connect(f).connect(g).connect(this.sfx); s.start(t); s.stop(t + dur + 0.1);
  }
  boom(vol = 1) {
    const t = this.now;
    this.tone(this.sfx, t, 'sine', 70, 24, 2.5, vol);
    this.burst(this.sfx, t, 0.4, 'lowpass', 500, vol * 0.8);
    for (const f of [110, 164, 233]) this.tone(this.sfx, t, 'sawtooth', f, f * 0.97, 2.5, 0.04 * vol);
  }
  private droneNodes: AudioScheduledSourceNode[] = [];
  private droneGain: GainNode | null = null;
  drone(on: boolean) {
    if (on && !this.droneGain) {
      const c = this.ctx; this.droneGain = c.createGain();
      this.droneGain.gain.setValueAtTime(0.0001, this.now); this.droneGain.gain.exponentialRampToValueAtTime(0.25, this.now + 3);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      lp.connect(this.droneGain).connect(this.sfx);
      for (const f of [55, 55.4, 82.4, 116.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const og = c.createGain(); og.gain.value = 0.12; o.connect(og).connect(lp); o.start(); this.droneNodes.push(o); }
      const lfo = c.createOscillator(); lfo.frequency.value = 0.1; const lg = c.createGain(); lg.gain.value = 300; lfo.connect(lg).connect(lp.frequency); lfo.start(); this.droneNodes.push(lfo);
    } else if (!on && this.droneGain) {
      const g = this.droneGain; g.gain.setTargetAtTime(0.0001, this.now, 0.5);
      const nodes = this.droneNodes; this.droneNodes = []; this.droneGain = null;
      setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }), 3000);
    }
  }
  typeKey() { this.burst(this.sfx, this.now, 0.03, 'bandpass', 2500 + Math.random() * 1000, 0.15, 2); }
  uiHover() { this.tone(this.sfx, this.now, 'sine', 900, 1200, 0.05, 0.04); }
  uiClick() { this.tone(this.sfx, this.now, 'triangle', 300, 120, 0.12, 0.15); this.burst(this.sfx, this.now, 0.05, 'highpass', 3000, 0.08); }
  objective() { const t = this.now; this.tone(this.sfx, t, 'sine', 523, 523, 0.25, 0.1); this.tone(this.sfx, t + 0.12, 'sine', 784, 784, 0.4, 0.1); }

  distantScream(x: number, z: number) {
    const p = this.panner(x, 1.6, z, 6); const t = this.now;
    for (const f of [700, 1050, 1600]) this.tone(p, t, 'sawtooth', f * 0.7, f * 1.2, 1.2, 0.08);
    setTimeout(() => p.disconnect(), 2000);
  }

  /** Taklit fısıltısı: formant süpürmeli filtrelenmiş gürültü */
  whisper(x: number, z: number, dur = 2.2) {
    const p = this.panner(x, 1.6, z, 3); const t = this.now;
    const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8;
    const g = this.ctx.createGain(); g.gain.value = 0;
    const syl = Math.floor(dur * 4);
    for (let i = 0; i < syl; i++) {
      const st = t + i * (dur / syl);
      f.frequency.setValueAtTime(600 + Math.random() * 2200, st);
      g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.35, st + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, st + dur / syl);
    }
    s.connect(f).connect(g).connect(p); s.start(t); s.stop(t + dur + 0.1);
    setTimeout(() => p.disconnect(), (dur + 1) * 1000);
  }

  /** Bozuk anons / taklit ses — tarayıcının konuşma sentezi */
  speak(text: string, pitch = 0.2, rate = 0.75, vol = 0.8) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'tr-TR'; u.pitch = pitch; u.rate = rate; u.volume = vol * this.master.gain.value;
      const v = speechSynthesis.getVoices().find((v) => v.lang.startsWith('tr'));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch { /* yok */ }
  }

  // ================= GERİLİM AMBİYANSI =================
  private lx = 0; private lz = 0;
  private tensionGain: GainNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private muffleF: BiquadFilterNode | null = null;
  private eventTimer: number | null = null;

  /** Ana zincire boğuklaştırma filtresi ekle (dolapta saklanırken) */
  private ensureMuffle() {
    if (this.muffleF) return;
    this.master.disconnect();
    this.muffleF = this.ctx.createBiquadFilter(); this.muffleF.type = 'lowpass'; this.muffleF.frequency.value = 20000;
    this.master.connect(this.muffleF).connect(this.ctx.destination);
  }
  muffle(on: boolean) { this.ensureMuffle(); this.muffleF!.frequency.setTargetAtTime(on ? 650 : 20000, this.now, 0.15); }

  startTension() {
    if (this.tensionGain) return;
    this.ensureMuffle();
    const c = this.ctx;
    this.tensionGain = c.createGain(); this.tensionGain.gain.value = 0.05;
    this.tensionFilter = c.createBiquadFilter(); this.tensionFilter.type = 'lowpass'; this.tensionFilter.frequency.value = 380; this.tensionFilter.Q.value = 4;
    this.tensionFilter.connect(this.tensionGain).connect(this.amb);
    // disonant küme: küçük ikili + triton, yavaşça kayan
    for (const [f, d] of [[46.25, 0], [49, 7], [65.4, -5], [69.3, 9], [92.5, 3]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.03 + Math.random() * 0.05; const lg = c.createGain(); lg.gain.value = f * 0.012;
      lfo.connect(lg).connect(o.frequency); lfo.start();
      const og = c.createGain(); og.gain.value = 0.16; o.connect(og).connect(this.tensionFilter); o.start();
    }
    const sub = c.createOscillator(); sub.frequency.value = 31; const sg = c.createGain(); sg.gain.value = 0.25; sub.connect(sg).connect(this.tensionGain); sub.start();
    // yüksek perdeli, cam gibi tını (çok kısık)
    const hi = c.createOscillator(); hi.frequency.value = 2793; const hg = c.createGain(); hg.gain.value = 0.004;
    const hl = c.createOscillator(); hl.frequency.value = 0.2; const hlg = c.createGain(); hlg.gain.value = 0.004; hl.connect(hlg).connect(hg.gain); hl.start();
    hi.connect(hg).connect(this.amb); hi.start();
    this.scheduleEvent();
  }

  /** 0..1 — canavar yakınlığı / akıl kaybı */
  setTension(v: number) {
    if (!this.tensionGain || !this.tensionFilter) return;
    const t = this.now;
    this.tensionGain.gain.setTargetAtTime(0.05 + v * 0.3, t, 0.6);
    this.tensionFilter.frequency.setTargetAtTime(300 + v * 1400, t, 0.6);
  }

  private around(minD = 10, maxD = 24) {
    const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
    return { x: this.lx + Math.cos(a) * d, z: this.lz + Math.sin(a) * d };
  }

  private scheduleEvent() {
    const run = () => {
      const kind = Math.floor(Math.random() * 9);
      const p = this.around();
      if (kind === 0) this.metalBang(p.x, p.z);
      else if (kind === 1) this.moan(p.x, p.z);
      else if (kind === 2) this.doorSlam(p.x, p.z);
      else if (kind === 3) this.chains(p.x, p.z);
      else if (kind === 4) this.ceilingSteps();
      else if (kind === 5) this.creak(p.x, p.z);
      else if (kind === 6) this.lullaby(p.x, p.z);
      else if (kind === 7) this.wallBreath();
      else this.glass(p.x, p.z);
      this.eventTimer = window.setTimeout(run, 6000 + Math.random() * 10000);
    };
    this.eventTimer = window.setTimeout(run, 5000);
  }

  setListenerPos(x: number, z: number) { this.lx = x; this.lz = z; }

  metalBang(x: number, z: number) {
    const p = this.panner(x, 1.5, z, 6); const t = this.now;
    for (const f of [97, 213, 388, 611, 1033]) this.tone(p, t, 'sine', f, f * 0.99, 2.8, 0.18);
    this.burst(p, t, 0.15, 'lowpass', 1500, 0.8);
    setTimeout(() => p.disconnect(), 3500);
  }
  moan(x: number, z: number) {
    const p = this.panner(x, 1.6, z, 6); const t = this.now; const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(110, t + 1.2); o.frequency.linearRampToValueAtTime(95, t + 2.6);
    const vib = c.createOscillator(); vib.frequency.value = 5; const vg = c.createGain(); vg.gain.value = 4; vib.connect(vg).connect(o.frequency); vib.start(t); vib.stop(t + 3);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    for (const [f, q] of [[600, 8], [1000, 10], [2400, 12]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; o.connect(bp).connect(g); }
    g.connect(p); o.start(t); o.stop(t + 3);
    setTimeout(() => p.disconnect(), 3500);
  }
  doorSlam(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 6); const t = this.now;
    this.tone(p, t, 'sine', 80, 35, 0.5, 0.9); this.burst(p, t, 0.25, 'lowpass', 700, 0.9);
    setTimeout(() => p.disconnect(), 1500);
  }
  chains(x: number, z: number) {
    const p = this.panner(x, 1.4, z, 5); const t = this.now;
    for (let i = 0; i < 14; i++) { const st = t + i * (0.05 + Math.random() * 0.08); this.tone(p, st, 'triangle', 2000 + Math.random() * 3000, 1500, 0.06, 0.12); }
    setTimeout(() => p.disconnect(), 2500);
  }
  ceilingSteps() {
    const t = this.now; const pan = this.ctx.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1; pan.connect(this.sfx);
    const n = 5 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) { this.tone(pan, t + i * 0.55, 'sine', 60, 30, 0.25, 0.35); this.burst(pan, t + i * 0.55, 0.08, 'lowpass', 300, 0.25); }
    setTimeout(() => pan.disconnect(), n * 600 + 500);
  }
  lullaby(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 4); const t = this.now;
    const notes = [659, 587, 523, 587, 659, 659, 659, 0, 587, 587, 587];
    notes.forEach((f, i) => { if (f) this.tone(p, t + i * 0.42, 'sine', f * 1.003, f * 0.97, 0.38, 0.05); });
    setTimeout(() => p.disconnect(), 6000);
  }
  wallBreath() {
    const t = this.now; const c = this.ctx; const pan = c.createStereoPanner(); pan.pan.value = Math.random() < 0.5 ? -0.8 : 0.8; pan.connect(this.sfx);
    for (let i = 0; i < 3; i++) {
      const s = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 1.5;
      const g = c.createGain(); const st = t + i * 1.6;
      g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.15, st + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, st + 1.4);
      s.connect(bp).connect(g).connect(pan); s.start(st); s.stop(st + 1.5);
    }
    setTimeout(() => pan.disconnect(), 5500);
  }
  glass(x: number, z: number) {
    const p = this.panner(x, 1.0, z, 4); const t = this.now;
    for (let i = 0; i < 6; i++) this.tone(p, t + Math.random() * 0.2, 'sine', 3000 + Math.random() * 4000, 2500, 0.3, 0.06);
    this.burst(p, t, 0.1, 'highpass', 4000, 0.3);
    setTimeout(() => p.disconnect(), 1500);
  }

  // ================= OYUN SESLERİ =================
  /** Ani sessizlik: ana sesi kısa süre neredeyse kapat */
  duck(sec: number) {
    const g = this.master.gain, t = this.now, v = g.value;
    g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(v * 0.03, t + 0.04);
    g.setValueAtTime(v * 0.03, t + sec); g.linearRampToValueAtTime(v, t + sec + 0.02);
  }
  /** İkinci atak: çok katmanlı kısa çığlık + metal darbe + kurban yüzlerinin bağırışı */
  secondShriek() {
    const t = this.now; const c = this.ctx;
    this.tone(this.sfx, t, 'sine', 110, 25, 1.2, 1.0);
    this.burst(this.sfx, t, 0.25, 'lowpass', 1200, 1.0);
    const dist = c.createWaveShaper(); const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 10); }
    dist.curve = curve;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    dist.connect(g).connect(this.sfx);
    for (const [f, vib] of [[880, 31], [1320, 23], [1975, 37], [660, 17], [2637, 41]]) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 1.0);
      const l = c.createOscillator(); l.frequency.value = vib; const lg = c.createGain(); lg.gain.value = f * 0.12; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + 1.1);
      const og = c.createGain(); og.gain.value = 0.15; o.connect(og).connect(dist); o.start(t); o.stop(t + 1.1);
    }
    for (const f of [233, 517, 1109, 2203]) this.tone(this.sfx, t, 'sine', f, f * 0.95, 1.4, 0.12);
    // kurban yüzleri: insan sesine benzer kısa çığlıklar
    for (let i = 0; i < 3; i++) {
      const st = t + 0.05 + i * 0.07; const o = c.createOscillator(); o.type = 'sawtooth'; const base = 380 + i * 140;
      o.frequency.setValueAtTime(base, st); o.frequency.linearRampToValueAtTime(base * 1.4, st + 0.3); o.frequency.linearRampToValueAtTime(base * 0.8, st + 0.8);
      const gg = c.createGain(); gg.gain.setValueAtTime(0.0001, st); gg.gain.exponentialRampToValueAtTime(0.18, st + 0.05); gg.gain.exponentialRampToValueAtTime(0.0001, st + 0.9);
      const pan = c.createStereoPanner(); pan.pan.value = (i - 1) * 0.8;
      for (const [ff, q] of [[800, 7], [1200, 9], [2600, 11]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; o.connect(bp).connect(gg); }
      gg.connect(pan).connect(this.sfx); o.start(st); o.stop(st + 1);
    }
  }
  rumble(dur = 3) {
    const t = this.now; const s = this.noiseSrc(true); const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.4); g.gain.setValueAtTime(0.9, t + dur - 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(lp).connect(g).connect(this.sfx); s.start(t); s.stop(t + dur + 0.1);
    this.tone(this.sfx, t, 'sawtooth', 48, 52, dur, 0.08);
    for (let i = 0; i < 5; i++) this.tone(this.sfx, t + 0.3 + i * (dur / 5), 'square', 900 + Math.random() * 400, 700, 0.05, 0.05);
  }
  tick(urgent: boolean) { const t = this.now; this.tone(this.sfx, t, 'square', urgent ? 1900 : 1300, urgent ? 1800 : 1250, 0.03, urgent ? 0.07 : 0.035); }
  alarm(x: number, z: number) {
    const p = this.panner(x, 2.4, z, 8); const t = this.now; const c = this.ctx;
    const o = c.createOscillator(); o.type = 'square';
    for (let i = 0; i < 12; i++) { o.frequency.setValueAtTime(880, t + i * 0.5); o.frequency.linearRampToValueAtTime(620, t + i * 0.5 + 0.45); }
    const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.setValueAtTime(0.12, t + 5.8); g.gain.linearRampToValueAtTime(0, t + 6);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    o.connect(lp).connect(g).connect(p); o.start(t); o.stop(t + 6.1);
    setTimeout(() => p.disconnect(), 6500);
  }
  gunshot() {
    const t = this.now;
    this.burst(this.sfx, t, 0.35, 'lowpass', 3500, 1.0);
    this.tone(this.sfx, t, 'sine', 160, 40, 0.4, 1.0);
    this.burst(this.sfx, t + 0.05, 1.2, 'bandpass', 900, 0.15, 0.5);
    this.tinnitus(t + 0.1, 0.6, 0.008);
  }
  remoteShot(x: number, z: number) { const p = this.panner(x, 1.5, z, 8); const t = this.now; this.burst(p, t, 0.3, 'lowpass', 2500, 1); this.tone(p, t, 'sine', 140, 40, 0.4, 0.8); setTimeout(() => p.disconnect(), 1500); }
  monsterShriek(x: number, z: number) {
    const p = this.panner(x, 1.8, z, 6); const t = this.now;
    for (const f of [520, 780, 1170, 1560]) this.tone(p, t, 'sawtooth', f * 1.3, f * 0.5, 1.6, 0.12);
    this.burst(p, t, 0.8, 'bandpass', 2500, 0.4, 3);
    setTimeout(() => p.disconnect(), 2500);
  }
  pour(x: number, z: number) {
    const p = this.panner(x, 0.9, z, 3); const t = this.now; const s = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(600, t); bp.frequency.linearRampToValueAtTime(1400, t + 2);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.2); g.gain.setValueAtTime(0.3, t + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    s.connect(bp).connect(g).connect(p); s.start(t); s.stop(t + 2.3);
    for (let i = 0; i < 10; i++) this.tone(p, t + i * 0.2, 'sine', 300 + Math.random() * 300, 200, 0.06, 0.05);
    setTimeout(() => p.disconnect(), 3000);
  }
  lockerDoor(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 3); const t = this.now;
    this.tone(p, t, 'square', 220, 90, 0.12, 0.2); this.burst(p, t, 0.15, 'bandpass', 1200, 0.5, 2);
    for (const f of [430, 870]) this.tone(p, t, 'sine', f, f, 0.5, 0.06);
    setTimeout(() => p.disconnect(), 1200);
  }
  drawer(x: number, z: number, heavy: boolean) {
    const p = this.panner(x, 0.8, z, 3); const t = this.now; const s = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = heavy ? 400 : 1100; bp.Q.value = 2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + (heavy ? 0.9 : 0.35));
    s.connect(bp).connect(g).connect(p); s.start(t); s.stop(t + 1);
    this.tone(p, t + (heavy ? 0.8 : 0.3), 'sine', 120, 60, 0.12, 0.3);
    setTimeout(() => p.disconnect(), 1500);
  }
  searchRustle() { this.burst(this.sfx, this.now, 0.08, 'bandpass', 1800 + Math.random() * 2000, 0.07, 1.5); }
  gasp() { const t = this.now; const s = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); s.connect(bp).connect(g).connect(this.sfx); s.start(t); s.stop(t + 0.8); }
  ownBreath(intensity: number) {
    const t = this.now; const s = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 1.2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 + intensity * 0.15, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    s.connect(bp).connect(g).connect(this.sfx); s.start(t); s.stop(t + 1.1);
  }
  whisperName(text: string) {
    const pan = this.ctx.createStereoPanner(); pan.pan.value = Math.random() < 0.5 ? -0.9 : 0.9; pan.connect(this.sfx);
    const t = this.now; const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 9;
    const g = this.ctx.createGain(); g.gain.value = 0;
    for (let i = 0; i < 8; i++) { const st = t + i * 0.18; f.frequency.setValueAtTime(900 + Math.random() * 2500, st); g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.25, st + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.17); }
    s.connect(f).connect(g).connect(pan); s.start(t); s.stop(t + 1.6);
    setTimeout(() => pan.disconnect(), 2000);
    this.speak(text, 0.05, 0.6, 0.35);
  }
  fakeSteps(behind: boolean) {
    const pan = this.ctx.createStereoPanner(); pan.pan.value = behind ? (Math.random() - 0.5) * 0.4 : (Math.random() < 0.5 ? -1 : 1); pan.connect(this.sfx);
    const t = this.now;
    for (let i = 0; i < 4; i++) this.burst(pan, t + i * 0.45, 0.07, 'bandpass', 1400, 0.18, 1.2);
    setTimeout(() => pan.disconnect(), 2500);
  }

  stopAll() { try { speechSynthesis.cancel(); } catch { /* */ } if (this.eventTimer) clearTimeout(this.eventTimer); this.ctx.close(); }
}
