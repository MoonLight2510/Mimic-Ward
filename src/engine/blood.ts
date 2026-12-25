// Gerçekçi kan dokuları (tamamen prosedürel): kalın koyu göl + ince parlak kenarlar + kurumuş kahverengi halka,
// çarpma yönünde kuyruklu damlalar, aşağı akan izler, avuç çizgili el izleri. Her doku için kabartma (ıslak parlaklık) haritası.
import * as THREE from 'three';
import { rng } from './textures';

type Ctx = CanvasRenderingContext2D;
function mk(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! }; }

/** düzensiz (gürültülü) kenarlı leke yolu */
function blobPath(g: Ctx, r: () => number, x: number, y: number, rad: number, wob = 0.35, pts = 64, begin = true) {
  const ph = [r() * 6, r() * 6, r() * 6];
  if (begin) g.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const k = 1 + wob * (Math.sin(a * 3 + ph[0]) * 0.5 + Math.sin(a * 5 + ph[1]) * 0.3 + Math.sin(a * 9 + ph[2]) * 0.2);
    const px = x + Math.cos(a) * rad * k, py = y + Math.sin(a) * rad * k;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
}
/** kanın katmanları (yumuşak kenarlı): kurumuş kenar → taze kırmızı gövde → kalın koyu kısım → pıhtı çekirdek */
function layered(g: Ctx, draw: (grow: number) => void) {
  g.save();
  g.filter = 'blur(3px)'; g.fillStyle = 'rgba(66,16,8,0.5)'; draw(1.07);
  g.filter = 'blur(0.8px)'; g.fillStyle = 'rgba(118,9,9,0.9)'; draw(1.0);
  g.filter = 'blur(5px)'; g.fillStyle = 'rgba(62,2,3,0.85)'; draw(0.74);
  g.filter = 'blur(8px)'; g.fillStyle = 'rgba(28,0,1,0.8)'; draw(0.46);
  g.filter = 'none';
  g.restore();
}
/** kuyruklu damla: çarpma yönünde uzar */
function droplet(g: Ctx, x: number, y: number, rad: number, ang: number, len: number) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.beginPath(); g.ellipse(0, 0, rad * 1.25, rad, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-rad * 0.2, -rad * 0.6); g.quadraticCurveTo(len * 0.6, 0, len, 0); g.quadraticCurveTo(len * 0.6, 0, -rad * 0.2, rad * 0.6); g.fill();
  g.restore();
}
/** kabartma haritası: kalın yerler yüksek → ıslak, kabarık parlama */
function heightFrom(src: HTMLCanvasElement) {
  const { c, g } = mk(src.width, src.height);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.filter = 'blur(2px)'; g.drawImage(src, 0, 0); g.filter = 'none';
  const d = g.getImageData(0, 0, c.width, c.height); const p = d.data;
  for (let i = 0; i < p.length; i += 4) { const a = p[i + 3] / 255; const dark = 1 - p[i] / 140; const v = Math.max(0, Math.min(255, a * (110 + dark * 145))); p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return c;
}
function toTex(c: HTMLCanvasElement, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/** yerde kan gölü: kalın, ıslak, etrafında sıçramalar */
export function bloodPoolCanvas(seed: number, S = 512) {
  const r = rng(seed); const { c, g } = mk(S, S);
  const cx = S / 2 + (r() - 0.5) * S * 0.1, cy = S / 2 + (r() - 0.5) * S * 0.1;
  const lobes = Array.from({ length: 5 + Math.floor(r() * 4) }, () => ({ x: cx + (r() - 0.5) * S * 0.32, y: cy + (r() - 0.5) * S * 0.32, rad: S * (0.06 + r() * 0.12) }));
  const seeds = lobes.map(() => r() * 1e6);
  layered(g, (k) => { g.beginPath(); lobes.forEach((l, i) => { const rr = rng(seeds[i]); blobPath(g, rr, l.x, l.y, l.rad * k, 0.28, 64, false); }); g.fill(); });
  // akıntı kolları: yuvarlak uçlu, kıvrılan ince dereler
  g.save(); g.filter = 'blur(0.8px)'; g.strokeStyle = 'rgba(105,7,7,0.88)'; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const a = r() * 7, L = S * (0.1 + r() * 0.16); let x = cx + Math.cos(a) * S * 0.13, y = cy + Math.sin(a) * S * 0.13;
    g.lineWidth = 5 + r() * 7; g.beginPath(); g.moveTo(x, y);
    for (let k = 1; k <= 6; k++) { const aa = a + Math.sin(k * 1.3 + i) * 0.35; x += Math.cos(aa) * L / 6; y += Math.sin(aa) * L / 6; g.lineTo(x, y); g.lineWidth *= 0.92; }
    g.stroke(); g.fillStyle = 'rgba(95,6,6,0.9)'; g.beginPath(); g.arc(x, y, 4 + r() * 4, 0, 7); g.fill();
  }
  g.restore();
  // çevreye düşmüş damlalar (kuyruklar dışa doğru)
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2, d = S * (0.22 + r() * 0.26), rad = 1 + r() * r() * 7;
    g.fillStyle = r() < 0.3 ? 'rgba(60,8,5,0.8)' : 'rgba(105,6,6,0.88)';
    droplet(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rad, a, rad * (1.5 + r() * 4));
  }
  // yüzey: pıhtı damarları ve ışık yansıması
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(20,0,0,${0.15 + r() * 0.2})`; g.lineWidth = 1 + r() * 3; g.beginPath(); const x = cx + (r() - 0.5) * S * 0.4, y = cy + (r() - 0.5) * S * 0.4; g.moveTo(x, y); g.bezierCurveTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60, x + (r() - 0.5) * 90, y + (r() - 0.5) * 90); g.stroke(); }
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(255,200,200,${0.05 + r() * 0.07})`; g.beginPath(); g.ellipse(cx + (r() - 0.5) * S * 0.3, cy + (r() - 0.5) * S * 0.3, 6 + r() * 18, 2 + r() * 4, r() * 3, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  return c;
}

/** duvarda sıçrama + aşağı akan izler (+ istenirse el izleri) */
export function bloodWallCanvas(seed: number, hands = false, W = 512, H = 512) {
  const r = rng(seed); const { c, g } = mk(W, H);
  const cx = W * (0.35 + r() * 0.3), cy = H * (0.22 + r() * 0.15);
  // çarpma merkezi
  const sd = r() * 1e6; layered(g, (k) => { blobPath(g, rng(sd), cx, cy, W * 0.07 * k, 0.5, 64); g.fill(); });
  // ışınsal sıçrama: merkezden dışa uzayan damlalar
  for (let i = 0; i < 90; i++) {
    const a = r() * Math.PI * 2, d = W * (0.05 + r() * r() * 0.4), rad = 0.8 + r() * r() * 6;
    g.fillStyle = `rgba(${90 + r() * 30},${3 + r() * 6},${4 + r() * 4},${0.75 + r() * 0.2})`;
    droplet(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, rad, a, rad * (2 + r() * 6));
  }
  // akan izler: yerçekimiyle aşağı, sonunda damla şişkinliği, yer yer kalınlaşma
  for (let i = 0; i < 16; i++) {
    const x = cx + (r() - 0.5) * W * 0.32, y = cy + (r() - 0.3) * H * 0.12, len = H * (0.12 + r() * r() * 0.55), w = 1.5 + r() * 5;
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, 'rgba(95,4,4,0.92)'); gr.addColorStop(0.7, 'rgba(80,3,3,0.8)'); gr.addColorStop(1, 'rgba(60,3,3,0.55)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x, y);
    let px = x; for (let yy = 0; yy <= len; yy += 8) { px += (r() - 0.5) * 1.2; g.lineTo(px + w * (0.8 + 0.3 * Math.sin(yy * 0.05 + i)), y + yy); }
    g.lineTo(px, y + len); g.lineTo(x - 0.5, y); g.fill();
    g.beginPath(); g.ellipse(px + w * 0.5, y + len, w * 0.9, w * 1.3, 0, 0, 7); g.fill();
  }
  if (hands) for (let k = 0; k < 2 + Math.floor(r() * 2); k++) handPrint(g, r, W * (0.2 + r() * 0.6), H * (0.45 + r() * 0.3), 1.2 + r() * 0.5, (r() - 0.5) * 0.6);
  return c;
}
/** avuç + parmaklar, avuç çizgileri boşluk olarak, aşağı doğru sürüklenmiş */
export function handPrint(g: Ctx, r: () => number, x: number, y: number, s: number, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
  g.fillStyle = 'rgba(95,5,5,0.85)';
  g.filter = 'blur(0.6px)';
  g.beginPath(); g.moveTo(-14, -14); g.bezierCurveTo(-16, 6, -10, 18, 0, 19); g.bezierCurveTo(10, 18, 15, 8, 14, -14); g.closePath(); g.fill();
  const fingers = [[-10.5, -24, 3.4, 9, -0.18], [-3.5, -28, 3.6, 11, -0.05], [3.6, -27.5, 3.5, 10.5, 0.05], [10.5, -22, 3.1, 8.5, 0.2]];
  for (const [fx, fy, rw, rh, ra] of fingers) { g.beginPath(); g.ellipse(fx, fy, rw, rh, ra, 0, 7); g.fill(); g.beginPath(); g.ellipse(fx * 1.02, fy - rh * 0.9, rw * 0.9, rw * 1.1, ra, 0, 7); g.fill(); }
  g.beginPath(); g.ellipse(17, -1, 3.8, 9.5, 0.9, 0, 7); g.fill();
  g.filter = 'none';
  // avuç çizgileri (boş)
  g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(-12, -6); g.quadraticCurveTo(0, -2, 12, -8); g.stroke();
  g.beginPath(); g.moveTo(-10, 2); g.quadraticCurveTo(0, 5, 9, 0); g.stroke();
  g.beginPath(); g.moveTo(8, 12); g.quadraticCurveTo(4, 0, 9, -9); g.stroke();
  for (let i = 0; i < 25; i++) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect((r() - 0.5) * 26, (r() - 0.5) * 30 - 5, 1, 1); }
  g.globalCompositeOperation = 'source-over';
  // sürüklenme: parmak uçlarından aşağı izler
  for (const [fx] of fingers) { const gr = g.createLinearGradient(0, 0, 0, 60 + r() * 40); gr.addColorStop(0, 'rgba(90,4,4,0.55)'); gr.addColorStop(1, 'rgba(90,4,4,0)'); g.fillStyle = gr; g.fillRect(fx - 2.5, 0, 5, 60 + r() * 40); }
  g.restore();
}
/** yerde sürüklenme izi (uzun): ortası yoğun, kenarları fırça gibi çizgili */
export function bloodDragCanvas(seed: number) {
  const r = rng(seed); const { c, g } = mk(192, 768);
  const sd = r() * 1e6; layered(g, (k) => { blobPath(g, rng(sd), 96, 70, 52 * k, 0.35); g.fill(); });
  for (let i = 0; i < 22; i++) {
    const x = 40 + r() * 112, w = 2 + r() * 10, a = 0.35 + r() * 0.5;
    const gr = g.createLinearGradient(0, 60, 0, 768); gr.addColorStop(0, `rgba(95,5,5,${a})`); gr.addColorStop(0.55, `rgba(80,4,4,${a * 0.7})`); gr.addColorStop(1, 'rgba(60,3,3,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x, 60);
    for (let y = 60; y <= 768; y += 24) g.lineTo(x + Math.sin(y * 0.012 + i) * 9 + (r() - 0.5) * 2, y);
    g.lineTo(x + w, 768); for (let y = 768; y >= 60; y -= 24) g.lineTo(x + w + Math.sin(y * 0.012 + i) * 9, y); g.fill();
  }
  return c;
}

export interface BloodOpts { kind: 'pool' | 'wall' | 'hands' | 'drag'; seed: number; opacity?: number }
const cache = new Map<string, THREE.MeshStandardMaterial>();
/** ıslak kan malzemesi (renk + kabartma, düşük pürüzlülük) — önbellekli */
export function bloodMaterial(o: BloodOpts) {
  const key = `${o.kind}|${o.seed}|${o.opacity ?? 1}`;
  let m = cache.get(key); if (m) return m;
  const cv = o.kind === 'pool' ? bloodPoolCanvas(o.seed) : o.kind === 'drag' ? bloodDragCanvas(o.seed) : bloodWallCanvas(o.seed, o.kind === 'hands');
  m = new THREE.MeshStandardMaterial({ map: toTex(cv), bumpMap: toTex(heightFrom(cv), false), bumpScale: 2.2, roughness: o.kind === 'pool' ? 0.12 : 0.28, metalness: 0.05,
    transparent: true, opacity: o.opacity ?? 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  cache.set(key, m); return m;
}
