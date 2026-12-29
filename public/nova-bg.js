/* NOVA — site background: Three.js particle wave.
   Adapted from the three.js r170 example "webgl_points_waves"
   (https://threejs.org/examples/webgl_points_waves.html) to run on the vendored
   three.js build (no CDN, no Stats): a grid of points in the XZ plane displaced by
   crossed sine waves. The wave math runs in the vertex shader, and the field is
   viewed from above at an angle so it lives mostly in the lower half of the screen,
   fading into the dark towards the horizon. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = document.getElementById('bg-canvas');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
} catch (err) {
  document.documentElement.classList.add('no-webgl');
}

if (renderer) init();

function init() {
  const BASE_ACCENT = '#2ee56b';
  const BG_COLOR = 0x040706;
  const accent = new THREE.Color(BASE_ACCENT);
  const targetAccent = new THREE.Color(BASE_ACCENT);

  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 1.5);

  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(BG_COLOR, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_COLOR);

  // Camera looks down at the wave field from an angle; the target is lifted so the
  // surface sits in the lower half of the viewport and the top stays dark.
  const CAM_POS = new THREE.Vector3(0, 26, 60);
  const CAM_TARGET = new THREE.Vector3(0, 8, -10);
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 260);
  camera.position.copy(CAM_POS);
  camera.lookAt(CAM_TARGET);

  /* ── wave field (reference grid: AMOUNTX × AMOUNTY points on the XZ plane) ── */
  const small = window.innerWidth < 760;
  const AMOUNTX = reduceMotion ? 84 : (small ? 90 : 126);
  const AMOUNTY = reduceMotion ? 36 : (small ? 38 : 52);
  const SEP_X = 1.37;
  const SEP_Z = 1.45;
  const Z_CENTER = -9;
  const WAVE_Y = -4;
  const HALF_WIDTH = ((AMOUNTX - 1) * SEP_X) / 2;
  const HALF_DEPTH = ((AMOUNTY - 1) * SEP_Z) / 2;
  const NEAR_Z = Z_CENTER + HALF_DEPTH; // near edge of the field (closest to the viewer)

  const numParticles = AMOUNTX * AMOUNTY;
  const positions = new Float32Array(numParticles * 3);
  const grid = new Float32Array(numParticles * 2);
  const seeds = new Float32Array(numParticles);
  let p = 0, g = 0;
  for (let ix = 0; ix < AMOUNTX; ix++) {
    for (let iy = 0; iy < AMOUNTY; iy++) {
      positions[p] = ix * SEP_X - HALF_WIDTH;
      positions[p + 1] = 0;
      positions[p + 2] = iy * SEP_Z - HALF_DEPTH + Z_CENTER;
      grid[g] = ix;
      grid[g + 1] = iy;
      seeds[p / 3] = Math.random();
      p += 3;
      g += 2;
    }
  }
  const waveGeo = new THREE.BufferGeometry();
  waveGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  waveGeo.setAttribute('aGrid', new THREE.BufferAttribute(grid, 2));
  waveGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const waveUniforms = {
    uTime: { value: 0 },
    uPhase: { value: 0 },                                   // the reference's "count"
    uHeight: { value: reduceMotion ? 1.6 : 2.4 },           // crest height in world units
    uSize: { value: 1.55 },
    uViewScale: { value: pixelRatio() * Math.min(1.6, Math.max(0.7, window.innerHeight / 900)) },
    uEnergy: { value: 0 },                                  // 0 idle → 1 playing
    uFadeNear: { value: 84 },                               // view depth where the far fade starts
    uFadeFar: { value: 110 },                               // view depth where particles vanish
    uNearZ: { value: NEAR_Z },
    uHalfWidth: { value: HALF_WIDTH },
    uColor: { value: accent },
    uCore: { value: new THREE.Color(0.86, 1.0, 0.93) },
  };

  const waveMat = new THREE.ShaderMaterial({
    uniforms: waveUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uPhase;
      uniform float uHeight;
      uniform float uSize;
      uniform float uViewScale;
      uniform float uEnergy;
      uniform float uFadeNear;
      uniform float uFadeFar;
      uniform float uNearZ;
      uniform float uHalfWidth;
      uniform vec3 uColor;
      uniform vec3 uCore;
      attribute vec2 aGrid;
      attribute float aSeed;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec3 p = position;

        // crossed sine waves on the grid (same shape as the three.js points_waves example)
        float w1 = sin((aGrid.x + uPhase) * 0.30);
        float w2 = sin((aGrid.y + uPhase) * 0.46);
        float w3 = sin((aGrid.x * 0.55 + aGrid.y * 0.80) - uPhase * 0.42);
        float h = (w1 + w2) * 0.5 + w3 * 0.22;
        p.y += h * uHeight;

        float crest = clamp(h * 0.42 + 0.5, 0.0, 1.0);
        float twinkle = 0.76 + 0.24 * sin(uTime * 1.1 + aSeed * 41.0);

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float depth = max(1.0, -mv.z);

        float size = (0.55 + crest * 1.7) * (0.88 + aSeed * 0.24);
        gl_PointSize = size * uSize * uViewScale * (140.0 / depth) * (1.0 + uEnergy * 0.18);
        gl_Position = projectionMatrix * mv;

        // fade distant rows, the side edges and the very near edge into the dark
        float fadeFar = 1.0 - smoothstep(uFadeNear, uFadeFar, depth);
        float fadeSide = 1.0 - smoothstep(0.80, 1.0, abs(position.x) / uHalfWidth);
        float fadeNear = 1.0 - smoothstep(uNearZ - 10.0, uNearZ, position.z);

        vAlpha = fadeFar * fadeSide * fadeNear * (0.40 + 0.60 * crest) * twinkle * mix(0.84, 1.0, uEnergy);
        vColor = mix(uColor, uCore, pow(crest, 3.0) * 0.6);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float core = 1.0 - smoothstep(0.0, 0.5, d);
        float glow = pow(core, 2.4);
        gl_FragColor = vec4(vColor * (0.6 + core), glow * vAlpha);
      }
    `,
  });

  const wave = new THREE.Points(waveGeo, waveMat);
  wave.position.y = WAVE_Y;
  wave.frustumCulled = false;
  scene.add(wave);

  /* ── slow floating dust for depth ── */
  const DUST = reduceMotion ? 130 : (small ? 190 : 320);
  const DUST_RANGE_Y = 34;
  const dPos = new Float32Array(DUST * 3);
  const dSeed = new Float32Array(DUST);
  const dSize = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dPos[i * 3] = (Math.random() - 0.5) * 170;
    dPos[i * 3 + 1] = Math.random() * DUST_RANGE_Y;
    dPos[i * 3 + 2] = -45 + Math.random() * 73;
    dSeed[i] = Math.random();
    dSize[i] = 0.55 + Math.random() * 1.5;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));

  const dustUniforms = {
    uTime: { value: 0 },
    uSize: { value: 1.15 },
    uViewScale: { value: waveUniforms.uViewScale.value },
    uEnergy: { value: 0 },
    uFadeNear: { value: 84 },
    uFadeFar: { value: 110 },
    uBaseY: { value: WAVE_Y },
    uRangeY: { value: DUST_RANGE_Y },
    uColor: { value: accent },
    uCore: { value: new THREE.Color(0.86, 1.0, 0.93) },
  };
  const dustMat = new THREE.ShaderMaterial({
    uniforms: dustUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uSize;
      uniform float uViewScale;
      uniform float uEnergy;
      uniform float uFadeNear;
      uniform float uFadeFar;
      uniform float uBaseY;
      uniform float uRangeY;
      uniform vec3 uColor;
      uniform vec3 uCore;
      attribute float aSeed;
      attribute float aSize;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec3 p = position;
        float drift = 0.55 + aSeed * 0.9;
        p.y = mod(p.y + uTime * drift, uRangeY) + uBaseY;
        p.x += sin(uTime * 0.21 + aSeed * 12.6) * 2.4;
        p.z += cos(uTime * 0.17 + aSeed * 7.4) * 1.8;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float depth = max(1.0, -mv.z);
        gl_PointSize = aSize * uSize * uViewScale * (120.0 / depth) * (1.0 + uEnergy * 0.12);
        gl_Position = projectionMatrix * mv;

        float tw = 0.45 + 0.55 * sin(uTime * (0.5 + aSeed * 0.9) + aSeed * 37.0);
        float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, depth);
        vAlpha = fade * (0.12 + 0.30 * tw) * mix(0.85, 1.0, uEnergy);
        vColor = mix(uColor, uCore, 0.3);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float core = 1.0 - smoothstep(0.0, 0.5, d);
        gl_FragColor = vec4(vColor * (0.6 + core), pow(core, 2.4) * vAlpha);
      }
    `,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  /* ── post processing: soft neon bloom ── */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.72, 0.8, 0.14);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ── state ── */
  let t = 0;
  let phase = 0;
  let energy = 0;
  let targetEnergy = document.body.classList.contains('is-playing') ? 1 : 0;
  let mx = 0, my = 0;        // pointer -1..1
  let camX = 0, camY = 0;
  let raf = 0;
  let running = false;
  let last = 0;

  window.addEventListener('pointermove', (e) => {
    if (reduceMotion) return;
    mx = (e.clientX / window.innerWidth - 0.5) * 2;
    my = -(e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  function applySize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = pixelRatio();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    const vs = pr * Math.min(1.6, Math.max(0.7, h / 900));
    waveUniforms.uViewScale.value = vs;
    dustUniforms.uViewScale.value = vs;
  }
  window.addEventListener('resize', applySize);

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
    last = now;

    const motion = reduceMotion ? 0.25 : 1;
    t += dt * motion;

    // idle ⇄ playing transition (smooth, no jumps)
    energy += (targetEnergy - energy) * Math.min(1, dt * 1.3);
    if (reduceMotion) energy = Math.min(energy, 0.35);

    // slow and calm when idle; taller and faster while music plays
    phase += dt * motion * (1.15 + energy * 1.35);
    waveUniforms.uTime.value = t;
    waveUniforms.uPhase.value = phase;
    waveUniforms.uHeight.value = (reduceMotion ? 1.6 : 2.4) + energy * 2.0;
    waveUniforms.uEnergy.value = energy;
    dustUniforms.uTime.value = t;
    dustUniforms.uEnergy.value = energy;
    bloom.strength = 0.72 + energy * 0.18;

    // accent color easing
    accent.lerp(targetAccent, 1 - Math.exp(-dt * 1.8));

    // subtle mouse parallax
    const tx = reduceMotion ? 0 : mx;
    const ty = reduceMotion ? 0 : my;
    camX += (tx * 2.4 - camX) * Math.min(1, dt * 2.2);
    camY += (ty * 1.2 - camY) * Math.min(1, dt * 2.2);
    camera.position.set(CAM_POS.x + camX, CAM_POS.y + camY, CAM_POS.z);
    camera.lookAt(CAM_TARGET);

    composer.render();
  }

  function start() {
    if (running || document.hidden) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // pause rendering while the tab is hidden
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { start(); });
  start();

  /* ── public API ── */
  window.NovaBG = {
    setAccent(hex) {
      try { targetAccent.set(hex || BASE_ACCENT); } catch { targetAccent.set(BASE_ACCENT); }
    },
    setPlaying(playing) {
      targetEnergy = playing ? 1 : 0;
    },
  };

  // sync with whatever NovaFX already discovered before this module booted
  const cur = window.NovaFX && window.NovaFX.current;
  if (cur && cur.accent) {
    try { accent.set(cur.accent); targetAccent.set(cur.accent); } catch {}
  }
  if (document.body.classList.contains('is-playing')) targetEnergy = 1;
}
