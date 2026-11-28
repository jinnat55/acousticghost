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

// ----- the perched songbird: smooth under-body + thousands of individual instanced feathers (original design, robin-like colours) -----
function featherMat(color, rough = 0.85) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }); }
const bird = new THREE.Group();
const torso = new THREE.Group(); torso.rotation.x = -0.62; bird.add(torso);
const hex = (h) => new THREE.Color(h);
const cBack = [hex(0x74553a), hex(0x5f4430), hex(0x866444)], cOr = [hex(0xd8601c), hex(0xe27a2c), hex(0xc94f17)], cCream = [hex(0xece0c8), hex(0xe2d3b4)], cFlank = [hex(0x9a8b72), hex(0x8a7a62)];
const pick = (arr) => arr[(rnd() * arr.length) | 0];
const feathGeo = new THREE.SphereGeometry(1, 8, 6);
const feathMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
const _m = new THREE.Matrix4(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _P = new THREE.Vector3(), _S = new THREE.Vector3(), _c = new THREE.Color();
function plumage(count, radii, tmax, fw, fl, colorFn, parent, shadow = true) {
  const im = new THREE.InstancedMesh(feathGeo, feathMat, count);
  for (let i = 0; i < count; i++) {
    const t = -1 + (tmax + 1) * Math.pow(rnd(), 0.9), ph = rnd() * Math.PI * 2, sq = Math.sqrt(1 - t * t);
    const p = _P.set(radii.x * sq * Math.cos(ph), radii.y * sq * Math.sin(ph), radii.z * t);
    const n = new THREE.Vector3(p.x / (radii.x * radii.x), p.y / (radii.y * radii.y), p.z / (radii.z * radii.z)).normalize();
    const dp = new THREE.Vector3(-radii.x * (t / Math.max(sq, 0.05)) * Math.cos(ph), -radii.y * (t / Math.max(sq, 0.05)) * Math.sin(ph), radii.z);
    _Z.copy(dp).multiplyScalar(-1).normalize()  .addScaledVector(n, 0.14).normalize();   // toward the tail, tip lifted like shingles
    _Y.copy(n).addScaledVector(_Z, -n.dot(_Z)).normalize();
    _X.crossVectors(_Y, _Z).normalize();
    _m.makeBasis(_X, _Y, _Z); _m.scale(_S.set(fw * (0.8 + rnd() * 0.5), fw * 0.22, fl * (0.8 + rnd() * 0.45)));
    _m.setPosition(p.clone().addScaledVector(n, 0.003 + rnd() * 0.006));
    im.setMatrixAt(i, _m);
    colorFn(p, radii, t, _c); _c.offsetHSL((rnd() - 0.5) * 0.015, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.06); im.setColorAt(i, _c);
  }
  im.castShadow = shadow; parent.add(im); return im;
}
// body base (hidden mostly by feathers, avoids see-through gaps)
const BR = new THREE.Vector3(0.5, 0.52, 0.72);
const base = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshStandardMaterial({ color: 0x8a5f3a, roughness: 0.95 }));
base.scale.copy(BR).multiplyScalar(0.97); base.castShadow = true; torso.add(base);
plumage(9000, BR, 0.96, 0.03, 0.065, (p, r, t, c) => {
  const ny = p.y / r.y, noise = Math.sin(p.x * 17 + p.z * 11) * 0.25 + (rnd() - 0.5) * 0.35;
  if (ny > 0.28 + noise * 0.35) c.copy(pick(cBack));
  else if (t > -0.25 && ny > -0.5 + noise * 0.3 && Math.abs(p.x / r.x) < 0.98) { c.copy(pick(cOr)); if (t < 0.15) c.lerp(pick(cFlank), 0.35 + (0.15 - t)); }
  else if (ny <= -0.5 + noise * 0.2) { c.copy(pick(cCream)); if (t > 0.35) c.lerp(cOr[1], 0.25); }
  else c.copy(pick(cFlank));
}, torso);
// head
const head = new THREE.Group(); head.position.set(0, 0.2, 0.66); head.rotation.x = 0.5; torso.add(head);
const HR = new THREE.Vector3(0.3, 0.29, 0.31);
const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshStandardMaterial({ color: 0xa6592a, roughness: 0.95 }));
skull.scale.copy(HR).multiplyScalar(0.96); skull.castShadow = true; head.add(skull);
plumage(3200, HR, 0.9, 0.022, 0.046, (p, r, t, c) => {
  const ny = p.y / r.y;
  if (ny > 0.42 || t < -0.35) c.copy(pick(cBack));            // crown + nape
  else if (ny < -0.6 && t < 0.2) c.copy(pick(cCream));
  else c.copy(pick(cOr));                                       // face + throat
}, head);
const beakMat = new THREE.MeshStandardMaterial({ color: 0x2c231d, roughness: 0.35 });
const up = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.22, 14), beakMat); up.rotation.x = Math.PI / 2; up.position.set(0, 0.0, 0.38); up.scale.set(1, 1, 0.8);
const lo = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.17, 12), beakMat); lo.rotation.x = Math.PI / 2 + 0.07; lo.position.set(0, -0.045, 0.35); lo.scale.set(1, 1, 0.7);
head.add(up, lo);
const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x050403, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
const eyes = [];
for (const sd of [-1, 1]) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), eyeMat); eye.position.set(sd * 0.25, 0.07, 0.14); head.add(eye); eyes.push(eye);
  const gl = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); gl.position.set(sd * 0.018, 0.022, 0.034); eye.add(gl);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.009, 8, 24), feathMat.clone()); ring.material.color.set(0x3a2a1c); ring.position.copy(eye.position).add(new THREE.Vector3(sd * -0.02, 0, 0)); ring.rotation.y = Math.PI / 2; head.add(ring);
}
bird.userData.head = head; bird.userData.eyes = eyes;
// wings: 12 layered primary/secondary feathers each side, tapered leaf shape, plus coverts
function leafGeo(L, w) {
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(w, L * 0.35, w * 0.55, L * 0.9); sh.quadraticCurveTo(0, L * 1.06, -w * 0.55, L * 0.9); sh.quadraticCurveTo(-w, L * 0.35, 0, 0);
  const g = new THREE.ShapeGeometry(sh, 8); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, x * x * 2.4 - y * y * 0.05); }
  g.computeVertexNormals(); return g;
}
const wingMats = [0x5d422d, 0x6a4a33, 0x52392a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }));
for (const sd of [-1, 1]) {
  for (let i = 0; i < 12; i++) {
    const L = 0.46 + i * 0.03, g = new THREE.Mesh(leafGeo(L, 0.085), wingMats[i % 3]);
    const dir = new THREE.Vector3(sd * (0.015 + i * 0.006), -0.1 - i * 0.012, -1).normalize();
    const N0 = new THREE.Vector3(sd, 0.18, 0); const Z = N0.clone().addScaledVector(dir, -N0.dot(dir)).normalize(); const X = new THREE.Vector3().crossVectors(dir, Z).normalize();
    g.matrixAutoUpdate = false; g.matrix.makeBasis(X, dir, Z); g.matrix.setPosition(sd * (0.495 + i * 0.004), 0.22 - i * 0.016, 0.26 - i * 0.02);
    g.castShadow = true; torso.add(g);
  }
}
const covert = (p, r, t, c) => c.copy(Math.random() < 0.7 ? pick(cBack) : cFlank[0]);
for (const sd of [-1, 1]) {
  const grp = new THREE.Group(); grp.position.set(sd * 0.5, 0.1, 0.02); torso.add(grp);
  const im = new THREE.InstancedMesh(feathGeo, feathMat, 170);
  for (let i = 0; i < 170; i++) {
    const u = rnd(), v = rnd(); const pos = new THREE.Vector3(sd * 0.0 + (rnd() - 0.5) * 0.04, 0.16 - v * 0.25, 0.3 - u * 0.62);
    _Z.set(sd * 0.02, -0.15, -1).normalize(); _Y.set(sd, 0.3, 0).normalize(); _X.crossVectors(_Y, _Z).normalize(); _Y.crossVectors(_Z, _X).normalize();
    _m.makeBasis(_X, _Y, _Z); _m.scale(_S.set(0.03, 0.01, 0.075 + u * 0.03)); _m.setPosition(pos); im.setMatrixAt(i, _m);
    covert(pos, 0, 0, _c); _c.offsetHSL(0, 0, (rnd() - 0.5) * 0.08); im.setColorAt(i, _c);
  }
  im.castShadow = true; grp.add(im);
}
// tail: fan of tapered feathers
for (let i = -4; i <= 4; i++) {
  const g = new THREE.Mesh(leafGeo(0.62, 0.07), wingMats[(i + 4) % 3]); const a = i * 0.075;
  const dir = new THREE.Vector3(Math.sin(a), -0.2, -Math.cos(a)).normalize(); const N0 = new THREE.Vector3(0, 1, 0);
  const Z = N0.clone().addScaledVector(dir, -N0.dot(dir)).normalize(); const X = new THREE.Vector3().crossVectors(dir, Z).normalize();
  g.matrixAutoUpdate = false; g.matrix.makeBasis(X, dir, Z); g.matrix.setPosition(i * 0.022, -0.1 + Math.abs(i) * 0.002, -0.6);
  g.castShadow = true; torso.add(g);
}
// legs and toes gripping the branch
const legMat = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.6 });
for (const sd of [-1, 1]) {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.28, 8), legMat); leg.position.set(sd * 0.13, -0.56, 0.02); bird.add(leg);
  for (const [dx, dz, ln] of [[0, 0.12, 0.17], [-0.05, 0.1, 0.14], [0.05, 0.1, 0.14], [0, -0.09, 0.11]]) {
    const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, ln, 6), legMat); toe.rotation.x = Math.PI / 2; toe.rotation.z = dx * 1.2; toe.position.set(sd * 0.13 + dx * 0.4, -0.695, 0.02 + dz * 0.5); bird.add(toe);
  }
}
bird.userData.torso = torso;
bird.scale.setScalar(0.85); bird.position.set(2.3, 2.66, 4.2); bird.rotation.y = -0.55; // faces camera-left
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
  camera.lookAt(0.6, 1.95, 0)
  if (location.search.includes('debugbird')) { const ang = parseFloat((location.search.match(/ang=([-0-9.]+)/) || [0, 0])[1]); camera.position.set(bird.position.x + Math.sin(ang) * 2.6, bird.position.y + 0.25, bird.position.z + Math.cos(ang) * 2.6); camera.lookAt(bird.position.x, bird.position.y + 0.1, bird.position.z); };
  const tr = bird.userData.torso; tr.scale.set(1 + Math.sin(t * 2.2) * 0.008, 1 + Math.sin(t * 2.2) * 0.012, 1); const bl = (t % 4.2) > 4.05 ? 0.1 : 1; for (const e of bird.userData.eyes) e.scale.y = bl;
  const hd = bird.userData.head; hd.rotation.y = Math.sin(t * 0.7) * 0.35 + Math.max(0, Math.sin(t * 0.23)) * 0.4; hd.rotation.x = 0.5 + Math.sin(t * 1.3) * 0.04;
  bird.position.y = 2.66 + Math.sin(t * 2.2) * 0.004; 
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
