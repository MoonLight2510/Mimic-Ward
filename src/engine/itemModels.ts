// Kapların içinde görünen küçük eşya modelleri (açınca görürsün, E ile alırsın)
import * as THREE from 'three';
import type { ItemType } from '../game/types';
import { bulletMesh, gunMesh } from './gunModel';

const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cyl = (a: number, b: number, h: number, s = 12) => new THREE.CylinderGeometry(a, b, h, s);
const std = (color: string, rough = 0.5, metal = 0, emissive?: string) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(emissive ? { emissive, emissiveIntensity: 0.35 } : {}) });

const M = {
  brass: std('#c9a24a', 0.3, 0.9, '#3a2a08'), steel: std('#9aa0a4', 0.3, 0.9), dark: std('#1c1d1f', 0.5, 0.4),
  ceramic: std('#e8e2d2', 0.35, 0), red: std('#9a1a12', 0.45, 0.2), tag: std('#d9cfa8', 0.9), paper: std('#e4dcc4', 0.95),
  orange: std('#d06a1a', 0.5), white: std('#f2f2ee', 0.4), green: std('#2f6b3a', 0.5), rubber: std('#b51e18', 0.6),
};

/** eşya modeli; yerel +Y yukarı, ~0.15 m boyutlu, kabın tabanına oturur */
export function buildItemModel(item: ItemType): THREE.Group | null {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  switch (item) {
    case 'key': {
      // eski pirinç anahtar + kâğıt etiket "GÜVENLİK"
      add(new THREE.TorusGeometry(0.018, 0.005, 8, 18), M.brass, -0.045, 0.006, 0, Math.PI / 2);
      add(cyl(0.004, 0.004, 0.07, 8), M.brass, 0.0, 0.006, 0, 0, 0, Math.PI / 2);
      add(box(0.012, 0.004, 0.012), M.brass, 0.028, 0.006, 0.008);
      add(box(0.008, 0.004, 0.01), M.brass, 0.018, 0.006, 0.007);
      add(new THREE.TorusGeometry(0.01, 0.0015, 6, 12), M.steel, -0.068, 0.004, 0, Math.PI / 2);
      const tagTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#ded3ac'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#7a1a12'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center'; x.fillText('GÜVENLİK', 64, 40); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
      add(box(0.06, 0.002, 0.03), new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.9 }), -0.1, 0.002, 0.01, 0, 0.3);
      g.scale.setScalar(1.4);
      break;
    }
    case 'fuse': {
      // seramik bıçaklı sigorta
      add(cyl(0.014, 0.014, 0.06, 14), M.ceramic, 0, 0.014, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) { add(cyl(0.016, 0.016, 0.012, 14), M.steel, s * 0.034, 0.014, 0, 0, 0, Math.PI / 2); add(box(0.018, 0.003, 0.012), M.brass, s * 0.048, 0.014, 0); }
      add(box(0.02, 0.0015, 0.012), M.red, 0, 0.028, 0);
      g.scale.setScalar(1.3);
      break;
    }
    case 'fuel': {
      add(box(0.12, 0.16, 0.06), M.red, 0, 0.08, 0);
      add(cyl(0.01, 0.012, 0.04, 8), M.dark, 0.035, 0.175, 0);
      add(new THREE.TorusGeometry(0.025, 0.006, 6, 12, Math.PI), M.red, -0.02, 0.16, 0);
      break;
    }
    case 'gun': {
      // kurusıkı tabanca
      add(box(0.13, 0.03, 0.026), M.dark, 0.02, 0.06, 0);
      add(box(0.04, 0.07, 0.024), std('#3a2a1e', 0.7), -0.03, 0.025, 0, 0, 0, -0.25);
      add(cyl(0.008, 0.008, 0.04, 8), M.steel, 0.1, 0.064, 0, 0, 0, Math.PI / 2);
      add(box(0.02, 0.004, 0.02), M.dark, 0.0, 0.038, 0);
      g.rotation.z = Math.PI / 2; g.position.y = 0.012;
      const w = new THREE.Group(); w.add(g); w.rotation.x = 0;
      // gerçek tabanca: yan yatmış
      gunMesh((real) => { g.visible = false; real.rotation.set(0, 0.5, Math.PI / 2); real.scale.setScalar(0.8); real.position.y = 0.012; w.add(real); });
      return w;
    }
    case 'ammo': {
      add(box(0.07, 0.035, 0.045), M.green, 0, 0.018, 0);
      // gerçek mermiler kutunun önünde
      bulletMesh((b) => { for (let i = 0; i < 3; i++) { const m = b.clone(true); m.rotation.set(0, 0.3 + i * 0.4, 0); m.position.set(-0.03 + i * 0.03, 0.005, 0.05 + (i % 2) * 0.01); g.add(m); } const up = b.clone(true); up.rotation.x = -Math.PI / 2; up.position.set(0.055, 0.0145, 0.045); g.add(up); });
      break;
    }
    case 'battery': {
      for (let i = 0; i < 2; i++) { add(cyl(0.013, 0.013, 0.05, 12), M.orange, i * 0.03, 0.013, 0, Math.PI / 2); add(cyl(0.005, 0.005, 0.006, 8), M.steel, i * 0.03, 0.013, 0.028, Math.PI / 2); }
      break;
    }
    case 'pill': {
      add(cyl(0.02, 0.02, 0.06, 14), std('#b06a1a', 0.2, 0), 0, 0.03, 0);
      add(cyl(0.021, 0.021, 0.016, 14), M.white, 0, 0.066, 0);
      add(cyl(0.0205, 0.0205, 0.025, 14, ), M.paper, 0, 0.03, 0);
      break;
    }
    case 'note': {
      const t = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 80; const x = c.getContext('2d')!; x.fillStyle = '#e8dfc4'; x.fillRect(0, 0, 64, 80); x.fillStyle = '#3a3226'; for (let i = 0; i < 9; i++) x.fillRect(6, 10 + i * 7, 20 + Math.random() * 34, 2); x.fillStyle = 'rgba(110,20,10,0.6)'; x.beginPath(); x.arc(46, 64, 8, 0, 7); x.fill(); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
      add(new THREE.PlaneGeometry(0.1, 0.13), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }), 0, 0.003, 0, -Math.PI / 2, 0, 0.2);
      break;
    }
    case 'crowbar': {
      // paslı, kanlı levye (yatık)
      add(cyl(0.011, 0.011, 0.36, 8), std('#6a4a32', 0.6, 0.6), 0, 0.012, 0, 0, 0, Math.PI / 2);
      add(cyl(0.011, 0.007, 0.06, 8), std('#6a4a32', 0.6, 0.6), 0.2, 0.02, 0.012, 0.6, 0, Math.PI / 2 - 0.6);
      add(new THREE.TorusGeometry(0.03, 0.01, 6, 12, Math.PI), std('#6a4a32', 0.6, 0.6), -0.19, 0.012, 0.026, Math.PI / 2, 0, Math.PI / 2);
      add(box(0.07, 0.002, 0.024), std('#4a0606', 0.2), 0.12, 0.024, 0);
      break;
    }
    case 'cutter': {
      for (const s of [-1, 1]) { add(box(0.2, 0.012, 0.014), M.red, -0.04, 0.008, s * 0.018, 0, s * 0.08); add(box(0.06, 0.014, 0.016), M.steel, 0.09, 0.008, s * 0.006, 0, -s * 0.12); }
      break;
    }
    default: return null;
  }
  return g;
}
