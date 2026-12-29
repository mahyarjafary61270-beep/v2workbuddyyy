/* NOVA — 3D background stage.
 *
 * Built directly on two official three.js examples (three r170, vendored in /vendor/three):
 *   1. "webgl_points_waves"        — https://threejs.org/examples/webgl_points_waves.html
 *      (50×50 particle wave field, per-point size attribute + point shaders, mouse-driven camera parallax)
 *   2. "webgl_postprocessing_unreal_bloom"
 *      — https://threejs.org/examples/webgl_postprocessing_unreal_bloom.html
 *      (EffectComposer → RenderPass → UnrealBloomPass → OutputPass)
 *
 * Tuned for NOVA: black stage, neon-green particle gradient, softer/parallax-damped camera,
 * pointer "lift" on the wave plane, and energy/beat sync with the player's body.is-playing state.
 * Desktop only (≥900px + fine pointer). Phones/tablets never load the scene (CSS hides the canvas
 * and this module bails out before creating a renderer).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = document.getElementById('nova-bg');

function boot() {
  const mqDesktop = window.matchMedia('(min-width: 900px) and (pointer: fine)');
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let world = null;

  const sync = () => {
    if (mqDesktop.matches) {
      if (!world) world = createWorld();
      if (world) world.setStill(mqReduce.matches);
    } else if (world) {
      world.dispose();
      world = null;
    }
  };
  sync();
  mqDesktop.addEventListener('change', sync);
  mqReduce.addEventListener('change', sync);
}

/* shaders — adapted from the official webgl_points_waves example:
   same `attribute float scale` + `gl_PointSize = scale * (300.0 / -mvPosition.z)` sizing and
   the same `gl_PointCoord` disc mask, extended with a green gradient, soft core and depth fade */
const VERT = /* glsl */`
  attribute float scale;
  uniform float uPixelRatio;
  varying float vScale;
  varying float vDepth;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
    vDepth = - mvPosition.z;
    vScale = clamp( scale / 80.0, 0.0, 1.0 );
    gl_PointSize = min( scale * ( 300.0 / max( vDepth, 1.0 ) ) * uPixelRatio, 26.0 );
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform float uOpacity;
  varying float vScale;
  varying float vDepth;

  void main() {
    vec2 c = gl_PointCoord - vec2( 0.5 );
    float d = length( c );
    if ( d > 0.5 ) discard;
    float core = smoothstep( 0.5, 0.0, d );
    float fade = smoothstep( 3200.0, 700.0, vDepth );
    vec3 col = mix( uLow, uHigh, smoothstep( 0.12, 0.95, vScale ) );
    gl_FragColor = vec4( col, pow( core, 2.0 ) * uOpacity * fade );
  }
`;

function createWorld() {
  /* ── grid & geometry: verbatim structure from webgl_points_waves ── */
  const SEPARATION = 100, AMOUNTX = 50, AMOUNTY = 50;
  const numParticles = AMOUNTX * AMOUNTY;

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 1, 10000);
  camera.position.set(0, 300, 1000);

  const scene = new THREE.Scene();

  const positions = new Float32Array(numParticles * 3);
  const scales = new Float32Array(numParticles);

  let i = 0, j = 0;
  for (let ix = 0; ix < AMOUNTX; ix++) {
    for (let iy = 0; iy < AMOUNTY; iy++) {
      positions[i] = ix * SEPARATION - ((AMOUNTX * SEPARATION) / 2); // x
      positions[i + 1] = 0; // y
      positions[i + 2] = iy * SEPARATION - ((AMOUNTY * SEPARATION) / 2); // z
      scales[j] = 1;
      i += 3;
      j++;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('scale', new THREE.BufferAttribute(scales, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uLow: { value: new THREE.Color(0x0b5a2e) },
      uHigh: { value: new THREE.Color(0x66ffaa) },
      uOpacity: { value: 0.34 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particles = new THREE.Points(geometry, material);
  scene.add(particles);

  /* ── renderer + bloom composer: from webgl_postprocessing_unreal_bloom ── */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    document.documentElement.classList.add('no-webgl');
    return null;
  }

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x030706, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  material.uniforms.uPixelRatio.value = pixelRatio;

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.45, 0.18);
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  /* ── pointer: camera parallax (example behaviour) + plane hit for the interactive lift ── */
  const half = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const mouse = { x: 0, y: 0 };
  const ndc = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  const wavePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let pointerX = 0, pointerZ = 0, hasPointer = false;

  function onPointerMove(event) {
    if (event.isPrimary === false) return;
    mouse.x = event.clientX - half.x;
    mouse.y = event.clientY - half.y;
    ndc.x = (event.clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(event.clientY / window.innerHeight) * 2 + 1;
    hasPointer = true;
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  function onResize() {
    half.x = window.innerWidth / 2;
    half.y = window.innerHeight / 2;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    composer.setSize(window.innerWidth, window.innerHeight);
    if (still) render(0);
  }
  window.addEventListener('resize', onResize);

  /* ── music sync: the player toggles body.is-playing; track changes fire a short pulse ── */
  const titleEl = document.getElementById('np-title');
  let observer = null;
  if (titleEl) {
    observer = new MutationObserver(() => { burst = 1; });
    observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  /* ── animation state ── */
  let count = 0;
  let energy = 0;
  let beatPhase = 0;
  let burst = 0;
  let still = false;
  let running = false;
  let raf = 0;
  let last = performance.now();

  const isPlaying = () => document.body.classList.contains('is-playing');

  function render(dt) {
    /* energy follows the player: 1 while music plays, calm drift when paused */
    energy += ((isPlaying() ? 1 : 0.16) - energy) * Math.min(1, dt * 1.4);
    beatPhase += dt * (1.2 + energy * 0.6);
    burst *= Math.exp(-dt * 2.4);
    const beat = Math.pow(Math.max(0, Math.sin(beatPhase * Math.PI * 2)), 8) * energy;
    const drive = energy + burst * 0.8;

    /* pointer → world point on the wave plane */
    if (hasPointer) {
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(wavePlane, hit)) {
        pointerX += (hit.x - pointerX) * 0.12;
        pointerZ += (hit.z - pointerZ) * 0.12;
      }
    }

    /* camera parallax — from webgl_points_waves, damped so it reads as a background layer */
    camera.position.x += (mouse.x * 0.16 - camera.position.x) * 0.05;
    camera.position.y += (300 - mouse.y * 0.12 - camera.position.y) * 0.05;
    camera.lookAt(0, 30, 0);

    count += dt * (1.3 + drive * 4.4);
    const amp = 0.66 + energy * 0.3 + beat * 0.14 + burst * 0.22;

    /* wave update — same two-sine formula as the official example, plus the pointer lift */
    const pos = geometry.attributes.position.array;
    const sc = geometry.attributes.scale.array;

    let a = 0, b = 0;
    for (let ix = 0; ix < AMOUNTX; ix++) {
      const sx = Math.sin((ix + count) * 0.3);
      for (let iy = 0; iy < AMOUNTY; iy++) {
        const sy = Math.sin((iy + count) * 0.5);
        let y = (sx * 50 + sy * 50) * amp;
        let s = ((sx + 1) * 20 + (sy + 1) * 20) * (0.78 + energy * 0.28 + beat * 0.14);

        if (hasPointer) {
          const dx = pos[a] - pointerX;
          const dz = pos[a + 2] - pointerZ;
          const g = Math.exp(-(dx * dx + dz * dz) / (2 * 230 * 230));
          y += g * (52 + beat * 46);
          s *= 1 + g * 0.95;
        }

        pos[a + 1] = y;
        sc[b] = s;
        a += 3;
        b++;
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.scale.needsUpdate = true;

    material.uniforms.uOpacity.value = 0.34 + drive * 0.16 + beat * 0.08;
    bloomPass.strength = 0.42 + drive * 0.16 + beat * 0.22;

    composer.render();
  }

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    render(dt);
  }

  function start() {
    if (running || still) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }
  document.addEventListener('visibilitychange', onVisibility);

  /* first frame: render immediately so the stage is never empty */
  render(0);
  start();

  return {
    setStill(value) {
      still = !!value;
      if (still) {
        stop();
        render(0);
      } else {
        start();
      }
    },
    dispose() {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      if (observer) observer.disconnect();
      geometry.dispose();
      material.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}

if (canvas) boot();
