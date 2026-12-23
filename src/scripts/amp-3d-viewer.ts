/**
 * Interactive Three.js / WebGL 3D Class-D OEM Amplifier Module Showcase.
 *
 * Architecture & Security Invariants:
 * - Lazy-initialized via IntersectionObserver (zero impact on Hero LCP).
 * - 100% procedural geometries & in-memory CanvasTextures (zero external CDNs, zero eval/blob).
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `alert`/`confirm`/`prompt`.
 * - Respects `prefers-reduced-motion: reduce` (renders clean static 3D or poster fallback).
 * - Automatically suspends `requestAnimationFrame` while scrolled offscreen.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

interface ViewerDisposables {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

function trackGeo<T extends THREE.BufferGeometry>(bag: ViewerDisposables, g: T): T {
  bag.geometries.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(bag: ViewerDisposables, m: T): T {
  bag.materials.push(m);
  return m;
}

function trackTex<T extends THREE.Texture>(bag: ViewerDisposables, t: T): T {
  bag.textures.push(t);
  return t;
}

function createBrushedMetalRoughnessTexture(bag: ViewerDisposables): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#525252';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 1) {
      const lum = 68 + Math.round((Math.sin(y * 1.7) * 0.5 + Math.cos(y * 0.43) * 0.5) * 14);
      ctx.fillStyle = `rgb(${lum} ${lum} ${lum})`;
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      const w = 18 + (i % 44);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, w, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return trackTex(bag, tex);
}

function createPcbTexture(bag: ViewerDisposables): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep matte-charcoal solder mask
    ctx.fillStyle = '#1b2026';
    ctx.fillRect(0, 0, 1024, 640);

    // Subtle internal copper plane grid
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    for (let x = 32; x < 1024; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 640);
      ctx.stroke();
    }
    for (let y = 32; y < 640; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }

    // Routed signal & power copper traces under solder mask
    ctx.strokeStyle = '#2d3742';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 14; i += 1) {
      const yStart = 180 + i * 18;
      ctx.beginPath();
      ctx.moveTo(540, yStart);
      ctx.lineTo(660 + (i % 4) * 14, yStart);
      ctx.lineTo(720 + (i % 4) * 14, yStart + (i - 7) * 8);
      ctx.lineTo(900, yStart + (i - 7) * 8);
      ctx.stroke();
    }
    for (let i = 0; i < 10; i += 1) {
      const xStart = 210 + i * 32;
      ctx.beginPath();
      ctx.moveTo(xStart, 470);
      ctx.lineTo(xStart, 360);
      ctx.lineTo(xStart + 36, 324);
      ctx.lineTo(xStart + 36, 175);
      ctx.stroke();
    }

    // Gold/copper micro-vias
    ctx.fillStyle = '#b9935a';
    for (let i = 0; i < 95; i += 1) {
      const vx = 70 + ((i * 89) % 860);
      const vy = 60 + ((i * 61) % 520);
      ctx.beginPath();
      ctx.arc(vx, vy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14181d';
      ctx.beginPath();
      ctx.arc(vx, vy, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b9935a';
    }

    // Silkscreen technical outlines & clean industrial markings
    ctx.strokeStyle = 'rgba(235, 240, 245, 0.26)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 952, 568);
    ctx.strokeRect(470, 236, 140, 140);

    ctx.fillStyle = 'rgba(235, 240, 245, 0.52)';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('DMOS-X2500-DSP  REV 2.4', 64, 74);
    ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(235, 240, 245, 0.36)';
    ctx.fillText('96 kHz FIR DSP  ·  CLASS-D ACTIVE PFC', 64, 98);
    ctx.fillText('CH1 OUT', 860, 155);
    ctx.fillText('CH2 OUT', 860, 290);
    ctx.fillText('CTRL / I2C', 850, 445);
    ctx.fillText('85-265 VAC', 850, 565);

    // 4 Corner copper ground mounting rings
    const corners: [number, number][] = [
      [56, 56],
      [968, 56],
      [56, 584],
      [968, 584],
    ];
    for (const [cx, cy] of corners) {
      ctx.fillStyle = '#cfa76a';
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14181d';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return trackTex(bag, tex);
}

function createCapacitorTopTexture(bag: ViewerDisposables): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, '#eef1f5');
    grad.addColorStop(0.75, '#cfd5dd');
    grad.addColorStop(1, '#9ca4af');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Classic electrolytic vent score lines (K-vent)
    ctx.strokeStyle = 'rgba(40, 46, 54, 0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 18);
    ctx.lineTo(64, 110);
    ctx.moveTo(64, 64);
    ctx.lineTo(104, 30);
    ctx.moveTo(64, 64);
    ctx.lineTo(104, 98);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return trackTex(bag, tex);
}

function buildCopperToroid(
  bag: ViewerDisposables,
  coreMat: THREE.Material,
  copperMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const majorR = 0.25;
  const minorR = 0.088;

  const coreGeo = trackGeo(bag, new THREE.TorusGeometry(majorR, minorR * 0.88, 14, 32));
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  group.add(coreMesh);

  // 26 individual glossy enameled copper windings around the ferrite toroid
  const turns = 26;
  const wireGeo = trackGeo(bag, new THREE.TorusGeometry(minorR * 1.06, 0.022, 8, 18));
  for (let i = 0; i < turns; i += 1) {
    const theta = (i / turns) * Math.PI * 2;
    const wire = new THREE.Mesh(wireGeo, copperMat);
    wire.position.set(Math.cos(theta) * majorR, Math.sin(theta) * majorR, 0);
    wire.rotation.set(Math.PI / 2, theta + 0.14, 0);
    wire.castShadow = true;
    group.add(wire);
  }

  // Stand upright slightly angled like real Class-D output filter chokes
  group.rotation.x = Math.PI / 2 - 0.18;
  group.rotation.z = 0.22;
  return group;
}

function buildElectrolyticCapacitor(
  bag: ViewerDisposables,
  radius: number,
  height: number,
  sleeveMat: THREE.Material,
  topMat: THREE.Material,
  stripeMat: THREE.Material,
): THREE.Group {
  const cap = new THREE.Group();
  const bodyGeo = trackGeo(bag, new THREE.CylinderGeometry(radius, radius, height, 24));
  const body = new THREE.Mesh(bodyGeo, sleeveMat);
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  cap.add(body);

  // Brushed aluminum scored top disc
  const topGeo = trackGeo(bag, new THREE.CylinderGeometry(radius * 0.88, radius * 0.94, 0.018, 24));
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = height + 0.008;
  cap.add(top);

  // Subtle negative polarity stripe on one side
  const stripeGeo = trackGeo(bag, new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, height * 0.78, 8, 1, true, -0.22, 0.44));
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.y = height / 2;
  cap.add(stripe);

  return cap;
}

function buildEuroblock(
  bag: ViewerDisposables,
  pins: number,
  bodyMat: THREE.Material,
  brassMat: THREE.Material,
): THREE.Group {
  const block = new THREE.Group();
  const pitch = 0.145;
  const depth = pins * pitch + 0.06;
  const housingGeo = trackGeo(bag, new RoundedBoxGeometry(0.28, 0.24, depth, 2, 0.018));
  const housing = new THREE.Mesh(housingGeo, bodyMat);
  housing.position.y = 0.12;
  housing.castShadow = true;
  housing.receiveShadow = true;
  block.add(housing);

  const screwGeo = trackGeo(bag, new THREE.CylinderGeometry(0.036, 0.036, 0.02, 12));
  const cavityGeo = trackGeo(bag, new THREE.BoxGeometry(0.08, 0.11, 0.085));
  const cavityMat = trackMat(bag, new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: 0.9 }));

  for (let i = 0; i < pins; i += 1) {
    const z = (i - (pins - 1) / 2) * pitch;
    const screw = new THREE.Mesh(screwGeo, brassMat);
    screw.position.set(-0.02, 0.242, z);
    block.add(screw);

    const cavity = new THREE.Mesh(cavityGeo, cavityMat);
    cavity.position.set(0.11, 0.11, z);
    block.add(cavity);
  }

  return block;
}

function mountAmpViewer(container: HTMLElement): void {
  if (container.dataset.amp3dBound === 'true') return;
  container.dataset.amp3dBound = 'true';

  const stage = container.querySelector<HTMLElement>('[data-amp3d-stage]');
  if (!stage) return;

  const explodeBtn = container.querySelector<HTMLButtonElement>('[data-amp3d-explode]');
  const orbitBtn = container.querySelector<HTMLButtonElement>('[data-amp3d-orbit]');
  const resetBtn = container.querySelector<HTMLButtonElement>('[data-amp3d-reset]');
  const hintEl = container.querySelector<HTMLElement>('[data-amp3d-hint]');

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    // WebGL unavailable -> keep crisp studio WebP fallback visible.
    container.dataset.amp3dState = 'fallback';
    return;
  }

  const bag: ViewerDisposables = { geometries: [], materials: [], textures: [] };

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const canvas = renderer.domElement;
  canvas.className = 'dmo-3d-canvas h-full w-full block cursor-grab active:cursor-grabbing';
  canvas.setAttribute('aria-hidden', 'true');
  stage.appendChild(canvas);

  const scene = new THREE.Scene();

  // Studio softbox PBR environment (100% procedural, zero network requests)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.88;

  const width = Math.max(stage.clientWidth, 320);
  const height = Math.max(stage.clientHeight, 240);
  renderer.setSize(width, height, false);

  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 45);
  const defaultCamPos = new THREE.Vector3(4.35, 3.6, 4.75);
  const defaultTarget = new THREE.Vector3(0.05, 0.14, 0.12);
  camera.position.copy(defaultCamPos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(defaultTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 4.4;
  controls.maxDistance = 9.0;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI / 2 - 0.14;
  controls.autoRotate = !prefersReducedMotion;
  controls.autoRotateSpeed = 0.65;
  controls.update();

  // Studio Lighting Setup
  const keyLight = new THREE.DirectionalLight(0xfffdf9, 1.5);
  keyLight.position.set(5.5, 9.2, 4.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 20;
  keyLight.shadow.camera.left = -4.2;
  keyLight.shadow.camera.right = 4.2;
  keyLight.shadow.camera.top = 4.2;
  keyLight.shadow.camera.bottom = -4.2;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 3.5;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdcecff, 0.55);
  fillLight.position.set(-5.8, 4.5, -3.5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
  rimLight.position.set(-1.0, 3.8, -6.4);
  scene.add(rimLight);

  // Seamless studio shadow catcher floor
  const floorGeo = trackGeo(bag, new THREE.PlaneGeometry(18, 18));
  const floorMat = trackMat(bag, new THREE.ShadowMaterial({ opacity: 0.15 }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.28;
  floor.receiveShadow = true;
  scene.add(floor);

  // Shared PBR Materials
  const brushedRoughness = createBrushedMetalRoughnessTexture(bag);
  const aluminumMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xd9dde3,
      metalness: 0.86,
      roughness: 0.28,
      roughnessMap: brushedRoughness,
    }),
  );
  const aluminumDarkMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xbec5ce,
      metalness: 0.88,
      roughness: 0.32,
      roughnessMap: brushedRoughness,
    }),
  );
  const steelMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xe6eaf0,
      metalness: 0.94,
      roughness: 0.16,
    }),
  );
  const brassMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xd6b46c,
      metalness: 0.9,
      roughness: 0.24,
    }),
  );
  const copperMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xc96c38,
      metalness: 0.92,
      roughness: 0.22,
    }),
  );
  const ferriteMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x353940,
      metalness: 0.25,
      roughness: 0.65,
    }),
  );
  const capSleeveMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x171a1f,
      metalness: 0.15,
      roughness: 0.36,
    }),
  );
  const capStripeMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xc2c8d1,
      metalness: 0.35,
      roughness: 0.4,
    }),
  );
  const capTopMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: createCapacitorTopTexture(bag),
      metalness: 0.88,
      roughness: 0.22,
    }),
  );
  const inductorMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x454a52,
      metalness: 0.38,
      roughness: 0.48,
    }),
  );
  const siliconMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x1a1d22,
      metalness: 0.12,
      roughness: 0.42,
    }),
  );
  const euroGreenMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x1f7a4c,
      metalness: 0.05,
      roughness: 0.52,
    }),
  );
  const euroBlackMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x202328,
      metalness: 0.08,
      roughness: 0.55,
    }),
  );
  const mlccMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0xb68d5c,
      metalness: 0.25,
      roughness: 0.38,
    }),
  );
  const ledBlueMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: 0x2997ff,
      emissive: 0x2997ff,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );

  // Root Assembly (gently floats when orbiting)
  const assembly = new THREE.Group();
  scene.add(assembly);

  // ---------------------------------------------------------------------------
  // LAYER 0: CNC Silver Aluminum Chassis & 20 Precision Extruded Heatsink Fins
  // ---------------------------------------------------------------------------
  const chassisGroup = new THREE.Group();
  assembly.add(chassisGroup);

  const baseW = 4.25;
  const baseD = 2.66;
  const baseH = 0.13;

  const basePlate = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(baseW, baseH, baseD, 3, 0.03)),
    aluminumMat,
  );
  basePlate.position.y = -0.18;
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  chassisGroup.add(basePlate);

  // 4 CNC perimeter frame walls creating a real recessed cavity for the PCB
  const wallH = 0.34;
  const wallT = 0.16;
  const wallY = -0.02;

  const backWall = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(baseW, wallH, wallT, 3, 0.025)),
    aluminumMat,
  );
  backWall.position.set(0, wallY, -baseD / 2 + wallT / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  chassisGroup.add(backWall);

  const frontWall = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(baseW, wallH, wallT, 3, 0.025)),
    aluminumMat,
  );
  frontWall.position.set(0, wallY, baseD / 2 - wallT / 2);
  frontWall.castShadow = true;
  frontWall.receiveShadow = true;
  chassisGroup.add(frontWall);

  const leftWall = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(wallT, wallH, baseD - wallT * 1.4, 3, 0.025)),
    aluminumMat,
  );
  leftWall.position.set(-baseW / 2 + wallT / 2, wallY, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  chassisGroup.add(leftWall);

  // Low right lip to expose the Euroblock connectors cleanly on the +X edge
  const rightLip = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(wallT, 0.14, baseD - wallT * 1.4, 2, 0.02)),
    aluminumDarkMat,
  );
  rightLip.position.set(baseW / 2 - wallT / 2, -0.11, 0);
  rightLip.castShadow = true;
  chassisGroup.add(rightLip);

  // 20 precision-machined parallel aluminum heatsink fins along the front (+Z) side
  const finCount = 20;
  const finSpan = 3.25;
  const finGeo = trackGeo(bag, new RoundedBoxGeometry(0.082, 0.47, 0.44, 2, 0.014));
  for (let i = 0; i < finCount; i += 1) {
    const fx = -finSpan / 2 + (i / (finCount - 1)) * finSpan - 0.18;
    const fin = new THREE.Mesh(finGeo, aluminumMat);
    fin.position.set(fx, -0.01, baseD / 2 + 0.19);
    fin.castShadow = true;
    fin.receiveShadow = true;
    chassisGroup.add(fin);
  }

  // 4 Corner stainless M3 socket screws & internal standoffs
  const screwCorners: [number, number][] = [
    [-baseW / 2 + 0.14, -baseD / 2 + 0.14],
    [baseW / 2 - 0.14, -baseD / 2 + 0.14],
    [-baseW / 2 + 0.14, baseD / 2 - 0.14],
    [baseW / 2 - 0.14, baseD / 2 - 0.14],
  ];
  const boltGeo = trackGeo(bag, new THREE.CylinderGeometry(0.055, 0.055, 0.03, 14));
  const standoffGeo = trackGeo(bag, new THREE.CylinderGeometry(0.06, 0.06, 0.14, 12));
  for (const [sx, sz] of screwCorners) {
    const bolt = new THREE.Mesh(boltGeo, steelMat);
    bolt.position.set(sx, wallY + wallH / 2 + 0.005, sz);
    chassisGroup.add(bolt);

    const standoff = new THREE.Mesh(standoffGeo, brassMat);
    standoff.position.set(sx * 0.9, -0.06, sz * 0.84);
    chassisGroup.add(standoff);
  }

  // ---------------------------------------------------------------------------
  // LAYER 1: Multi-Layer Matte Charcoal PCB + DSP IC + Euroblock Connectors
  // ---------------------------------------------------------------------------
  const pcbGroup = new THREE.Group();
  assembly.add(pcbGroup);

  const pcbSideMat = trackMat(bag, new THREE.MeshStandardMaterial({ color: 0x252c25, roughness: 0.7 }));
  const pcbTopMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: createPcbTexture(bag),
      roughness: 0.42,
      metalness: 0.16,
    }),
  );
  const pcbGeo = trackGeo(bag, new THREE.BoxGeometry(3.86, 0.055, 2.28));
  const pcbMesh = new THREE.Mesh(pcbGeo, [
    pcbSideMat,
    pcbSideMat,
    pcbTopMat,
    pcbSideMat,
    pcbSideMat,
    pcbSideMat,
  ]);
  pcbMesh.position.set(0.02, 0.015, 0);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  pcbGroup.add(pcbMesh);

  // Edge Euroblock Connectors (+X right edge)
  const blockSpecs: { z: number; pins: number; mat: THREE.Material }[] = [
    { z: -0.76, pins: 4, mat: euroBlackMat },
    { z: -0.14, pins: 4, mat: euroBlackMat },
    { z: 0.42, pins: 3, mat: euroGreenMat },
    { z: 0.88, pins: 2, mat: euroBlackMat },
  ];
  for (const spec of blockSpecs) {
    const blk = buildEuroblock(bag, spec.pins, spec.mat, brassMat);
    blk.position.set(1.78, 0.04, spec.z);
    pcbGroup.add(blk);
  }

  // Central 64-pin QFN/LQFP 96 kHz DSP Processor IC
  const dspGroup = new THREE.Group();
  dspGroup.position.set(0.76, 0.042, 0.1);
  const dspBody = new THREE.Mesh(
    trackGeo(bag, new RoundedBoxGeometry(0.46, 0.055, 0.46, 2, 0.012)),
    siliconMat,
  );
  dspBody.position.y = 0.028;
  dspBody.castShadow = true;
  dspGroup.add(dspBody);

  const pinGeo = trackGeo(bag, new THREE.BoxGeometry(0.018, 0.016, 0.055));
  for (let i = 0; i < 10; i += 1) {
    const offset = (i - 4.5) * 0.038;
    const pNorth = new THREE.Mesh(pinGeo, steelMat);
    pNorth.position.set(offset, 0.012, -0.25);
    dspGroup.add(pNorth);

    const pSouth = new THREE.Mesh(pinGeo, steelMat);
    pSouth.position.set(offset, 0.012, 0.25);
    dspGroup.add(pSouth);

    const pWest = new THREE.Mesh(pinGeo, steelMat);
    pWest.rotation.y = Math.PI / 2;
    pWest.position.set(-0.25, 0.012, offset);
    dspGroup.add(pWest);

    const pEast = new THREE.Mesh(pinGeo, steelMat);
    pEast.rotation.y = Math.PI / 2;
    pEast.position.set(0.25, 0.012, offset);
    dspGroup.add(pEast);
  }
  pcbGroup.add(dspGroup);

  // Secondary SMD Driver ICs & Micro MLCC rows
  const smdIcGeo = trackGeo(bag, new RoundedBoxGeometry(0.18, 0.036, 0.14, 2, 0.008));
  const icCoords: [number, number][] = [
    [0.18, 0.34],
    [0.18, 0.06],
    [0.18, -0.22],
    [0.62, -0.52],
    [0.98, -0.48],
    [1.24, 0.42],
  ];
  for (const [ix, iz] of icCoords) {
    const ic = new THREE.Mesh(smdIcGeo, siliconMat);
    ic.position.set(ix, 0.06, iz);
    ic.castShadow = true;
    pcbGroup.add(ic);
  }

  const mlccGeo = trackGeo(bag, new THREE.BoxGeometry(0.075, 0.035, 0.042));
  for (let i = 0; i < 14; i += 1) {
    const zPos = -0.82 + i * 0.125;
    const mlcc = new THREE.Mesh(mlccGeo, mlccMat);
    mlcc.position.set(1.52, 0.058, zPos);
    pcbGroup.add(mlcc);
  }

  // Subtle breathing status LED near DSP
  const ledMesh = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(0.026, 10, 10)), ledBlueMat);
  ledMesh.position.set(1.36, 0.062, 0.72);
  pcbGroup.add(ledMesh);

  // ---------------------------------------------------------------------------
  // LAYER 2: High-Power Class-D Stage (Capacitors, Copper Toroids, Inductors)
  // ---------------------------------------------------------------------------
  const powerGroup = new THREE.Group();
  assembly.add(powerGroup);

  // Bank of 7 radial electrolytic bulk capacitors along the heatsink side (+Z)
  for (let i = 0; i < 7; i += 1) {
    const cap = buildElectrolyticCapacitor(bag, 0.145, 0.42, capSleeveMat, capTopMat, capStripeMat);
    cap.position.set(-1.38 + i * 0.345, 0.042, 0.78);
    cap.rotation.y = Math.PI * 0.35;
    powerGroup.add(cap);
  }

  // 3 Secondary vertical decoupling capacitors on opposite rear corner (-Z)
  for (let i = 0; i < 3; i += 1) {
    const cap = buildElectrolyticCapacitor(bag, 0.115, 0.34, capSleeveMat, capTopMat, capStripeMat);
    cap.position.set(0.84 + i * 0.27, 0.042, -0.82);
    powerGroup.add(cap);
  }

  // Twin glossy copper toroidal output filter inductors (centerpiece hardware craft)
  const toroid1 = buildCopperToroid(bag, ferriteMat, copperMat);
  toroid1.position.set(-0.96, 0.3, -0.34);
  powerGroup.add(toroid1);

  const toroid2 = buildCopperToroid(bag, ferriteMat, copperMat);
  toroid2.position.set(-0.24, 0.3, -0.44);
  powerGroup.add(toroid2);

  // 4 Shielded matte-graphite SMD power inductors
  const smdIndGeo = trackGeo(bag, new RoundedBoxGeometry(0.32, 0.22, 0.32, 3, 0.032));
  const smdIndCapGeo = trackGeo(bag, new THREE.CylinderGeometry(0.09, 0.09, 0.015, 16));
  const indPositions: [number, number][] = [
    [-0.78, 0.18],
    [-0.14, 0.18],
    [-1.44, -0.26],
    [-1.44, -0.76],
  ];
  for (const [ix, iz] of indPositions) {
    const ind = new THREE.Mesh(smdIndGeo, inductorMat);
    ind.position.set(ix, 0.15, iz);
    ind.castShadow = true;
    ind.receiveShadow = true;
    powerGroup.add(ind);

    const capDot = new THREE.Mesh(smdIndCapGeo, aluminumDarkMat);
    capDot.position.set(ix, 0.262, iz);
    powerGroup.add(capDot);
  }

  // ---------------------------------------------------------------------------
  // Delicate CAD Alignment Guide Lines (fade in smoothly during Exploded View)
  // ---------------------------------------------------------------------------
  const guideVerts: number[] = [];
  for (const [sx, sz] of screwCorners) {
    const gx = sx * 0.9;
    const gz = sz * 0.84;
    guideVerts.push(gx, -0.32, gz, gx, 0.72, gz);
  }
  const guideGeo = trackGeo(bag, new THREE.BufferGeometry());
  guideGeo.setAttribute('position', new THREE.Float32BufferAttribute(guideVerts, 3));
  const guideMat = trackMat(
    bag,
    new THREE.LineBasicMaterial({
      color: 0x0071e3,
      transparent: true,
      opacity: 0,
    }),
  );
  const guideLines = new THREE.LineSegments(guideGeo, guideMat);
  assembly.add(guideLines);

  // ---------------------------------------------------------------------------
  // Interactive State & Smooth Cubic-Eased Motion Loop
  // ---------------------------------------------------------------------------
  let exploded = false;
  let explodeProgress = 0;
  let userPausedOrbit = prefersReducedMotion;
  let resumeOrbitTimer: number | null = null;
  let resetTweenActive = false;
  let isVisible = true;
  let rafId = 0;
  let elapsed = 0;
  let lastTs = performance.now();

  const syncControlUi = (): void => {
    if (explodeBtn) {
      explodeBtn.setAttribute('aria-pressed', exploded ? 'true' : 'false');
      explodeBtn.dataset.state = exploded ? 'exploded' : 'assembled';
      const lbl = exploded ? explodeBtn.dataset.labelAssembled : explodeBtn.dataset.labelExplode;
      const textSlot = explodeBtn.querySelector<HTMLElement>('[data-amp3d-explode-label]');
      if (textSlot && lbl) textSlot.textContent = lbl;
    }
    if (orbitBtn) {
      const playing = !userPausedOrbit;
      orbitBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      orbitBtn.dataset.state = playing ? 'playing' : 'paused';
      const lbl = playing ? orbitBtn.dataset.labelPause : orbitBtn.dataset.labelPlay;
      if (lbl) {
        orbitBtn.setAttribute('aria-label', lbl);
        orbitBtn.title = lbl;
      }
    }
  };

  const clearResumeTimer = (): void => {
    if (resumeOrbitTimer !== null) {
      window.clearTimeout(resumeOrbitTimer);
      resumeOrbitTimer = null;
    }
  };

  controls.addEventListener('start', () => {
    resetTweenActive = false;
    controls.autoRotate = false;
    clearResumeTimer();
    if (hintEl) hintEl.dataset.hidden = 'true';
  });

  controls.addEventListener('end', () => {
    if (!userPausedOrbit) {
      clearResumeTimer();
      resumeOrbitTimer = window.setTimeout(() => {
        controls.autoRotate = true;
      }, 2800);
    }
  });

  explodeBtn?.addEventListener('click', () => {
    exploded = !exploded;
    syncControlUi();
  });

  orbitBtn?.addEventListener('click', () => {
    userPausedOrbit = !userPausedOrbit;
    clearResumeTimer();
    controls.autoRotate = !userPausedOrbit;
    syncControlUi();
  });

  resetBtn?.addEventListener('click', () => {
    exploded = false;
    resetTweenActive = true;
    syncControlUi();
  });

  syncControlUi();

  const renderFrame = (now: number): void => {
    const dt = Math.min((now - lastTs) / 1000, 0.05);
    lastTs = now;
    elapsed += dt;

    // Smooth cubic ease for Exploded View layer separation
    const targetExplode = exploded ? 1 : 0;
    const speed = prefersReducedMotion ? 12 : 3.4;
    explodeProgress += (targetExplode - explodeProgress) * Math.min(1, dt * speed);
    if (Math.abs(targetExplode - explodeProgress) < 0.001) {
      explodeProgress = targetExplode;
    }
    const ease =
      explodeProgress < 0.5
        ? 4 * explodeProgress * explodeProgress * explodeProgress
        : 1 - Math.pow(-2 * explodeProgress + 2, 3) / 2;

    chassisGroup.position.y = -0.28 * ease;
    pcbGroup.position.y = 0.14 * ease;
    powerGroup.position.y = 0.62 * ease;
    guideMat.opacity = 0.38 * ease;

    // Gentle Blender-style studio float & status LED pulse when playing
    if (!prefersReducedMotion && !userPausedOrbit) {
      assembly.position.y = Math.sin(elapsed * 0.9) * 0.035;
      ledBlueMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 2.4) * 0.45;
    }

    // Smooth camera reset tween
    if (resetTweenActive) {
      const k = Math.min(1, dt * 5.5);
      camera.position.lerp(defaultCamPos, k);
      controls.target.lerp(defaultTarget, k);
      if (camera.position.distanceTo(defaultCamPos) < 0.02) {
        camera.position.copy(defaultCamPos);
        controls.target.copy(defaultTarget);
        resetTweenActive = false;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  };

  const loop = (now: number): void => {
    if (!isVisible) {
      rafId = 0;
      return;
    }
    renderFrame(now);
    rafId = window.requestAnimationFrame(loop);
  };

  const startLoop = (): void => {
    if (rafId !== 0) return;
    lastTs = performance.now();
    rafId = window.requestAnimationFrame(loop);
  };

  // Initial synchronous frame + reveal canvas cleanly over poster fallback
  renderFrame(performance.now());
  container.dataset.amp3dState = 'ready';
  startLoop();

  // Pause rendering when scrolled out of view (0% idle GPU usage)
  const visObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      isVisible = entry.isIntersecting;
      if (isVisible) startLoop();
    },
    { threshold: 0.05 },
  );
  visObserver.observe(container);

  // Responsive canvas sizing
  const resizeObserver = new ResizeObserver(() => {
    const w = Math.max(stage.clientWidth, 1);
    const h = Math.max(stage.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (!isVisible) renderer.render(scene, camera);
  });
  resizeObserver.observe(stage);

  window.addEventListener(
    'pagehide',
    () => {
      clearResumeTimer();
      isVisible = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      visObserver.disconnect();
      resizeObserver.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      for (const g of bag.geometries) g.dispose();
      for (const m of bag.materials) m.dispose();
      for (const t of bag.textures) t.dispose();
      renderer.dispose();
    },
    { once: true },
  );
}

export function initAmp3DViewers(): void {
  const containers = document.querySelectorAll<HTMLElement>('[data-amp3d-viewer]');
  if (containers.length === 0) return;

  containers.forEach((container) => {
    if (container.dataset.amp3dObserved === 'true') return;
    container.dataset.amp3dObserved = 'true';

    // Lazy-mount when Section 2 approaches viewport
    if (typeof IntersectionObserver === 'function') {
      const bootObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            bootObserver.disconnect();
            mountAmpViewer(container);
          }
        },
        { rootMargin: '250px 0px' },
      );
      bootObserver.observe(container);
    } else {
      mountAmpViewer(container);
    }
  });
}

if (typeof document !== 'undefined') {
  initAmp3DViewers();
}
