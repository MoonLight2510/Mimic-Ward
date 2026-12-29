import * as THREE from 'three';
import { bloodPoolCanvas } from './blood';

// Prosedürel canvas dokuları — harici dosya yok.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  return { c, g };
}

function tex(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.needsUpdate = true;
  return t;
}

/** Renk kanvasından gri tonlamalı bump haritası üret */
function bumpFrom(src: HTMLCanvasElement, invert = false, repeat = false) {
  const { c, g } = canvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    let v = d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11;
    if (invert) v = 255 - v;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
  }
  g.putImageData(d, 0, 0);
  return tex(c, false, repeat);
}

/**
 * Normal haritası: renk kanvasının parlaklığı (hafif) + verilen yapı çizimi (derzler, paneller: koyu = çukur).
 * Sobel ile eğim → RGB normal. Kabartma haritasından daha keskin ve ışığa doğru tepki verir.
 */
function normalFrom(src: HTMLCanvasElement, structure: ((g: CanvasRenderingContext2D, w: number, h: number) => void) | null, strength = 2.2, lumW = 0.35, repeat = true) {
  const sc = Math.min(1, 512 / src.width);
  const w = Math.round(src.width * sc), h = Math.round(src.height * sc);
  const { c, g } = canvas(w, h);
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
  g.globalAlpha = lumW; g.drawImage(src, 0, 0, w, h); g.globalAlpha = 1;
  if (structure) { g.save(); g.scale(sc, sc); structure(g, src.width, src.height); g.restore(); }
  strength *= sc;
  const d = g.getImageData(0, 0, w, h).data;
  const H0 = new Float32Array(w * h); for (let i = 0; i < w * h; i++) H0[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  // hafif yumuşatma (3x3 kutu) — canvas blur filtresi işlemcide çok yavaş
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let acc = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) acc += H0[((y + j + h) % h) * w + ((x + i + w) % w)]; H[y * w + x] = acc / 9; }
  const out = g.createImageData(w, h); const o = out.data;
  const at = (x: number, y: number) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; o[i] = (nx * 0.5 + 0.5) * 255; o[i + 1] = (ny * 0.5 + 0.5) * 255; o[i + 2] = (nz * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return tex(c, false, repeat);
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, amt: number, count: number) {
  for (let i = 0; i < count; i++) {
    const v = r() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${r() * amt})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

function blotches(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, color: string, n: number, maxR: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = maxR * (0.3 + r());
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(x, y, rad, rad * (0.5 + r()), r() * 3, 0, Math.PI * 2); g.fill();
  }
}

function cracks(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, color = 'rgba(20,18,15,0.7)') {
  g.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    let x = r() * w, y = r() * h, a = r() * Math.PI * 2;
    g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath(); g.moveTo(x, y);
    const len = 8 + r() * 30;
    for (let s = 0; s < len; s++) {
      a += (r() - 0.5) * 0.9; x += Math.cos(a) * 3; y += Math.sin(a) * 3;
      g.lineTo(x, y);
      if (r() < 0.05) { const bx = x, by = y; g.moveTo(bx, by); }
    }
    g.stroke();
  }
}

function drips(g: CanvasRenderingContext2D, w: number, r: () => number, n: number, color: string, top = 0) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, len = 30 + r() * 220, wid = 1 + r() * 4;
    const grd = g.createLinearGradient(0, top, 0, top + len);
    grd.addColorStop(0, color); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x, top, wid, len);
  }
}

const pbrCache = new Map<string, PBR>();
function memo(name: string, seed: number | undefined, make: () => PBR): PBR {
  const k = name + '|' + (seed ?? 'd'); let v = pbrCache.get(k);
  // her yapı kendi tekrar (repeat) ayarını yapıyor: kopya doku döndür (görüntü verisi ortak, yüklenme tek sefer)
  if (!v) { v = make(); pbrCache.set(k, v); }
  const cl = (t?: THREE.Texture) => (t ? t.clone() : undefined);
  return { map: v.map.clone(), bump: v.bump.clone(), rough: cl(v.rough), normal: cl(v.normal) };
}
export interface PBR { map: THREE.Texture; bump: THREE.Texture; rough?: THREE.Texture; normal?: THREE.Texture }

export const wallTexture = (seed?: number): PBR => memo('wallTexture', seed, () => wallTextureRaw(seed));
function wallTextureRaw(seed = 1): PBR {
  const r = rng(seed); const S = 512;
  const { c, g } = canvas(S * 2); g.scale(2, 2);
  // üst boya
  g.fillStyle = '#8c9a8a'; g.fillRect(0, 0, S, S);
  blotches(g, S, S * 0.6, r, 'rgba(60,70,50,0.25)', 25, 70);
  blotches(g, S, S * 0.6, r, 'rgba(200,205,180,0.15)', 15, 50);
  // alt fayans bandı (%40)
  const ty = Math.floor(S * 0.6);
  g.fillStyle = '#b9c4b6'; g.fillRect(0, ty, S, S - ty);
  const ts = 32;
  for (let y = ty; y < S; y += ts) for (let x = 0; x < S; x += ts) {
    const v = 175 + r() * 30;
    g.fillStyle = `rgb(${v - 8},${v},${v - 10})`;
    g.fillRect(x + 1, y + 1, ts - 2, ts - 2);
    if (r() < 0.06) { g.fillStyle = 'rgba(40,40,30,0.6)'; g.fillRect(x + 1, y + 1, ts - 2, ts - 2); }
  }
  g.fillStyle = '#4f5a4a'; g.fillRect(0, ty - 6, S, 6); // bordür
  cracks(g, S, S, r, 14);
  drips(g, S, r, 22, 'rgba(70,55,30,0.45)');
  drips(g, S, r, 8, 'rgba(40,30,20,0.5)', ty);
  blotches(g, S, S, r, 'rgba(30,30,20,0.35)', 10, 40);
  // nadir kan izi / el izi
  if (r() < 0.55) {
    const x = r() * S, y = ty - 80 + r() * 120;
    g.fillStyle = 'rgba(90,8,6,0.75)';
    for (let k = 0; k < 4; k++) g.fillRect(x + k * 9, y + r() * 8, 6, 30 + r() * 40);
    drips(g, 30, r, 4, 'rgba(80,5,5,0.6)', y + 40);
  }
  // alt kir
  const grd = g.createLinearGradient(0, S - 70, 0, S);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(25,20,12,0.7)');
  g.fillStyle = grd; g.fillRect(0, S - 70, S, 70);
  noise(g, S, S, r, 0.15, 9000);
  const K = c.width / S;
  const normal = normalFrom(c, (h) => {
    h.fillStyle = 'rgba(0,0,0,0.85)';
    for (let y = ty; y <= S; y += ts) h.fillRect(0, y * K - K, S * K, 2 * K);
    for (let x = 0; x <= S; x += ts) h.fillRect(x * K - K, ty * K, 2 * K, (S - ty) * K);
    h.fillStyle = 'rgba(255,255,255,0.6)'; h.fillRect(0, (ty - 6) * K, S * K, 6 * K);       // bordür çıkıntı
  }, 2.6, 0.3, false);
  // pürüzlülük: fayans parlak, boya mat, kir daha mat
  const rc = canvas(256); rc.g.fillStyle = '#d8d8d8'; rc.g.fillRect(0, 0, 256, 256 * 0.6); rc.g.fillStyle = '#6e6e6e'; rc.g.fillRect(0, 256 * 0.6, 256, 256 * 0.4);
  rc.g.globalAlpha = 0.35; rc.g.drawImage(c, 0, 0, 256, 256); rc.g.globalAlpha = 1;
  return { map: tex(c), bump: bumpFrom(c), normal, rough: tex(rc.c, false) };
}

export const floorTexture = (seed?: number): PBR => memo('floorTexture', seed, () => floorTextureRaw(seed));
function floorTextureRaw(seed = 2): PBR {
  const r = rng(seed); const S = 512;
  const { c, g } = canvas(S * 2); g.scale(2, 2);
  g.fillStyle = '#3a3a33'; g.fillRect(0, 0, S, S);
  const n = 6, ts = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dark = (x + y) % 2 === 0;
    const v = dark ? 95 + r() * 20 : 165 + r() * 25;
    g.fillStyle = `rgb(${v},${v + 3},${v - 6})`;
    g.fillRect(x * ts + 2, y * ts + 2, ts - 4, ts - 4);
    if (r() < 0.15) cracks(g, ts, ts, r, 1); // tek tek kırıklar
  }
  cracks(g, S, S, r, 10, 'rgba(10,10,8,0.8)');
  blotches(g, S, S, r, 'rgba(40,30,15,0.35)', 18, 60);
  blotches(g, S, S, r, 'rgba(10,10,5,0.3)', 10, 30);
  noise(g, S, S, r, 0.2, 12000);
  // pürüzlülük: kuru kirli zemin (açık) + ıslak birikintiler ve derz çizgileri (koyu = parlak)
  const rc = canvas(S); const rg = rc.g;
  rg.fillStyle = '#9a9a9a'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    const x = r() * S, y = r() * S, rad = 12 + r() * 55;
    const gr = rg.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(70,70,70,0.9)'); gr.addColorStop(0.7, 'rgba(85,85,85,0.5)'); gr.addColorStop(1, 'rgba(85,85,85,0)');
    rg.fillStyle = gr; rg.beginPath(); rg.ellipse(x, y, rad, rad * (0.4 + r() * 0.6), r() * 3, 0, 7); rg.fill();
  }
  rg.fillStyle = 'rgba(200,200,200,0.5)';
  for (let y = 0; y <= n; y++) rg.fillRect(0, y * ts - 2, S, 4);
  for (let x = 0; x <= n; x++) rg.fillRect(x * ts - 2, 0, 4, S);
  const rough = tex(rc.c, false, true);
  const K = c.width / S;
  const normal = normalFrom(c, (h) => { h.fillStyle = 'rgba(0,0,0,0.9)'; for (let i = 0; i <= n; i++) { h.fillRect(0, i * ts * K - 2 * K, S * K, 4 * K); h.fillRect(i * ts * K - 2 * K, 0, 4 * K, S * K); } }, 2.4, 0.22);
  return { map: tex(c, true, true), bump: bumpFrom(c, false, true), rough, normal };
}

export const ceilingTexture = (seed?: number): PBR => memo('ceilingTexture', seed, () => ceilingTextureRaw(seed));
function ceilingTextureRaw(seed = 3): PBR {
  const r = rng(seed); const S = 512;
  const { c, g } = canvas(S);
  g.fillStyle = '#4a4a44'; g.fillRect(0, 0, S, S);
  const n = 4, ts = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 150 + r() * 25;
    g.fillStyle = `rgb(${v},${v},${v - 8})`;
    g.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6);
    for (let k = 0; k < 120; k++) { g.fillStyle = 'rgba(60,60,50,0.35)'; g.fillRect(x * ts + r() * ts, y * ts + r() * ts, 2, 2); }
    if (r() < 0.12) { g.fillStyle = '#111'; g.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6); } // eksik panel
  }
  blotches(g, S, S, r, 'rgba(110,80,30,0.45)', 8, 70); // su lekesi
  noise(g, S, S, r, 0.15, 6000);
  const normal = normalFrom(c, (h) => { h.fillStyle = 'rgba(0,0,0,0.9)'; for (let i = 0; i <= n; i++) { h.fillRect(0, i * ts - 3, S, 6); h.fillRect(i * ts - 3, 0, 6, S); } }, 2.0, 0.3);
  return { map: tex(c, true, true), bump: bumpFrom(c, false, true), normal };
}

export function metalTexture(seed = 4, base = '#6d7275'): PBR {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S);
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(0, r() * S, S, 1); }
  blotches(g, S, S, r, 'rgba(120,55,20,0.55)', 20, 25); // pas
  blotches(g, S, S, r, 'rgba(60,25,10,0.5)', 12, 15);
  noise(g, S, S, r, 0.2, 4000);
  return { map: tex(c, true, true), bump: bumpFrom(c, false, true) };
}

export function doorTexture(seed = 5, num = ''): PBR {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S, 512);
  g.fillStyle = '#5d6b62'; g.fillRect(0, 0, S, 512);
  g.fillStyle = '#4b574f'; g.fillRect(14, 14, S - 28, 512 - 28);
  // pencere
  g.fillStyle = '#0b0d0c'; g.fillRect(70, 70, 116, 140);
  g.strokeStyle = '#333'; g.lineWidth = 2;
  for (let i = 0; i < 10; i++) { g.beginPath(); g.moveTo(70, 70 + i * 14); g.lineTo(186, 84 + i * 14); g.stroke(); }
  g.fillStyle = '#8a8a80'; g.fillRect(200, 270, 26, 10); // kol
  g.fillStyle = 'rgba(180,170,140,0.8)'; g.fillRect(90, 230, 76, 26);
  g.fillStyle = '#222'; g.font = 'bold 18px monospace'; g.textAlign = 'center'; g.fillText(num, 128, 249);
  blotches(g, S, 512, r, 'rgba(110,50,20,0.4)', 18, 25);
  drips(g, S, r, 8, 'rgba(40,30,20,0.4)');
  g.fillStyle = 'rgba(15,12,10,0.6)'; g.fillRect(0, 460, S, 52);
  noise(g, S, 512, r, 0.2, 5000);
  return { map: tex(c), bump: bumpFrom(c) };
}

export function skinTexture(seed = 6): THREE.Texture {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S);
  g.fillStyle = '#6d6474'; g.fillRect(0, 0, S, S);
  blotches(g, S, S, r, 'rgba(120,90,130,0.45)', 30, 30);
  blotches(g, S, S, r, 'rgba(40,30,45,0.5)', 25, 20);
  g.strokeStyle = 'rgba(60,20,50,0.55)';
  for (let i = 0; i < 40; i++) { // damarlar
    let x = r() * S, y = r() * S, a = r() * 6.28;
    g.lineWidth = 0.5 + r() * 1.5; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 25; s++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 3; y += Math.sin(a) * 3; g.lineTo(x, y); }
    g.stroke();
  }
  blotches(g, S, S, r, 'rgba(90,15,20,0.35)', 8, 15);
  noise(g, S, S, r, 0.25, 5000);
  return tex(c, true, true);
}

export function fabricTexture(color: string, seed = 7): THREE.Texture {
  const r = rng(seed); const S = 128;
  const { c, g } = canvas(S);
  g.fillStyle = color; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.05})`; g.fillRect(0, y, S, 1); }
  blotches(g, S, S, r, 'rgba(60,45,20,0.35)', 6, 20);
  if (r() < 0.6) blotches(g, S, S, r, 'rgba(90,10,10,0.5)', 2, 12);
  noise(g, S, S, r, 0.15, 1500);
  return tex(c, true, true);
}

export function signTexture(text: string, kind: 'room' | 'exit' | 'warn'): THREE.Texture {
  const { c, g } = canvas(512, 128);
  const r = rng(text.length * 31 + 7);
  if (kind === 'exit') { g.fillStyle = '#0a5a2a'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#c8ffd8'; }
  else if (kind === 'warn') { g.fillStyle = '#c9a516'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#111'; g.fillRect(8, 8, 496, 112); g.fillStyle = '#e0b81c'; }
  else { g.fillStyle = '#d8d6c8'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#1b2a4a'; g.fillRect(0, 0, 512, 18); g.fillStyle = '#1b1b1b'; }
  g.font = 'bold 52px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 70);
  blotches(g, 512, 128, r, 'rgba(50,35,15,0.45)', 6, 30);
  noise(g, 512, 128, r, 0.2, 2000);
  return tex(c);
}

export function arrowTexture(): THREE.Texture {
  const { c, g } = canvas(128);
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(150,255,170,0.9)';
  g.beginPath(); g.moveTo(20, 50); g.lineTo(70, 50); g.lineTo(70, 30); g.lineTo(110, 64); g.lineTo(70, 98); g.lineTo(70, 78); g.lineTo(20, 78); g.closePath(); g.fill();
  return tex(c);
}

export function decalTexture(kind: 'blood' | 'dirt' | 'paper', seed = 9): THREE.Texture {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S);
  g.clearRect(0, 0, S, S);
  if (kind === 'blood') {
    void r; g.drawImage(bloodPoolCanvas(seed, S), 0, 0);
  } else if (kind === 'dirt') {
    blotches(g, S, S, () => 0.25 + r() * 0.5, 'rgba(25,20,10,0.6)', 10, 60);
  } else {
    g.fillStyle = '#d6d0bc'; g.fillRect(40, 30, 176, 220);
    g.fillStyle = '#555';
    for (let i = 0; i < 14; i++) g.fillRect(56, 60 + i * 12, 40 + r() * 100, 3);
    blotches(g, S, S, r, 'rgba(90,60,20,0.3)', 4, 30);
  }
  return tex(c);
}

export function labelTexture(text: string, color: string): THREE.Texture {
  const { c, g } = canvas(256, 64);
  g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 256, 64);
  g.font = '26px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillText(text, 129, 33);
  g.fillStyle = color; g.fillText(text, 128, 32);
  return tex(c);
}

export function posterTexture(kind: number): THREE.Texture {
  const r = rng(300 + kind);
  const { c, g } = canvas(256, 360);
  const bg = ['#d9d2bc', '#c9d6d0', '#e0d4b0', '#d0c8c0'][kind % 4];
  g.fillStyle = bg; g.fillRect(0, 0, 256, 360);
  g.fillStyle = ['#7a1a14', '#1d4a5a', '#2a2a2a', '#5a3a1a'][kind % 4]; g.fillRect(0, 0, 256, 60);
  g.fillStyle = '#f4efe0'; g.font = 'bold 26px Arial'; g.textAlign = 'center';
  const titles = ['SESSİZLİK', 'EL HİJYENİ', 'ZİYARET SAATİ', 'İLAÇ SAATİ'];
  g.fillText(titles[kind % 4], 128, 40);
  g.fillStyle = '#333'; g.font = '15px Arial';
  const lines = [['Lütfen hastaları', 'uyandırmayınız.', '', 'Duvarları', 'dinlemeyiniz.'], ['Ellerinizi', '30 saniye yıkayın.', '', 'Kan lekelerini', 'bildirin.'],
    ['14:00 — 16:00', '', 'Karantina koğuşu', 'ziyarete kapalıdır.', ''], ['Saat 03:14', 'herkes yatağında', 'olmalıdır.', '', 'İSTİSNA YOK.']][kind % 4];
  lines.forEach((l, i) => g.fillText(l, 128, 110 + i * 26));
  // basit piktogram
  g.strokeStyle = '#444'; g.lineWidth = 4; g.beginPath(); g.arc(128, 290, 34, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(104, 266); g.lineTo(152, 314); g.stroke();
  blotches(g, 256, 360, r, 'rgba(90,60,20,0.35)', 10, 50);
  drips(g, 256, r, 6, 'rgba(60,40,20,0.4)');
  if (kind === 3) { g.fillStyle = 'rgba(100,5,5,0.7)'; g.font = 'bold 40px Georgia'; g.fillText('BENİ DUY', 128, 250); }
  noise(g, 256, 360, r, 0.2, 3000);
  return tex(c);
}

export function clockTexture(): THREE.Texture {
  const { c, g } = canvas(256);
  g.fillStyle = '#efece0'; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#222'; g.lineWidth = 10; g.stroke();
  g.fillStyle = '#222'; g.font = 'bold 26px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(String(i), 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); }
  const hand = (a: number, len: number, w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len); g.stroke(); };
  hand((3 + 14 / 60) / 12 * Math.PI * 2 - Math.PI / 2, 55, 8); // 03:14
  hand(14 / 60 * Math.PI * 2 - Math.PI / 2, 85, 5);
  g.fillStyle = 'rgba(120,80,30,0.3)'; g.beginPath(); g.arc(90, 170, 40, 0, 7); g.fill();
  return tex(c);
}

/** Dikey yumuşak ışın (ışık hüzmesi / işaretçi) */
export function beamTexture(): THREE.Texture {
  const { c, g } = canvas(64, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 256);
  const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  return tex(c);
}

export function dotTexture(): THREE.Texture {
  const { c, g } = canvas(32);
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return tex(c);
}

export function woodTexture(seed = 50, base = '#5a3d26'): PBR {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S);
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    const v = Math.sin(y * 0.08 + r() * 0.5) * 18 + (r() - 0.5) * 10;
    g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 220 : 0},${v > 0 ? 180 : 0},${Math.abs(v) / 255})`;
    g.fillRect(0, y, S, 2);
  }
  for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(30,18,8,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, r() * S); g.bezierCurveTo(S / 3, r() * S, S * 0.6, r() * S, S, r() * S); g.stroke(); }
  blotches(g, S, S, r, 'rgba(20,12,5,0.4)', 8, 30);
  noise(g, S, S, r, 0.18, 3000);
  return { map: tex(c, true, true), bump: bumpFrom(c, false, true) };
}

export function lockerTexture(seed = 60): PBR {
  const r = rng(seed); const W2 = 128, H2 = 384;
  const { c, g } = canvas(W2, H2);
  g.fillStyle = '#56636a'; g.fillRect(0, 0, W2, H2);
  g.fillStyle = '#4a565c'; g.fillRect(6, 6, W2 - 12, H2 - 12);
  for (const y0 of [24, 300]) for (let i = 0; i < 6; i++) { g.fillStyle = '#111'; g.fillRect(28, y0 + i * 9, W2 - 56, 4); g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(28, y0 + i * 9 + 4, W2 - 56, 1); }
  g.fillStyle = '#9aa'; g.fillRect(W2 - 26, 170, 8, 40);
  g.fillStyle = '#ddd'; g.fillRect(30, 110, 68, 22); g.fillStyle = '#222'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText(`P-${Math.floor(r() * 90 + 10)}`, 64, 126);
  blotches(g, W2, H2, r, 'rgba(110,50,20,0.45)', 14, 18);
  drips(g, W2, r, 6, 'rgba(60,30,10,0.4)');
  noise(g, W2, H2, r, 0.2, 3000);
  return { map: tex(c), bump: bumpFrom(c) };
}

/** Yırtık, delikli kumaş (alfa) */
export function tatteredTexture(color: string, seed = 70): THREE.Texture {
  const r = rng(seed); const S = 256;
  const { c, g } = canvas(S);
  g.fillStyle = color; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 3) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.06})`; g.fillRect(0, y, S, 1); }
  blotches(g, S, S, r, 'rgba(70,40,20,0.5)', 10, 40);
  blotches(g, S, S, r, 'rgba(90,8,8,0.6)', 5, 25);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 22; i++) { g.beginPath(); g.ellipse(r() * S, r() * S, 4 + r() * 18, 3 + r() * 10, r() * 3, 0, 7); g.fill(); }
  // alt kenar yırtıkları
  g.beginPath(); g.moveTo(0, S);
  for (let x = 0; x <= S; x += 8) g.lineTo(x, S - 10 - r() * 70);
  g.lineTo(S, S); g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}

export function knurlTexture(): THREE.Texture {
  const { c, g } = canvas(64);
  g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#3a3c40'; g.lineWidth = 1;
  for (let i = -64; i < 128; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
  const t = tex(c, true, true); t.repeat.set(3, 2); return t;
}

export function paleSkinTexture(seed = 90): THREE.Texture {
  const r = rng(seed); const S = 512;
  const { c, g } = canvas(S);
  g.fillStyle = '#a9a89a'; g.fillRect(0, 0, S, S);
  blotches(g, S, S, r, 'rgba(140,150,130,0.4)', 40, 60);
  blotches(g, S, S, r, 'rgba(70,60,80,0.45)', 30, 35);
  blotches(g, S, S, r, 'rgba(110,40,50,0.3)', 14, 25);
  g.strokeStyle = 'rgba(50,40,70,0.55)';
  for (let i = 0; i < 70; i++) {
    let x = r() * S, y = r() * S, a = r() * 6.28;
    g.lineWidth = 0.6 + r() * 1.8; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 30; s++) { a += (r() - 0.5) * 0.8; x += Math.cos(a) * 4; y += Math.sin(a) * 4; g.lineTo(x, y); if (r() < 0.06) { g.stroke(); g.beginPath(); g.moveTo(x, y); } }
    g.stroke();
  }
  // dikiş izleri
  g.strokeStyle = 'rgba(30,10,10,0.8)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { const x = r() * S, y = r() * S, len = 40 + r() * 80; g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (r() - 0.5) * 30); g.stroke(); for (let k = 0; k < len; k += 8) { g.beginPath(); g.moveTo(x + k, y - 5); g.lineTo(x + k + 2, y + 5); g.stroke(); } }
  noise(g, S, S, r, 0.22, 12000);
  return tex(c, true, true);
}

export function bloodTextTexture(text: string): THREE.Texture {
  const r = rng(text.length * 13 + 1);
  const { c, g } = canvas(1024, 256);
  g.clearRect(0, 0, 1024, 256);
  let fs = 110; g.font = `bold ${fs}px "Special Elite", Georgia, serif`;
  while (g.measureText(text).width > 940 && fs > 30) { fs -= 6; g.font = `bold ${fs}px "Special Elite", Georgia, serif`; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(110,6,6,0.92)';
  g.save(); g.translate(512, 128); g.rotate((r() - 0.5) * 0.08); g.fillText(text, 0, 0); g.restore();
  // akıntılar
  for (let i = 0; i < 26; i++) { const x = 80 + r() * 860, y = 150 + r() * 30, len = 20 + r() * 90; const grd = g.createLinearGradient(0, y, 0, y + len); grd.addColorStop(0, 'rgba(100,5,5,0.8)'); grd.addColorStop(1, 'rgba(100,5,5,0)'); g.fillStyle = grd; g.fillRect(x, y, 2 + r() * 4, len); }
  return tex(c);
}
