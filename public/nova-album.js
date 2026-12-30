/* NOVA — dynamic 3D album artwork: floating sleeve + vinyl record, cover-reactive lighting */
import * as THREE from 'three';

const stage = document.getElementById('album-stage');
const canvas = document.getElementById('album-canvas');

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.documentElement.classList.add('no-webgl');
}

if (renderer && stage) init();

function init() {
  const BASE_ACCENT = '#2ee56b';
  const accent = new THREE.Color(BASE_ACCENT);
  const targetAccent = new THREE.Color(BASE_ACCENT);
  // colour of the halo behind the sleeve: taken from the artwork itself (set by
  // NovaFX). When no cover colour is known (idle logo) it follows the brand accent.
  const glowColor = new THREE.Color('#dfe8e4');
  const targetGlow = new THREE.Color('#dfe8e4');
  let glowOwn = false;

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0.22, 6.7);
  camera.lookAt(0, 0, 0);

  /* ── lights ── */
  scene.add(new THREE.AmbientLight(0xb9c6c0, 1.05));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.9);
  keyLight.position.set(3.2, 4.2, 6);
  scene.add(keyLight);
  const accentLight = new THREE.PointLight(glowColor.clone(), 70, 30, 2);
  accentLight.position.set(-3.4, -1.4, 3.6);
  scene.add(accentLight);
  const rimLight = new THREE.PointLight(0xe9f1ed, 26, 30, 2);
  rimLight.position.set(3.2, -2.4, 3.2);
  scene.add(rimLight);

  /* ── procedural textures ── */
  function makeGrooveTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#101513';
    g.fillRect(0, 0, 1024, 1024);
    for (let r = 238; r < 510; r += 2) {
      g.beginPath();
      g.arc(512, 512, r, 0, Math.PI * 2);
      const bright = Math.random() < 0.48;
      g.strokeStyle = bright
        ? 'rgba(255,255,255,' + (0.03 + Math.random() * 0.1).toFixed(3) + ')'
        : 'rgba(0,0,0,' + (0.14 + Math.random() * 0.26).toFixed(3) + ')';
      g.lineWidth = 1 + Math.random() * 0.9;
      g.stroke();
    }
    const sheen = g.createLinearGradient(0, 0, 1024, 1024);
    sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
    g.fillStyle = sheen;
    g.beginPath();
    g.arc(512, 512, 510, 0, Math.PI * 2);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function makeGlowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeFallbackCover(title, artist) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const src = (title || 'NOVA') + (artist || '');
    let h = 0;
    for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) % 360;
    const bg = g.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, 'hsl(' + h + ', 55%, 17%)');
    bg.addColorStop(1, 'hsl(' + ((h + 70) % 360) + ', 60%, 6%)');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 512);
    const rg = g.createRadialGradient(370, 120, 10, 370, 120, 380);
    rg.addColorStop(0, 'hsla(150, 90%, 62%, 0.55)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 512, 512);
    // ring
    g.strokeStyle = 'rgba(170,255,210,0.25)';
    g.lineWidth = 2;
    for (let r = 150; r < 260; r += 22) {
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.stroke();
    }
    const ch = (String(title || 'N').trim().charAt(0) || 'N').toUpperCase();
    g.fillStyle = 'rgba(255,255,255,0.94)';
    g.font = '700 230px "Space Grotesk", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 256, 238);
    g.font = '600 26px "Space Grotesk", Arial, sans-serif';
    g.fillStyle = 'rgba(180,255,215,0.85)';
    g.fillText('N O V A', 256, 452);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ── halo sprite ── */
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(), color: glowColor.clone(), transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(5.4, 5.4, 1);
  glow.position.set(-0.1, 0, -1.4);
  scene.add(glow);

  /* ── rig ── */
  const rig = new THREE.Group();
  scene.add(rig);

  // album sleeve — soft rounded corners for a classier, less boxy look
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x101413, metalness: 0.7, roughness: 0.36 });
  const coverMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const SLEEVE_W = 2.04, SLEEVE_H = 2.04, SLEEVE_D = 0.1, SLEEVE_R = 0.12;
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x + w, y + h - r);
    s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    s.lineTo(x + r, y + h);
    s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(x, y + r);
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  }
  const sleeveGeo = new THREE.ExtrudeGeometry(roundedRectShape(SLEEVE_W, SLEEVE_H, SLEEVE_R), {
    depth: SLEEVE_D, bevelEnabled: false, curveSegments: 10,
  });
  sleeveGeo.translate(0, 0, -SLEEVE_D / 2);
  // ExtrudeGeometry emits cap UVs in shape units → normalise them to 0..1 so the cover maps edge to edge
  {
    const pos = sleeveGeo.attributes.position;
    const uv = sleeveGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / SLEEVE_W + 0.5, pos.getY(i) / SLEEVE_H + 0.5);
    }
    uv.needsUpdate = true;
  }
  const sleeve = new THREE.Mesh(sleeveGeo, [coverMat, sideMat]);
  sleeve.position.set(0.62, 0, 0.1);
  rig.add(sleeve);
  const edgeMat = new THREE.LineBasicMaterial({ color: glowColor.clone(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  // glowing rim that follows the rounded outline (front + back)
  const rimPts = [];
  {
    const hw = SLEEVE_W / 2 - SLEEVE_R, hh = SLEEVE_H / 2 - SLEEVE_R, seg = 8;
    const corners = [[hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI], [hw, -hh, Math.PI * 1.5]];
    for (const [cx, cy, a0] of corners) {
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (i / seg) * (Math.PI / 2);
        rimPts.push(new THREE.Vector3(cx + Math.cos(a) * SLEEVE_R, cy + Math.sin(a) * SLEEVE_R, 0));
      }
    }
  }
  const rimGeo = new THREE.BufferGeometry().setFromPoints(rimPts);
  const rimFront = new THREE.LineLoop(rimGeo, edgeMat);
  rimFront.position.z = SLEEVE_D / 2 + 0.002;
  const rimBack = new THREE.LineLoop(rimGeo, edgeMat);
  rimBack.position.z = -SLEEVE_D / 2 - 0.002;
  sleeve.add(rimFront, rimBack);

  // vinyl record
  const grooveTex = makeGrooveTexture();
  const vinylMat = new THREE.MeshStandardMaterial({ map: grooveTex, color: 0xffffff, metalness: 0.55, roughness: 0.32 });
  const labelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const vinyl = new THREE.Group();
  vinyl.position.set(-0.62, 0, -0.12);
  rig.add(vinyl);

  const spinner = new THREE.Group();
  vinyl.add(spinner);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.045, 96), vinylMat);
  disc.rotation.x = Math.PI / 2;
  spinner.add(disc);

  const label = new THREE.Mesh(new THREE.CircleGeometry(0.34, 64), labelMat);
  label.position.z = 0.026;
  spinner.add(label);

  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.028, 24), new THREE.MeshBasicMaterial({ color: 0x040706 }));
  hole.position.z = 0.029;
  spinner.add(hole);

  /* ── state ── */
  const BASE_SLEEVE_Y = -0.3;
  const BASE_VINYL_X = -0.62;
  const BASE_VINYL_Y = -0.1;
  let flip = 1;
  let spinSpeed = 0.12;
  let px = 0, py = 0, tpx = 0, tpy = 0;
  let t = 0;
  let visible = true;
  let coverUrl = null;
  const clock = new THREE.Clock();
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');

  function easeOutBack(x) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function applyTexture(tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    coverMat.map = tex;
    coverMat.needsUpdate = true;
    labelMat.map = tex;
    labelMat.needsUpdate = true;
  }

  function setCover(url, meta) {
    if (!url) return;
    const metaInfo = meta || {};
    if (coverUrl === url) return;
    coverUrl = url;
    const want = url;
    loader.load(
      url,
      (tex) => {
        if (coverUrl !== want) return;
        applyTexture(tex);
        flip = 0;
      },
      undefined,
      () => {
        if (coverUrl !== want) return;
        applyTexture(makeFallbackCover(metaInfo.title, metaInfo.artist));
        flip = 0;
      }
    );
  }

  /* ── sizing ── */
  function resize() {
    const w = stage.clientWidth || 268;
    const h = stage.clientHeight || 268;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);

  if (window.IntersectionObserver) {
    new IntersectionObserver((entries) => {
      visible = entries[0] ? entries[0].isIntersecting : true;
    }, { threshold: 0.02 }).observe(stage);
  }

  /* ── pointer parallax ── */
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    tpx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    tpy = ((e.clientY - r.top) / r.height - 0.5) * 2;
  }, { passive: true });
  stage.addEventListener('pointerleave', () => { tpx = 0; tpy = 0; }, { passive: true });

  /* ── events from NovaFX ── */
  window.addEventListener('nova:cover', (e) => {
    const d = e.detail || {};
    setCover(d.url, d);
  });
  window.addEventListener('nova:accent', (e) => {
    try { targetAccent.set(e.detail || BASE_ACCENT); } catch { targetAccent.set(BASE_ACCENT); }
  });

  /* ── render loop ── */
  function frame() {
    requestAnimationFrame(frame);
    if (document.hidden || !visible) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;

    const playing = document.body.classList.contains('is-playing');
    const targetSpin = playing ? 2.7 : 0.12;
    spinSpeed += (targetSpin - spinSpeed) * Math.min(1, dt * 2.5);
    spinner.rotation.z -= spinSpeed * dt;

    // flip-in choreography on track change
    if (flip < 1) {
      flip = Math.min(1, flip + dt / 0.95);
      const e = easeOutBack(flip);
      sleeve.rotation.y = BASE_SLEEVE_Y - (1 - e) * 1.25;
      sleeve.scale.setScalar(0.8 + 0.2 * e);
      vinyl.position.x = BASE_VINYL_X + (1 - e) * 0.72;
      vinyl.position.y = BASE_VINYL_Y - (1 - e) * 0.35;
    } else {
      sleeve.rotation.y = BASE_SLEEVE_Y;
      sleeve.scale.setScalar(1 + (playing ? Math.sin(t * 2.7) * 0.006 : 0));
      vinyl.position.x = BASE_VINYL_X;
      vinyl.position.y = BASE_VINYL_Y + Math.sin(t * 1.1) * 0.025;
    }

    // parallax tilt + float
    px += (tpx - px) * Math.min(1, dt * 5);
    py += (tpy - py) * Math.min(1, dt * 5);
    rig.rotation.x = -0.05 + py * 0.16 + Math.sin(t * 0.8) * 0.012;
    rig.rotation.y = -0.06 + px * 0.3;
    rig.position.y = Math.sin(t * 0.9) * 0.055;

    // accent easing — the halo/light/edge follow the artwork colour when known
    accent.lerp(targetAccent, Math.min(1, dt * 2));
    const wantGlow = glowOwn ? targetGlow : targetAccent;
    glowColor.lerp(wantGlow, Math.min(1, dt * 2));
    accentLight.color.copy(glowColor);
    glowMat.color.copy(glowColor);
    edgeMat.color.copy(glowColor);
    glowMat.opacity = 0.36 + (playing ? 0.1 + Math.sin(t * 2.7) * 0.05 : 0);

    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  /* ── boot: pick up whatever is already on screen ── */
  stage.classList.add('stage-3d');
  const coverImg = document.getElementById('np-cover');
  const titleEl = document.getElementById('np-title');
  const artistEl = document.getElementById('np-artist');
  const initialUrl = (coverImg && coverImg.getAttribute('src')) || '/assets/logo.png';
  setCover(initialUrl, { title: titleEl ? titleEl.textContent : 'NOVA', artist: artistEl ? artistEl.textContent : '' });

  /* ── public API ── */
  window.NovaAlbum = {
    setCover,
    setAccent(hex) {
      try { targetAccent.set(hex || BASE_ACCENT); } catch { targetAccent.set(BASE_ACCENT); }
    },
    // cover-derived glow colour (null → follow the brand accent again)
    setCoverColor(hex) {
      if (hex) {
        try { targetGlow.set(hex); glowOwn = true; } catch {}
      } else {
        glowOwn = false;
      }
    },
  };

  // sync with accent / cover colour discovered before this module booted
  const curAccent = window.NovaFX && window.NovaFX.current && window.NovaFX.current.accent;
  if (curAccent) {
    try { accent.set(curAccent); targetAccent.set(curAccent); } catch {}
  }
  const curGlow = window.NovaFX && window.NovaFX.current && window.NovaFX.current.coverGlow;
  if (curGlow) {
    try { targetGlow.set(curGlow); glowColor.set(curGlow); glowOwn = true; } catch {}
  }
}
