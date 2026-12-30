/* NOVA background — adapted from the official Three.js Points Waves example.
 * https://threejs.org/examples/webgl_points_waves.html
 * Source: https://github.com/mrdoob/three.js/blob/master/examples/webgl_points_waves.html
 * Three.js authors, MIT license. The regular X/Z grid, two sine waves, scale
 * attribute, round points and perspective-size attenuation remain the core.
 * No bloom/composer: a soft point edge keeps this to one draw call per frame.
 *
 * The MIT License — Copyright © 2010-2026 three.js authors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
import * as THREE from 'three';

const host = document.getElementById('nova-background');
if (host && !window.NovaBG) mount(host);

function mount(host) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const connection = navigator.connection;
  const listeners = [];
  let renderer, geometry, material, particles;
  let disposed = false, lost = false, pageHidden = false, raf = 0;
  let lastFrame = 0, phase = 0, frames = 0, slowFrames = 0, downgraded = false;
  let width = 1, height = 1, mobile = false, economical = false, fps = 30;
  let playing = !!(window.NovaFX && window.NovaFX.current.playing);
  let analyser = null, bins = null, energy = 0;
  const pointer = { x: 0, y: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 10000);
  const target = new THREE.Vector3(0, -20, -600);
  camera.position.set(0, 420, 1100);

  function listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  }

  try {
    renderer = new THREE.WebGLRenderer({
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'low-power', preserveDrawingBuffer: false,
    });
  } catch {
    host.dataset.state = 'unavailable'; // The original dark body remains usable.
    return;
  }
  renderer.setClearColor(0x020403, 1);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { pixelRatio: { value: 1 }, audioEnergy: { value: 0 } },
    vertexShader: `
      attribute float scale;
      attribute vec3 pointColor;
      uniform float pixelRatio;
      varying vec3 vColor;
      varying float vDepth;
      varying vec2 vScreen;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        // Original Points Waves perspective scaling, with a safe size cap.
        gl_PointSize = clamp(scale * (300.0 / max(1.0, -mvPosition.z)), 1.0, 5.0) * pixelRatio;
        gl_Position = projectionMatrix * mvPosition;
        vColor = pointColor;
        vDepth = -mvPosition.z;
        vScreen = gl_Position.xy / max(1.0, gl_Position.w);
      }
    `,
    fragmentShader: `
      uniform float audioEnergy;
      varying vec3 vColor;
      varying float vDepth;
      varying vec2 vScreen;
      void main() {
        float radius = length(gl_PointCoord - vec2(0.5, 0.5));
        if (radius > 0.475) discard; // The official example's circular point.
        float edge = 1.0 - smoothstep(0.28, 0.475, radius);
        float depthFade = smoothstep(180.0, 450.0, vDepth)
          * (1.0 - smoothstep(2400.0, 5200.0, vDepth));
        // Keep the open margins visible, but quiet the area behind the UI.
        float quietCenter = mix(0.34, 1.0,
          smoothstep(0.16, 1.0, length(vScreen * vec2(0.9, 1.0))));
        gl_FragColor = vec4(vColor, edge * depthFade * quietCenter * (0.62 + audioEnergy * 0.07));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  let amountX = 0, amountY = 0;
  function buildGrid(x, y) {
    if (amountX === x && amountY === y) return;
    amountX = x; amountY = y;
    const positions = new Float32Array(x * y * 3);
    const scales = new Float32Array(x * y);
    const colors = new Float32Array(x * y * 3);
    const emerald = new THREE.Color('#10b981');
    const neon = new THREE.Color('#39ef78');
    const turquoise = new THREE.Color('#27d6c5');
    const color = new THREE.Color();
    // Same field extent on mobile; lower density, not a different effect.
    const separationX = 5000 / x, separationY = 5000 / y;
    let i = 0, j = 0;
    for (let ix = 0; ix < x; ix++) {
      for (let iy = 0; iy < y; iy++) {
        positions[i] = ix * separationX - (x * separationX) / 2;
        positions[i + 1] = 0;
        positions[i + 2] = iy * separationY - (y * separationY) / 2;
        scales[j] = 1;
        color.copy(emerald).lerp(neon, (Math.sin(ix * 0.18 + iy * 0.12) + 1) * 0.38);
        color.lerp(turquoise, Math.pow(iy / Math.max(1, y - 1), 3) * 0.10);
        colors[i] = color.r; colors[i + 1] = color.g; colors[i + 2] = color.b;
        i += 3; j++;
      }
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    next.setAttribute('scale', new THREE.BufferAttribute(scales, 1).setUsage(THREE.DynamicDrawUsage));
    next.setAttribute('pointColor', new THREE.BufferAttribute(colors, 3));
    if (particles) particles.geometry = next;
    else {
      particles = new THREE.Points(next, material);
      particles.frustumCulled = false; // Its Y coordinates change every frame.
      scene.add(particles);
    }
    if (geometry) geometry.dispose();
    geometry = next;
  }

  function resize() {
    if (disposed || lost) return;
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    mobile = width < 768 || coarse.matches;
    economical = !!(connection && connection.saveData)
      || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2)
      || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2);
    // Reduced-motion gets a softer, slower wave rather than a frozen frame:
    // no mouse parallax or audio response, and a lower render rate.
    fps = economical || downgraded ? 20 : reduced.matches ? 24 : 30;
    const cap = economical || downgraded ? 0.75 : mobile ? 1 : 1.25;
    // Cap total framebuffer area too, including large desktop monitors.
    const ratio = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(2200000 / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height);
    material.uniforms.pixelRatio.value = ratio;
    camera.aspect = width / height;
    camera.position.z = mobile ? 1550 : 1100;
    camera.updateProjectionMatrix();
    buildGrid(economical ? 24 : mobile ? 32 : 50, economical ? 28 : mobile ? 36 : 50);
    stop();
    start();
  }

  // Read an existing analyzer only. Never create/resume an AudioContext, attach
  // a media source, connect/disconnect audio nodes, fetch audio or use a mic.
  // NOVA's server-side TS3 player currently has no browser PCM/analyzer source.
  function setAnalyser(node) {
    if (disposed) return false;
    if (node === null) { analyser = bins = null; energy = 0; return true; }
    if (!node || typeof node.getByteFrequencyData !== 'function'
      || !Number.isInteger(node.frequencyBinCount) || node.frequencyBinCount < 1
      || node.frequencyBinCount > 32768) return false;
    analyser = node;
    bins = new Uint8Array(node.frequencyBinCount);
    return true;
  }

  function readAudio(dt) {
    let level = 0;
    if (playing && analyser && bins && (!analyser.context || analyser.context.state === 'running')) {
      try {
        if (bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(bins);
        const end = Math.max(1, Math.min(bins.length, Math.ceil(bins.length * 0.18)));
        for (let i = 0; i < end; i++) level += bins[i];
        level = Math.min(1, level / (end * 255));
      } catch { analyser = bins = null; }
    }
    energy += (level - energy) * (1 - Math.exp(-dt * 2.4));
  }

  function render(dt) {
    const soft = reduced.matches;
    // Keep the wave alive under prefers-reduced-motion at ~1/3 speed; the
    // effect still moves, but without parallax or audio-driven intensity.
    phase += dt * (soft ? 0.24 : 0.75); // Official count += 0.1 at 60 Hz was ~6 units/s.
    if (!soft) {
      readAudio(dt);
      const ease = 1 - Math.exp(-dt * 2.0);
      camera.position.x += (pointer.x * 55 - camera.position.x) * ease;
      camera.position.y += (420 - pointer.y * 28 - camera.position.y) * ease;
    } else {
      energy = 0;
      camera.position.x = 0; camera.position.y = 420;
    }
    camera.lookAt(target);
    const positions = geometry.attributes.position.array;
    const scales = geometry.attributes.scale.array;
    let i = 0, j = 0;
    for (let ix = 0; ix < amountX; ix++) {
      for (let iy = 0; iy < amountY; iy++) {
        // Preserve the official example's two sine waves and scale formula.
        const waveX = Math.sin((ix + phase) * 0.3);
        const waveY = Math.sin((iy + phase) * 0.5);
        positions[i + 1] = (waveX * 50 + waveY * 50) * (1 + energy * 0.12);
        scales[j] = 2 + ((waveX + 1) * 20 + (waveY + 1) * 20) * 0.16;
        i += 3; j++;
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.scale.needsUpdate = true;
    material.uniforms.audioEnergy.value = energy;
    renderer.render(scene, camera);
    frames++;
    host.dataset.state = 'running';
  }

  function canRender() { return !disposed && !lost && !pageHidden && !document.hidden; }
  function tick(now) {
    raf = 0;
    if (!canRender()) return;
    const elapsed = lastFrame ? now - lastFrame : 1000 / fps;
    if (elapsed >= 1000 / fps - 0.5) {
      const dt = Math.min(elapsed / 1000, 0.1);
      if (lastFrame && elapsed > 80 && elapsed < 1000) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      lastFrame = now;
      try { render(dt); } catch { dispose(); host.dataset.state = 'unavailable'; return; }
      if (slowFrames >= 45 && !downgraded) { downgraded = true; resize(); return; }
    }
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; lastFrame = 0;
  }
  function start() {
    if (!canRender() || raf) return;
    raf = requestAnimationFrame(tick);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    listeners.splice(0).forEach(remove => remove());
    analyser = bins = null;
    if (geometry) geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    host.dataset.state = 'disposed';
    if (window.NovaBG === api) delete window.NovaBG;
  }
  const api = {
    setPlaying(value) { if (!disposed) playing = !!value; },
    setAnalyser,
    dispose,
    getStats() {
      return { state: host.dataset.state, points: amountX * amountY, fps,
        pixelRatio: renderer.getPixelRatio(), frames, phase, energy,
        camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        analyserAttached: !!analyser, mobile, economical, downgraded,
        drawCalls: renderer.info.render.calls, reducedMotion: reduced.matches,
        motionScale: reduced.matches ? 0.24 : 0.75 };
    },
  };
  window.NovaBG = api;
  listen(window, 'resize', resize, { passive: true });
  listen(coarse, 'change', resize);
  if (connection) listen(connection, 'change', resize);
  listen(reduced, 'change', () => { pointer.x = pointer.y = 0; stop(); resize(); });
  listen(document, 'pointermove', event => {
    if (mobile || reduced.matches || event.isPrimary === false || event.pointerType === 'touch') return;
    pointer.x = Math.max(-1, Math.min(1, event.clientX / width * 2 - 1));
    pointer.y = Math.max(-1, Math.min(1, event.clientY / height * 2 - 1));
  }, { passive: true });
  listen(document, 'pointerleave', () => { pointer.x = pointer.y = 0; }, { passive: true });
  listen(window, 'blur', () => { pointer.x = pointer.y = 0; });
  listen(window, 'nova:playing', event => api.setPlaying(event.detail));
  listen(window, 'nova:analyser', event => setAnalyser(event.detail));
  listen(document, 'visibilitychange', () => {
    stop();
    if (document.hidden) host.dataset.state = 'paused';
    else start();
  });
  listen(renderer.domElement, 'webglcontextlost', event => {
    event.preventDefault(); lost = true; stop(); host.dataset.state = 'context-lost';
  });
  listen(renderer.domElement, 'webglcontextrestored', () => {
    lost = false; slowFrames = 0; resize();
  });
  listen(window, 'pagehide', event => {
    if (event.persisted) { pageHidden = true; stop(); host.dataset.state = 'paused'; }
    else dispose();
  });
  listen(window, 'pageshow', () => { pageHidden = false; start(); });
  resize();
}
