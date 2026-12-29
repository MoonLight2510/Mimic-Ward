import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

const HorrorShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.012 },
    uVignette: { value: 0.9 },
    uAberration: { value: 0.0004 },
    uFear: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uDown: { value: 0 },
    uGlitch: { value: 0 },
    uBlack: { value: 0 },
    uLids: { value: 0 },
    uZoom: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uAberration, uFear, uFlash, uDown, uGlitch, uBlack, uLids, uZoom;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      uv.x += sin(uv.y * 40.0 + uTime * 9.0) * 0.0012 * uFear;
      // glitch: yatay blok kaymaları
      if (uGlitch > 0.0) {
        float blk = floor(uv.y * 24.0);
        float r = rand(vec2(blk, floor(uTime * 30.0)));
        if (r < uGlitch * 0.6) uv.x += (rand(vec2(blk, uTime)) - 0.5) * 0.25 * uGlitch;
        uv += (vec2(rand(vec2(uTime)), rand(vec2(uTime * 1.3))) - 0.5) * 0.02 * uGlitch;
      }
      vec2 dir = uv - 0.5;
      float ab = uAberration * (1.0 + uFear * 1.5) + uGlitch * 0.02;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * ab).b;
      // ani yakınlaşma bulanıklığı (jumpscare atılışı): merkeze doğru ışınsal iz
      if (uZoom > 0.0) {
        vec3 acc = col;
        for (int i = 1; i < 8; i++) { float k = float(i) / 8.0 * uZoom * 0.18; acc += texture2D(tDiffuse, uv - dir * k).rgb; }
        col = acc / 8.0;
      }
      float n = rand(uv * vec2(1920.0, 1080.0) + fract(uTime * 13.7)) - 0.5;
      col += n * (uGrain + uFear * 0.015 + uGlitch * 0.2);
      float v = smoothstep(0.95, 0.25, length(dir) * uVignette * (1.0 + uFear * 0.3 + uDown * 0.8));
      col *= mix(0.62, 1.0, v);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l * 1.3, l * 0.25, l * 0.2), uDown * 0.85);
      if (uGlitch > 0.5 && rand(vec2(floor(uTime * 20.0))) > 0.8) col = vec3(1.0) - col; // negatif flaş
      // sinematik renk: soğuk gölgeler, sıcak ışıklar, yumuşak kontrast
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(vec3(0.9, 1.0, 1.06), vec3(1.05, 1.0, 0.93), smoothstep(0.02, 0.5, lum));
      vec3 c1 = clamp(col, 0.0, 1.0);
      col += (c1 * c1 * (3.0 - 2.0 * c1) - c1) * 0.12;
      col = max(col, vec3(0.0));
      col = mix(col, uFlashColor, uFlash);
      col *= 1.0 - uBlack;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export type FxUniform = 'uTime' | 'uFear' | 'uFlash' | 'uDown' | 'uGrain' | 'uGlitch' | 'uBlack' | 'uLids' | 'uZoom';

export class PostFX {
  composer: EffectComposer;
  pass: ShaderPass;
  bloom: UnrealBloomPass;
  fxaa: ShaderPass;
  private renderer: THREE.WebGLRenderer;
  ao: GTAOPass | null = null;
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, samples = 0, bloom = true, aa = true, ao = false) {
    this.renderer = renderer;
    // MSAA: ince ayrıntılar (gözler, parmaklar, saçlar) titreşmesin
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer = samples > 0
      ? new EffectComposer(renderer, new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples }))
      : new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    const s = renderer.getSize(new THREE.Vector2());
    if (ao) {
      this.ao = new GTAOPass(scene, camera, s.x, s.y);
      this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.9;
      this.composer.addPass(this.ao);
    }
    // NaN/sonsuz piksel temizliği: tek bir bozuk piksel bile ışıma (bloom) bulanıklığıyla tüm ekranı bembeyaz/simsiyah yapıyordu
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() { vec4 c = texture2D(tDiffuse, vUv);
          if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
          gl_FragColor = vec4(clamp(c.rgb, 0.0, 24.0), c.a); }`,
    }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.32, 0.45, 0.92);
    this.bloom.enabled = bloom;
    if (bloom) this.composer.addPass(this.bloom);
    this.pass = new ShaderPass(HorrorShader);
    this.composer.addPass(this.pass);
    this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader);
    if (aa) this.composer.addPass(this.fxaa);
    this.updateFxaa(s.x, s.y);
  }
  private updateFxaa(w: number, h: number) {
    const pr = this.renderer.getPixelRatio();
    (this.fxaa.material.uniforms.resolution.value as THREE.Vector2).set(1 / (w * pr), 1 / (h * pr));
  }
  setSize(w: number, h: number) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); this.ao?.setSize(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio()); this.bloom.resolution.set(w / 2, h / 2); this.updateFxaa(w, h); }
  set(name: FxUniform, v: number) { this.pass.uniforms[name].value = v; }
  flashColor(r: number, g: number, b: number) { (this.pass.uniforms.uFlashColor.value as THREE.Color).setRGB(r, g, b); }
  render() { this.composer.render(); }
}
