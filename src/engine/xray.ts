// Yerdeki arkadaş: duvarların arkasından görünen kırmızı ışıltılı siluet + üstünde kurtarma işareti
import * as THREE from 'three';

export interface Aura { root: THREE.Object3D; set(on: boolean, t: number, bleed01: number): void; dispose(): void }

let iconTex: THREE.Texture | null = null;
function icon() {
  if (iconTex) return iconTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.shadowColor = '#ff2020'; g.shadowBlur = 18;
  g.fillStyle = 'rgba(120,0,0,0.55)'; g.beginPath(); g.arc(64, 64, 40, 0, 7); g.fill();
  g.strokeStyle = '#ff4a3a'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 40, 0, 7); g.stroke();
  g.fillStyle = '#ffffff'; g.fillRect(56, 38, 16, 52); g.fillRect(38, 56, 52, 16);
  iconTex = new THREE.CanvasTexture(c); iconTex.colorSpace = THREE.SRGBColorSpace;
  return iconTex;
}

/** modelin tüm deri meshlerinin, aynı iskeleti paylaşan "her şeyin önünde" kopyası */
export function attachAura(model: THREE.Object3D): Aura {
  const root = new THREE.Group(); root.name = 'aura';
  const mat = new THREE.MeshBasicMaterial({ color: '#ff1a10', transparent: true, opacity: 0.35, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ghosts: THREE.Mesh[] = [];
  const list: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isMesh && o.visible) list.push(s); });
  for (const s of list) {
    if (/opacity|lash|hair/i.test(((Array.isArray(s.material) ? s.material[0] : s.material) as THREE.Material).name)) continue;
    let gm: THREE.Mesh;
    if (s.isSkinnedMesh) { const k = new THREE.SkinnedMesh(s.geometry, mat); k.bind(s.skeleton, s.bindMatrix); k.bindMode = s.bindMode; gm = k; }
    else gm = new THREE.Mesh(s.geometry, mat);
    gm.frustumCulled = false; gm.renderOrder = 999; gm.visible = false;
    s.add(gm);   // aynı dönüşüm; deri meshi için iskelet zaten paylaşılıyor
    ghosts.push(gm);
  }
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: icon(), depthTest: false, depthWrite: false, transparent: true, fog: false, sizeAttenuation: false }));
  spr.scale.setScalar(0.05); spr.position.y = 1.0; spr.renderOrder = 1000; spr.visible = false; root.add(spr);
  return {
    root,
    set(on, t, bleed01) {
      // kanama ilerledikçe daha hızlı yanıp söner
      const pulse = 0.5 + 0.5 * Math.sin(t * (3 + bleed01 * 7));
      mat.opacity = on ? 0.32 + pulse * 0.38 : 0;
      for (const g of ghosts) g.visible = on;
      spr.visible = on; spr.material.opacity = 0.65 + pulse * 0.35;
      spr.scale.setScalar(0.045 + pulse * 0.012);
    },
    dispose() { for (const g of ghosts) g.removeFromParent(); root.removeFromParent(); mat.dispose(); spr.material.dispose(); },
  };
}
