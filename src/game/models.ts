import * as THREE from "three";
import { mulberry32, range } from "./rng";

export interface OpenableBook {
  root: THREE.Group;
  coverPivot: THREE.Group;
  openPages: THREE.Group;
  setOpen: (t: number) => void;
}

function curvedPageGeometry(width: number, depth: number, side: 1 | -1): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, 20, 12);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i) + width / 2; // 0..width from spine
    const arch = 0.24 * Math.exp(-lx * 1.4) + 0.035 * Math.sin(lx * 4.5);
    pos.setX(i, side * lx);
    pos.setY(i, arch);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createOpenableBook(coverTex: THREE.Texture, pageTex: THREE.Texture, scale = 1): OpenableBook {
  const root = new THREE.Group();
  const content = new THREE.Group();
  root.add(content);
  const w = 2.5 * scale;
  const d = 3.4 * scale;
  const pageMat = new THREE.MeshStandardMaterial({ map: pageTex, roughness: 0.86, metalness: 0.02 });
  const stackMat = new THREE.MeshStandardMaterial({ color: 0xe9dec4, roughness: 0.9 });
  const coverMat = new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.58, metalness: 0.08 });
  const innerBoardMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.7 });

  // Spine sits at local x = 0. Closed book occupies x ∈ [0, w]; open book occupies [-w, w].
  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06 * scale, d * 1.02), innerBoardMat);
  backBoard.position.set(w * 0.5, 0.03 * scale, 0);
  content.add(backBoard);

  const rightStack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, 0.24 * scale, d * 0.97), stackMat);
  rightStack.position.set(w * 0.5, 0.18 * scale, 0);
  content.add(rightStack);

  const leftStack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, 0.24 * scale, d * 0.97), stackMat);
  leftStack.position.set(-w * 0.5, 0.18 * scale, 0);
  content.add(leftStack);

  const openPages = new THREE.Group();
  const leftPage = new THREE.Mesh(curvedPageGeometry(w * 0.95, d * 0.96, -1), pageMat);
  leftPage.position.y = 0.3 * scale;
  const rightPage = new THREE.Mesh(curvedPageGeometry(w * 0.95, d * 0.96, 1), pageMat);
  rightPage.position.y = 0.3 * scale;
  openPages.add(leftPage, rightPage);
  content.add(openPages);

  // Front cover hinged at the spine (local x = 0): rotation 0 = closed over [0,w], -π = open over [-w,0].
  const coverPivot = new THREE.Group();
  coverPivot.position.set(0, 0.32 * scale, 0);
  const topCover = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.06 * scale, d * 1.03), innerBoardMat);
  topCover.position.set(w * 0.51, 0, 0);
  topCover.castShadow = true;
  const topDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.98, d * 0.99),
    new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.6 }),
  );
  topDecal.rotation.x = -Math.PI / 2;
  topDecal.position.set(w * 0.51, 0.033 * scale, 0);
  const innerCoverPaper = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.96, d * 0.97),
    new THREE.MeshStandardMaterial({ color: 0xefe5cf, roughness: 0.88 }),
  );
  innerCoverPaper.rotation.x = Math.PI / 2;
  innerCoverPaper.position.set(w * 0.51, -0.033 * scale, 0);
  coverPivot.add(topCover, topDecal, innerCoverPaper);
  content.add(coverPivot);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.16 * scale, d * 1.02, 12), coverMat);
  spine.rotation.x = Math.PI / 2;
  spine.position.set(0, 0.17 * scale, 0);
  content.add(spine);

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.receiveShadow = true;
  });

  const setOpen = (t: number) => {
    const k = THREE.MathUtils.clamp(t, 0, 1);
    const ease = k * k * (3 - 2 * k);
    coverPivot.rotation.z = -ease * Math.PI;
    content.position.x = -w * 0.5 * (1 - ease);
    const fan = THREE.MathUtils.smoothstep(k, 0.08, 0.75);
    leftStack.scale.x = Math.max(0.001, fan);
    leftStack.position.x = -w * 0.5 * fan;
    leftPage.visible = fan > 0.02;
    leftPage.scale.x = Math.max(0.001, fan);
  };

  return { root, coverPivot, openPages, setOpen };
}

export interface PlayerRig {
  group: THREE.Group;
  body: THREE.Group;
  lanternArm: THREE.Group;
  lanternCore: THREE.Mesh;
  light: THREE.PointLight;
  shadow: THREE.Mesh;
}

export function createPlayerRig(glowTex: THREE.Texture, shadowTex: THREE.Texture): PlayerRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const coatMat = new THREE.MeshStandardMaterial({ color: 0x24324d, roughness: 0.82 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc8a96b, roughness: 0.5, metalness: 0.35 });
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x2f4266, roughness: 0.8 });
  const faceMat = new THREE.MeshStandardMaterial({ color: 0x141a28, roughness: 0.9 });

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, 1.1, 14), coatMat);
  skirt.position.y = 0.62;
  skirt.castShadow = true;
  body.add(skirt);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 10), coatMat);
  shoulders.position.y = 1.15;
  shoulders.scale.set(1, 0.65, 0.82);
  shoulders.castShadow = true;
  body.add(shoulders);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.075, 8, 20), trimMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.32;
  body.add(scarf);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.05), trimMat);
  scarfTail.position.set(-0.18, 1.08, 0.32);
  scarfTail.rotation.z = 0.15;
  body.add(scarfTail);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), hoodMat);
  hood.position.set(0, 1.62, 0.02);
  hood.scale.set(1, 1.08, 1.05);
  hood.castShadow = true;
  body.add(hood);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), faceMat);
  face.position.set(0, 1.6, -0.12);
  body.add(face);
  // Tiny warm eyes so facing direction is readable
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe7b3 });
  for (const ex of [-0.085, 0.085]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), eyeMat);
    eye.position.set(ex, 1.63, -0.37);
    body.add(eye);
  }

  const lanternArm = new THREE.Group();
  lanternArm.position.set(0.48, 1.18, -0.12);
  body.add(lanternArm);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.15, 8), trimMat);
  staff.position.set(0.08, -0.18, -0.22);
  staff.rotation.x = 0.35;
  lanternArm.add(staff);

  const lantern = new THREE.Group();
  lantern.position.set(0.1, -0.48, -0.42);
  lanternArm.add(lantern);
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x3a2b1f, metalness: 0.55, roughness: 0.4 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffdca0,
    emissive: 0xffb04d,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });
  const lanternCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), coreMat);
  lantern.add(lanternCore);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 10), cageMat);
  cap.position.y = 0.2;
  lantern.add(cap);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 10), cageMat);
  base.position.y = -0.19;
  lantern.add(base);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), cageMat);
    bar.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17);
    lantern.add(bar);
  }

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffbf69,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.scale.set(2.1, 2.1, 1);
  lantern.add(halo);

  const light = new THREE.PointLight(0xffc172, 3.4, 16, 1.6);
  light.position.set(0, 0.1, 0);
  lantern.add(light);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;

  return { group, body, lanternArm, lanternCore, light, shadow };
}

export function createPaperCrane(scale = 1, color = 0xf6efe0): THREE.Group {
  const s = scale;
  const verts = new Float32Array([
    // left wing
    0, 0, 0, -0.9 * s, 0.65 * s, 0.15 * s, 0, 0, -0.8 * s,
    0, 0, 0, 0, 0, -0.8 * s, -0.55 * s, 0.25 * s, -0.3 * s,
    // right wing
    0, 0, 0, 0, 0, -0.8 * s, 0.9 * s, 0.65 * s, 0.15 * s,
    0, 0, 0, 0.55 * s, 0.25 * s, -0.3 * s, 0, 0, -0.8 * s,
    // front / neck
    0, 0, 0, 0.12 * s, 0.7 * s, -1.05 * s, 0, 0, -0.8 * s,
    0, 0, 0, 0, 0.18 * s, -0.7 * s, 0.12 * s, 0.7 * s, -1.05 * s,
    // tail
    0, 0, 0, 0, 0, -0.8 * s, -0.14 * s, 0.62 * s, 0.95 * s,
    0, 0, 0, -0.14 * s, 0.62 * s, 0.95 * s, 0.12 * s, 0.12 * s, 0.3 * s,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.12 });
  return new THREE.Group().add(new THREE.Mesh(geo, mat));
}

export function createTree(seed: number, trunkColor: number, leafColor: number, height = 5, bare = false): THREE.Group {
  const rand = mulberry32(seed);
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.78, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, height * 0.62, 8), trunkMat);
  trunk.position.y = height * 0.31;
  trunk.castShadow = true;
  g.add(trunk);
  const branchCount = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < branchCount; i++) {
    const a = (i / branchCount) * Math.PI * 2 + rand() * 0.6;
    const len = height * range(rand, 0.26, 0.4);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, len, 6), trunkMat);
    br.position.set(Math.cos(a) * len * 0.32, height * 0.56 + rand() * height * 0.18, Math.sin(a) * len * 0.32);
    br.rotation.z = -Math.cos(a) * 0.85;
    br.rotation.x = Math.sin(a) * 0.85;
    br.castShadow = true;
    g.add(br);
    if (!bare) {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(range(rand, 0.85, 1.45), 0), leafMat);
      crown.position.set(Math.cos(a) * len * 0.65, height * 0.72 + rand() * height * 0.14, Math.sin(a) * len * 0.65);
      crown.scale.y = 0.78;
      crown.castShadow = true;
      g.add(crown);
    }
  }
  if (!bare) {
    const top = new THREE.Mesh(new THREE.IcosahedronGeometry(height * 0.22, 1), leafMat);
    top.position.y = height * 0.86;
    top.castShadow = true;
    g.add(top);
  }
  return g;
}

export function createBird(color = 0xf5f8ff): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7, 6), mat);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.15, 0.75, 0, 0, 0, 0, -0.2], 3));
  wingGeo.computeVertexNormals();
  const wl = new THREE.Mesh(wingGeo, mat);
  const wr = new THREE.Mesh(wingGeo, mat);
  wr.scale.x = -1;
  wl.name = "wl";
  wr.name = "wr";
  g.add(wl, wr);
  return g;
}

export class ParticlePool {
  readonly points: THREE.Points;
  private positions: Float32Array;
  private colors: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private gravity: Float32Array;
  private cursor = 0;
  private tmpColor = new THREE.Color();

  constructor(capacity: number, glowTex: THREE.Texture, size = 0.32) {
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) this.positions[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  spawn(x: number, y: number, z: number, colorHex: number, vx: number, vy: number, vz: number, life: number, gravity = 0): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.life.length;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.velocities[i * 3] = vx;
    this.velocities[i * 3 + 1] = vy;
    this.velocities[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.gravity[i] = gravity;
    this.tmpColor.setHex(colorHex);
    this.colors[i * 3] = this.tmpColor.r;
    this.colors[i * 3 + 1] = this.tmpColor.g;
    this.colors[i * 3 + 2] = this.tmpColor.b;
  }

  burst(x: number, y: number, z: number, colorHex: number, count: number, speed = 4, life = 1.4): void {
    for (let n = 0; n < count; n++) {
      const a = (n / count) * Math.PI * 2 + (n % 5) * 0.37;
      const up = 0.8 + ((n * 29) % 17) / 10;
      const s = speed * (0.4 + ((n * 13) % 11) / 14);
      this.spawn(x, y, z, colorHex, Math.cos(a) * s, up * s * 0.8, Math.sin(a) * s, life * (0.6 + (n % 7) / 12), -3.2);
    }
  }

  update(dt: number): void {
    const p = this.positions;
    const v = this.velocities;
    const c = this.colors;
    for (let i = 0; i < this.life.length; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        p[i * 3 + 1] = -999;
        continue;
      }
      const fade = Math.min(1, this.life[i] / Math.max(0.01, this.maxLife[i]));
      v[i * 3 + 1] += this.gravity[i] * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      c[i * 3] *= 0.985 + 0.015 * fade;
      c[i * 3 + 1] *= 0.985 + 0.015 * fade;
      c[i * 3 + 2] *= 0.985 + 0.015 * fade;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

interface Ripple {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  duration: number;
  maxScale: number;
}

export class RipplePool {
  readonly group = new THREE.Group();
  private items: Ripple[] = [];
  private cursor = 0;
  private geo = new THREE.RingGeometry(0.86, 1, 56);

  constructor(size = 8) {
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.items.push({ mesh, mat, t: 0, duration: 1, maxScale: 6 });
    }
  }

  trigger(x: number, z: number, colorHex: number, maxScale = 9, duration = 0.85): void {
    const r = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    r.mesh.position.set(x, 0.09, z);
    r.mesh.visible = true;
    r.mat.color.setHex(colorHex);
    r.t = 0;
    r.duration = duration;
    r.maxScale = maxScale;
  }

  update(dt: number): void {
    for (const r of this.items) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.duration;
      if (k >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const s = 0.4 + (r.maxScale - 0.4) * (1 - Math.pow(1 - k, 2.2));
      r.mesh.scale.set(s, s, 1);
      r.mat.opacity = (1 - k) * 0.7;
    }
  }

  dispose(): void {
    this.geo.dispose();
    for (const r of this.items) r.mat.dispose();
  }
}

export function disposeSceneGraph(root: THREE.Object3D, keepTextures?: ReadonlySet<THREE.Texture>): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
      if (obj.geometry) geos.add(obj.geometry);
      const m = obj.material;
      const list = Array.isArray(m) ? m : [m];
      for (const mat of list) {
        mats.add(mat);
        for (const key of ["map", "emissiveMap", "alphaMap"] as const) {
          const t = (mat as unknown as Record<string, unknown>)[key];
          if (t instanceof THREE.Texture) texs.add(t);
        }
      }
    } else if (obj instanceof THREE.Sprite) {
      mats.add(obj.material);
      if (obj.material.map) texs.add(obj.material.map);
    }
  });
  geos.forEach((g) => {
    if (!g.userData?.shared) g.dispose();
  });
  mats.forEach((m) => {
    if (!m.userData?.shared) m.dispose();
  });
  texs.forEach((t) => {
    if (!t.userData?.shared && !keepTextures?.has(t)) t.dispose();
  });
}
