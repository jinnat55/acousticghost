import * as THREE from "three";

// ---------- AcousticGhost hero scene: misty dawn forest, light shafts, perched songbird, flying flock ----------
const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.createElement("canvas");
canvas.id = "ag-scene";
canvas.setAttribute("aria-hidden", "true");
document.addEventListener("DOMContentLoaded", () => document.body.prepend(canvas));
if (document.body) document.body.prepend(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const FOG = new THREE.Color(0x9fb8a6);
scene.fog = new THREE.FogExp2(FOG, 0.021);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
camera.position.set(0, 1.6, 9);

// ----- seeded random so the forest is stable between visits -----
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ----- sky dome (dawn gradient) -----
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(120, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4f7a8c) }, mid: { value: new THREE.Color(0xe8c58f) }, low: { value: new THREE.Color(0xb7cdb9) } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying vec3 vP; uniform vec3 top,mid,low; void main(){ float h=clamp(vP.y*1.6+0.12,0.,1.); vec3 c=mix(low,mid,smoothstep(0.0,0.35,h)); c=mix(c,top,smoothstep(0.3,0.95,h)); gl_FragColor=vec4(c,1.); }",
  })
);
scene.add(sky);

// ----- lights: low warm sun through the trees + cool fill -----
const sun = new THREE.DirectionalLight(0xffd9a0, 4.2);
sun.position.set(-9, 11, -14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 60 });
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xbcd2e6, 1.7); fill.position.set(4, 5, 14); scene.add(fill);
scene.add(new THREE.HemisphereLight(0xdcebd9, 0x4a5f3a, 1.7));

const glow = noiseTexture(256, 256, (g, w, h) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,245,210,1)'); r.addColorStop(0.25, 'rgba(255,214,140,0.55)'); r.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
sunSprite.scale.set(46, 46, 1); sunSprite.position.set(-7, 9, -60); scene.add(sunSprite);
// ----- ground with soft mist -----
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 160, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0x56773a, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ----- procedural bark + leaf textures -----
function noiseTexture(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
const barkTex = noiseTexture(128, 256, (g, w, h) => {
  g.fillStyle = "#4a3b2c"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * w, l = 20 + rnd() * 90, v = 40 + rnd() * 50;
    g.strokeStyle = `rgba(${v},${v - 12},${v - 24},${0.25 + rnd() * 0.4})`; g.lineWidth = 1 + rnd() * 2.2;
    g.beginPath(); g.moveTo(x, rnd() * h); g.lineTo(x + (rnd() - 0.5) * 6, rnd() * h + l); g.stroke();
  }
});
barkTex.repeat.set(1, 3);
const leafTex = noiseTexture(256, 256, (g, w, h) => {
  g.fillStyle = "#35622f"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1300; i++) {
    const hsl = `hsla(${88 + rnd() * 38},${42 + rnd() * 25}%,${22 + rnd() * 24}%,${0.35 + rnd() * 0.5})`;
    g.fillStyle = hsl; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 2 + rnd() * 7, 1 + rnd() * 3.5, rnd() * 3, 0, 6.3); g.fill();
  }
});
leafTex.repeat.set(2, 2);

// ----- forest: instanced trunks + displaced canopy blobs in depth layers -----
const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 1, 10, 6, false);
const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95, color: 0xb59a7e });
const layers = [{ z: [-4, -10], n: 16, h: [8, 13], s: 1.0 }, { z: [-10, -22], n: 26, h: [10, 17], s: 1.2 }, { z: [-22, -48], n: 42, h: [12, 22], s: 1.5 }];
const total = layers.reduce((a, l) => a + l.n, 0);
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, total);
trunks.castShadow = trunks.receiveShadow = true;
const canopyGeo = new THREE.IcosahedronGeometry(1, 3);
{ // displace once for organic blobs
  const p = canopyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.28 * Math.sin(x * 3.1 + y * 2.3) * Math.cos(z * 2.7 + x) + (rnd() - 0.5) * 0.16;
    p.setXYZ(i, x * k, y * k * 0.85, z * k);
  }
  canopyGeo.computeVertexNormals();
}
const canopyMat = new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.9, color: 0xe3f2c8, flatShading: false });
const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, total * 4);
canopies.castShadow = canopies.receiveShadow = true;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
let ti = 0, ci = 0;
for (const L of layers) {
  for (let i = 0; i < L.n; i++) {
    const z = L.z[0] + (L.z[1] - L.z[0]) * rnd();
    let x = (rnd() - 0.5) * (50 + Math.abs(z) * 1.6);
    if (Math.abs(x) < 3.2 && z > -14) x += x < 0 ? -4.2 : 4.2; // keep a clearing around the bird
    const h = L.h[0] + (L.h[1] - L.h[0]) * rnd();
    const r = 0.7 + rnd() * 0.7;
    q.setFromEuler(e.set((rnd() - 0.5) * 0.05, rnd() * 6, (rnd() - 0.5) * 0.07));
    m.compose(v.set(x, h / 2, z), q, sc.set(r * L.s, h, r * L.s)); trunks.setMatrixAt(ti++, m);
    for (let c = 0; c < 4; c++) {
      const cs = (2.0 + rnd() * 2.2) * L.s;
      m.compose(v.set(x + (rnd() - 0.5) * 3.2 * L.s, h * (0.9 + rnd() * 0.22) + c * 0.5, z + (rnd() - 0.5) * 3.2 * L.s),
        q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3)), sc.set(cs, cs * 0.78, cs));
      canopies.setMatrixAt(ci++, m);
    }
  }
}
scene.add(trunks, canopies);

// ----- understory ferns / bushes (near) -----
const fernMat = new THREE.MeshStandardMaterial({ color: 0x4d7d3a, roughness: 0.9, side: THREE.DoubleSide });
const frondGeo = new THREE.PlaneGeometry(0.35, 1.5, 1, 6);
{ const p = frondGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.75; p.setZ(i, Math.pow(y / 1.5, 2) * 0.7); p.setX(i, p.getX(i) * (1 - y / 1.7)); } frondGeo.computeVertexNormals(); }
const ferns = new THREE.InstancedMesh(frondGeo, fernMat, 340);
for (let i = 0; i < 340; i++) {
  const a = rnd() * Math.PI * 2, rad = 3.8 + rnd() * 20;
  q.setFromEuler(e.set(-0.35 + rnd() * 0.25, rnd() * 6.28, 0));
  m.compose(v.set(Math.cos(a) * rad * 1.5, 0.45, -Math.abs(Math.sin(a)) * rad * 1.1 + 3), q, sc.set(1.2 + rnd() * 1.4, 1.2 + rnd() * 1.2, 1));
  ferns.setMatrixAt(i, m);
}
ferns.castShadow = true;
scene.add(ferns);

// ----- the perched songbird (original design, European-robin-like colour scheme) -----
function featherMat(color, rough = 0.85) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }); }
const bird = new THREE.Group();
{
  // body from a lathe profile
  const pts = [[0, -0.62], [0.22, -0.52], [0.42, -0.3], [0.52, 0.0], [0.5, 0.28], [0.38, 0.5], [0.22, 0.62], [0, 0.66]].map(([r, y]) => new THREE.Vector2(r, y));
  const bodyGeo = new THREE.LatheGeometry(pts, 40);
  const pos = bodyGeo.attributes.position, col = new Float32Array(pos.count * 3);
  const brown = new THREE.Color(0x6b4a32), cream = new THREE.Color(0xe9d9bd), orange = new THREE.Color(0xd8682a), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), z = pos.getZ(i);
    const front = THREE.MathUtils.smoothstep(z, -0.05, 0.28);
    tmp.copy(brown).lerp(orange, front * THREE.MathUtils.smoothstep(y, -0.28, 0.2) * (y < 0.5 ? 1 : 0.2));
    tmp.lerp(cream, front * THREE.MathUtils.smoothstep(-y, 0.25, 0.5));
    tmp.offsetHSL((Math.random() - 0.5) * 0.01, 0, (Math.random() - 0.5) * 0.045);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  bodyGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  body.scale.set(0.72, 0.8, 1.0); body.rotation.x = Math.PI / 2 - 0.55; body.castShadow = true;
  bird.add(body);
  // head
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 24), new THREE.MeshStandardMaterial({ vertexColors: false, color: 0xcf5f26, roughness: 0.88 }));
  skull.scale.set(0.82, 0.8, 0.9); skull.castShadow = true;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.365, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46), featherMat(0x6a4a33));
  cap.rotation.x = -0.3;
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 12), featherMat(0x2a2420, 0.4));
  beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.03, 0.43);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x0b0a09, roughness: 0.08, clearcoat: 1 }));
  const eyeR = eyeL.clone(); eyeL.position.set(-0.25, 0.07, 0.22); eyeR.position.set(0.25, 0.07, 0.22);
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const ex of [eyeL, eyeR]) { const g = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), glintMat); g.position.set(ex.position.x > 0 ? 0.012 : -0.012, 0.02, 0.045); ex.add(g); }
  head.add(skull, cap, beak, eyeL, eyeR); head.position.set(0, 0.6, 0.3);
  bird.userData.head = head; bird.add(head);
  // wing (folded) as layered feather planks
  const wingGroup = (side) => {
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.9 - i * 0.04), featherMat(i % 2 ? 0x5a3f2b : 0x6d4b33, 0.9));
      f.position.set(side * (0.05 + i * 0.045), 0.18 - i * 0.012, -0.28 - i * 0.02); f.rotation.set(0.12, side * (0.04 + i * 0.012), side * 0.12);
      f.castShadow = true; g.add(f);
    }
    g.position.set(side * 0.34, 0.08, 0.0); return g;
  };
  bird.add(wingGroup(1), wingGroup(-1));
  // tail fan
  const tail = new THREE.Group();
  for (let i = -3; i <= 3; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.88), featherMat(0x4e3826, 0.9));
    f.position.set(i * 0.045, 0, -0.44); f.rotation.y = i * 0.06; f.castShadow = true; tail.add(f);
  }
  tail.position.set(0, -0.28, -0.55); tail.rotation.x = 0.55; bird.add(tail);
  // legs
  const legMat = featherMat(0x3a2e2a, 0.5);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.38, 6), legMat); leg.position.set(s * 0.12, -0.68, 0.06);
    const toes = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.014, 0.05), legMat); toes.position.set(0, -0.2, 0.05); leg.add(toes); bird.add(leg);
  }
}
bird.scale.setScalar(0.78); bird.position.set(3.0, 2.55, 4.2); bird.rotation.y = -0.9; // faces camera-left
scene.add(bird);
// branch
const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 9, 10), new THREE.MeshStandardMaterial({ map: barkTex, color: 0xd6b894, roughness: 0.95 }));
branch.rotation.z = Math.PI / 2 - 0.08; branch.position.set(4.2, 1.82, 4.2); branch.castShadow = true; branch.receiveShadow = true;
scene.add(branch);

// ----- flying flock (stylised, flap animated) -----
function makeFlyer() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), featherMat(0x2d2a28)); body.scale.set(0.8, 0.7, 1.9); g.add(body);
  const wGeo = new THREE.PlaneGeometry(0.9, 0.34, 6, 1); wGeo.translate(0.45, 0, 0);
  const wMat = new THREE.MeshStandardMaterial({ color: 0x34302d, side: THREE.DoubleSide, roughness: 0.9 });
  const wl = new THREE.Mesh(wGeo, wMat), wr = new THREE.Mesh(wGeo, wMat); wr.scale.x = -1;
  g.add(wl, wr); g.userData = { wl, wr }; return g;
}
const flock = [];
for (let i = 0; i < 7; i++) { const f = makeFlyer(); f.userData.ph = rnd() * 6; f.userData.sp = 0.5 + rnd() * 0.4; f.userData.r = 14 + rnd() * 10; f.userData.y = 6 + rnd() * 4; f.userData.o = rnd() * 6; f.scale.setScalar(0.9 + rnd() * 0.5); scene.add(f); flock.push(f); }

// ----- god rays (additive soft planes) + drifting motes -----
const rayTex = noiseTexture(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "rgba(255,230,170,0)"); gr.addColorStop(0.5, "rgba(255,226,160,0.9)"); gr.addColorStop(1, "rgba(255,230,170,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); const g2 = g.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, "rgba(0,0,0,0)"); g2.addColorStop(1, "rgba(0,0,0,0.85)"); g.globalCompositeOperation = "destination-out"; g.fillStyle = g2; g.fillRect(0, 0, w, h); });
const rays = [];
for (let i = 0; i < 9; i++) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + rnd() * 2.2, 26), new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.1 + rnd() * 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  mesh.position.set(-10 + i * 2.6 + rnd(), 9, -6 - rnd() * 14); mesh.rotation.z = 0.5 + rnd() * 0.18; mesh.userData.b = mesh.material.opacity; mesh.userData.ph = rnd() * 6; scene.add(mesh); rays.push(mesh);
}
const dot = noiseTexture(32, 32, (g, w, h) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
const MOTES = 420, mp = new Float32Array(MOTES * 3);
for (let i = 0; i < MOTES; i++) mp.set([(rnd() - 0.5) * 30, rnd() * 9, 8 - rnd() * 24], i * 3);
const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(mp, 3)),
  new THREE.PointsMaterial({ map: dot, color: 0xffe9b0, size: 0.09, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(motes);

// ----- interaction + loop -----
let mx = 0, my = 0, scrollY = 0;
addEventListener("pointermove", (ev) => { mx = (ev.clientX / innerWidth - 0.5); my = (ev.clientY / innerHeight - 0.5); }, { passive: true });
addEventListener("scroll", () => { scrollY = scrollY * 0 + (document.scrollingElement || document.documentElement).scrollTop; }, { passive: true, capture: true });
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (w < 700) { camera.position.z = 11; } else camera.position.z = 9; }
addEventListener("resize", resize); resize();

const clock = new THREE.Clock();
function frame() {
  const t = reduce ? 0 : clock.getElapsedTime();
  camera.position.x += ((mx * 1.6) - camera.position.x) * 0.04;
  camera.position.y += ((1.6 - my * 0.8 - Math.min(scrollY, 1200) * 0.0012) - camera.position.y) * 0.04;
  camera.lookAt(0.6, 1.4, 0);
  const hd = bird.userData.head; hd.rotation.y = Math.sin(t * 0.7) * 0.35 + Math.max(0, Math.sin(t * 0.23)) * 0.4; hd.rotation.x = Math.sin(t * 1.3) * 0.05;
  bird.position.y = 2.55 + Math.sin(t * 2.2) * 0.005; bird.scale.y = 0.78 + Math.sin(t * 2.2) * 0.007;
  for (const f of flock) {
    const u = f.userData, a = t * 0.07 * u.sp + u.o;
    f.position.set(Math.cos(a) * u.r, u.y + Math.sin(a * 2.3) * 0.8, -6 + Math.sin(a) * u.r * 0.55);
    f.rotation.y = -a + Math.PI; f.rotation.z = Math.sin(a * 2.3) * 0.2;
    const w = Math.sin(t * 9 * u.sp + u.ph) * 0.8; u.wl.rotation.z = w; u.wr.rotation.z = -w;
  }
  for (const r of rays) r.material.opacity = r.userData.b * (0.75 + 0.25 * Math.sin(t * 0.4 + r.userData.ph));
  const p = motes.geometry.attributes.position;
  for (let i = 0; i < MOTES; i++) { p.setY(i, (p.getY(i) + 0.0025 + Math.sin(t + i) * 0.0008) % 9); p.setX(i, p.getX(i) + Math.sin(t * 0.3 + i * 1.7) * 0.0012); }
  p.needsUpdate = true;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
window.__agScene = { renderer, scene, camera };
