/* NOVA — immersive Three.js background: shader orb, neon orbits, particle field, bloom */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = document.getElementById('bg-canvas');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.documentElement.classList.add('no-webgl');
}

if (renderer) init();

function init() {
  const BASE_ACCENT = '#2ee56b';
  const accent = new THREE.Color(BASE_ACCENT);
  const targetAccent = new THREE.Color(BASE_ACCENT);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040706);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 0, 9.2);

  /* ── GLSL: simplex noise ── */
  const NOISE = /* glsl */`
    vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x){ return mod289(((x * 34.0) + 1.0) * x); }
    vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
    float snoise(vec3 v){
      const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod289(i);
      vec4 p = permute(permute(permute(
                i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 0.142857142857;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0) * 2.0 + 1.0;
      vec4 s1 = floor(b1) * 2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }
  `;

  /* ── the energy orb ── */
  const orbUniforms = {
    uTime: { value: 0 },
    uAmp: { value: 0.28 },
    uColor: { value: accent },
  };
  const orbMat = new THREE.ShaderMaterial({
    uniforms: orbUniforms,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uAmp;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vNoise;
      ${NOISE}
      void main() {
        vec3 dir = normalize(position);
        float n1 = snoise(dir * 1.45 + vec3(0.0, uTime * 0.22, uTime * 0.07));
        float n2 = snoise(dir * 3.1 - vec3(uTime * 0.16, 0.0, uTime * 0.05));
        float n = n1 * 0.7 + n2 * 0.3;
        vec3 p = position + normal * n * (0.12 + uAmp * 0.3);
        vNoise = n;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vNoise;
      void main() {
        float ndv = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 2.3);
        float veins = smoothstep(0.12, 0.62, abs(vNoise));
        float shimmer = 0.5 + 0.5 * sin(vNoise * 18.0 + uTime * 1.4);
        vec3 col = uColor * 0.02;
        col += uColor * veins * (0.09 + 0.06 * shimmer);
        col += uColor * fres * 0.72;
        col += vec3(0.82, 1.0, 0.9) * pow(fres, 5.0) * 0.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const orbGeo = new THREE.SphereGeometry(2.05, 128, 128);
  const orb = new THREE.Mesh(orbGeo, orbMat);
  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, 0.55, -0.4);
  orbGroup.add(orb);
  scene.add(orbGroup);

  /* ── geodesic wire shell ── */
  const shellMat = new THREE.LineBasicMaterial({
    color: accent.clone(), transparent: true, opacity: 0.14,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.15, 1)), shellMat);
  orbGroup.add(shell);

  /* ── neon orbit rings + satellites ── */
  const ringMat = new THREE.MeshBasicMaterial({
    color: accent.clone(), transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const ringMat2 = ringMat.clone();
  ringMat2.opacity = 0.28;
  const satMat = new THREE.MeshBasicMaterial({ color: 0xd8ffee, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });

  const orbit1 = new THREE.Group();
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.012, 8, 240), ringMat);
  orbit1.add(ring1);
  const satGeo = new THREE.SphereGeometry(0.055, 16, 16);
  const satA = new THREE.Mesh(satGeo, satMat);
  satA.position.set(4.25, 0, 0);
  const satB = new THREE.Mesh(satGeo, satMat);
  satB.position.set(-3.0, 3.0, 0);
  orbit1.add(satA, satB);
  orbit1.rotation.set(Math.PI * 0.42, 0.25, 0);
  orbGroup.add(orbit1);

  const orbit2 = new THREE.Group();
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.008, 8, 260), ringMat2);
  orbit2.add(ring2);
  const satC = new THREE.Mesh(satGeo, satMat);
  satC.scale.setScalar(0.8);
  satC.position.set(0, -5.1, 0);
  orbit2.add(satC);
  orbit2.rotation.set(Math.PI * 0.58, -0.45, 0.3);
  orbGroup.add(orbit2);

  /* ── star / dust particle field ── */
  const COUNT = reduceMotion ? 550 : 1500;
  const pGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const size = new Float32Array(COUNT);
  const seed = new Float32Array(COUNT);
  const palette = [new THREE.Color('#2ee56b'), new THREE.Color('#9dffc4'), new THREE.Color('#eafff3'), new THREE.Color('#59d6ff')];
  for (let i = 0; i < COUNT; i++) {
    // random point in a spherical shell around the scene
    const r = 5 + Math.pow(Math.random(), 0.7) * 15;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi) * 0.8;
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 2;
    const c = palette[Math.random() < 0.62 ? 0 : Math.random() < 0.6 ? 1 : Math.random() < 0.75 ? 2 : 3];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    size[i] = 0.6 + Math.random() * 1.9;
    seed[i] = Math.random();
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

  const pUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
    uAccent: { value: accent },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uAccent;
      attribute float aSize;
      attribute float aSeed;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec3 p = position;
        float s = aSeed * 6.2831;
        p.x += sin(uTime * 0.17 + s) * 0.55;
        p.y += cos(uTime * 0.21 + s * 1.7) * 0.55;
        p.z += sin(uTime * 0.14 + s * 2.3) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (28.0 / max(0.1, -mv.z));
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * 1.25 + aSeed * 43.0);
        vAlpha = 0.22 + 0.78 * tw * tw;
        vColor = mix(aColor, uAccent, 0.3);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = pow(1.0 - d * 2.0, 2.4);
        gl_FragColor = vec4(vColor * (0.65 + a), a * vAlpha);
      }
    `,
  });
  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false;
  scene.add(particles);

  /* ── post processing: bloom ── */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.62, 0.3);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ── state ── */
  let t = 0;
  let amp = 0.28;
  let targetAmp = document.body.classList.contains('is-playing') ? 1.0 : 0.28;
  let mx = 0, my = 0;      // pointer -1..1
  let camX = 0, camY = 0;
  let scrollY = 0;
  const clock = new THREE.Clock();

  window.addEventListener('pointermove', (e) => {
    mx = (e.clientX / window.innerWidth - 0.5) * 2;
    my = -(e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });
  window.addEventListener('scroll', () => { scrollY = window.scrollY || 0; }, { passive: true });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    pUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.5);
  });

  function frame() {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;

    // energy follows playback
    amp += (targetAmp - amp) * Math.min(1, dt * 2.4);
    const beat = 0.07 * Math.sin(t * 2.6) + 0.045 * Math.sin(t * 4.15 + 1.3) + 0.03 * Math.sin(t * 6.3);
    orbUniforms.uTime.value = t;
    orbUniforms.uAmp.value = amp + beat * (0.35 + amp * 0.8);
    pUniforms.uTime.value = t;

    // accent color easing
    accent.lerp(targetAccent, Math.min(1, dt * 1.6));
    ringMat.color.copy(accent);
    ringMat2.color.copy(accent);
    shellMat.color.copy(accent);

    // motion
    const rotSpeed = reduceMotion ? 0.15 : 1;
    orb.rotation.y = t * 0.14 * rotSpeed + mx * 0.35;
    orb.rotation.x = my * 0.22;
    shell.rotation.y = -t * 0.055 * rotSpeed;
    shell.rotation.x = t * 0.032 * rotSpeed;
    orbit1.rotation.z = t * 0.2 * rotSpeed;
    orbit2.rotation.z = -t * 0.13 * rotSpeed;
    particles.rotation.y = t * 0.012 * rotSpeed + mx * 0.04;
    particles.rotation.x = my * 0.02;

    // camera parallax + scroll drift
    camX += (mx * 0.85 - camX) * 0.035;
    camY += (my * 0.55 - camY) * 0.035;
    camera.position.x = camX;
    camera.position.y = camY - Math.min(scrollY * 0.0006, 0.6);
    camera.lookAt(0, 0.1 - Math.min(scrollY * 0.0004, 0.4), -0.5);
    orbGroup.position.y = 0.55 + Math.sin(t * 0.5) * 0.12 - Math.min(scrollY * 0.0008, 0.8);

    composer.render();
  }
  requestAnimationFrame(frame);

  /* ── public API ── */
  window.NovaBG = {
    setAccent(hex) {
      try { targetAccent.set(hex || BASE_ACCENT); } catch { targetAccent.set(BASE_ACCENT); }
    },
    setPlaying(playing) {
      targetAmp = playing ? 1.0 : 0.28;
    },
  };

  // sync with whatever NovaFX already discovered before this module booted
  const cur = window.NovaFX && window.NovaFX.current;
  if (cur && cur.accent) {
    try { accent.set(cur.accent); targetAccent.set(cur.accent); } catch {}
  }
  if (document.body.classList.contains('is-playing')) targetAmp = 1.0;
}
