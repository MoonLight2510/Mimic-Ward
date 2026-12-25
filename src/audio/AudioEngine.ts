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

  /** telefon: daha büyük ses tamponu (kesilme olmaz), ucuz yönlendirme, kısa yankı, tiz süzgeci */
  private mobile = typeof window !== 'undefined' && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
  constructor() {
    this.ctx = new AudioContext(this.mobile ? { latencyHint: 'playback' } : {});
    this.master = this.ctx.createGain();
    // tiz ve sert sesleri yumuşat (telefon hoparlöründe cızırtı yapıyordu)
    const tame = this.ctx.createBiquadFilter(); tame.type = 'lowpass'; tame.frequency.value = this.mobile ? 6500 : 11000; tame.Q.value = 0.5;
    const limit = this.ctx.createDynamicsCompressor(); limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.1;
    this.master.connect(tame).connect(limit).connect(this.ctx.destination);
    // hafif kompresör: çığlık patlamasın
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4;
    this.sfx = this.ctx.createGain(); this.amb = this.ctx.createGain();
    this.sfx.connect(comp); this.amb.connect(comp); comp.connect(this.master);
    const verb = this.ctx.createConvolver(); verb.buffer = this.makeImpulse(this.mobile ? 1.1 : 2.4, this.mobile ? 1 : 2);
    const wet = this.ctx.createGain(); wet.gain.value = this.mobile ? 0.22 : 0.3;
    const pre = this.ctx.createBiquadFilter(); pre.type = 'lowpass'; pre.frequency.value = 4500;
    this.sfx.connect(pre).connect(verb).connect(wet).connect(comp);
    const ambWet = this.ctx.createGain(); ambWet.gain.value = 0.06; this.amb.connect(ambWet).connect(verb);
    this.white = this.makeNoise(false);
    this.brown = this.makeNoise(true);
  }

  /** beton koridor yankısı: sönümlenen gürültü, erken yansımalar */
  private makeImpulse(sec: number, chans = 2) {
    const sr = this.ctx.sampleRate, len = Math.floor(sr * sec);
    const b = this.ctx.createBuffer(chans, len, sr);
    for (let ch = 0; ch < chans; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        lp += 0.35 * ((Math.random() * 2 - 1) - lp);          // kısık tiz
        d[i] = lp * Math.pow(1 - i / len, 2.6) * (t < 0.012 ? t / 0.012 : 1);
      }
      for (const [tt, g] of [[0.017, 0.5], [0.031, 0.38], [0.049, 0.3], [0.072, 0.22]]) { const k = Math.floor((tt + ch * 0.003) * sr); d[k] += g; }
    }
    return b;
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
  /** Müzik/ambiyans ve efekt kanalları */
  setMix(music: number, sfx: number) { this.amb.gain.value = music; this.sfx.gain.value = sfx; }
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
    p.panningModel = this.mobile ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse';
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
    const hg = c.createGain(); hg.gain.value = 0.18; hum.connect(lp).connect(hg).connect(this.amb); hum.start();
    for (const f of [50, 100, 150]) {
      const o = c.createOscillator(); o.frequency.value = f; const g = c.createGain(); g.gain.value = f === 50 ? 0.015 : 0.006;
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
    const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 520; bf.Q.value = 2;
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
      const t = this.now; const f = 420 + Math.random() * 300;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.4, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, x / 15));
      o.connect(g).connect(p).connect(this.amb); o.start(t); o.stop(t + 0.2);
      void z;
      setTimeout(drip, 2500 + Math.random() * 7000);
    };
    setTimeout(drip, 2000);
  }

  setBuzz(v: number) { this.buzzGain?.gain.setTargetAtTime(v * 0.008, this.now, 0.05); }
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
    this.burst(this.sfx, t, 0.07, 'bandpass', 700 + Math.random() * 400, v, 1.2);
    this.tone(this.sfx, t, 'sine', 120, 60, 0.08, v * 0.8);
  }

  remoteStep(x: number, z: number, run: boolean) {
    const p = this.panner(x, 0.1, z, 2); const t = this.now;
    this.burst(p, t, 0.07, 'bandpass', 700, run ? 0.4 : 0.2, 1.2);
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
    for (let i = 0; i < n; i++) this.burst(p, t + i * (0.03 + Math.random() * 0.05), 0.025, 'bandpass', 900 + Math.random() * 700, 0.45, 2);
    setTimeout(() => p.disconnect(), 1000);
  }

  click() { const t = this.now; this.burst(this.sfx, t, 0.02, 'bandpass', 1400, 0.25, 2); this.tone(this.sfx, t, 'triangle', 900, 500, 0.02, 0.06); }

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

  pickup() { const t = this.now; this.tone(this.sfx, t, 'triangle', 500, 700, 0.08, 0.12); }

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
    const t = this.now; const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.8; vol *= 0.5;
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

  /**
   * Gırtlaktan gelen derin kükreme: düşük testere dalgaları + titreme + pürüzlü genlik
   * modülasyonu + distorsiyon + pes vokal formantları. Tiz frekans yok.
   */
  private roar(dest: AudioNode, t: number, o: { base: number; peak: number; end: number; dur: number; vol: number }) {
    const c = this.ctx;
    const shaper = c.createWaveShaper(); const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 4) * 0.9; }
    shaper.curve = curve;
    const pre = c.createGain(); pre.gain.value = 0.35; pre.connect(shaper);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(o.vol, t + 0.04);
    env.gain.setValueAtTime(o.vol, t + o.dur * 0.55); env.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.7;
    // pürüzlü hırıltı: hızlı genlik titremesi
    const flutter = c.createGain(); flutter.gain.value = 0.6;
    const fl = c.createOscillator(); fl.type = 'triangle'; fl.frequency.setValueAtTime(28, t); fl.frequency.linearRampToValueAtTime(19, t + o.dur);
    const flg = c.createGain(); flg.gain.value = 0.4; fl.connect(flg).connect(flutter.gain); fl.start(t); fl.stop(t + o.dur + 0.1);
    for (const [f, q, g] of [[280, 4, 1.4], [560, 5, 1.0], [950, 7, 0.55]] as const) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = c.createGain(); gg.gain.value = g;
      shaper.connect(bp).connect(gg).connect(flutter);
    }
    const dry = c.createGain(); dry.gain.value = 0.35; shaper.connect(dry).connect(flutter);
    flutter.connect(lp).connect(env).connect(dest);
    for (const [mul, det] of [[1, 0], [1.5, 8], [2.02, -6], [0.5, 3]]) {
      const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.detune.value = det;
      osc.frequency.setValueAtTime(o.base * mul, t);
      osc.frequency.exponentialRampToValueAtTime(o.peak * mul, t + 0.18);
      osc.frequency.exponentialRampToValueAtTime(o.end * mul, t + o.dur);
      const vib = c.createOscillator(); vib.frequency.value = 5 + Math.random() * 4; const vg = c.createGain(); vg.gain.value = o.base * mul * 0.05;
      vib.connect(vg).connect(osc.frequency); vib.start(t); vib.stop(t + o.dur + 0.1);
      osc.connect(pre); osc.start(t); osc.stop(t + o.dur + 0.1);
    }
    // nefesli pürüz (kahverengi gürültü)
    const n = this.noiseSrc(true); const nb = c.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 420; nb.Q.value = 0.9;
    const ng = c.createGain(); ng.gain.value = 1.4; n.connect(nb).connect(ng).connect(env); n.start(t); n.stop(t + o.dur + 0.1);
  }

  /** Islak yırtılma / et sesleri — alçak geçiren gürültü patlamaları */
  private flesh(dest: AudioNode, t: number, count: number, spread: number) {
    for (let i = 0; i < count; i++) this.burst(dest, t + Math.random() * spread, 0.08 + Math.random() * 0.12, 'lowpass', 500 + Math.random() * 400, 0.35 + Math.random() * 0.3);
  }

  /** Yakalanma: alt bas darbe + derin gırtlak kükremesi + ıslak yırtılma + kasvetli disonant akor */
  scream() {
    const t = this.now;
    const out = this.ctx.createGain(); out.gain.value = 1; out.connect(this.sfx);
    // darbe
    this.tone(out, t, 'sine', 62, 24, 2.0, 1.0);
    this.tone(out, t, 'triangle', 44, 22, 1.2, 0.6);
    this.burst(out, t, 0.35, 'lowpass', 420, 1.0);
    // kükreme
    this.roar(out, t + 0.02, { base: 58, peak: 118, end: 46, dur: 2.3, vol: 0.95 });
    // ıslak yırtılma, kemik çatırtısı
    this.flesh(out, t + 0.1, 7, 1.1);
    for (let i = 0; i < 3; i++) this.tone(out, t + 0.15 + i * 0.22, 'square', 140, 60, 0.05, 0.25);
    // kasvetli akor (küçük ikili, vuruşlu)
    for (const f of [73.4, 77.8, 110, 146.8]) this.tone(out, t, 'sine', f, f * 0.98, 2.8, 0.09);
    setTimeout(() => out.disconnect(), 4000);
  }

  tinnitus(at = this.now, dur = 3, vol = 0.015) {
    const o = this.ctx.createOscillator(); o.frequency.value = 3900 + Math.random() * 400;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.sfx); o.start(at); o.stop(at + dur + 0.1);
  }

  /** Kovalama başlarken: pes, disonant yaylı küme + alt bas darbe */
  stinger(vol = 0.5) {
    const t = this.now; const c = this.ctx;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1600, t); lp.frequency.exponentialRampToValueAtTime(380, t + 2.2);
    lp.connect(g).connect(this.sfx);
    for (const f of [58.3, 61.7, 87.3, 92.5, 123.5, 174.6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 25;
      const tr = c.createOscillator(); tr.frequency.value = 7 + Math.random() * 3; const tg = c.createGain(); tg.gain.value = f * 0.015; tr.connect(tg).connect(o.frequency);
      const og = c.createGain(); og.gain.value = 0.11; o.connect(og).connect(lp); o.start(t); o.stop(t + 2.5); tr.start(t); tr.stop(t + 2.5);
    }
    this.tone(this.sfx, t, 'sine', 55, 26, 1.4, vol * 1.3);
    this.burst(this.sfx, t, 0.25, 'lowpass', 300, vol * 0.8);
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
  uiClick() { this.tone(this.sfx, this.now, 'triangle', 300, 120, 0.12, 0.15); }
  objective() { const t = this.now; this.tone(this.sfx, t, 'sine', 523, 523, 0.25, 0.1); this.tone(this.sfx, t + 0.12, 'sine', 784, 784, 0.4, 0.1); }

  distantScream(x: number, z: number) {
    const p = this.panner(x, 1.6, z, 6);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(p);
    this.humanScream({ dest: lp, female: Math.random() < 0.5, dur: 1.6 + Math.random() * 0.8, vol: 0.55 });
    setTimeout(() => { lp.disconnect(); p.disconnect(); }, 3500);
  }

  /**
   * Gerçekçi insan çığlığı: iki ses teli + 3 formant + nefes gürültüsü + pürüz.
   * Üst frekanslar kesilir, kulak tırmalamaz.
   */
  humanScream(o: { dest?: AudioNode; female?: boolean; dur?: number; vol?: number; pitch?: number; agony?: boolean } = {}) {
    const c = this.ctx, t = this.now;
    const dur = o.dur ?? 1.8, vol = o.vol ?? 0.5;
    const f0 = (o.female ? 380 : 250) * (o.pitch ?? 1) * (0.92 + Math.random() * 0.16);
    const out = c.createGain(); out.gain.value = vol; out.connect(o.dest ?? this.sfx);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2300; lp.Q.value = 0.4; lp.connect(out);
    // genlik: hızlı yükseliş, kırılan nefes, sönme
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.07);
    env.gain.setValueAtTime(1, t + dur * 0.55); env.gain.exponentialRampToValueAtTime(0.25, t + dur * 0.85); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // pürüz (gırtlak titremesi)
    const rough = c.createGain(); rough.gain.value = 0.75;
    const tr = c.createOscillator(); tr.frequency.value = 10 + Math.random() * 6; const trg = c.createGain(); trg.gain.value = o.agony ? 0.35 : 0.2;
    tr.connect(trg).connect(rough.gain); tr.start(t); tr.stop(t + dur + 0.1);
    rough.connect(env).connect(lp);
    const form = c.createGain(); form.connect(rough);
    for (const [f, q, g] of [[o.female ? 950 : 750, 7, 1.0], [o.female ? 1450 : 1200, 9, 0.7], [o.female ? 2800 : 2500, 11, 0.25]] as const) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = c.createGain(); gg.gain.value = g; form.connect(bp).connect(gg).connect(rough);
    }
    const src = c.createGain(); src.gain.value = 0.5; src.connect(form);
    for (const [mul, det] of [[1, 0], [1, 14], [2, -8]] as const) {
      const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.detune.value = det;
      osc.frequency.setValueAtTime(f0 * mul * 0.8, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * mul * 1.25, t + 0.18);
      osc.frequency.linearRampToValueAtTime(f0 * mul * (o.agony ? 1.4 : 1.15), t + dur * 0.5);
      osc.frequency.exponentialRampToValueAtTime(f0 * mul * 0.7, t + dur);
      const vib = c.createOscillator(); vib.frequency.value = 5.5 + Math.random() * 2; const vg = c.createGain(); vg.gain.value = f0 * mul * 0.035;
      vib.connect(vg).connect(osc.frequency); vib.start(t); vib.stop(t + dur + 0.1);
      // düzensiz perde (gerçek ses telleri asla sabit değildir)
      const jit = this.noiseSrc(true); const jg = c.createGain(); jg.gain.value = f0 * mul * 0.06; jit.connect(jg).connect(osc.frequency); jit.start(t); jit.stop(t + dur + 0.1);
      const og = c.createGain(); og.gain.value = mul === 2 ? 0.12 : 0.5; osc.connect(og).connect(src);
      osc.start(t); osc.stop(t + dur + 0.1);
    }
    // nefes / hırıltı
    const n = this.noiseSrc(); const nb = c.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 1600; nb.Q.value = 0.8;
    const ng = c.createGain(); ng.gain.value = 0.32; n.connect(nb).connect(ng).connect(env); n.start(t); n.stop(t + dur + 0.1);
    setTimeout(() => out.disconnect(), (dur + 1) * 1000);
  }

  /** derinden gelen metal inleme (borular) */
  groan(x: number, z: number) {
    const p = this.panner(x, 2, z, 8); const t = this.now; const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(48, t); o.frequency.linearRampToValueAtTime(37, t + 3.5);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 14; bp.frequency.setValueAtTime(320, t); bp.frequency.linearRampToValueAtTime(180, t + 3.5);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    o.connect(bp).connect(g).connect(p); o.start(t); o.stop(t + 4);
    setTimeout(() => p.disconnect(), 4500);
  }
  /** duvarın ardından üç vuruş */
  knocks(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 4); const t = this.now;
    for (let i = 0; i < 3; i++) { this.tone(p, t + i * 0.42, 'sine', 120, 60, 0.12, 0.55); this.burst(p, t + i * 0.42, 0.06, 'lowpass', 600, 0.5); }
    setTimeout(() => p.disconnect(), 2500);
  }
  /** geriye çalınmış gibi yükselen uğultu */
  swell() {
    const t = this.now; const c = this.ctx; const g = c.createGain(); g.connect(this.amb);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 3.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
    for (const f of [55, 58.3, 82.4, 110.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(150, t); lp.frequency.exponentialRampToValueAtTime(900, t + 3.3); o.connect(lp).connect(g); o.start(t); o.stop(t + 3.6); }
    setTimeout(() => g.disconnect(), 4500);
  }

  /** Taklit fısıltısı: formant süpürmeli filtrelenmiş gürültü */
  whisper(x: number, z: number, dur = 2.2) {
    const p = this.panner(x, 1.6, z, 3); const t = this.now;
    const s = this.noiseSrc(); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8;
    const g = this.ctx.createGain(); g.gain.value = 0;
    const syl = Math.floor(dur * 4);
    for (let i = 0; i < syl; i++) {
      const st = t + i * (dur / syl);
      f.frequency.setValueAtTime(500 + Math.random() * 1000, st);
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
    this.muffleF = this.ctx.createBiquadFilter(); this.muffleF.type = 'lowpass'; this.muffleF.frequency.value = 3600; this.muffleF.Q.value = 0.5;
    this.master.connect(this.muffleF).connect(this.ctx.destination);
  }
  muffle(on: boolean) { this.ensureMuffle(); this.muffleF!.frequency.setTargetAtTime(on ? 650 : 3600, this.now, 0.15); }

  startTension() {
    if (this.tensionGain) return;
    this.ensureMuffle();
    const c = this.ctx;
    this.tensionGain = c.createGain(); this.tensionGain.gain.value = 0.03;
    this.tensionFilter = c.createBiquadFilter(); this.tensionFilter.type = 'lowpass'; this.tensionFilter.frequency.value = 380; this.tensionFilter.Q.value = 4;
    this.tensionFilter.connect(this.tensionGain).connect(this.amb);
    // disonant küme: küçük ikili + triton, yavaşça kayan
    for (const [f, d] of [[46.25, 0], [49, 7], [65.4, -5], [69.3, 9], [92.5, 3]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.03 + Math.random() * 0.05; const lg = c.createGain(); lg.gain.value = f * 0.012;
      lfo.connect(lg).connect(o.frequency); lfo.start();
      const og = c.createGain(); og.gain.value = 0.16; o.connect(og).connect(this.tensionFilter); o.start();
    }
    // vuruşlu, nefes alır gibi derin katman
    for (const f of [41.2, 43.65]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
      const lf = c.createOscillator(); lf.frequency.value = 0.06; const lfg = c.createGain(); lfg.gain.value = 90; lf.connect(lfg).connect(lp.frequency); lf.start();
      const og = c.createGain(); og.gain.value = 0.2; o.connect(lp).connect(og).connect(this.tensionGain); o.start();
    }
    const sub = c.createOscillator(); sub.frequency.value = 31; const sg = c.createGain(); sg.gain.value = 0.25; sub.connect(sg).connect(this.tensionGain); sub.start();
    // yüksek perdeli, cam gibi tını (çok kısık)
    const hi = c.createOscillator(); hi.frequency.value = 2793; const hg = c.createGain(); hg.gain.value = 0.004;
    const hl = c.createOscillator(); hl.frequency.value = 0.2; const hlg = c.createGain(); hlg.gain.value = 0.004; hl.connect(hlg).connect(hg.gain); hl.start();
    this.scheduleEvent();
  }

  /** 0..1 — canavar yakınlığı / akıl kaybı */
  setTension(v: number) {
    if (!this.tensionGain || !this.tensionFilter) return;
    const t = this.now;
    this.tensionGain.gain.setTargetAtTime(0.03 + v * 0.2, t, 0.6);
    this.tensionFilter.frequency.setTargetAtTime(300 + v * 1400, t, 0.6);
  }

  private around(minD = 10, maxD = 24) {
    const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
    return { x: this.lx + Math.cos(a) * d, z: this.lz + Math.sin(a) * d };
  }

  private scheduleEvent() {
    const run = () => {
      const kind = Math.floor(Math.random() * 13);
      const p = this.around();
      if (kind >= 9) {
        if (kind === 9) this.groan(p.x, p.z);
        else if (kind === 10) { const q = this.around(5, 9); this.knocks(q.x, q.z); }
        else if (kind === 11) this.swell();
        else { const q = this.around(22, 40); this.distantScream(q.x, q.z); }
        this.eventTimer = window.setTimeout(run, 9000 + Math.random() * 12000);
        return;
      }
      if (kind === 0) this.metalBang(p.x, p.z);
      else if (kind === 1) this.moan(p.x, p.z);
      else if (kind === 2) this.doorSlam(p.x, p.z);
      else if (kind === 3) this.chains(p.x, p.z);
      else if (kind === 4) this.ceilingSteps();
      else if (kind === 5) this.creak(p.x, p.z);
      else if (kind === 6) this.lullaby(p.x, p.z);
      else if (kind === 7) this.wallBreath();
      else this.glass(p.x, p.z);
      this.eventTimer = window.setTimeout(run, 9000 + Math.random() * 12000);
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
    for (let i = 0; i < 14; i++) { const st = t + i * (0.05 + Math.random() * 0.08); this.tone(p, st, 'triangle', 700 + Math.random() * 600, 500, 0.06, 0.07); }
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
    for (let i = 0; i < 4; i++) this.tone(p, t + Math.random() * 0.2, 'sine', 900 + Math.random() * 600, 700, 0.3, 0.03);
    this.burst(p, t, 0.1, 'bandpass', 1200, 0.15);
    setTimeout(() => p.disconnect(), 1500);
  }

  // ================= OYUN SESLERİ =================
  /** Ani sessizlik: ana sesi kısa süre neredeyse kapat */
  duck(sec: number) {
    const g = this.master.gain, t = this.now, v = g.value;
    g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(v * 0.03, t + 0.04);
    g.setValueAtTime(v * 0.03, t + sec); g.linearRampToValueAtTime(v, t + sec + 0.02);
  }
  /** İkinci atak: daha yakın, daha derin kükreme + gövdedeki yüzlerin boğuk inlemeleri */
  secondShriek() {
    const t = this.now; const c = this.ctx;
    this.tone(this.sfx, t, 'sine', 70, 22, 1.6, 1.0);
    this.burst(this.sfx, t, 0.3, 'lowpass', 380, 1.0);
    this.roar(this.sfx, t, { base: 50, peak: 105, end: 40, dur: 1.5, vol: 1.0 });
    this.humanScream({ female: Math.random() < 0.5, dur: 1.6, vol: 0.45, agony: true, pitch: 0.85 });
    this.flesh(this.sfx, t + 0.05, 8, 0.8);
    // kurban yüzleri: pes, boğuk insan inlemeleri (sağ/sol/orta)
    for (let i = 0; i < 3; i++) {
      const st = t + 0.08 + i * 0.09; const o = c.createOscillator(); o.type = 'sawtooth'; const base = 140 + i * 45;
      o.frequency.setValueAtTime(base, st); o.frequency.linearRampToValueAtTime(base * 1.25, st + 0.35); o.frequency.linearRampToValueAtTime(base * 0.75, st + 1.0);
      const gg = c.createGain(); gg.gain.setValueAtTime(0.0001, st); gg.gain.exponentialRampToValueAtTime(0.16, st + 0.08); gg.gain.exponentialRampToValueAtTime(0.0001, st + 1.1);
      const pan = c.createStereoPanner(); pan.pan.value = (i - 1) * 0.8;
      for (const [ff, q] of [[450, 5], [800, 6], [1150, 7]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; o.connect(bp).connect(gg); }
      gg.connect(pan).connect(this.sfx); o.start(st); o.stop(st + 1.2);
    }
    for (const f of [61.7, 65.4, 92.5]) this.tone(this.sfx, t, 'sine', f, f * 0.97, 2.0, 0.1);
  }

  /** çok sesli canavar çığlığı: derin kükreme + içinden yükselen insan çığlıkları + ters çalınmış nefes */
  monsterHowl(vol = 1) {
    const t = this.now; const out = this.ctx.createGain(); out.gain.value = vol; out.connect(this.sfx);
    this.roar(out, t, { base: 42, peak: 96, end: 34, dur: 2.2, vol: 1.0 });
    this.roar(out, t + 0.05, { base: 63, peak: 140, end: 52, dur: 1.9, vol: 0.55 });
    // kurbanların sesi: kadın ve erkek, aynı anda, hafif gecikmeli
    this.humanScream({ dest: out, female: true, dur: 1.9, vol: 0.32, agony: true, pitch: 0.82 });
    this.humanScream({ dest: out, female: false, dur: 2.1, vol: 0.32, agony: true, pitch: 0.78 });
    // dişlerin birbirine çarpması
    for (let i = 0; i < 9; i++) this.burst(out, t + 0.1 + i * 0.07 + Math.random() * 0.03, 0.025, 'bandpass', 1800 + Math.random() * 600, 0.28, 4);
    // infrasonik göğüs darbesi
    this.tone(out, t, 'sine', 38, 18, 2.4, 1.0);
    setTimeout(() => out.disconnect(), 4000);
  }
  /** ani yaklaşan uğultu (jumpscare öncesi): geriye çalınmış zil gibi yükselir, birden kesilir */
  reverseRise(dur = 0.6) {
    const t = this.now; const c = this.ctx; const g = c.createGain(); g.connect(this.sfx);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + dur); g.gain.setValueAtTime(0.0001, t + dur + 0.01);
    for (const f of [55, 82.4, 110, 164.8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.8, t); o.frequency.exponentialRampToValueAtTime(f, t + dur); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(200, t); lp.frequency.exponentialRampToValueAtTime(2400, t + dur); o.connect(lp).connect(g); o.start(t); o.stop(t + dur + 0.05); }
    const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3000, t + dur); n.connect(bp).connect(g); n.start(t); n.stop(t + dur + 0.05);
    setTimeout(() => g.disconnect(), (dur + 0.5) * 1000);
  }
  /** kulağının dibinde ıslak nefes ve salya */
  wetBreath() {
    const t = this.now; const c = this.ctx;
    for (let i = 0; i < 2; i++) {
      const st = t + i * 0.7; const s = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(380, st); bp.frequency.linearRampToValueAtTime(700, st + 0.5); bp.Q.value = 1.8;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.5, st + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.6);
      s.connect(bp).connect(g).connect(this.sfx); s.start(st); s.stop(st + 0.7);
      this.tone(this.sfx, st, 'sawtooth', 55, 48, 0.55, 0.12);
      for (let k = 0; k < 4; k++) this.burst(this.sfx, st + 0.1 + Math.random() * 0.4, 0.03, 'bandpass', 900 + Math.random() * 500, 0.15, 3);
    }
  }

  /** Yerde sürünme: kumaş/ten sürtünmesi + avuç darbesi */
  drag() {
    const t = this.now;
    this.burst(this.sfx, t, 0.35, 'lowpass', 520, 0.16);
    this.tone(this.sfx, t + 0.05, 'sine', 95, 50, 0.1, 0.18);
    if (Math.random() < 0.4) this.ownBreath(0.6);
  }
  rumble(dur = 3) {
    const t = this.now; const s = this.noiseSrc(true); const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.4); g.gain.setValueAtTime(0.9, t + dur - 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(lp).connect(g).connect(this.sfx); s.start(t); s.stop(t + dur + 0.1);
    this.tone(this.sfx, t, 'sawtooth', 48, 52, dur, 0.08);
    for (let i = 0; i < 5; i++) this.tone(this.sfx, t + 0.3 + i * (dur / 5), 'square', 900 + Math.random() * 400, 700, 0.05, 0.05);
  }
  tick(urgent: boolean) { const t = this.now; this.tone(this.sfx, t, 'triangle', urgent ? 820 : 640, urgent ? 780 : 600, 0.04, urgent ? 0.07 : 0.04); }
  alarm(x: number, z: number) {
    const p = this.panner(x, 2.4, z, 8); const t = this.now; const c = this.ctx;
    const o = c.createOscillator(); o.type = 'square';
    for (let i = 0; i < 12; i++) { o.frequency.setValueAtTime(880, t + i * 0.5); o.frequency.linearRampToValueAtTime(620, t + i * 0.5 + 0.45); }
    const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.setValueAtTime(0.12, t + 5.8); g.gain.linearRampToValueAtTime(0, t + 6);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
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
    const p = this.panner(x, 1.2, z, 6); const t = this.now;
    this.roar(p, t, { base: 95, peak: 120, end: 40, dur: 1.8, vol: 0.6 });
    this.flesh(p, t + 0.3, 3, 0.6);
    setTimeout(() => p.disconnect(), 2500);
  }

  /** Havalandırmada sürünme: dar metal kanal, yankılı tıngırtılar ve sürtünme */
  ventCrawl(dur = 1.9) {
    const t = this.now;
    for (let i = 0; i < 7; i++) {
      const st = t + 0.1 + i * (dur / 7) + Math.random() * 0.08;
      this.burst(this.sfx, st, 0.18, 'bandpass', 300 + Math.random() * 250, 0.22, 3);
      for (const f of [181, 397, 613]) this.tone(this.sfx, st, 'sine', f * (0.95 + Math.random() * 0.1), f * 0.97, 0.5, 0.035);
    }
    this.burst(this.sfx, t, dur, 'lowpass', 450, 0.08);
    this.ownBreath(0.7);
  }
  /** Uzaktan duyulan havalandırma tıngırtısı */
  vent(x: number, z: number) {
    const p = this.panner(x, 0.5, z, 4); const t = this.now;
    for (let i = 0; i < 4; i++) { const st = t + i * 0.22; this.burst(p, st, 0.15, 'bandpass', 380, 0.35, 3); this.tone(p, st, 'sine', 240, 230, 0.6, 0.06); }
    setTimeout(() => p.disconnect(), 2500);
  }
  /** Zincir kesme: sert metal çatlaması + düşen zincir şıngırtısı */
  chainCut(x: number, z: number) {
    const p = this.panner(x, 1.2, z, 6); const t = this.now;
    this.burst(p, t, 0.12, 'highpass', 2500, 0.5);
    this.tone(p, t, 'square', 320, 80, 0.15, 0.25);
    for (let i = 0; i < 18; i++) { const st = t + 0.15 + i * (0.04 + Math.random() * 0.06); this.tone(p, st, 'triangle', 500 + Math.random() * 500, 400, 0.05, 0.08); }
    setTimeout(() => p.disconnect(), 3000);
  }
  /** Ana kapı motoru: derin, zorlanan, gıcırtılı */
  gateMotor(x: number, z: number, dur: number) {
    const p = this.panner(x, 1.5, z, 10); const t = this.now; const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(32, t); o.frequency.linearRampToValueAtTime(45, t + dur);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 1.5); g.gain.setValueAtTime(0.35, t + dur - 1); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(p); o.start(t); o.stop(t + dur + 0.1);
    for (let i = 0; i < dur / 2.2; i++) this.burst(p, t + 1 + i * 2.2 + Math.random(), 0.6, 'bandpass', 600 + Math.random() * 300, 0.12, 4);
    setTimeout(() => p.disconnect(), (dur + 1) * 1000);
  }
  /** Dışarı çıkış: rüzgâr, açık hava, uzak köpek */
  outdoor() {
    const t = this.now; const s = this.noiseSrc(true); const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 2); g.gain.exponentialRampToValueAtTime(0.0001, t + 12);
    s.connect(lp).connect(g).connect(this.sfx); s.start(t); s.stop(t + 12.5);
    for (let i = 0; i < 3; i++) this.burst(this.sfx, t + 3 + i * 0.4, 0.15, 'bandpass', 700, 0.05, 2);
  }
  /** Atılmadan önceki pes gırtlak hırıltısı (ani, yakın) */
  snarl() {
    const t = this.now;
    this.roar(this.sfx, t, { base: 46, peak: 70, end: 40, dur: 0.35, vol: 0.7 });
    this.burst(this.sfx, t, 0.3, 'lowpass', 300, 0.6);
  }
  /** Ölüm: boğuk, uzaklaşan kalp + derin akor */
  death() {
    const t = this.now;
    for (let i = 0; i < 4; i++) { this.tone(this.sfx, t + i * (0.9 + i * 0.35), 'sine', 55, 40, 0.25, 0.5 - i * 0.1); }
    for (const f of [55, 58.3, 82.4]) this.tone(this.sfx, t, 'sine', f, f * 0.96, 5, 0.08);
  }

  // ---------- ölüm sahneleri ----------
  /** paslı daire testere: motor uğultusu + kesince boğuk hırıltı (tiz değil) */
  saw(dur: number, cutAt = -1) {
    const t = this.now; const out = this.ctx.createGain(); out.gain.value = 0.5; out.connect(this.sfx);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; lp.connect(out);
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(40, t); o.frequency.exponentialRampToValueAtTime(118, t + 0.8);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.4); g.gain.setValueAtTime(0.35, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(lp); o.start(t); o.stop(t + dur + 0.1);
    const n = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 4;
    const g2 = this.ctx.createGain(); g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.25, t + 0.5); g2.gain.setValueAtTime(0.25, t + dur - 0.3); g2.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp).connect(g2).connect(lp); n.start(t); n.stop(t + dur + 0.1);
    if (cutAt >= 0) {
      const c = t + cutAt;
      o.frequency.setValueAtTime(118, c); o.frequency.linearRampToValueAtTime(70, c + 0.25); o.frequency.linearRampToValueAtTime(95, c + 1.2);
      bp.frequency.setValueAtTime(900, c); bp.frequency.linearRampToValueAtTime(520, c + 0.3);
      this.flesh(out, c, 10, 1.2);
      this.tone(out, c, 'sine', 70, 30, 0.8, 0.8);
    }
    setTimeout(() => out.disconnect(), (dur + 1) * 1000);
  }
  /** alev: derin uğultu + çıtırtı */
  fire(dur: number, vol = 0.8) {
    const t = this.now; const out = this.ctx.createGain(); out.gain.value = vol; out.connect(this.sfx);
    const s = this.noiseSrc(true); const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.25); g.gain.setValueAtTime(1, t + dur - 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(lp).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.1);
    for (let i = 0; i < dur * 14; i++) this.burst(out, t + Math.random() * dur, 0.02 + Math.random() * 0.04, 'bandpass', 1200 + Math.random() * 1500, 0.08 + Math.random() * 0.12, 2);
    setTimeout(() => out.disconnect(), (dur + 1) * 1000);
  }
  /** alevin birden sarması */
  whoosh() {
    const t = this.now; const s = this.noiseSrc(); const bp = this.ctx.createBiquadFilter(); bp.type = 'lowpass';
    bp.frequency.setValueAtTime(200, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.35); bp.frequency.exponentialRampToValueAtTime(300, t + 1.6);
    const g = this.ctx.createGain(); this.env(g, t, 0.9, 0.08, 1.6);
    s.connect(bp).connect(g).connect(this.sfx); s.start(t); s.stop(t + 1.8);
    this.tone(this.sfx, t, 'sine', 70, 35, 1.4, 0.7);
  }
  /** kibrit çakma */
  match() {
    const t = this.now;
    this.burst(this.sfx, t, 0.12, 'bandpass', 2600, 0.25, 1.5);
    this.burst(this.sfx, t + 0.12, 0.5, 'lowpass', 900, 0.3);
  }
  /** fırın kapağı: ağır demir */
  clang() {
    const t = this.now;
    for (const f of [92, 141, 233]) this.tone(this.sfx, t, 'triangle', f, f * 0.97, 1.4, 0.3);
    this.burst(this.sfx, t, 0.25, 'lowpass', 700, 0.8);
  }
  /** boğuk insan çığlığı (formant süzgeçli, kulak tırmalamaz) */
  muffledScream(pitch = 1, dur = 1.6, vol = 0.35) {
    const t = this.now; const out = this.ctx.createGain(); out.gain.value = vol; out.connect(this.sfx);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.connect(out);
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 230 * pitch; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.5, t + 0.25); o.frequency.linearRampToValueAtTime(f0 * 1.15, t + dur);
    const vib = this.ctx.createOscillator(); vib.frequency.value = 6.5; const vg = this.ctx.createGain(); vg.gain.value = f0 * 0.04; vib.connect(vg).connect(o.frequency);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.08); g.gain.setValueAtTime(0.6, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [fq, q] of [[750, 6], [1150, 8]]) { const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq * pitch; bp.Q.value = q; o.connect(bp).connect(g); }
    g.connect(lp);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    setTimeout(() => out.disconnect(), (dur + 1) * 1000);
  }
  /** kan sıçraması */
  splatter() { const t = this.now; this.flesh(this.sfx, t, 5, 0.4); this.burst(this.sfx, t, 0.3, 'lowpass', 380, 0.5); }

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
  searchRustle() { this.burst(this.sfx, this.now, 0.08, 'bandpass', 700 + Math.random() * 600, 0.06, 1.5); }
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
    for (let i = 0; i < 8; i++) { const st = t + i * 0.18; f.frequency.setValueAtTime(500 + Math.random() * 1100, st); g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.25, st + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.17); }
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

  // ================= v0.19: yağmur, yıldırım, elektrik, yeni jumpscare =================
  private rainGain: GainNode | null = null;
  /** dışarıda yağmur: kalın pencerelerin ardından boğuk uğultu + damla tıkırtıları */
  startRain() {
    if (this.rainGain) return;
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0.055; g.connect(this.amb); this.rainGain = g;
    const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180;
    n.connect(hp).connect(lp).connect(g); n.start();
    const lfo = c.createOscillator(); lfo.frequency.value = 0.05; const lg = c.createGain(); lg.gain.value = 0.02; lfo.connect(lg).connect(g.gain); lfo.start();
    // camda damlalar
    const drip = () => {
      if (c.state === 'closed') return;
      if (this.rainGain) this.burst(this.rainGain, this.now, 0.02, 'bandpass', 2500 + Math.random() * 2500, 0.25 + Math.random() * 0.3, 6);
      setTimeout(drip, 60 + Math.random() * 260);
    };
    drip();
  }
  /** gök gürültüsü: önce çatırtı, sonra uzun yuvarlanan alçak gürleme (power 0..1) */
  thunder(power = 1) {
    const t = this.now; const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0.55 + power * 0.6; out.connect(this.amb);
    if (power > 0.75) this.burst(out, t, 0.25, 'highpass', 1800, 0.35);
    const n = this.noiseSrc(true); const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(120, t + 4.5);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    // birkaç dalga halinde yuvarlanır
    let tt = t;
    for (let i = 0; i < 4; i++) { const pk = (1 - i * 0.2) * (0.8 + Math.random() * 0.4); g.gain.exponentialRampToValueAtTime(Math.max(0.001, pk), tt + 0.08 + Math.random() * 0.15); tt += 0.5 + Math.random() * 0.7; g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.1, tt); }
    g.gain.exponentialRampToValueAtTime(0.0001, tt + 2.5);
    n.connect(lp).connect(g).connect(out); n.start(t); n.stop(tt + 2.6);
    this.tone(out, t, 'sine', 48, 26, 3.5, 0.6 * power);
    setTimeout(() => out.disconnect(), (tt - t + 3) * 1000);
  }
  /** elektrik kesintisi: büyük şalter sesi, sönen uğultu; geri gelişte vızıltı + tık */
  power(on: boolean) {
    const t = this.now; const c = this.ctx;
    if (!on) {
      this.tone(this.sfx, t, 'sine', 120, 30, 1.6, 0.5);
      this.burst(this.sfx, t, 0.12, 'lowpass', 700, 0.9);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(20, t + 2.2);
      const g = c.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; o.connect(lp).connect(g).connect(this.sfx); o.start(t); o.stop(t + 2.3);
      this.stinger(0.25);
    } else {
      for (let i = 0; i < 4; i++) this.burst(this.sfx, t + i * 0.13 + Math.random() * 0.05, 0.04, 'bandpass', 1500, 0.4, 3);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(30, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.8);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; o.connect(lp).connect(g).connect(this.sfx); o.start(t); o.stop(t + 1.5);
    }
  }
  private megaCurve: Float32Array | null = null;
  /**
   * Jumpscare çığlığı: kulak tırmalayan, bozulmuş (distorsiyonlu) çok katmanlı tiz çığlık
   * + göğüse vuran alt bas darbe + metal sürtünmesi. Diğer her şeyin üstünde, ana kompresörü atlar.
   */
  megaScream(dur = 1.25, pitch = 1) {
    const t = this.now; const c = this.ctx;
    if (!this.megaCurve) { const n = 1024, k = 55; this.megaCurve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; this.megaCurve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); } }
    const ws = c.createWaveShaper(); ws.curve = this.megaCurve as Float32Array<ArrayBuffer>; ws.oversample = this.mobile ? 'none' : '2x';
    const tone = c.createBiquadFilter(); tone.type = 'peaking'; tone.frequency.value = 2600; tone.gain.value = 6; tone.Q.value = 0.8;
    const env = c.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.85, t + 0.012); env.gain.setValueAtTime(0.85, t + dur * 0.55); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = c.createStereoPanner();
    ws.connect(tone).connect(env).connect(pan).connect(this.master);
    // tiz, birbirine sürten çığlık sesleri (vibrato + kayma)
    for (const [f, v] of [[620, 0.3], [930, 0.26], [1390, 0.22], [2050, 0.15], [415, 0.22]] as [number, number][]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; const F = f * pitch;
      o.frequency.setValueAtTime(F * 0.7, t); o.frequency.exponentialRampToValueAtTime(F * 1.18, t + 0.09); o.frequency.exponentialRampToValueAtTime(F * 0.92, t + dur * 0.6); o.frequency.exponentialRampToValueAtTime(F * 0.6, t + dur);
      const vib = c.createOscillator(); vib.frequency.value = 18 + Math.random() * 14; const vg = c.createGain(); vg.gain.value = F * 0.06; vib.connect(vg).connect(o.frequency);
      const og = c.createGain(); og.gain.value = v; o.connect(og).connect(ws);
      o.start(t); o.stop(t + dur + 0.05); vib.start(t); vib.stop(t + dur + 0.05);
    }
    // çığlığın hırıltısı
    const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = 0.5; n.connect(bp).connect(ng).connect(ws); n.start(t); n.stop(t + dur + 0.05);
    // sol-sağ savrulma: sesin kafanın etrafında dönmesi
    pan.pan.setValueAtTime(-0.6, t); pan.pan.linearRampToValueAtTime(0.6, t + dur * 0.4); pan.pan.linearRampToValueAtTime(0, t + dur);
    // göğüs darbesi (alt bas) + metal çınlaması
    const hit = c.createGain(); hit.gain.value = 1; hit.connect(this.master);
    this.tone(hit, t, 'sine', 95, 28, 0.9, 1.0);
    this.burst(hit, t, 0.18, 'lowpass', 900, 1.0);
    this.burst(hit, t, 0.5, 'bandpass', 4200, 0.35, 8);
    setTimeout(() => { pan.disconnect(); hit.disconnect(); }, (dur + 1) * 1000);
  }

  stopAll() { try { speechSynthesis.cancel(); } catch { /* */ } if (this.eventTimer) clearTimeout(this.eventTimer); this.ctx.close(); }
}
