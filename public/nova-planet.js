/* NOVA — 3D energy planet (left stage) + real-time audio reactivity.
   The orb is adapted from the open-source "Electric Energy Music Player" by Ram Bapat
   (github.com/Barrsum/Electric-Energy-Music-Player): electric wireframe sphere shaders
   (fbm / voronoi arcs), lightning bolts, chain lightning, electric particles, Unreal
   Bloom + chromatic aberration and the WebAudio Analyser pipeline. Re-composed for NOVA
   as a solid emerald planet (energy core + atmosphere + orbiting energy rings + space
   fog / dust / stars) driven by the stream the TS3 bot is playing (see /api/tap). */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const stageEl = document.getElementById('planet-stage');
const canvas = document.getElementById('planet-canvas');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const BASE_ACCENT = '#2ee56b';

let renderer = null;
try {
  if (stageEl && canvas) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  }
} catch (err) { renderer = null; }
if (!renderer) document.documentElement.classList.add('no-webgl');

if (renderer) init();
else window.NovaPlanet = window.NovaBG = { setAccent() {}, setPlaying() {}, setTrack() {}, debug: () => ({ webgl: false }) };

function init() {
  /* ════════════════════════════════════════════════════════════════════
     SHADERS — adapted from the reference project (electric_vertex / electric_fragment /
     particle_vertex / particle_fragment) + NOVA additions: bass breathing, beat
     shockwave, treble sparks and a solid energy core / atmosphere / rings.
     ════════════════════════════════════════════════════════════════════ */

  const NOISE = /* glsl */`
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    float hash3D(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) { vec3 p = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f); float n = p.x + p.y * 57.0 + p.z * 113.0; float res = mix(mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y), mix(mix(hash(n + 113.0), hash(n + 114.0), f.x), mix(hash(n + 170.0), hash(n + 171.0), f.x), f.y), f.z); return res; }
    float fbm(vec3 p) { float value = 0.0; float amplitude = 0.5; float frequency = 1.0; for (int i = 0; i < 5; i++) { value += amplitude * noise(p * frequency); frequency *= 2.0; amplitude *= 0.5; } return value; }
    float fbm_improved(vec3 p) { float value = 0.0; float amplitude = 0.5; float frequency = 1.0; vec3 warp = vec3(fbm(p + vec3(0.0, 23.4, 12.7)), fbm(p + vec3(41.2, 0.0, 89.3)), fbm(p + vec3(16.8, 33.5, 0.0))) * 0.3; p += warp; for (int i = 0; i < 5; i++) { value += amplitude * noise(p * frequency); frequency *= 2.1; amplitude *= 0.5; p = vec3(p.y + p.z, p.z - p.x, p.x + p.y) * 0.7; } return value; }
    float voronoi(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); float minDist = 1.0; for (int x = -1; x <= 1; x++) { for (int y = -1; y <= 1; y++) { for (int z = -1; z <= 1; z++) { vec3 neighbor = vec3(float(x), float(y), float(z)); vec3 point = neighbor + hash3D(i + neighbor) - f; float dist = length(point); minDist = min(minDist, dist); } } } return minDist; }
  `;

  /* ── electric wireframe sphere — reference vertex shader + NOVA audio deformation ── */
  const ELECTRIC_VERT = /* glsl */`
    uniform float time;
    uniform vec2 mouse;
    uniform float mouseInfluence;
    uniform float electricIntensity;
    uniform float arcFrequency;
    uniform vec3 themeColors[5];
    uniform float uAudioAmplitude;
    uniform float uAudioPeak;
    uniform float uBass;
    uniform float uTreble;
    uniform float uBeat;

    varying vec3 vPosition;
    varying vec3 vNormal;
    varying float vIntensity;
    varying float vDistFromMouse;
    varying vec2 vUv;
    ${NOISE}

    void main() {
      vec3 pos = position;
      vNormal = normal;
      vUv = uv;

      // audio modulation (reference: amplitude raises intensity, peak raises arc frequency)
      float audioIntensityFactor = 1.0 + uAudioAmplitude * 0.7 + uBass * 0.32;
      float audioFreqFactor = 1.0 + uAudioPeak * 0.25 + uTreble * 0.45;
      float currentIntensity = electricIntensity * audioIntensityFactor;
      float currentArcFreq = arcFrequency * audioFreqFactor;

      float wave = sin(position.x*2.+time*1.5)*cos(position.y*2.+time*1.2)*sin(position.z*2.+time)*.4+sin(position.x*3.-time*1.6)*cos(position.y*3.-time*1.3)*sin(position.z*3.-time*.9)*.3;
      wave += sin(position.x*8.+time*3.)*cos(position.y*7.+time*2.5)*sin(position.z*9.+time*3.5)*.1;
      wave += fbm_improved(vec3(position.x*2.5+time*.7,position.y*2.5-time*.8,position.z*2.5+time*.6))*.15;

      float arcNoise = fbm(vec3(position.x*5.+time*3.*audioFreqFactor,position.y*5.+time*2.*audioFreqFactor,position.z*5.+time*4.*audioFreqFactor));
      float voronoiPattern = voronoi(vec3(position.x*4.+time*1.,position.y*4.-time*1.2,position.z*4.+time*.9));
      arcNoise = mix(arcNoise, 1.-voronoiPattern, .4);

      float electricDistortion = fbm_improved(vec3(position.x*3.-time*2.,position.y*4.+time*1.5,position.z*3.-time*1.8));

      float arcEffect = 0.;
      float arcThreshold = mix(.65,.55,currentArcFreq*.5);
      if (arcNoise > arcThreshold) { float arcStrength = smoothstep(arcThreshold,arcThreshold+.2,arcNoise); arcEffect = arcStrength*currentArcFreq*2.; }

      float jumpThreshold = .97 - currentArcFreq*.3;
      float jumpChance = hash(floor(time*10.)+length(position)*20.);
      if (jumpChance > jumpThreshold) { float jumpStrength = (jumpChance-jumpThreshold)/(1.-jumpThreshold); arcEffect += jumpStrength*currentArcFreq*2.; }

      // pointer ripple (reference)
      vec3 mousePos = vec3(mouse.x,mouse.y,0.)*5.;
      float dist = length(pos-mousePos);
      vDistFromMouse = dist;
      float rippleSpeed = 15.;
      float ripple1 = sin(dist*3.-time*rippleSpeed)*mouseInfluence;
      float ripple2 = sin(dist*6.-time*(rippleSpeed*1.2))*mouseInfluence*.6;
      float ripple3 = sin(dist*9.-time*(rippleSpeed*.8))*mouseInfluence*.3;
      float falloff = smoothstep(5.,.2,dist);
      float combinedRipple = (ripple1+ripple2+ripple3)*falloff;
      vec3 pullDir = normalize(mousePos-pos);
      float pullStrength = mouseInfluence*smoothstep(4.,0.,dist)*.7;
      if (mouseInfluence > .5 && dist < 1.5) { float snap = (sin(time*30.+position.x*20.)*.5+.5)*.08*mouseInfluence; pullStrength += snap*(1.-dist/1.5); }

      // NOVA: the bass breathes the whole surface, a beat sends a shockwave through it
      float breathe = sin(position.y*3.0 + position.x*2.0 + time*1.5)*.5+.5;
      float beatRing = sin(length(position)*6.0 - time*10.0)*.5+.5;

      pos += normal*(wave*.08*currentIntensity);
      pos += normal*(arcEffect*.13*currentIntensity);
      pos += normal*(electricDistortion*.05*currentIntensity);
      pos += normal*(fbm(vec3(position.x*6.+time*2.5,position.y*6.-time*3.,position.z*6.+time*2.))*.025*currentIntensity);
      pos += normal*(uBass*(.022+.032*breathe) + uBeat*.048*beatRing);
      pos += normal*(combinedRipple*.32);
      pos += pullDir*pullStrength*.5;

      vIntensity = wave*.35+.35 + arcEffect*1.5 + abs(combinedRipple)*.5 + electricDistortion*.3;
      vIntensity += sin(time*2.)*.08*currentIntensity;
      vIntensity += uBass*.30 + uBeat*.55;

      vPosition = pos;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.);
    }
  `;

  /* ── electric wireframe sphere — reference fragment shader + NOVA bass/beat glow ── */
  const ELECTRIC_FRAG = /* glsl */`
    uniform float time;
    uniform float mouseInfluence;
    uniform float electricIntensity;
    uniform float glowStrength;
    uniform float arcFrequency;
    uniform vec3 themeColors[5];
    uniform float uAudioAmplitude;
    uniform float uAudioPeak;
    uniform float uBass;
    uniform float uTreble;
    uniform float uBeat;

    varying vec3 vPosition;
    varying vec3 vNormal;
    varying float vIntensity;
    varying float vDistFromMouse;
    varying vec2 vUv;
    ${NOISE}

    void main() {
      vec3 deepColor = themeColors[0];
      vec3 baseColor = themeColors[1];
      vec3 mainColor = themeColors[2];
      vec3 accentColor = themeColors[3];
      vec3 highlightColor = themeColors[4];

      float audioIntensityFactor = 1.0 + uAudioAmplitude * 0.7 + uBass * 0.32;
      float audioFreqFactor = 1.0 + uAudioPeak * 0.25 + uTreble * 0.45;
      float currentIntensity = electricIntensity * audioIntensityFactor;
      float currentArcFreq = arcFrequency * audioFreqFactor;
      float currentGlow = glowStrength * (1.0 + uAudioAmplitude * 0.5 + uBass * 0.4 + uBeat * 0.35);

      float t1 = sin(time*.7)*.5+.5; float t2 = sin(time*.5+1.5)*.5+.5; float t3 = sin(time*1.3+.7)*.5+.5;
      float noisePattern = fbm_improved(vec3(vPosition.x*3.+time*1.,vPosition.y*3.-time*.7,vPosition.z*3.+time*1.2));
      float pulse = sin(time*3.*audioFreqFactor+vPosition.x*.5)*.5+.5;
      float fastPulse = sin(time*15.*audioFreqFactor+vPosition.y*.8)*.5+.5;

      float arcSpeed1 = 8.*audioFreqFactor; float arcSpeed2 = 12.*audioFreqFactor;
      float arcTravel1 = sin(vPosition.x*12.+vPosition.y*12.+time*arcSpeed1);
      float arcTravel2 = sin(vPosition.y*8.+vPosition.z*8.+time*(arcSpeed1*.7));
      float arcTravel3 = sin(vPosition.x*6.+vPosition.z*10.+time*arcSpeed2);
      float branchPattern = voronoi(vec3(vPosition.x*5.+time*2.,vPosition.y*5.-time*1.5,vPosition.z*5.+time*2.5));
      float arc1 = smoothstep(.7,.9,arcTravel1)*smoothstep(.9,.7,arcTravel1);
      float arc2 = smoothstep(.6,.8,arcTravel2)*smoothstep(.8,.6,arcTravel2);
      float arc3 = smoothstep(.75,.85,arcTravel3)*smoothstep(.85,.75,arcTravel3);
      float arcMix = max(max(arc1,arc2),arc3);
      float arc = mix(arcMix,1.-branchPattern,.3)*currentIntensity*currentArcFreq*1.45;

      float nodeEffect = 0.;
      vec3 normPos = normalize(vPosition);
      float xFactor = abs(normPos.x); float yFactor = abs(normPos.y); float zFactor = abs(normPos.z);
      float nodeFactor = voronoi(vPosition*5.+time*.5);
      if ((xFactor>.95||yFactor>.95||zFactor>.95)&&nodeFactor<.3&&hash3D(floor(vPosition*12.))>.5) { float nodePulse = sin(time*5.+hash(length(vPosition))*10.)*.5+.5; nodeEffect = nodePulse*currentArcFreq*.8; }

      float spark = 0.;
      float sparkThreshold = .98 - currentArcFreq*.25 - uTreble*.10;
      if (hash(floor(time*20.)+vPosition.x*17.+vPosition.y*9.) > sparkThreshold) { spark = (.7+hash(vPosition.z+time)*.3)*currentIntensity; float sparkShape = hash(vPosition.y*32.+time*5.); spark *= smoothstep(0.,.3,sparkShape); }

      vec3 baseColorMix = mix(deepColor,baseColor,noisePattern*.7+.3);
      baseColorMix = mix(baseColorMix,mainColor,t1*.32*currentIntensity);
      float energyFlow = fbm_improved(vec3(vPosition.x*2.-time*2.,vPosition.y*2.+time*1.,vPosition.z*2.-time*1.5));
      baseColorMix = mix(baseColorMix,mainColor,energyFlow*.26*currentIntensity);

      float arcWidth = (.7+sin(time*3.+vPosition.x*5.)*.3);
      vec3 arcColor = mix(mainColor,accentColor,arcWidth*t2);
      arcColor = mix(arcColor,highlightColor,arc*t3*.35);
      float arcVariation = fbm(vec3(vPosition.x*4.+time*1.5,vPosition.y*4.-time*2.,vPosition.z*4.+time*1.));
      arcColor = mix(arcColor,accentColor,arcVariation*.4);
      vec3 finalColor = mix(baseColorMix,arcColor,arc*arcWidth*.9);
      vec3 nodeColor = mix(accentColor,highlightColor,fastPulse);
      finalColor = mix(finalColor,nodeColor,nodeEffect);
      finalColor = mix(finalColor,highlightColor,nodeEffect*fastPulse*.7);
      vec3 sparkColor = mix(accentColor,highlightColor,hash(vPosition.y+time)*.7+.3);
      finalColor = mix(finalColor,sparkColor,spark);
      float highlight = smoothstep(.5,1.2,vIntensity);
      finalColor = mix(finalColor,mainColor,highlight*.30*(1.-arc));
      finalColor = mix(finalColor,accentColor,highlight*.24*arc);

      float mouseEffect = smoothstep(5.,.5,vDistFromMouse)*mouseInfluence;
      if (mouseEffect>.3) { float discharge = hash(vPosition.x*10.+vPosition.y*10.+floor(time*25.)); if (discharge>.7) { float dischargeBranch = fbm(vec3(vPosition.x*20.+time*5.,vPosition.y*20.-time*6.,vPosition.z*20.+time*4.)); vec3 dischargeColor = mix(accentColor,highlightColor,(discharge-.7)*3.); dischargeColor = mix(dischargeColor,mainColor,dischargeBranch*.5); finalColor = mix(finalColor,dischargeColor,(discharge-.7)*3.*mouseEffect); } }

      float edgeFactor = pow(1.-abs(dot(vNormal,vec3(0,0,1))),2.);
      vec3 edgeColor = mix(mainColor,accentColor,t2);
      edgeColor = mix(edgeColor,highlightColor,edgeFactor*.5);
      float edgeNoise = fbm(vec3(vPosition.x*8.+time*2.,vPosition.y*8.-time*1.5,vPosition.z*8.+time*2.5))*.5+.5;
      edgeColor = mix(edgeColor,accentColor,edgeNoise*.6);
      finalColor += edgeColor*edgeFactor*currentIntensity*.42;

      float flickerSpeed = 25.+hash(vPosition.y*10.)*20.;
      float flicker = .92+.08*hash(vPosition.x*15.+floor(time*flickerSpeed*audioFreqFactor));
      flicker *= .96+.04*sin(time*(50.+hash(vPosition.z)*40.)+vPosition.y*30.);
      finalColor *= flicker;

      float glow = pow(vIntensity*(mouseEffect*.5+.5),2.)*currentGlow;
      vec3 glowColor = mix(mainColor,accentColor,t3*.7+noisePattern*.3);
      finalColor += glowColor*glow*.42;
      finalColor += highlightColor*glow*.18*pulse;

      // NOVA: a beat flashes the energy veins brighter
      finalColor += mix(mainColor,highlightColor,.35)*uBeat*(.08+.16*edgeFactor+arc*.28);

      float brightnessFactor = .42+currentIntensity*.42;
      brightnessFactor *= (.95+.05*sin(time*2.));
      finalColor *= brightnessFactor;

      // additive with an intensity-driven alpha: the mesh glows over the core instead of hiding it
      gl_FragColor = vec4(finalColor, clamp(0.20 + vIntensity * 0.32 + uBeat * 0.12, 0.0, 0.85));
    }
  `;

  /* ── electric particles — reference vertex / fragment shaders (kept intact, palette driven) ── */
  const PARTICLE_VERT = /* glsl */`
    uniform float time;
    uniform float arcFrequency;
    uniform float electricIntensity;
    uniform vec3 themeColors[5];
    uniform float uAudioAmplitude;
    uniform float uAudioPeak;

    attribute float size;
    attribute float offset;
    attribute float speed;
    attribute float particleType;

    varying vec3 vColor;
    varying float vAlpha;
    varying float vParticleType;
    varying float vAngle;
    ${NOISE}

    void main() {
      vec3 pos = position;
      vParticleType = particleType;

      float audioIntensityFactor = 1.0 + uAudioAmplitude * 1.0;
      float audioFreqFactor = 1.0 + uAudioPeak * 1.0;
      float currentIntensity = electricIntensity * audioIntensityFactor;
      float currentArcFreq = arcFrequency * audioFreqFactor;

      float t = time * speed * audioFreqFactor + offset;
      vAngle = t * 10.0;

      vec3 deepColor = themeColors[0]; vec3 baseColor = themeColors[1]; vec3 mainColor = themeColors[2]; vec3 accentColor = themeColors[3]; vec3 highlightColor = themeColors[4];

      if (particleType < 1.0) {
        if (hash(offset+floor(time*10.))>.8) { pos += normalize(position)*sin(t*30.)*.05*currentIntensity; }
        float orbitSpeed = speed*2.;
        pos += vec3(sin(t*orbitSpeed)*.03,cos(t*orbitSpeed)*.03,sin(t*orbitSpeed+1.)*.03)*currentIntensity;
        vColor = mix(baseColor,mainColor,hash(offset)*.7+.3);
      } else if (particleType < 2.0) {
        float noiseVal = noise(vec3(offset*5.,time*3.,offset*3.));
        pos += normalize(position)*sin(t*50.)*.08*currentIntensity;
        pos += vec3(sin(t*7.+offset)*.04,cos(t*9.+offset*2.)*.04,sin(t*8.+offset*1.5)*.04)*currentIntensity;
        vec3 dir = normalize(position);
        pos -= dir*(sin(t*8.)*.05*currentIntensity);
        vColor = mix(mainColor,accentColor,noiseVal*.8+.2);
      } else if (particleType < 3.0) {
        float orbitSpeed = speed*.5;
        pos += vec3(sin(t*orbitSpeed)*.01,cos(t*orbitSpeed)*.01,sin(t*orbitSpeed+1.)*.01);
        pos += normalize(position)*sin(t*5.)*.03;
        vColor = mix(accentColor,highlightColor,sin(t*3.)*.5+.5);
      } else if (particleType < 4.0) {
        if (hash(offset*3.+floor(time*5.))>.9) { pos += vec3((hash(offset+time)-.5)*.2,(hash(offset*2.+time)-.5)*.2,(hash(offset*3.+time)-.5)*.2)*currentIntensity; }
        pos += vec3(sin(t*20.)*.02,cos(t*25.)*.02,sin(t*22.)*.02)*currentIntensity;
        vColor = mix(accentColor,highlightColor,.7);
      } else if (particleType < 5.0) {
        float trail = fbm(vec3(offset*5.+time*.5,offset*5.-time*.7,offset*5.+time*.6));
        vec3 flowDir = vec3(sin(position.y*5.+time),cos(position.z*5.+time),sin(position.x*5.+time));
        pos += flowDir*.04*currentIntensity;
        float circleSpeed = speed*3.;
        pos += vec3(sin(t*circleSpeed)*.02,cos(t*circleSpeed)*.02,0.);
        vColor = mix(mainColor,accentColor,trail);
      } else {
        pos += vec3(sin(t*.7)*.03,cos(t*.5)*.03,sin(t*.6)*.03);
        float angle = t*.2;
        float radius = .01;
        pos.x += cos(angle)*radius;
        pos.y += sin(angle)*radius;
        vColor = mix(deepColor,baseColor,.7+.3*sin(t));
      }

      float flickerFreq; float visibilityThreshold;
      if (particleType<1.){flickerFreq=30.*audioFreqFactor;} else if (particleType<2.){flickerFreq=50.*audioFreqFactor;} else if (particleType<3.){flickerFreq=10.*audioFreqFactor;} else if (particleType<4.){flickerFreq=20.*audioFreqFactor;} else if (particleType<5.){flickerFreq=15.*audioFreqFactor;} else {flickerFreq=5.*audioFreqFactor;}
      if (particleType<1.){visibilityThreshold=.4;} else if (particleType<2.){visibilityThreshold=.3;} else if (particleType<3.){visibilityThreshold=.2;} else if (particleType<4.){visibilityThreshold=.5;} else if (particleType<5.){visibilityThreshold=.3;} else {visibilityThreshold=.2;}

      float visibility = step(visibilityThreshold*(1.-currentArcFreq*.5),hash(offset+floor(time*flickerFreq)));
      visibility *= currentIntensity;

      float particleSize;
      if (particleType<1.){particleSize=size*visibility*(.8+hash(offset+time*20.)*.4);}
      else if (particleType<2.){particleSize=size*visibility*(.6+hash(offset+time*30.)*.4);}
      else if (particleType<3.){particleSize=size*visibility*(1.+sin(t*8.)*.5)*1.5;}
      else if (particleType<4.){particleSize=size*visibility*(.7+hash(offset+time*10.))*1.2;}
      else if (particleType<5.){particleSize=size*visibility*(.6+sin(t*5.)*.3)*.9;}
      else{particleSize=size*visibility*(.5+sin(t*3.)*.2)*.7;}
      particleSize *= (1.0 + uAudioAmplitude * 0.8);

      if (particleType<1.){vAlpha=visibility*(.3+.7*hash(offset+time*40.));}
      else if (particleType<2.){vAlpha=visibility*(.4+.6*hash(offset+time*60.));}
      else if (particleType<3.){vAlpha=visibility*(.3+.7*sin(t*8.));}
      else if (particleType<4.){vAlpha=visibility*(.5+.5*hash(offset+time*30.));}
      else if (particleType<5.){vAlpha=visibility*(.2+.8*sin(t*5.));}
      else{vAlpha=visibility*(.1+.3*sin(t*2.));}
      vAlpha *= currentIntensity;

      vec4 mvPosition = modelViewMatrix * vec4(pos, 1.);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = particleSize * (300. / -mvPosition.z);
    }
  `;

  const PARTICLE_FRAG = /* glsl */`
    varying vec3 vColor;
    varying float vAlpha;
    varying float vParticleType;
    varying float vAngle;

    void main() {
      vec2 center = gl_PointCoord - vec2(0.5);
      float dist = length(center);
      float strength;
      if (vParticleType < 1.0) { strength = 1.0 - smoothstep(0.2, 0.5, dist); }
      else if (vParticleType < 2.0) {
        strength = 1.0 - smoothstep(0.1, 0.4, dist);
        float streakDir = abs(center.x - center.y * sign(sin(vAngle)));
        if (streakDir < 0.2) { strength = mix(strength, 1.2, (0.2 - streakDir) * 5.0); }
      } else if (vParticleType < 3.0) {
        float innerDist = smoothstep(0.0, 0.2, dist);
        float outerGlow = 1.0 - smoothstep(0.3, 0.5, dist);
        strength = mix(innerDist, outerGlow, 0.7);
      } else if (vParticleType < 4.0) {
        strength = 1.0 - smoothstep(0.0, 0.5, dist);
        if (dist < 0.2) { strength = mix(strength, 2.0, 1.0 - dist * 5.0); }
        float trailDir = dot(normalize(center), vec2(cos(vAngle), sin(vAngle)));
        if (trailDir > 0.3 && dist < 0.4) { strength = mix(strength, 1.5, (trailDir - 0.3) * 2.0); }
      } else if (vParticleType < 5.0) {
        vec2 stretched = vec2(center.x, center.y * 1.5);
        float stretchDist = length(stretched);
        strength = 1.0 - smoothstep(0.1, 0.4, stretchDist);
        strength *= (0.7 + 0.3 * sin(center.x * 10.0 + vAngle));
      } else {
        strength = 1.0 - smoothstep(0.0, 0.4, dist);
        strength *= 0.7;
      }
      float alpha = strength * vAlpha * 0.62;
      if (alpha < 0.008) discard;
      gl_FragColor = vec4(vColor * 0.9, alpha);
    }
  `;

  /* ── NOVA: solid energy core of the planet (sits behind the wireframe) ── */
  const CORE_VERT = /* glsl */`
    varying vec3 vNormal;
    varying vec3 vPos;
    varying vec3 vView;
    void main() {
      vPos = position;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `;
  const CORE_FRAG = /* glsl */`
    uniform float time;
    uniform vec3 themeColors[5];
    uniform float uEnergy;
    uniform float uBass;
    uniform float uMid;
    uniform float uTreble;
    uniform float uBeat;
    varying vec3 vNormal;
    varying vec3 vPos;
    varying vec3 vView;
    ${NOISE}
    void main() {
      vec3 deepColor = themeColors[0];
      vec3 baseColor = themeColors[1];
      vec3 mainColor = themeColors[2];
      vec3 accentColor = themeColors[3];
      vec3 highlightColor = themeColors[4];
      float fresnel = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.4);
      float lightSide = clamp(dot(normalize(vNormal), normalize(vec3(-0.45, 0.62, 0.64))), 0.0, 1.0);
      float flow = fbm_improved(vPos * 1.7 + vec3(0.0, time * 0.16, time * 0.10));
      float veins = fbm(vPos * 3.4 - vec3(time * 0.22, 0.0, time * 0.14) + flow * 1.6);
      float cells = 1.0 - voronoi(vPos * 2.6 + vec3(time * 0.10, -time * 0.08, time * 0.06));
      vec3 col = mix(deepColor * 0.60, baseColor, flow * 0.50 + veins * 0.12);
      col *= 0.36 + 0.70 * lightSide;
      col = mix(col, mainColor, pow(veins, 2.4) * (0.26 + uBass * 0.52 + uBeat * 0.34));
      col = mix(col, accentColor, pow(cells, 6.0) * (0.06 + uMid * 0.30 + uTreble * 0.22));
      col += mix(mainColor, accentColor, flow * 0.5) * fresnel * (0.42 + uEnergy * 0.34 + uBeat * 0.28);
      col += mix(accentColor, highlightColor, 0.45) * pow(fresnel, 3.5) * (0.12 + uBeat * 0.16);
      col += mainColor * uBeat * 0.05;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  /* ── NOVA: soft atmosphere rim around the planet ── */
  const ATMO_VERT = /* glsl */`
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `;
  const ATMO_FRAG = /* glsl */`
    uniform vec3 themeColors[5];
    uniform float uEnergy;
    uniform float uBass;
    uniform float uBeat;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 3.4);
      vec3 col = mix(themeColors[2], themeColors[3], 0.35);
      float a = rim * (0.26 + uEnergy * 0.26 + uBass * 0.12 + uBeat * 0.18);
      gl_FragColor = vec4(col * (0.50 + uEnergy * 0.38 + uBeat * 0.28), a);
    }
  `;

  /* ── NOVA: orbiting energy rings (points with a comet-like bright head) ── */
  const RING_VERT = /* glsl */`
    uniform float uTime;
    uniform float uSize;
    uniform float uSpeed;
    uniform float uEnergy;
    uniform float uBass;
    uniform float uBeat;
    uniform float uViewScale;
    attribute float aAngle;
    attribute float aSeed;
    varying float vAlpha;
    varying float vHead;
    varying float vSeed;
    void main() {
      float ang = aAngle;
      float head = pow(max(0.0, cos(ang - uTime * uSpeed)), 10.0);
      float head2 = pow(max(0.0, cos(ang * 2.0 + uTime * uSpeed * 0.63 + 1.3 + aSeed)), 16.0);
      vec3 p = position;
      float wob = sin(ang * 5.0 + uTime * 1.4 + aSeed * 6.0) * 0.05 * (0.35 + uEnergy);
      p.y += wob;
      p += normalize(vec3(position.x, 0.0, position.z)) * (uBass * 0.05 + uBeat * 0.10);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float tw = 0.55 + 0.45 * sin(uTime * 2.2 + aSeed * 40.0);
      float h = max(head, head2);
      gl_PointSize = uSize * (0.42 + 1.9 * h + 0.8 * uBeat) * tw * uViewScale * (300.0 / -mv.z);
      vAlpha = (0.12 + 0.6 * h + 0.10 * uEnergy) * tw;
      vHead = h;
      vSeed = aSeed;
    }
  `;
  const RING_FRAG = /* glsl */`
    uniform vec3 uColor;
    uniform vec3 uColor2;
    uniform float uBeat;
    varying float vAlpha;
    varying float vHead;
    varying float vSeed;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      float a = 1.0 - smoothstep(0.0, 0.5, d);
      a *= a;
      vec3 col = mix(uColor, uColor2, clamp(vHead * 1.15 + vSeed * 0.25, 0.0, 1.0));
      col += uColor2 * uBeat * 0.45;
      gl_FragColor = vec4(col * (0.55 + 0.80 * vHead + 0.30 * uBeat), a * vAlpha);
    }
  `;

  /* ── NOVA: space dust + far stars (soft additive points) ── */
  const DUST_VERT = /* glsl */`
    uniform float uTime;
    uniform float uSize;
    uniform float uEnergy;
    uniform float uViewScale;
    uniform float uDrift;
    uniform float uTwinkle;
    attribute float aSeed;
    attribute float aSize;
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      vec3 p = position;
      float s = aSeed * 6.2831;
      p.x += sin(uTime * 0.11 + s) * uDrift;
      p.y += cos(uTime * 0.09 + s * 1.7) * uDrift;
      p.z += sin(uTime * 0.07 + s * 2.3) * uDrift * 0.7;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.5 + aSeed * 1.4) * uTwinkle + s * 3.0));
      float px = aSize * uSize * (1.0 + 0.35 * uEnergy) * uViewScale * (150.0 / max(-mv.z, 1.0));
      gl_PointSize = min(px, 22.0 * uViewScale);
      vAlpha = tw * (0.26 + 0.42 * uEnergy);
      vColor = mix(vec3(0.42, 0.95, 0.66), vec3(0.82, 1.0, 0.90), aSeed);
    }
  `;
  const DUST_FRAG = /* glsl */`
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      float a = 1.0 - smoothstep(0.0, 0.5, d);
      a *= a;
      if (a * vAlpha < 0.004) discard;
      gl_FragColor = vec4(vColor * 1.05, a * vAlpha);
    }
  `;

  /* ── NOVA: drifting nebula / space fog behind the planet ── */
  const FOG_VERT = /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `;
  const FOG_FRAG = /* glsl */`
    uniform float uTime;
    uniform vec3 uColor;
    uniform vec3 uColor2;
    uniform float uEnergy;
    uniform float uBeat;
    uniform float uAlpha;
    varying vec2 vUv;
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm2(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * n2(p); p *= 2.03; a *= 0.5; } return v; }
    void main() {
      vec2 p = vUv - 0.5;
      float r = length(p) * 2.0;
      float core = 1.0 - smoothstep(0.05, 1.0, r);
      float n = fbm2(p * 3.0 + vec2(uTime * 0.045, -uTime * 0.035));
      float m = fbm2(p * 6.0 - vec2(uTime * 0.06, uTime * 0.045) + n);
      float mist = core * (0.30 + 0.70 * m);
      vec3 col = mix(uColor, uColor2, n * 0.75);
      gl_FragColor = vec4(col * (0.42 + 0.42 * uEnergy + 0.32 * uBeat), mist * uAlpha * (0.5 + 0.4 * uEnergy));
    }
  `;

  /* ════════════════════════════════════════════════════════════════════
     RENDERER · SCENE · CAMERA
     ════════════════════════════════════════════════════════════════════ */
  const BG = 0x030705;
  let prScale = 1; // adaptive resolution (drops on slow GPUs, never above 1)
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 1.75) * prScale;

  renderer.setPixelRatio(pixelRatio());
  renderer.setClearColor(BG, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 240);

  // outermost ring radius + margin: the whole planet system always fits the stage
  const R_FIT = 3.18;

  const palette = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  const targetPalette = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  const accent = new THREE.Color(BASE_ACCENT);
  const targetAccent = new THREE.Color(BASE_ACCENT);

  function buildPalette(hex, out) {
    const c = new THREE.Color();
    try { c.set(hex || BASE_ACCENT); } catch { c.set(BASE_ACCENT); }
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    // The planet always stays in the emerald family (Dark Neon): artwork only nudges the hue
    // a little, and the lightness ladder is fixed so additive layers never blow out to white.
    let h = isFinite(hsl.h) ? hsl.h : 0.39;
    if (h > 0.5) h -= 1;
    h = Math.min(0.46, Math.max(0.33, h * 0.35 + 0.39 * 0.65)); // ~119°..166°, weighted to emerald (~140°)
    out[0].setHSL(h, 0.82, 0.026);
    out[1].setHSL(h, 0.88, 0.090);
    out[2].setHSL(h, 0.90, 0.300);
    out[3].setHSL(h, 0.86, 0.470);
    out[4].setHSL(h, 0.76, 0.640);
  }
  buildPalette(BASE_ACCENT, palette);
  buildPalette(BASE_ACCENT, targetPalette);

  /* ── the orb group (wireframe sphere + core + atmosphere + bolts + chains + particles) ── */
  const orb = new THREE.Group();
  scene.add(orb);

  // 1) wireframe sphere — geometry + material from the reference project
  function createElectricWireframeSphere(radius, segments) {
    const geometry = new THREE.BufferGeometry();
    const positions = []; const normals = []; const uvs = []; const indices = [];
    for (let y = 0; y <= segments; y++) {
      const v = y / segments; const phi = v * Math.PI;
      for (let x = 0; x <= segments; x++) {
        const u = x / segments; const theta = u * Math.PI * 2;
        const noiseFactor = Math.sin(theta * 6) * Math.cos(phi * 5) * 0.04 + Math.sin(theta * 8) * Math.sin(phi * 7) * 0.03;
        const distortion = 1.0 + noiseFactor;
        const px = -radius * Math.cos(theta) * Math.sin(phi) * distortion;
        const py = radius * Math.cos(phi) * distortion;
        const pz = radius * Math.sin(theta) * Math.sin(phi) * distortion;
        positions.push(px, py, pz);
        const normal = new THREE.Vector3(px, py, pz).normalize();
        normals.push(normal.x, normal.y, normal.z); uvs.push(u, v);
      }
    }
    for (let y = 0; y < segments; y++) {
      for (let x = 0; x < segments; x++) {
        const a = (segments + 1) * y + x; const b = (segments + 1) * y + x + 1;
        const c = (segments + 1) * (y + 1) + x; const d = (segments + 1) * (y + 1) + x + 1;
        indices.push(a, b); indices.push(a, c);
        if ((x % 3 === 0 && y % 2 === 0) || (x % 2 === 0 && y % 3 === 0)) { indices.push(a, d); }
        if ((x + y) % 4 === 0) { indices.push(b, c); }
        if (y === segments - 1) indices.push(c, d); if (x === segments - 1) indices.push(b, d);
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
  }

  const mouse = new THREE.Vector2();
  const mouseInfluence = { value: 0 };
  const sphereUniforms = {
    time: { value: 0 }, mouse: { value: mouse }, mouseInfluence: mouseInfluence,
    electricIntensity: { value: 0.42 }, arcFrequency: { value: 0.42 }, glowStrength: { value: 0.38 },
    themeColors: { value: palette },
    uAudioAmplitude: { value: 0 }, uAudioPeak: { value: 0 },
    uBass: { value: 0 }, uTreble: { value: 0 }, uBeat: { value: 0 },
  };
  const electricMaterial = new THREE.ShaderMaterial({
    uniforms: sphereUniforms, vertexShader: ELECTRIC_VERT, fragmentShader: ELECTRIC_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const sphere = new THREE.LineSegments(createElectricWireframeSphere(2, 26), electricMaterial);
  orb.add(sphere);

  // 2) solid energy core + atmosphere (NOVA additions so the orb reads as a planet)
  const coreUniforms = {
    time: { value: 0 }, themeColors: { value: palette },
    uEnergy: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 }, uBeat: { value: 0 },
  };
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1.93, 64, 48),
    new THREE.ShaderMaterial({ uniforms: coreUniforms, vertexShader: CORE_VERT, fragmentShader: CORE_FRAG })
  );
  orb.add(core);

  const atmoUniforms = { themeColors: { value: palette }, uEnergy: { value: 0 }, uBass: { value: 0 }, uBeat: { value: 0 } };
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(2.16, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: atmoUniforms, vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  orb.add(atmo);

  // 3) lightning bolts (reference createLightningBolts, palette aware)
  function createLightningBolts(count) {
    const bolts = new THREE.Group();
    const boltMaterial = new THREE.LineBasicMaterial({ color: palette[3], transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
    const branchMaterial = new THREE.LineBasicMaterial({ color: palette[4], transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const subBranchMaterial = new THREE.LineBasicMaterial({ color: new THREE.Color().lerpColors(palette[3], palette[4], 0.5), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });

    for (let i = 0; i < count; i++) {
      const boltGroup = new THREE.Group();
      const points = []; const segments = 8 + Math.floor(Math.random() * 10);
      const startTheta = Math.random() * Math.PI * 2; const startPhi = Math.acos(2 * Math.random() - 1);
      const startRadius = 2.0; const startX = startRadius * Math.sin(startPhi) * Math.cos(startTheta); const startY = startRadius * Math.cos(startPhi); const startZ = startRadius * Math.sin(startPhi) * Math.sin(startTheta);
      const length = 0.35 + Math.random() * 0.8; const endX = startX * (1 + length / startRadius); const endY = startY * (1 + length / startRadius); const endZ = startZ * (1 + length / startRadius);
      points.push(new THREE.Vector3(startX, startY, startZ));
      const mainDir = new THREE.Vector3(endX - startX, endY - startY, endZ - startZ);

      for (let j = 1; j < segments; j++) {
        const t = j / segments; const currentPos = new THREE.Vector3().lerpVectors(points[0], new THREE.Vector3(endX, endY, endZ), t);
        let perpDir = new THREE.Vector3().crossVectors(mainDir, new THREE.Vector3(0, 1, 0)); if (perpDir.lengthSq() < 0.001) { perpDir = new THREE.Vector3().crossVectors(mainDir, new THREE.Vector3(1, 0, 0)); } perpDir.normalize();
        const jDistance = Math.sin(t * Math.PI); const jaggedness = (Math.random() - 0.5) * 0.8 * jDistance * (0.5 + length * 0.3);
        const randomAngle = (Math.random() - 0.5) * Math.PI; perpDir.applyAxisAngle(mainDir.normalize(), randomAngle);
        currentPos.addScaledVector(perpDir, jaggedness); points.push(currentPos);

        if (j > 1 && j < segments - 1 && Math.random() > (0.7 - jDistance * 0.3)) {
          const branchCount = Math.floor(Math.random() * 3) + 1;
          for (let b = 0; b < branchCount; b++) {
            const branchPoints = []; branchPoints.push(points[points.length - 1].clone()); const branchStartPoint = points[points.length - 1];
            const branchDir = new THREE.Vector3(perpDir.x + (Math.random() - 0.5) * 1.5, perpDir.y + (Math.random() - 0.5) * 1.5, perpDir.z + (Math.random() - 0.5) * 1.5).normalize();
            const branchDistance = (0.4 + Math.random() * 0.8) * length * 0.6; const branchSegments = 3 + Math.floor(Math.random() * 5); let lastBranchPoint = branchStartPoint.clone();
            for (let k = 1; k <= branchSegments; k++) {
              const bt = k / branchSegments; const branchCurrentPos = new THREE.Vector3().lerpVectors(branchStartPoint, branchStartPoint.clone().addScaledVector(branchDir, branchDistance), bt);
              const branchJaggedness = (Math.random() - 0.5) * 0.4 * Math.sin(bt * Math.PI) * (0.5 + length * 0.2); branchCurrentPos.addScaledVector(perpDir, branchJaggedness);
              branchPoints.push(branchCurrentPos); lastBranchPoint = branchCurrentPos;
              if (k > 1 && k < branchSegments && Math.random() > (0.85 - bt * 0.2)) {
                const subBranchPoints = []; subBranchPoints.push(lastBranchPoint.clone());
                const subDir = new THREE.Vector3(perpDir.x + (Math.random() - 0.5) * 2, perpDir.y + (Math.random() - 0.5) * 2, perpDir.z + (Math.random() - 0.5) * 2).normalize();
                const subLength = (0.2 + Math.random() * 0.4) * length * 0.4; const subSegments = 2 + Math.floor(Math.random() * 3);
                for (let s = 1; s <= subSegments; s++) {
                  const st = s / subSegments; const subCurrentPos = new THREE.Vector3().lerpVectors(lastBranchPoint, lastBranchPoint.clone().addScaledVector(subDir, subLength), st);
                  const subJaggedness = (Math.random() - 0.5) * 0.2 * Math.sin(st * Math.PI); subCurrentPos.addScaledVector(perpDir, subJaggedness); subBranchPoints.push(subCurrentPos);
                }
                const subGeo = new THREE.BufferGeometry().setFromPoints(subBranchPoints); const subBranch = new THREE.Line(subGeo, subBranchMaterial.clone());
                subBranch.userData = { lifetime: 0.05 + Math.random() * 0.1, age: 0, active: false }; subBranch.visible = false; boltGroup.add(subBranch);
              }
            }
            const branchGeo = new THREE.BufferGeometry().setFromPoints(branchPoints); const branch = new THREE.Line(branchGeo, branchMaterial.clone());
            branch.userData = { lifetime: 0.1 + Math.random() * 0.2, age: 0, active: false }; branch.visible = false; boltGroup.add(branch);
          }
        }
      }
      points.push(new THREE.Vector3(endX, endY, endZ)); const mainGeo = new THREE.BufferGeometry().setFromPoints(points);
      const bolt = new THREE.Line(mainGeo, boltMaterial.clone()); bolt.userData = { lifetime: 0.2 + Math.random() * 0.3, age: 0, active: false };
      bolt.visible = false; boltGroup.add(bolt); boltGroup.userData = { isMainBolt: true }; bolts.add(boltGroup);
    }
    return bolts;
  }

  // 4) chain lightning (reference createChainLightning)
  function createChainLightning() {
    const chains = new THREE.Group();
    const chainMaterial = new THREE.LineBasicMaterial({ color: palette[3], transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
    const nodeCount = 26; const nodes = []; const goldenRatio = (1 + Math.sqrt(5)) / 2;
    for (let i = 0; i < nodeCount; i++) {
      const theta = 2 * Math.PI * i / goldenRatio; const phi = Math.acos(1 - 2 * (i + 0.5) / nodeCount); const radius = 2.0;
      const x = radius * Math.sin(phi) * Math.cos(theta) + (Math.random() - 0.5) * 0.2;
      const y = radius * Math.cos(phi) + (Math.random() - 0.5) * 0.2;
      const z = radius * Math.sin(phi) * Math.sin(theta) + (Math.random() - 0.5) * 0.2;
      nodes.push(new THREE.Vector3(x, y, z).normalize().multiplyScalar(radius));
    }
    for (let i = 0; i < nodeCount; i++) {
      for (let j = i + 1; j < nodeCount; j++) {
        const startNode = nodes[i]; const endNode = nodes[j]; const distance = startNode.distanceTo(endNode);
        const probability = Math.max(0, 1.0 - (distance / 2.5));
        if (Math.random() < probability * 0.4) {
          const chainPoints = []; const segments = 5 + Math.floor(Math.random() * 4); chainPoints.push(startNode.clone());
          const dir = new THREE.Vector3().subVectors(endNode, startNode); const chainLength = dir.length(); dir.normalize();
          let perpDir = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)); if (perpDir.lengthSq() < 0.001) { perpDir = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(1, 0, 0)); } perpDir.normalize();
          for (let k = 1; k < segments; k++) {
            const t = k / segments; const currentPos = new THREE.Vector3().lerpVectors(startNode, endNode, t);
            const jDistance = Math.sin(t * Math.PI); const jaggedness = (Math.random() - 0.5) * 0.5 * jDistance * (0.5 + chainLength * 0.1);
            const curve = Math.sin(t * Math.PI) * 0.15 * (0.5 + chainLength * 0.05); const randomAngle = (Math.random() - 0.5) * Math.PI * 0.5;
            const currentPerp = perpDir.clone().applyAxisAngle(dir, randomAngle); currentPos.addScaledVector(currentPerp, jaggedness + curve); chainPoints.push(currentPos);
          }
          chainPoints.push(endNode.clone()); const chainGeo = new THREE.BufferGeometry().setFromPoints(chainPoints); const chain = new THREE.Line(chainGeo, chainMaterial.clone());
          chain.userData = { lifetime: 0.1 + Math.random() * 0.2, age: 0, active: false, startNodeIndex: i, endNodeIndex: j }; chain.visible = false; chains.add(chain);
        }
      }
    }
    chains.userData = { nodes: nodes };
    return chains;
  }

  const boltCount = reduceMotion ? 12 : 26;
  const bolts = createLightningBolts(boltCount);
  const chains = createChainLightning();
  orb.add(bolts);
  orb.add(chains);

  function activateLightningBolt(boltGroup) {
    if (!boltGroup || !boltGroup.children || boltGroup.children.length === 0) return;
    const mainBolt = boltGroup.children[0];
    if (!mainBolt || !mainBolt.userData || !mainBolt.material) return;
    mainBolt.userData.age = 0; mainBolt.userData.active = true; mainBolt.visible = true;
    mainBolt.material.opacity = 0.5 + Math.random() * 0.32;
    mainBolt.material.color.copy(palette[4]);
    mainBolt.material.needsUpdate = true;
    for (let i = 1; i < boltGroup.children.length; i++) {
      const branch = boltGroup.children[i];
      if (!branch || !branch.userData || !branch.material) continue;
      setTimeout(() => {
        if (branch.userData) {
          branch.userData.age = 0; branch.userData.active = true; branch.visible = true;
          branch.material.opacity = 0.32 + Math.random() * 0.32;
          branch.material.color.copy(Math.random() > 0.3 ? palette[3] : palette[4]);
          branch.material.needsUpdate = true;
        }
      }, Math.random() * 70);
    }
  }
  function activateChainLightning(chain) {
    if (!chain || !chain.userData || !chain.material) return;
    chain.userData.age = 0; chain.userData.active = true; chain.visible = true;
    chain.material.opacity = 0.4 + Math.random() * 0.25;
    chain.material.color.copy(palette[3]);
    chain.material.needsUpdate = true;
  }

  // 5) electric particles around the sphere (reference geometry)
  function createElectricParticles(count) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3); const sizes = new Float32Array(count); const offsets = new Float32Array(count);
    const speeds = new Float32Array(count); const particleTypes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2; const phi = Math.acos(2 * Math.random() - 1); let radiusFactor;
      if (i < count * 0.7) { radiusFactor = 2.0 + (Math.random() - 0.5) * 0.4; } else if (i < count * 0.9) { radiusFactor = 2.0 + (Math.random() - 0.3) * 0.8; } else { radiusFactor = 2.0 + (Math.random() * 0.3 + 0.2) * 1.2; }
      const x = radiusFactor * Math.sin(phi) * Math.cos(theta); const y = radiusFactor * Math.sin(phi) * Math.sin(theta); const z = radiusFactor * Math.cos(phi);
      positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
      const randomType = Math.random(); let particleType;
      if (randomType < 0.35) particleType = 0; else if (randomType < 0.6) particleType = 1; else if (randomType < 0.75) particleType = 2; else if (randomType < 0.85) particleType = 3; else if (randomType < 0.95) particleType = 4; else particleType = 5;
      let size; switch (particleType) { case 0: size = 0.03 + Math.random() * 0.05; break; case 1: size = 0.02 + Math.random() * 0.04; break; case 2: size = 0.04 + Math.random() * 0.08; break; case 3: size = 0.03 + Math.random() * 0.07; break; case 4: size = 0.02 + Math.random() * 0.03; break; default: size = 0.01 + Math.random() * 0.02; }
      let speed; switch (particleType) { case 0: speed = 0.5 + Math.random() * 1.0; break; case 1: speed = 1.0 + Math.random() * 2.0; break; case 2: speed = 0.3 + Math.random() * 0.7; break; case 3: speed = 0.7 + Math.random() * 1.5; break; case 4: speed = 0.8 + Math.random() * 1.2; break; default: speed = 0.2 + Math.random() * 0.4; }
      sizes[i] = size; offsets[i] = Math.random() * 100; speeds[i] = speed; particleTypes[i] = particleType;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('offset', new THREE.BufferAttribute(offsets, 1)); geometry.setAttribute('speed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('particleType', new THREE.BufferAttribute(particleTypes, 1));
    return geometry;
  }
  const particleUniforms = {
    time: { value: 0 }, arcFrequency: { value: 0.42 }, electricIntensity: { value: 0.42 },
    themeColors: { value: palette }, uAudioAmplitude: { value: 0 }, uAudioPeak: { value: 0 },
  };
  const particles = new THREE.Points(
    createElectricParticles(reduceMotion ? 420 : 900),
    new THREE.ShaderMaterial({
      uniforms: particleUniforms, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  particles.frustumCulled = false;
  orb.add(particles);

  /* ── orbiting energy rings ── */
  function makeRing(radius, count, tiltX, tiltY, tiltZ, speed, uSize) {
    const pos = new Float32Array(count * 3); const ang = new Float32Array(count); const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.01;
      const r = radius + (Math.random() - 0.5) * 0.09;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - 0.5) * 0.05; pos[i * 3 + 2] = Math.sin(a) * r;
      ang[i] = a; seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAngle', new THREE.BufferAttribute(ang, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const uniforms = {
      uTime: { value: 0 }, uSize: { value: uSize }, uSpeed: { value: speed }, uEnergy: { value: 0 }, uBass: { value: 0 }, uBeat: { value: 0 },
      uViewScale: { value: 1 }, uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: RING_VERT, fragmentShader: RING_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    const g = new THREE.Group();
    g.rotation.set(tiltX, tiltY, tiltZ);
    g.add(pts);
    // faint continuous band under the points
    const bandMat = new THREE.MeshBasicMaterial({ color: palette[2].clone(), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    const band = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 6, 180), bandMat);
    band.rotation.x = Math.PI / 2;
    g.add(band);
    scene.add(g);
    return { group: g, points: pts, uniforms, bandMat };
  }
  const rings = [
    makeRing(2.50, 720, 1.12, 0.0, 0.32, 0.55, 0.165),
    makeRing(2.76, 900, 1.32, 0.5, -0.55, -0.42, 0.145),
    makeRing(3.02, 620, 1.72, -0.35, 0.85, 0.30, 0.125),
  ];
  if (reduceMotion) { rings[0].uniforms.uSpeed.value = 0.3; rings[1].uniforms.uSpeed.value = -0.24; rings[2].uniforms.uSpeed.value = 0.18; }

  /* ── space dust, far stars, nebula fog ── */
  function makePointsCloud(count, rMin, rMax, sizeMin, sizeMax, drift, twinkle, zShift) {
    const pos = new Float32Array(count * 3); const seed = new Float32Array(count); const sz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2; const phi = Math.acos(2 * Math.random() - 1);
      const r = rMin + Math.pow(Math.random(), 0.7) * (rMax - rMin);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) * 0.85;
      // keep every particle behind the planet plane so nothing ever flies into the camera as a giant blob
      pos[i * 3 + 2] = -Math.abs(r * Math.sin(phi) * Math.sin(theta)) * 0.9 - zShift;
      seed[i] = Math.random(); sz[i] = sizeMin + Math.random() * (sizeMax - sizeMin);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const uniforms = {
      uTime: { value: 0 }, uSize: { value: 1 }, uEnergy: { value: 0 }, uViewScale: { value: 1 },
      uDrift: { value: drift }, uTwinkle: { value: twinkle },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return { points: pts, uniforms };
  }
  const dust = makePointsCloud(reduceMotion ? 260 : 560, 3.1, 9.5, 0.10, 0.30, 0.42, 1.0, 1.6);
  const stars = makePointsCloud(reduceMotion ? 120 : 300, 26, 62, 0.35, 0.9, 0.0, 0.55, 46);
  stars.uniforms.uEnergy.value = 0.18;

  const fogBack = new THREE.Mesh(
    new THREE.PlaneGeometry(17, 17),
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
        uEnergy: { value: 0 }, uBeat: { value: 0 }, uAlpha: { value: 0.26 },
      },
      vertexShader: FOG_VERT, fragmentShader: FOG_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  fogBack.position.set(0, -0.1, -3.4);
  scene.add(fogBack);
  const fogFront = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
        uEnergy: { value: 0 }, uBeat: { value: 0 }, uAlpha: { value: 0.07 },
      },
      vertexShader: FOG_VERT, fragmentShader: FOG_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  fogFront.position.set(0.3, 0.15, 1.4);
  scene.add(fogFront);

  /* ── post processing: Unreal Bloom + chromatic aberration (reference) + output ── */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio());
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.36, 0.58);
  composer.addPass(bloom);
  const chromaPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, amount: { value: 0.0012 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float amount; uniform float time; varying vec2 vUv; void main() { float dynamic = amount * (1.0 + sin(time * 3.0) * 0.2); vec2 center = vUv - 0.5; vec2 direction = normalize(center + 1e-6); float distFromCenter = length(center); float falloff = smoothstep(0.0, 0.6, distFromCenter); vec2 offset = direction * dynamic * falloff; vec4 cr = texture2D(tDiffuse, vUv + offset); vec4 cg = texture2D(tDiffuse, vUv); vec4 cb = texture2D(tDiffuse, vUv - offset); gl_FragColor = vec4(cr.r, cg.g, cb.b, cg.a); }',
  });
  composer.addPass(chromaPass);
  composer.addPass(new OutputPass());

  /* ════════════════════════════════════════════════════════════════════
     AUDIO — hidden <audio> on /api/tap → MediaElementSource → AnalyserNode.
     The analyser is never connected to the speakers: the music is still heard
     only through TeamSpeak, the browser just measures the spectrum.
     ════════════════════════════════════════════════════════════════════ */
  const tap = new Audio();
  tap.preload = 'auto';
  tap.crossOrigin = 'anonymous';
  let actx = null, analyser = null, freqData = null;
  let wantPlaying = document.body.classList.contains('is-playing');
  let tapKey = '';
  let retryTimer = 0;

  const A = { bass: 0, mid: 0, treble: 0, amp: 0, peak: 0, bassAvg: 0, beat: 0, energy: 0, live: false };
  let lastBeatAt = 0;
  let ringPulse = 0;

  function ensureAudio() {
    if (actx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      actx = new AC();
      const src = actx.createMediaElementSource(tap);
      analyser = actx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.7;
      analyser.minDecibels = -92;
      analyser.maxDecibels = -18;
      src.connect(analyser); // no destination connection → silent
      freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch (err) {
      actx = null; analyser = null; return false;
    }
    return true;
  }
  function tapPlay() {
    if (!wantPlaying || !actx) return;
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    try { const p = tap.play(); if (p && p.catch) p.catch(() => {}); } catch {}
  }
  function loadTap() {
    clearTimeout(retryTimer);
    if (!wantPlaying) return;
    if (!ensureAudio()) return;
    try { tap.pause(); } catch {}
    tap.src = '/api/tap?t=' + Date.now();
    try { tap.load(); } catch {}
    tapPlay();
  }
  function stopTap() {
    clearTimeout(retryTimer);
    try { tap.pause(); } catch {}
  }
  tap.addEventListener('ended', () => { if (wantPlaying) retryTimer = setTimeout(loadTap, 500); });
  tap.addEventListener('error', () => { if (wantPlaying) retryTimer = setTimeout(loadTap, 2500); });
  tap.addEventListener('playing', () => { if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); });

  function gestureKick() {
    if (!wantPlaying) return;
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
    if (tap.paused) {
      if (tap.error || tap.ended || !tap.src) loadTap();
      else tapPlay();
    }
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, gestureKick, { passive: true, capture: true }));

  function onBeat(strength) {
    const n = strength > 0.75 ? 3 : (strength > 0.5 ? 2 : 1);
    for (let i = 0; i < n; i++) activateLightningBolt(bolts.children[Math.floor(Math.random() * bolts.children.length)]);
    if (Math.random() < 0.3 + strength * 0.45) activateChainLightning(chains.children[Math.floor(Math.random() * chains.children.length)]);
    ringPulse = Math.min(1, ringPulse + strength * 0.7);
  }

  function analyse(dt) {
    let bass = 0, mid = 0, treble = 0, amp = 0, peak = 0;
    const live = wantPlaying && !!analyser && !tap.paused && tap.readyState >= 2;
    if (live) {
      analyser.getByteFrequencyData(freqData);
      const n = freqData.length;
      const sr = actx.sampleRate || 44100;
      const hz = sr / analyser.fftSize;
      const i0 = 1, iB = Math.max(2, Math.round(180 / hz));
      const iM = Math.round(240 / hz), iM2 = Math.round(2200 / hz);
      const iT = Math.round(2400 / hz), iT2 = Math.min(n - 1, Math.round(9000 / hz));
      let sb = 0, sm = 0, st = 0, sq = 0, pk = 0;
      for (let i = i0; i <= iB; i++) sb += freqData[i];
      for (let i = iB + 1; i <= iM2; i++) sm += freqData[i];
      for (let i = iM2 + 1; i <= iT2; i++) st += freqData[i];
      for (let i = i0; i <= iT2; i++) { const v = freqData[i] / 255; sq += v * v; if (freqData[i] > pk) pk = freqData[i]; }
      bass = sb / ((iB - i0 + 1) * 255);
      mid = sm / (Math.max(1, iM2 - iB) * 255);
      treble = st / (Math.max(1, iT2 - iM2) * 255);
      amp = Math.sqrt(sq / Math.max(1, iT2 - i0 + 1));
      peak = pk / 255;
    }
    const k = (rate) => 1 - Math.exp(-dt * rate);
    A.bass += (bass - A.bass) * k(15);
    A.mid += (mid - A.mid) * k(12);
    A.treble += (treble - A.treble) * k(16);
    A.amp += (amp - A.amp) * k(10);
    A.peak += (peak - A.peak) * k(9);
    A.bassAvg += (bass - A.bassAvg) * k(1.6);
    const flux = bass - A.bassAvg;
    if (live && flux > 0.05 && A.bass > 0.14 && performance.now() - lastBeatAt > 150) {
      const strength = Math.min(1, 0.45 + flux * 2.4);
      A.beat = Math.max(A.beat, strength);
      lastBeatAt = performance.now();
      onBeat(strength);
    }
    A.beat *= Math.exp(-dt * 5.0);
    const target = live ? Math.min(1, A.bass * 0.85 + A.amp * 1.25 + A.mid * 0.45 + A.treble * 0.25) : 0;
    A.energy += (target - A.energy) * k(2.4);
    if (reduceMotion) A.energy = Math.min(A.energy, 0.32);
    A.live = live;
    return live;
  }

  /* ════════════════════════════════════════════════════════════════════
     POINTER — parallax tilt + click discharge (reference interaction)
     ════════════════════════════════════════════════════════════════════ */
  const mouseSpeed = new THREE.Vector2();
  const lastMouse = new THREE.Vector2();
  let tiltX = 0, tiltY = 0;
  let bloomPulse = 0;

  stageEl.addEventListener('pointermove', (e) => {
    const r = stageEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    mouseSpeed.set(nx - lastMouse.x, ny - lastMouse.y);
    lastMouse.set(nx, ny);
    mouse.set(nx, ny);
    tiltY = nx * 0.42;
    tiltX = ny * 0.26;
  }, { passive: true });
  stageEl.addEventListener('pointerleave', () => { tiltX = 0; tiltY = 0; mouse.set(0, 0); }, { passive: true });
  stageEl.addEventListener('pointerdown', () => {
    if (reduceMotion) return;
    mouseInfluence.value = Math.min(1, mouseInfluence.value + 0.9);
    bloomPulse = 1;
    const list = [...bolts.children].sort(() => 0.5 - Math.random());
    const maxB = Math.min(14, list.length);
    for (let i = 0; i < maxB; i++) setTimeout(() => activateLightningBolt(list[i]), i * 16);
    const cl = [...chains.children].sort(() => 0.5 - Math.random());
    for (let i = 0; i < Math.min(14, cl.length); i++) setTimeout(() => activateChainLightning(cl[i]), i * 22 + 40);
  }, { passive: true });

  /* ════════════════════════════════════════════════════════════════════
     SIZE + LOOP
     ════════════════════════════════════════════════════════════════════ */
  let sw = 1, sh = 1;
  function applySize() {
    const w = Math.max(1, stageEl.clientWidth);
    const h = Math.max(1, stageEl.clientHeight);
    sw = w; sh = h;
    const pr = pixelRatio();
    camera.aspect = w / h;
    // pull the camera back until the outermost ring fits both axes → whole planet always visible
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const dist = R_FIT / (tanHalf * Math.min(1, camera.aspect));
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    const vs = Math.min(1.5, Math.max(0.75, (h / 900) * (pr / 1.5 + 0.5)));
    dust.uniforms.uViewScale.value = vs;
    stars.uniforms.uViewScale.value = vs;
    for (const r of rings) r.uniforms.uViewScale.value = vs;
    camera.userData.dist = dist;
  }
  if (window.ResizeObserver) new ResizeObserver(applySize).observe(stageEl);
  window.addEventListener('resize', applySize);
  applySize();

  let t = 0, spin = 0, raf = 0, running = false, last = 0;
  let slowAcc = 0, fastAcc = 0;
  let adaptUntil = performance.now() + 16000; // only auto-tune during the first seconds

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
    const rawDt = Math.min(Math.max((now - last) / 1000, 0), 0.5);
    last = now;

    // adaptive quality: if frames stay slow, render fewer pixels (keeps the planet smooth on weak GPUs)
    if (now < adaptUntil) {
      if (rawDt > 0.036) { slowAcc += rawDt; fastAcc = 0; }
      else if (rawDt < 0.024) { fastAcc += rawDt; slowAcc = Math.max(0, slowAcc - rawDt * 0.5); if (fastAcc > 3 && prScale < 1) { prScale = Math.min(1, prScale * 1.08); fastAcc = 0; slowAcc = 0; applySize(); } }
      if (slowAcc > 1.4) {
        slowAcc = 0;
        if (prScale > 0.58) { prScale = Math.max(0.58, prScale * 0.82); applySize(); }
      }
    }

    const motion = reduceMotion ? 0.3 : 1;
    t += dt * motion;

    const live = analyse(dt);
    const E = A.energy, B = A.bass, Be = A.beat, M = A.mid, Tr = A.treble;

    // palette easing
    accent.lerp(targetAccent, 1 - Math.exp(-dt * 1.8));
    for (let i = 0; i < 5; i++) palette[i].lerp(targetPalette[i], 1 - Math.exp(-dt * 1.8));

    // pointer influence (reference): decays, rises with pointer speed
    mouseInfluence.value *= Math.max(0, 1 - dt * 5);
    mouseInfluence.value = Math.min(1, mouseInfluence.value + mouseSpeed.length() * 3);
    mouseSpeed.multiplyScalar(Math.max(0, 1 - dt * 5));
    bloomPulse *= Math.exp(-dt * 4);

    // orb motion: slow natural spin + pointer tilt + gentle float
    spin += dt * motion * (0.12 + E * 0.2);
    orb.rotation.y += ((tiltY + spin) - orb.rotation.y) * Math.min(1, dt * 6);
    orb.rotation.x += (tiltX - orb.rotation.x) * Math.min(1, dt * 5);
    orb.position.y = Math.sin(t * 0.55) * 0.05;

    // shader uniforms — when nothing is playing the planet settles into a calm idle state
    const calm = live ? 1 : 0.32;
    sphereUniforms.time.value = t;
    sphereUniforms.electricIntensity.value = (0.34 + E * 0.14 + Be * 0.08) * (live ? 1 : 0.8);
    sphereUniforms.arcFrequency.value = (0.34 + E * 0.16 + Tr * 0.20) * calm;
    sphereUniforms.glowStrength.value = 0.30 + E * 0.16 + Be * 0.08;
    sphereUniforms.uAudioAmplitude.value = A.amp;
    sphereUniforms.uAudioPeak.value = A.peak;
    sphereUniforms.uBass.value = B;
    sphereUniforms.uTreble.value = Tr;
    sphereUniforms.uBeat.value = Be;
    coreUniforms.time.value = t;
    coreUniforms.uEnergy.value = E; coreUniforms.uBass.value = B; coreUniforms.uMid.value = M; coreUniforms.uTreble.value = Tr; coreUniforms.uBeat.value = Be;
    atmoUniforms.uEnergy.value = E; atmoUniforms.uBass.value = B; atmoUniforms.uBeat.value = Be;
    particleUniforms.time.value = t;
    particleUniforms.electricIntensity.value = (0.34 + E * 0.16) * (live ? 1 : 0.75);
    particleUniforms.arcFrequency.value = (0.34 + E * 0.16 + Tr * 0.15) * calm;
    particleUniforms.uAudioAmplitude.value = A.amp;
    particleUniforms.uAudioPeak.value = A.peak;

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      r.uniforms.uTime.value = t;
      r.uniforms.uEnergy.value = E;
      r.uniforms.uBass.value = B;
      r.uniforms.uBeat.value = Math.max(Be, ringPulse * 0.7);
      r.uniforms.uColor.value.copy(palette[2]).lerp(palette[3], 0.35);
      r.uniforms.uColor2.value.copy(palette[3]);
      r.bandMat.opacity = 0.14 + E * 0.20 + B * 0.14 + Be * 0.16;
      r.bandMat.color.copy(palette[2]);
    }
    ringPulse *= Math.exp(-dt * 3.5);

    dust.uniforms.uTime.value = t;
    dust.uniforms.uEnergy.value = E;
    dust.uniforms.uSize.value = 1.0 + Be * 0.2;
    stars.uniforms.uTime.value = t;
    stars.uniforms.uSize.value = 1.0;

    fogBack.material.uniforms.uTime.value = t;
    fogBack.material.uniforms.uColor.value.copy(palette[1]).lerp(palette[0], 0.35);
    fogBack.material.uniforms.uColor2.value.copy(palette[2]).lerp(palette[1], 0.25);
    fogBack.material.uniforms.uEnergy.value = E;
    fogBack.material.uniforms.uBeat.value = Be;
    fogBack.rotation.z = Math.sin(t * 0.05) * 0.15;
    fogFront.material.uniforms.uTime.value = t;
    fogFront.material.uniforms.uColor.value.copy(palette[1]);
    fogFront.material.uniforms.uColor2.value.copy(palette[2]).lerp(palette[1], 0.2);
    fogFront.material.uniforms.uEnergy.value = E;
    fogFront.material.uniforms.uBeat.value = Be;
    fogFront.rotation.z = -t * 0.03;

    // bolts / chains fade (reference)
    bolts.children.forEach((boltGroup) => {
      if (!boltGroup || !boltGroup.children) return;
      boltGroup.children.forEach((seg) => {
        if (seg.userData && seg.userData.active && seg.material) {
          seg.userData.age += dt;
          const progress = Math.min(1, seg.userData.age / seg.userData.lifetime);
          seg.material.opacity = Math.max(0, 1 - Math.pow(progress, 1.5));
          if (seg.userData.age >= seg.userData.lifetime) { seg.userData.active = false; seg.visible = false; }
        }
      });
    });
    chains.children.forEach((chain) => {
      if (chain.userData && chain.userData.active && chain.material) {
        chain.userData.age += dt;
        const progress = Math.min(1, chain.userData.age / chain.userData.lifetime);
        const flicker = 0.9 + 0.1 * Math.sin(t * 70 + (chain.userData.startNodeIndex || 0) * 10);
        chain.material.opacity = Math.max(0, (0.8 - Math.pow(progress, 1.2)) * flicker);
        if (chain.userData.age >= chain.userData.lifetime) { chain.userData.active = false; chain.visible = false; }
      }
    });

    // random activation — audio energy + treble raise the arc rate (reference logic)
    const arc = sphereUniforms.arcFrequency.value;
    const activation = dt * 10 * (1 + A.amp * 5 + E * 2.5) * calm;
    if (Math.random() < activation * arc * arc && bolts.children.length) activateLightningBolt(bolts.children[Math.floor(Math.random() * bolts.children.length)]);
    if (Math.random() < activation * 0.5 * arc * arc && chains.children.length) activateChainLightning(chains.children[Math.floor(Math.random() * chains.children.length)]);
    if (mouseInfluence.value > 0.7 && Math.random() < dt * 30 && bolts.children.length) activateLightningBolt(bolts.children[Math.floor(Math.random() * bolts.children.length)]);

    // post
    bloom.strength = 0.28 + E * 0.20 + B * 0.08 + Be * 0.16 + bloomPulse * 0.3;
    chromaPass.uniforms.time.value = t;
    chromaPass.uniforms.amount.value = 0.0008 + E * 0.0012 + Be * 0.0015 + bloomPulse * 0.001;

    composer.render();
  }

  function start() {
    if (running || document.hidden) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { start(); });
  start();

  /* ════════════════════════════════════════════════════════════════════
     PUBLIC API (kept under the old NovaBG name too, so nova-fx keeps working)
     ════════════════════════════════════════════════════════════════════ */
  window.NovaPlanet = {
    _parts: { scene, camera, renderer, composer, bloom, chromaPass, fogBack, fogFront, dust, stars, rings, atmo, core, sphere, orb, bolts, chains, particles, palette, targetPalette },
    setAccent(hex) {
      try { targetAccent.set(hex || BASE_ACCENT); } catch { targetAccent.set(BASE_ACCENT); }
      buildPalette(targetAccent.getHexString ? '#' + targetAccent.getHexString() : BASE_ACCENT, targetPalette);
    },
    setPlaying(playing) {
      playing = !!playing;
      if (wantPlaying === playing) return;
      wantPlaying = playing;
      if (playing) loadTap(); // always (re)open the live tap: resumes at the current stream position, never the stale one
      else stopTap();
    },
    setTrack(key) {
      key = String(key || '');
      if (!key || key === tapKey) return;
      tapKey = key;
      if (wantPlaying) { clearTimeout(retryTimer); retryTimer = setTimeout(loadTap, 180); }
    },
    debug() {
      return {
        webgl: true, live: A.live, energy: +A.energy.toFixed(3), bass: +A.bass.toFixed(3), mid: +A.mid.toFixed(3),
        treble: +A.treble.toFixed(3), amp: +A.amp.toFixed(3), beat: +A.beat.toFixed(3),
        tap: { paused: tap.paused, readyState: tap.readyState, currentTime: +tap.currentTime.toFixed(2), src: !!tap.src, err: tap.error ? tap.error.code : null },
        ctx: actx ? actx.state : 'none', wantPlaying,
      };
    },
  };
  window.NovaBG = window.NovaPlanet;

  // sync with whatever NovaFX already discovered before this module booted
  const cur = window.NovaFX && window.NovaFX.current;
  if (cur && cur.accent) {
    try {
      accent.set(cur.accent); targetAccent.set(cur.accent);
      buildPalette(cur.accent, palette); buildPalette(cur.accent, targetPalette);
    } catch {}
  }
}
