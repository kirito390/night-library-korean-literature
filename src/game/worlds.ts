import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BOOKS, getBook, type BookId, type BookSpec } from "./literature";
import { mulberry32, polar, range } from "./rng";
import { createBird, createOpenableBook, createPaperCrane, createTree, disposeSceneGraph, type OpenableBook } from "./models";
import {
  makeBookCoverTexture,
  makeGlowTexture,
  makeLabelSprite,
  makePageTexture,
  makePaperTexture,
  makeShadowTexture,
  makeSignTexture,
} from "./textures";
import type { BuildContext, MistHazard, WorldNode, WorldScene } from "./worldTypes";

const KOREAN_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

function hangulOrbSprite(char: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = c.height = 192;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(96, 96, 8, 96, 96, 90);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.45, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 192);
  ctx.font = `700 96px ${KOREAN_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#18202c";
  ctx.fillText(char, 98, 103);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(char, 94, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
}


/** Rich luminous tree for the library centerpiece: parametric branching + hanging paper bookmarks. */
function createGrandBookmarkTree(ctx: BuildContext): { group: THREE.Group; canopySway: THREE.Group } {
  const group = new THREE.Group();
  const canopySway = new THREE.Group();
  group.add(canopySway);
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6d4e36, roughness: 0.72, emissive: 0x2b1d10, emissiveIntensity: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe7c37c, roughness: 0.4, metalness: 0.35, emissive: 0xb88734, emissiveIntensity: 0.45 });
  const paperColors = [0xf6ecd5, 0xe8d7b2, 0xd9e8d8, 0xe8d2c8, 0xd8e2f0];
  const paperMats = paperColors.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.42, roughness: 0.75, side: THREE.DoubleSide }));
  const rand = mulberry32(31415);
  const tips: THREE.Vector3[] = [];

  const barkGeos: THREE.BufferGeometry[] = [];
  const goldGeos: THREE.BufferGeometry[] = [];

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.25, 3.5, -0.1),
    new THREE.Vector3(-0.15, 7, 0.2),
    new THREE.Vector3(0, 10.5, 0),
  ]);
  barkGeos.push(new THREE.TubeGeometry(trunkCurve, 20, 0.48, 8, false));

  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(Math.cos(a) * 0.35, 1.6, Math.sin(a) * 0.35),
      new THREE.Vector3(Math.cos(a) * 1.4, 0.45, Math.sin(a) * 1.4),
      new THREE.Vector3(Math.cos(a) * 2.9, 0.05, Math.sin(a) * 2.9),
    );
    goldGeos.push(new THREE.TubeGeometry(curve, 10, 0.14, 6, false));
  }

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const y0 = 7.2 + (i % 3) * 1.05;
    const reach = range(rand, 4.4, 6.2);
    const end = new THREE.Vector3(Math.cos(a) * reach, y0 + range(rand, 2.6, 4.4), Math.sin(a) * reach);
    const mid = new THREE.Vector3(Math.cos(a) * reach * 0.45, y0 + 2.4, Math.sin(a) * reach * 0.45);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, y0, 0), mid, end);
    barkGeos.push(new THREE.TubeGeometry(curve, 12, 0.17, 6, false));
    for (let j = 0; j < 4; j++) {
      const t = 0.35 + j * 0.2;
      const base = curve.getPoint(Math.min(1, t));
      const subA = a + (j % 2 === 0 ? 0.55 : -0.55);
      const subEnd = base.clone().add(new THREE.Vector3(Math.cos(subA) * 1.8, range(rand, 0.6, 1.6), Math.sin(subA) * 1.8));
      barkGeos.push(new THREE.TubeGeometry(new THREE.LineCurve3(base, subEnd), 3, 0.065, 5, false));
      tips.push(end, subEnd);
    }
  }

  const mergedBark = mergeGeometries(barkGeos, false);
  barkGeos.forEach((g) => g.dispose());
  if (mergedBark) canopySway.add(new THREE.Mesh(mergedBark, barkMat));
  const mergedGold = mergeGeometries(goldGeos, false);
  goldGeos.forEach((g) => g.dispose());
  if (mergedGold) group.add(new THREE.Mesh(mergedGold, goldMat));

  // Single LineSegments buffer for all hanging threads (1 draw call)
  const stringPos = new Float32Array(64 * 6);
  const stripMatrices: THREE.Matrix4[][] = [[], [], [], [], []];
  const dummy = new THREE.Object3D();
  for (let k = 0; k < 64; k++) {
    const tip = tips[k % tips.length];
    const px = tip.x + range(rand, -1.0, 1.0);
    const pz = tip.z + range(rand, -1.0, 1.0);
    const py = tip.y - range(rand, 0.1, 0.8);
    const drop = range(rand, 1.2, 3.0);
    stringPos[k * 6] = px; stringPos[k * 6 + 1] = py; stringPos[k * 6 + 2] = pz;
    stringPos[k * 6 + 3] = px; stringPos[k * 6 + 4] = py - drop; stringPos[k * 6 + 5] = pz;
    dummy.position.set(px, py - drop - 0.46, pz);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stripMatrices[k % 5].push(dummy.matrix.clone());
  }
  const stringGeo = new THREE.BufferGeometry();
  stringGeo.setAttribute("position", new THREE.BufferAttribute(stringPos, 3));
  canopySway.add(new THREE.LineSegments(stringGeo, new THREE.LineBasicMaterial({ color: 0x9c8257, transparent: true, opacity: 0.6 })));

  const stripGeo = new THREE.PlaneGeometry(0.28, 0.95);
  stripMatrices.forEach((mats, i) => {
    const im = new THREE.InstancedMesh(stripGeo, paperMats[i], mats.length);
    mats.forEach((m, j) => im.setMatrixAt(j, m));
    im.instanceMatrix.needsUpdate = true;
    canopySway.add(im);
  });

  addGlowSprite(canopySway, ctx.glowTex, 0xffd38a, 17, 11.5, 0.16);
  return { group, canopySway };
}

function createHanokPavilion(roofColor = 0x232936, woodColor = 0x6e3f2b, snow = false): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: woodColor, roughness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.62, metalness: 0.12 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.6, 7.4), new THREE.MeshStandardMaterial({ color: 0x6d6b68, roughness: 0.9 }));
  base.position.y = 0.3;
  base.receiveShadow = true;
  g.add(base);
  for (const x of [-2.8, 2.8]) {
    for (const z of [-2.8, 2.8]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 4.4, 10), wood);
      p.position.set(x, 2.8, z);
      p.castShadow = true;
      g.add(p);
    }
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 2.5, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 6.2;
  roof.scale.set(1.05, 1, 1.05);
  roof.castShadow = true;
  g.add(roof);
  const eave = new THREE.Mesh(new THREE.ConeGeometry(6.5, 0.55, 4, 1, true), roofMat);
  eave.rotation.y = Math.PI / 4;
  eave.position.y = 5.0;
  g.add(eave);
  const ridge = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), wood);
  ridge.position.y = 7.5;
  g.add(ridge);
  if (snow) {
    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(4.7, 1.9, 4), new THREE.MeshStandardMaterial({ color: 0xf3f7fd, roughness: 0.95 }));
    snowCap.rotation.y = Math.PI / 4;
    snowCap.position.y = 6.7;
    g.add(snowCap);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe0a6, emissive: 0xffb35c, emissiveIntensity: 2 }));
  lamp.position.y = 4.2;
  g.add(lamp);
  return g;
}

function createRooftopStairHouse(): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: 0x455766, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 4.2), wall);
  body.position.y = 1.7;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.18, 4.8), new THREE.MeshStandardMaterial({ color: 0x2c3c4a, metalness: 0.45, roughness: 0.45 }));
  roof.position.set(0, 3.5, 0.15);
  roof.rotation.x = 0.08;
  roof.castShadow = true;
  g.add(roof);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.2), new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.6 }));
  door.position.set(-0.6, 1.15, 2.11);
  g.add(door);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ color: 0xffcf8a }));
  win.position.set(1.3, 2.0, 2.11);
  g.add(win);
  return g;
}

function tagInteractive(root: THREE.Object3D, nodeId: string): void {
  root.userData.nodeId = nodeId;
  root.traverse((o) => {
    o.userData.nodeId = nodeId;
  });
}

function makeStars(scene: THREE.Scene, seed: number, count = 650): void {
  const rand = mulberry32(seed);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const elev = range(rand, 0.14, 1.45);
    const r = 155;
    arr[i * 3] = Math.cos(a) * Math.cos(elev) * r;
    arr[i * 3 + 1] = Math.sin(elev) * r;
    arr[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.PointsMaterial({ color: 0xdce8ff, size: 0.85, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false });
  scene.add(new THREE.Points(geo, mat));
}

function makeMoon(scene: THREE.Scene, ctx: BuildContext, color: number, position: THREE.Vector3, scale = 14): void {
  const moon = new THREE.Mesh(new THREE.SphereGeometry(scale, 32, 24), new THREE.MeshBasicMaterial({ color }));
  moon.position.copy(position);
  scene.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: ctx.glowTex,
    color,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.scale.set(scale * 6, scale * 6, 1);
  moon.add(halo);
}

function makeRing(radius: number, width: number, color: number, opacity = 0.6): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius - width, radius, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.06;
  return mesh;
}

function addGlowSprite(parent: THREE.Object3D, tex: THREE.Texture, color: number, size: number, y: number, opacity = 0.65): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  s.scale.set(size, size, 1);
  s.position.y = y;
  parent.add(s);
  return s;
}

function buildMistHazard(book: BookSpec, index: number, angleDeg: number, radius: number, ctx: BuildContext): MistHazard {
  const p = polar(radius, angleDeg);
  const group = new THREE.Group();
  group.position.set(p.x, 0, p.z);
  const isHeat = book.id === "outside";
  const isSnow = book.id === "farewell";
  const hex = isHeat ? 0xe8a24c : isSnow ? 0x293b6e : book.id === "vegetarian" ? 0x20142f : 0x172b47;
  const coreMat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.36, depthWrite: false });
  const puffs = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(2.1 - k * 0.22, 14, 10), coreMat);
    m.position.set(Math.cos(k * 1.9) * 1.5, 1.4 + k * 0.6, Math.sin(k * 1.9) * 1.5);
    m.scale.y = 0.72;
    puffs.add(m);
  }
  group.add(puffs);
  addGlowSprite(group, ctx.glowTex, isHeat ? 0xf6b85b : 0x6b4d9e, 10, 2.2, 0.22);
  const ring = makeRing(4.3, 0.16, isHeat ? 0xf3a950 : 0x8e6cd1, 0.42);
  group.add(ring);
  return {
    group,
    coreMat,
    ring,
    centerX: p.x,
    centerZ: p.z,
    orbitR: 5.5 + index * 1.3,
    phase: index * 1.7,
    speed: 0.11 + index * 0.017,
    posX: p.x,
    posZ: p.z,
    radius: 4.2,
    stun: 0,
    pushX: 0,
    pushZ: 0,
  };
}

function buildTargetVisual(
  book: BookSpec,
  index: number,
  pos: { x: number; z: number },
  ctx: BuildContext,
): { node: WorldNode; contrail?: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const tSpec = book.targets[index];
  const accent = book.accentHex;

  const stoneMat = new THREE.MeshStandardMaterial({ color: book.id === "farewell" ? 0x3a4252 : 0x35403d, roughness: 0.88 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.95, 0.42, 10), stoneMat);
  plinth.position.y = 0.21;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const ringMesh = makeRing(3.0, 0.16, accent, 0.48);
  group.add(ringMesh);

  const closedGroup = new THREE.Group();
  const bloomGroup = new THREE.Group();
  group.add(closedGroup, bloomGroup);

  const guideBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.6, 26, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  guideBeam.position.y = 13;
  closedGroup.add(guideBeam);

  let light = new THREE.PointLight(book.glowHex, 0, 20, 1.5);
  light.position.set(0, 4.2, 0);
  group.add(light);
  let shadeDisc: THREE.Mesh | undefined;
  let contrail: THREE.Mesh | undefined;

  if (book.id === "vegetarian") {
    const huskMat = new THREE.MeshStandardMaterial({ color: 0x3d5748, roughness: 0.82, emissive: 0x163525, emissiveIntensity: 0.5 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x111516, metalness: 0.7, roughness: 0.4 });
    const husk = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 14), huskMat);
    husk.position.y = 1.75;
    husk.scale.set(1, 1.3, 1);
    closedGroup.add(husk);
    for (let i = 0; i < 3; i++) {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.06, 8, 28), ironMat);
      torus.position.y = 1.75;
      torus.rotation.set(0.3 + i * 0.5, i * 0.9, 0.5 * i);
      closedGroup.add(torus);
    }
    const seam = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.045, 8, 32), new THREE.MeshBasicMaterial({ color: 0x7ef0a0 }));
    seam.position.y = 1.75;
    seam.rotation.x = Math.PI / 2;
    closedGroup.add(seam);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4d9c68, roughness: 0.6, emissive: 0x1f5c38, emissiveIntensity: 0.4 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x8fe3a4, roughness: 0.5, emissive: 0x3d9c58, emissiveIntensity: 0.55, side: THREE.DoubleSide });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xeefff0, roughness: 0.4, emissive: 0xa8ffbd, emissiveIntensity: 0.9 });
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.35, 0.4, Math.sin(a) * 0.35),
        new THREE.Vector3(Math.cos(a + 0.6) * 1.1, 1.8, Math.sin(a + 0.6) * 1.1),
        new THREE.Vector3(Math.cos(a + 1.1) * 0.7, 3.4, Math.sin(a + 1.1) * 0.7),
        new THREE.Vector3(Math.cos(a + 1.7) * 0.5, 4.5 - s * 0.4, Math.sin(a + 1.7) * 0.5),
      ]);
      bloomGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.11, 7, false), stemMat));
      for (let l = 0; l < 4; l++) {
        const pt = curve.getPoint(0.3 + l * 0.2);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), leafMat);
        leaf.position.copy(pt).add(new THREE.Vector3(Math.cos(a + l) * 0.5, 0.1, Math.sin(a + l) * 0.5));
        leaf.scale.set(1.2, 0.18, 0.55);
        leaf.rotation.set(0.2, a + l, 0.45);
        bloomGroup.add(leaf);
      }
    }
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 8), flowerMat);
      petal.position.set(Math.cos(a) * 0.48, 4.45, Math.sin(a) * 0.48);
      petal.scale.set(1.2, 0.25, 0.55);
      petal.rotation.y = -a;
      bloomGroup.add(petal);
    }
    addGlowSprite(bloomGroup, ctx.glowTex, accent, 9, 4.2, 0.5);
  } else if (book.id === "farewell") {
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xeff5fc, roughness: 0.95 });
    const mound = new THREE.Mesh(new THREE.SphereGeometry(2.1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), snowMat);
    mound.position.y = 0.35;
    mound.scale.y = 0.65;
    closedGroup.add(mound);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.9, 8), snowMat);
      c.position.set(Math.cos(a) * 0.85, 0.8, Math.sin(a) * 0.85);
      closedGroup.add(c);
    }

    const waxMat = new THREE.MeshStandardMaterial({ color: 0xf7ecd2, roughness: 0.7 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc76b });
    const melt = new THREE.Mesh(new THREE.CircleGeometry(3.3, 32), new THREE.MeshStandardMaterial({ color: 0x2c3542, roughness: 0.65 }));
    melt.rotation.x = -Math.PI / 2;
    melt.position.y = 0.05;
    bloomGroup.add(melt);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const h = 2.1 + i * 0.55;
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, h, 10), waxMat);
      candle.position.set(Math.cos(a) * 1.1, h / 2 + 0.2, Math.sin(a) * 1.1);
      bloomGroup.add(candle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 8), flameMat);
      flame.position.set(candle.position.x, h + 0.45, candle.position.z);
      bloomGroup.add(flame);
      addGlowSprite(flame, ctx.glowTex, 0xffb85c, 2.6, 0, 0.65);
    }
    const camelliaMat = new THREE.MeshStandardMaterial({ color: 0xd95d58, roughness: 0.55, emissive: 0x6b1f1b, emissiveIntensity: 0.35 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), camelliaMat);
      f.position.set(Math.cos(a) * 2.7, 0.24, Math.sin(a) * 2.7);
      f.scale.y = 0.55;
      bloomGroup.add(f);
    }
    light.color.setHex(0xffb86b);
  } else if (book.id === "summer") {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x354554, metalness: 0.65, roughness: 0.4 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 5.2, 8), metalMat);
    mast.position.y = 2.8;
    closedGroup.add(mast);
    const darkLamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshStandardMaterial({ color: 0x4b2528, roughness: 0.5 }));
    darkLamp.position.y = 5.5;
    closedGroup.add(darkLamp);

    const glowLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xffcf8a, emissive: 0xff9d42, emissiveIntensity: 3.2 }),
    );
    glowLamp.position.y = 5.5;
    bloomGroup.add(glowLamp);
    addGlowSprite(glowLamp, ctx.glowTex, book.accentHex, 7, 0, 0.75);

    const signs = ["신호", "항로", "빛"];
    const signTex = makeSignTexture(signs[index], "#ffd7a0", "#22374c");
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.4, 0.16),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.7, roughness: 0.4 }),
    );
    signBoard.position.set(0, 3.6, 0.25);
    signBoard.rotation.y = (index - 1) * 0.5;
    bloomGroup.add(signBoard);
    light.color.setHex(book.accentHex);
    light.position.y = 5.5;

    // Sky contrail ribbon
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(pos.x - 26, 28 + index * 2, pos.z - 14),
      new THREE.Vector3(pos.x - 4, 31 + index, pos.z - 4),
      new THREE.Vector3(pos.x + 24, 33, pos.z + 12),
    ]);
    contrail = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.32, 6, false),
      new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.07, depthWrite: false }),
    );
  } else {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9b8b74, metalness: 0.3, roughness: 0.55 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 8), poleMat);
    pole.position.y = 2.5;
    closedGroup.add(pole);
    const folded = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.5, 2.5, 10),
      new THREE.MeshStandardMaterial({ color: 0xb59f87, roughness: 0.9 }),
    );
    folded.position.set(0.18, 3.0, 0);
    folded.rotation.z = -0.12;
    closedGroup.add(folded);

    const canopyGeo = new THREE.ConeGeometry(4.3, 1.4, 12, 1, true).toNonIndexed();
    const colorsAttr = new Float32Array(canopyGeo.attributes.position.count * 3);
    const cA = new THREE.Color(index === 1 ? 0xd96f52 : index === 2 ? 0xe7b567 : 0x6da2cf);
    const cB = new THREE.Color(0xf7efe0);
    for (let tri = 0; tri < canopyGeo.attributes.position.count / 3; tri++) {
      const col = Math.floor(tri / 2) % 2 === 0 ? cA : cB;
      for (let v = 0; v < 3; v++) {
        const o = (tri * 3 + v) * 3;
        colorsAttr[o] = col.r; colorsAttr[o + 1] = col.g; colorsAttr[o + 2] = col.b;
      }
    }
    canopyGeo.setAttribute("color", new THREE.BufferAttribute(colorsAttr, 3));
    const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.y = 4.9;
    canopy.castShadow = true;
    bloomGroup.add(canopy);
    for (let r = 0; r < 12; r++) {
      const a = (r / 12) * Math.PI * 2;
      const ribCurve = new THREE.LineCurve3(new THREE.Vector3(0, 5.55, 0), new THREE.Vector3(Math.cos(a) * 4.25, 4.22, Math.sin(a) * 4.25));
      bloomGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 2, 0.035, 4, false), poleMat));
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), poleMat);
    cap.position.y = 5.7;
    bloomGroup.add(cap);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe4a8 }),
      );
      bulb.position.set(Math.cos(a) * 4.05, 4.22, Math.sin(a) * 4.05);
      bloomGroup.add(bulb);
    }
    shadeDisc = new THREE.Mesh(
      new THREE.CircleGeometry(5.2, 40),
      new THREE.MeshBasicMaterial({ color: 0x2f5b88, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    shadeDisc.rotation.x = -Math.PI / 2;
    shadeDisc.position.y = 0.07;
    bloomGroup.add(shadeDisc);
    light.color.setHex(0x8fd6ff);
    light.position.y = 3.2;
  }

  const marker = makeLabelSprite(`${index + 1} · ${tSpec.name}`, book.targetVerb, book.color, "rgba(10,16,24,0.72)", 0.82);
  marker.position.y = book.id === "summer" ? 9.2 : 7.4;
  group.add(marker);

  const node: WorldNode = {
    id: `${book.id}-target-${index}`,
    kind: "target",
    x: pos.x,
    z: pos.z,
    hitRadius: 6.2,
    label: tSpec.name,
    sublabel: tSpec.prompt,
    group,
    targetIndex: index,
    closedGroup,
    bloomGroup,
    ringMesh,
    marker,
    light,
    shadeDisc,
    activated: false,
    anim: 0,
    openedAt: 0,
  };
  tagInteractive(group, node.id);
  bloomGroup.visible = false;
  return { node, contrail };
}

function buildAnchor(index: number, pos: { x: number; z: number }, accent: number, label: string, ctx: BuildContext): WorldNode {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b3228, metalness: 0.35, roughness: 0.6 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.4, 8), postMat);
  post.position.y = 1.7;
  post.castShadow = true;
  group.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.1), postMat);
  arm.position.set(0.4, 3.3, 0);
  group.add(arm);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffe2ad, emissive: accent, emissiveIntensity: 2.4 }),
  );
  bulb.position.set(0.85, 3.0, 0);
  group.add(bulb);
  addGlowSprite(bulb, ctx.glowTex, accent, 4.4, 0, 0.55);
  group.add(makeRing(5.2, 0.09, accent, 0.22));
  group.add(makeRing(1.2, 0.12, accent, 0.45));
  tagInteractive(group, `anchor-${index}`);
  return {
    id: `anchor-${index}`,
    kind: "anchor",
    x: pos.x + 0.85,
    z: pos.z,
    hitRadius: 5.2,
    label,
    sublabel: "暖光正在补充你的灯火",
    group,
    activated: true,
    anim: 1,
    openedAt: 0,
  };
}

function buildEchoNode(book: BookSpec, index: number, pos: { x: number; z: number }, ctx: BuildContext): WorldNode {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.35, 0.9, 7),
    new THREE.MeshStandardMaterial({ color: book.id === "outside" ? 0x8d8272 : 0x2b3345, roughness: 0.85 }),
  );
  stone.position.y = 0.45;
  stone.castShadow = true;
  group.add(stone);
  const crane = createPaperCrane(1.15, 0xdfeaff);
  crane.position.y = 2.2;
  crane.rotation.y = index * 1.3;
  group.add(crane);
  const echoRing = makeRing(2.1, 0.1, 0xa98ef5, 0.65);
  group.add(echoRing);
  addGlowSprite(group, ctx.glowTex, 0x9e86ff, 6.5, 2.2, 0.35);
  const marker = makeLabelSprite("回声", book.echoes[index].title, "#d7c8ff", "rgba(20,15,38,0.68)", 0.58);
  marker.position.y = 4.5;
  group.add(marker);
  tagInteractive(group, `${book.id}-echo-${index}`);
  return {
    id: `${book.id}-echo-${index}`,
    kind: "echo",
    echoIndex: index,
    x: pos.x,
    z: pos.z,
    hitRadius: 3.6,
    label: `书页回声 · ${book.echoes[index].title}`,
    sublabel: "展开折纸，读一段回响",
    group,
    marker,
    ringMesh: echoRing,
    activated: false,
    anim: 1,
    openedAt: 0,
  };
}

function addAltar(book: BookSpec, world: THREE.Scene, ctx: BuildContext, colliders: { x: number; z: number; r: number }[]): { group: THREE.Group; solveGroup: THREE.Group; node: WorldNode } {
  const group = new THREE.Group();
  const daisMat = new THREE.MeshStandardMaterial({ color: book.id === "outside" ? 0x7e7261 : 0x26313a, roughness: 0.78, metalness: 0.14 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc9a45e, roughness: 0.35, metalness: 0.72, emissive: book.accentHex, emissiveIntensity: 0.12 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.6, 0.5, 48), daisMat);
  plinth.position.y = 0.25;
  plinth.receiveShadow = true;
  group.add(plinth);
  const upperDais = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.55, 0.38, 48), daisMat);
  upperDais.position.y = 0.68;
  upperDais.receiveShadow = true;
  group.add(upperDais);
  for (const [r, y] of [[4.05, 0.5], [3.25, 0.87]] as const) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, 64), trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = y;
    group.add(trim);
  }

  // Slanted lectern facing the approaching reader (+z): open pages tilt toward viewer, never hidden by posts
  const standMat = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.62, metalness: 0.18 });
  const standColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 1.15, 8), standMat);
  standColumn.position.set(0, 1.4, 0.2);
  group.add(standColumn);
  const boardPivot = new THREE.Group();
  boardPivot.position.set(0, 1.92, 0.2);
  boardPivot.rotation.x = 0.46;
  const deskBoard = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.16, 4.0), standMat);
  deskBoard.receiveShadow = true;
  boardPivot.add(deskBoard);
  const bookObj = createOpenableBook(makeBookCoverTexture(book), makePageTexture(book.titleKo, book.color), 1.05);
  bookObj.root.position.set(0, 0.09, 0);
  bookObj.setOpen(1);
  boardPivot.add(bookObj.root);
  group.add(boardPivot);

  // Three glowing rune steles arranged on the BACK arc so the open book & vista stay unobstructed
  for (let i = 0; i < 3; i++) {
    const a = ((180 + (i - 1) * 34) * Math.PI) / 180;
    const px = Math.sin(a) * 4.5;
    const pz = Math.cos(a) * 4.5;
    const stele = new THREE.Group();
    stele.position.set(px, 0, pz);
    stele.rotation.y = Math.atan2(-px, -pz);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.8, 8), standMat);
    foot.position.y = 0.4;
    const tablet = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 2.1, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x1d2736, roughness: 0.4, metalness: 0.45, emissive: book.accentHex, emissiveIntensity: 0.38 }),
    );
    tablet.position.y = 1.75;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.32), trimMat);
    cap.position.y = 2.85;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({ color: book.color, emissive: book.glowHex, emissiveIntensity: 1.6, roughness: 0.2 }));
    gem.position.y = 3.45;
    stele.add(foot, tablet, cap, gem);
    addGlowSprite(stele, ctx.glowTex, book.glowHex, 3.4, 3.4, 0.32);
    group.add(stele);

    // Front floor slots mark the 3 syllable positions clearly on the dais front rim
    const slot = makeRing(0.65, 0.09, book.accentHex, 0.65);
    slot.position.set((i - 1) * 1.7, 0.9, 2.55);
    group.add(slot);
  }

  addGlowSprite(group, ctx.glowTex, book.accentHex, 11, 2.4, 0.22);
  const marker = makeLabelSprite("句读之页", "集齐三枚韩字后在此拼合词语", book.color, "rgba(14,18,28,0.8)", 0.66);
  marker.position.set(0, 5.5, -1.5);
  group.add(marker);
  group.add(makeRing(6.4, 0.08, book.accentHex, 0.28));
  world.add(group);
  colliders.push({ x: 0, z: 0, r: 3.9 });

  // Grand bloom structure revealed when word puzzle solved
  const solveGroup = new THREE.Group();
  solveGroup.visible = false;
  if (book.id === "vegetarian") {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.9, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x6dbb83, emissive: 0x2d6e43, emissiveIntensity: 0.6, roughness: 0.5 }),
    );
    trunk.position.set(0, 6, -4.5);
    solveGroup.add(trunk);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(2.2, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x9cf5b5, emissive: 0x55d980, emissiveIntensity: 0.85, roughness: 0.4 }),
      );
      leaf.position.set(Math.cos(a) * 3.2, 11.5 + (i % 3) * 1.1, -4.5 + Math.sin(a) * 3.2);
      leaf.scale.set(1.3, 0.35, 0.8);
      leaf.rotation.y = a;
      solveGroup.add(leaf);
    }
  } else if (book.id === "farewell") {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6, 0.18, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0xffdca3 }),
    );
    ring.position.set(0, 11, -5);
    solveGroup.add(ring);
    addGlowSprite(solveGroup, ctx.glowTex, 0xffc477, 26, 11, 0.42).position.z = -5;
  } else if (book.id === "summer") {
    for (let i = 0; i < 3; i++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-45, 24 + i * 3.5, -22 + i * 6),
        new THREE.Vector3(0, 32 + i * 3.5, -10 + i * 5),
        new THREE.Vector3(45, 27 + i * 3.5, 4 + i * 6),
      ]);
      solveGroup.add(new THREE.Mesh(
        new THREE.TubeGeometry(curve, 48, 0.45, 8, false),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffd39e : 0xd8f6ff, transparent: true, opacity: 0.85 }),
      ));
    }
  } else {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(8, 0.3, 14, 72),
      new THREE.MeshBasicMaterial({ color: 0xfff0c2 }),
    );
    halo.position.set(0, 13, -6);
    solveGroup.add(halo);
    addGlowSprite(solveGroup, ctx.glowTex, 0xffd98c, 30, 13, 0.45).position.z = -6;
  }
  world.add(solveGroup);

  const node: WorldNode = {
    id: `${book.id}-altar`,
    kind: "archive",
    x: 0,
    z: 4.8,
    hitRadius: 5.8,
    label: "句读之页",
    sublabel: "在这里完成本卷的韩字句读",
    group,
    activated: false,
    anim: 1,
    openedAt: 0,
  };
  tagInteractive(group, node.id);
  return { group, solveGroup, node };
}

function addPerimeterScenery(book: BookSpec, scene: THREE.Scene, colliders: { x: number; z: number; r: number }[], avoid: { x: number; z: number; r: number }[], occluders: THREE.Object3D[] = [], ctx?: BuildContext): void {
  const rand = mulberry32(book.seed + 77);
  const canPlace = (x: number, z: number, margin: number) =>
    avoid.every((a) => Math.hypot(x - a.x, z - a.z) > a.r + margin) &&
    Math.hypot(x, z) > 9;

  if (book.id === "vegetarian") {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x26312d, roughness: 0.92 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x5fb876, emissive: 0x234d2f, emissiveIntensity: 0.4, roughness: 0.7 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x6ad6c5, emissive: 0x2c8f82, emissiveIntensity: 0.85, roughness: 0.4 });
    for (let i = 0; i < 34; i++) {
      const a = range(rand, 0, 360);
      const r = range(rand, 16, 40);
      const p = polar(r, a);
      if (!canPlace(p.x, p.z, 3.5)) continue;
      if (i % 2 === 0) {
        const h = range(rand, 4, 11);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(range(rand, 3, 6.5), h, range(rand, 0.8, 1.4)), wallMat);
        slab.position.set(p.x, h / 2, p.z);
        slab.rotation.y = a * 0.017;
        slab.rotation.z = range(rand, -0.07, 0.07);
        slab.castShadow = true;
        slab.receiveShadow = true;
        scene.add(slab);
        colliders.push({ x: p.x, z: p.z, r: 2.2 });
        occluders.push(slab);
        for (let v = 0; v < 3; v++) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(p.x - 1.5 + v, 0.1, p.z + 0.8),
            new THREE.Vector3(p.x - 1 + v, h * 0.4, p.z + 0.85),
            new THREE.Vector3(p.x - 0.4 + v * 0.6, h * 0.85, p.z + 0.8),
          ]);
          scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.06, 5, false), vineMat));
        }
      } else {
        const tree = createTree(book.seed + i, 0x243c2e, 0x4da56c, range(rand, 6, 10));
        tree.position.set(p.x, 0, p.z);
        scene.add(tree);
        occluders.push(tree);
        colliders.push({ x: p.x, z: p.z, r: 0.9 });
        for (let m = 0; m < 3; m++) {
          const mush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), capMat);
          mush.scale.y = 0.45;
          mush.position.set(p.x + Math.cos(m * 2.1) * 1.6, 0.25, p.z + Math.sin(m * 2.1) * 1.6);
          scene.add(mush);
        }
      }
    }
    // Greenhouse iron ribs arching overhead
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2f4b3f, metalness: 0.5, roughness: 0.5 });
    for (let i = 0; i < 5; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(43, 0.22, 8, 64, Math.PI), ribMat);
      rib.position.y = 0.5;
      rib.rotation.y = (i / 5) * Math.PI;
      scene.add(rib);
    }
  } else if (book.id === "farewell") {
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x2a303d, roughness: 0.9, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 0.95 });
    const stoneGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const stones = new THREE.InstancedMesh(stoneGeo, basaltMat, 220);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let wall = 0; wall < 11; wall++) {
      const a0 = wall * 33 + 6;
      for (let s = 0; s < 10; s++) {
        const a = a0 + s * 1.6;
        const r = 37.5 + Math.sin(wall * 1.7) * 2;
        const p = polar(r, a);
        for (let layer = 0; layer < 2 && idx < 220; layer++) {
          dummy.position.set(p.x, 0.55 + layer * 0.95, p.z);
          dummy.rotation.set(rand() * 0.3, rand() * 3, rand() * 0.2);
          dummy.scale.set(1.2, 0.85, 1);
          dummy.updateMatrix();
          stones.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    stones.count = idx;
    stones.castShadow = true;
    stones.receiveShadow = true;
    scene.add(stones);

    for (let i = 0; i < 28; i++) {
      const p = polar(range(rand, 14, 35), range(rand, 0, 360));
      if (!canPlace(p.x, p.z, 3.8)) continue;
      const tree = createTree(book.seed + i * 3, 0x3a2e2a, 0x2d5247, range(rand, 4.5, 7.5));
      tree.position.set(p.x, 0, p.z);
      scene.add(tree);
      colliders.push({ x: p.x, z: p.z, r: 0.9 });
      const fruitMat = new THREE.MeshStandardMaterial({ color: 0xe9933e, emissive: 0x6a320c, emissiveIntensity: 0.25 });
      for (let f = 0; f < 5; f++) {
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), fruitMat);
        const a = rand() * Math.PI * 2;
        fruit.position.set(p.x + Math.cos(a) * 1.5, 3.4 + rand() * 1.8, p.z + Math.sin(a) * 1.5);
        scene.add(fruit);
      }
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.9, 10), snowMat);
      cap.position.set(p.x, 5.7, p.z);
      scene.add(cap);
    }
    // Hallasan-like distant mountain silhouette
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(58, 34, 24), new THREE.MeshStandardMaterial({ color: 0x17223c, roughness: 1 }));
    mountain.position.set(0, 10, -112);
    mountain.scale.set(1.5, 1, 0.7);
    scene.add(mountain);
  } else if (book.id === "summer") {
    // Surrounding Seoul apartment blocks with instanced lit windows
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1c2b3a, roughness: 0.85 });
    const winGeo = new THREE.PlaneGeometry(0.9, 1.2);
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd38e });
    const windows = new THREE.InstancedMesh(winGeo, winMat, 1200);
    const dummy = new THREE.Object3D();
    let wi = 0;
    const signNames = ["약국", "서점", "커피", "세탁", "치킨", "빨래", "국밥", "여관"];
    const signColors = ["#74d4de", "#f0a968", "#ff8b7e", "#9be3a8"];

    for (let i = 0; i < 26; i++) {
      const a = i * (360 / 26);
      const r = range(rand, 48, 58);
      const p = polar(r, a);
      const w = range(rand, 8, 13);
      const d = range(rand, 7, 10);
      const h = range(rand, 20, 46);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
      b.position.set(p.x, h / 2 - 2, p.z);
      b.rotation.y = -(a * Math.PI) / 180;
      scene.add(b);
      // windows facing center
      const inward = Math.atan2(-p.x, -p.z);
      const cols = Math.floor(w / 1.7);
      const rows = Math.floor(h / 2.6);
      for (let row = 1; row < rows && wi < 1200; row++) {
        for (let col = 0; col < cols && wi < 1200; col++) {
          if (rand() < 0.42) continue;
          const localX = (col - (cols - 1) / 2) * 1.65;
          dummy.position.set(
            p.x + Math.cos(inward) * localX - Math.sin(inward) * (d / 2 + 0.06),
            row * 2.5,
            p.z - Math.sin(inward) * localX - Math.cos(inward) * (d / 2 + 0.06),
          );
          dummy.rotation.set(0, inward, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          windows.setMatrixAt(wi++, dummy.matrix);
        }
      }
      if (i % 3 === 0) {
        const st = makeSignTexture(signNames[(i / 3) % signNames.length], signColors[i % signColors.length], "#142331");
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(6.5, 2.4),
          new THREE.MeshBasicMaterial({ map: st, side: THREE.DoubleSide }),
        );
        const sp = polar(44, a);
        sign.position.set(sp.x, 9 + (i % 5) * 2.5, sp.z);
        sign.rotation.y = Math.atan2(-sp.x, -sp.z);
        scene.add(sign);
      }
    }
    windows.count = wi;
    scene.add(windows);

    // Rooftop water tanks, AC units, parapets and glowing puddles inside playable area
    const metal = new THREE.MeshStandardMaterial({ color: 0x475c6b, metalness: 0.55, roughness: 0.42 });
    for (let i = 0; i < 16; i++) {
      const p = polar(range(rand, 16, 37), range(rand, 0, 360));
      if (!canPlace(p.x, p.z, 3.5)) continue;
      const tank = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 14), metal);
      body.position.y = 2.1;
      body.castShadow = true;
      tank.add(body);
      for (let l = 0; l < 4; l++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), metal);
        const a = (l / 4) * Math.PI * 2;
        leg.position.set(Math.cos(a) * 0.9, 0.55, Math.sin(a) * 0.9);
        tank.add(leg);
      }
      tank.position.set(p.x, 0, p.z);
      scene.add(tank);
      occluders.push(tank);
      colliders.push({ x: p.x, z: p.z, r: 1.6 });
    }
    // Rooftop stair houses (옥상 계단실) and laundry lines give the rooftop real Seoul texture
    const houseAngles = [26, 148, 252];
    houseAngles.forEach((ang, hi) => {
      const hp = polar(28, ang);
      if (!canPlace(hp.x, hp.z, 5.5)) return;
      const house = createRooftopStairHouse();
      house.position.set(hp.x, 0, hp.z);
      house.rotation.y = Math.atan2(-hp.x, -hp.z);
      scene.add(house);
      occluders.push(house);
      colliders.push({ x: hp.x, z: hp.z, r: 3.5 });
      // Clothesline with pastel laundry next to each stair house
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xb8ccd8 });
      const pole1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), lineMat);
      pole1.position.set(hp.x + 4.5, 1.6, hp.z - 1.5);
      const pole2 = pole1.clone();
      pole2.position.set(hp.x + 4.5, 1.6, hp.z + 4.5);
      scene.add(pole1, pole2);
      const clothColors = [0xf0e6d8, 0x8cc8d8, 0xe6a59b, 0xb5d8b0];
      for (let c = 0; c < 4; c++) {
        const cloth = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 1.35),
          new THREE.MeshStandardMaterial({ color: clothColors[(c + hi) % 4], side: THREE.DoubleSide, roughness: 0.9 }),
        );
        cloth.position.set(hp.x + 4.5, 2.3, hp.z - 0.8 + c * 1.35);
        cloth.rotation.y = Math.PI / 2;
        scene.add(cloth);
      }
    });

    // Extra bright neon signboards on nearer parapets so they show in normal play camera
    const nearSigns = ["서점", "약국", "커피", "치킨", "포차", "빈대"];
    const nearColors = ["#f49ac1", "#74e0d0", "#ffc46b", "#ff7b68", "#8ee3ff", "#c3a6ff"];
    for (let ns = 0; ns < 8; ns++) {
      const ang = ns * 45 + 20;
      const sp = polar(40.5, ang);
      const st = makeSignTexture(nearSigns[ns % nearSigns.length], nearColors[ns % nearColors.length], "#142233");
      const board = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.55), new THREE.MeshBasicMaterial({ map: st, side: THREE.DoubleSide }));
      board.position.set(sp.x, 7.5 + (ns % 3) * 2.4, sp.z);
      board.rotation.y = Math.atan2(-sp.x, -sp.z);
      scene.add(board);
    }

    // Neon billboards on rooftop frames along the north skyline (visible from spawn)
    const billboards: [number, string, string][] = [
      [152, "서점", "#8ff0e0"],
      [198, "커피", "#ffb969"],
      [242, "약국", "#ff7d96"],
      [326, "여행", "#c2a6ff"],
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b3d4d, metalness: 0.6, roughness: 0.4 });
    for (const [ang, label, col] of billboards) {
      const bp = polar(32, ang);
      if (!canPlace(bp.x, bp.z, 3.5)) continue;
      const st = makeSignTexture(label, col, "#101d2b");
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 2.7, 0.22),
        new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.85, roughness: 0.4 }),
      );
      const bh = 7.8;
      board.position.set(bp.x, bh, bp.z);
      board.rotation.y = Math.atan2(-bp.x, -bp.z);
      scene.add(board);
      for (const off of [-2.4, 2.4]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, bh - 1.3, 6), frameMat);
        leg.position.set(bp.x + Math.cos(ang * Math.PI / 180) * off, (bh - 1.3) / 2, bp.z - Math.sin(ang * Math.PI / 180) * off);
        scene.add(leg);
      }
      colliders.push({ x: bp.x, z: bp.z, r: 1.6 });
    }

    // Distant Seoul Namsan-style tower on a dark hill silhouette
    const hill = new THREE.Mesh(new THREE.ConeGeometry(42, 24, 24), new THREE.MeshStandardMaterial({ color: 0x101d2c, roughness: 1 }));
    hill.position.set(-8, 8, -108);
    hill.scale.set(1.4, 1, 0.8);
    scene.add(hill);
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x5e7f96, emissive: 0x27485c, emissiveIntensity: 0.5, roughness: 0.5 });
    const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.8, 34, 12), towerMat);
    towerShaft.position.set(-8, 34, -108);
    scene.add(towerShaft);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.0, 3.4, 16), new THREE.MeshStandardMaterial({ color: 0x9fd8ea, emissive: 0x4ea8c8, emissiveIntensity: 1.1 }));
    deck.position.set(-8, 49, -108);
    scene.add(deck);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.55, 13, 8), towerMat);
    spire.position.set(-8, 56.5, -108);
    scene.add(spire);
    if (ctx) addGlowSprite(scene, ctx.glowTex, 0xff5b6e, 7, 63, 0.8).position.set(-8, 63, -108);

    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x4f8aa8, emissive: 0x1d3d52, emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.14, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 26; i++) {
      const p = polar(range(rand, 5, 39), range(rand, 0, 360));
      const pud = new THREE.Mesh(new THREE.CircleGeometry(range(rand, 1.2, 3.4), 24), puddleMat);
      pud.rotation.x = -Math.PI / 2;
      pud.scale.set(1.5, 0.8, 1);
      pud.position.set(p.x, 0.025, p.z);
      scene.add(pud);
    }
  } else {
    // Sunlit Korean neighborhood storefronts, utility poles & cables, vending machines, suitcases
    const palette = [0xd6b896, 0xaec4c7, 0xe8d2a8, 0xc7a98d, 0xdba895, 0xb5c6a6];
    const signs = ["문구", "세탁", "수리", "책방", "커피", "미용실", "빵집", "약국"];
    const awningColors = [0xd95f4b, 0x3c7a9c, 0xe2a63b, 0x4d8c68];
    for (let i = 0; i < 24; i++) {
      const a = i * (360 / 24);
      const p = polar(45, a);
      const w = 10.6;
      const h = range(rand, 8, 14);
      const mat = new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.88 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), mat);
      b.position.set(p.x, h / 2, p.z);
      b.rotation.y = -(a * Math.PI) / 180;
      b.castShadow = true;
      scene.add(b);
      const st = makeSignTexture(signs[i % signs.length], i % 2 ? "#d84832" : "#1e4768", "#fbf3e2");
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.05), new THREE.MeshBasicMaterial({ map: st }));
      const sp = polar(40.85, a);
      sign.position.set(sp.x, 4.6, sp.z);
      sign.rotation.y = Math.atan2(-sp.x, -sp.z);
      scene.add(sign);

      // Striped shop awning projecting over the sidewalk
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(6.4, 0.14, 2.5),
        new THREE.MeshStandardMaterial({ color: awningColors[i % 4], roughness: 0.8 }),
      );
      awning.position.set(p.x * (39.6 / 45), 3.4, p.z * (39.6 / 45));
      awning.rotation.y = Math.atan2(-p.x, -p.z);
      awning.rotateX(0.32);
      awning.castShadow = true;
      scene.add(awning);
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a5045, roughness: 0.9 });
    const polePositions: THREE.Vector3[] = [];
    for (let i = 0; i < 12; i++) {
      const p = polar(39.2, i * 30 + 10);
      polePositions.push(new THREE.Vector3(p.x, 0, p.z));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 12, 8), poleMat);
      pole.position.set(p.x, 6, p.z);
      pole.castShadow = true;
      scene.add(pole);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.16), poleMat);
      cross.position.set(p.x, 11, p.z);
      cross.rotation.y = -((i * 30 + 10) * Math.PI) / 180;
      scene.add(cross);
    }
    for (let i = 0; i < polePositions.length; i++) {
      const a = polePositions[i].clone().setY(11);
      const b = polePositions[(i + 1) % polePositions.length].clone().setY(11);
      const mid = a.clone().lerp(b, 0.5).setY(8.6);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.035, 4, false), poleMat));
    }

    const vendColors = [0xd9574b, 0x4a8ec2, 0xf0b34d];
    for (let i = 0; i < 12; i++) {
      const p = polar(range(rand, 18, 34), range(rand, 0, 360));
      if (!canPlace(p.x, p.z, 3.5)) continue;
      const vend = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 2.8, 1.2),
        new THREE.MeshStandardMaterial({ color: vendColors[i % 3], roughness: 0.45, metalness: 0.2 }),
      );
      vend.position.set(p.x, 1.4, p.z);
      vend.rotation.y = rand() * Math.PI;
      vend.castShadow = true;
      scene.add(vend);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), new THREE.MeshBasicMaterial({ color: 0xe8f8ff }));
      front.position.set(0, 0.4, 0.61);
      vend.add(front);
      colliders.push({ x: p.x, z: p.z, r: 1.3 });

      // Suitcases with paper name tags nearby
      const caseMat = new THREE.MeshStandardMaterial({ color: 0x7a5b43 + ((i % 3) * 0x12100), roughness: 0.8 });
      const suitcase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 0.42), caseMat);
      suitcase.position.set(p.x + 2.2, 0.43, p.z + 0.8);
      suitcase.rotation.y = i;
      suitcase.castShadow = true;
      scene.add(suitcase);
      occluders.push(vend);
    }

    // Leafy street trees cast deep summer shade
    for (let i = 0; i < 18; i++) {
      const p = polar(range(rand, 17, 33), i * 20 + 8);
      if (!canPlace(p.x, p.z, 3.2)) continue;
      const tree = createTree(book.seed + 500 + i, 0x66503b, 0x4c8a58, range(rand, 6, 8.5));
      tree.position.set(p.x, 0, p.z);
      scene.add(tree);
      occluders.push(tree);
      colliders.push({ x: p.x, z: p.z, r: 0.85 });
    }
  }
}

function makeAmbientPoints(count: number, color: number, size: number, ctx: BuildContext): { points: THREE.Points; positions: Float32Array } {
  const rand = mulberry32(count * 97 + 5);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = range(rand, -42, 42);
    positions[i * 3 + 1] = range(rand, 0.4, 20);
    positions[i * 3 + 2] = range(rand, -42, 42);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: ctx.glowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return { points: new THREE.Points(geo, mat), positions };
}

function makeRain(ctx: BuildContext): { lines: THREE.LineSegments; positions: Float32Array } {
  void ctx;
  const count = 650;
  const positions = new Float32Array(count * 6);
  const rand = mulberry32(555);
  for (let i = 0; i < count; i++) {
    const x = range(rand, -42, 42);
    const y = range(rand, 0, 32);
    const z = range(rand, -42, 42);
    positions[i * 6] = x;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x + 0.15;
    positions[i * 6 + 4] = y - 1.35;
    positions[i * 6 + 5] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return {
    lines: new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9bcde3, transparent: true, opacity: 0.42, depthWrite: false })),
    positions,
  };
}

export function buildBookWorld(id: BookId, savedActivated: [boolean, boolean, boolean], ctx: BuildContext): WorldScene {
  const book = getBook(id);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(book.skyColor);
  const fogDensity = book.id === "outside" ? 0.0085 : book.id === "vegetarian" ? 0.017 : book.fogDensity;
  const fog = new THREE.FogExp2(book.fogColor, fogDensity);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(
    book.id === "outside" ? 0xfff4dc : book.id === "farewell" ? 0xaac3ff : book.id === "summer" ? 0x98d4f2 : 0x96e8b4,
    book.id === "outside" ? 0x75664e : 0x162820,
    book.id === "outside" ? 1.28 : book.id === "vegetarian" ? 1.75 : 1.35,
  );
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(
    book.id === "outside" ? 0xffe4b5 : book.id === "farewell" ? 0xc4d8ff : book.id === "summer" ? 0xa8e0f5 : 0xc2ffd2,
    book.id === "outside" ? 2.3 : book.id === "vegetarian" ? 2.2 : 1.75,
  );
  sun.position.set(book.id === "outside" ? 28 : -22, 36, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.camera.far = 110;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  if (book.id === "outside") {
    makeMoon(scene, ctx, 0xfff2c9, new THREE.Vector3(55, 78, -95), 9);
  } else {
    makeStars(scene, book.seed);
    makeMoon(scene, ctx, book.id === "farewell" ? 0xe4eeff : 0xd8ffe4, new THREE.Vector3(-55, 68, -105), 7.5);
  }

  // Ground paper island
  const groundTex = makePaperTexture(
    book.id === "outside" ? "#c4b295" : book.id === "farewell" ? "#dce8f4" : book.id === "vegetarian" ? "#234c3c" : "#2b4456",
    book.seed,
    book.id === "farewell" ? "rgba(70,100,140,0.09)" : book.id === "outside" ? "rgba(90,70,45,0.09)" : "rgba(150,220,190,0.09)",
  );
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(46, 47, 1.2, 80),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: book.id === "summer" ? 0.55 : 0.92, metalness: book.id === "summer" ? 0.2 : 0.02 }),
  );
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  const occluders: THREE.Object3D[] = [];
  if (book.id === "outside") {
    // Crossroads asphalt avenues & crosswalks make the "long summer street" read immediately
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x666059, roughness: 0.9 });
    const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(11, 78), asphaltMat);
    roadNS.rotation.x = -Math.PI / 2;
    roadNS.position.y = 0.012;
    const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(78, 11), asphaltMat);
    roadEW.rotation.x = -Math.PI / 2;
    roadEW.position.y = 0.013;
    scene.add(roadNS, roadEW);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf5eedc });
    for (let i = -4; i <= 4; i += 2) {
      for (const side of [-1, 1]) {
        const c1 = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 4.2), stripeMat);
        c1.rotation.x = -Math.PI / 2;
        c1.position.set(i, 0.025, side * 9.2);
        scene.add(c1);
        const c2 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.95), stripeMat);
        c2.rotation.x = -Math.PI / 2;
        c2.position.set(side * 9.2, 0.026, i);
        scene.add(c2);
      }
    }
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xe6b84c });
    for (const off of [-38, -28, -18, 18, 28, 38]) {
      const l1 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 5), yellowLineMat);
      l1.rotation.x = -Math.PI / 2;
      l1.position.set(0, 0.025, off);
      const l2 = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.22), yellowLineMat);
      l2.rotation.x = -Math.PI / 2;
      l2.position.set(off, 0.026, 0);
      scene.add(l1, l2);
    }
  } else if (book.id === "vegetarian") {
    // Bioluminescent root veins spreading from the altar across the greenhouse floor
    const veinMat = new THREE.MeshStandardMaterial({ color: 0x74e59b, emissive: 0x3fc978, emissiveIntensity: 1.1, roughness: 0.45 });
    for (let v = 0; v < 18; v++) {
      const a = (v / 18) * Math.PI * 2 + 0.12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 4.2, 0.06, Math.sin(a) * 4.2),
        new THREE.Vector3(Math.cos(a + 0.14) * 13, 0.05, Math.sin(a + 0.14) * 13),
        new THREE.Vector3(Math.cos(a - 0.1) * 23, 0.05, Math.sin(a - 0.1) * 23),
        new THREE.Vector3(Math.cos(a) * 33, 0.05, Math.sin(a) * 33),
      ]);
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.065, 5, false), veinMat));
    }
    for (const r of [11, 21, 31]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.08, r + 0.08, 96),
        new THREE.MeshBasicMaterial({ color: 0x63d894, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      scene.add(ring);
    }
  }

  // Embedded open pages forming stepping-stone paths from spawn and altar toward targets
  const targetAngles = [335, 215, 85];
  const targetRadii = [20, 24, 25];
  const targetPositions = targetAngles.map((a, i) => polar(targetRadii[i], a));
  const pageMat = new THREE.MeshStandardMaterial({ color: book.id === "farewell" ? 0xf3f0e6 : 0xe9dec6, roughness: 0.88 });
  for (let t = 0; t < 3; t++) {
    const tp = targetPositions[t];
    for (let s = 1; s <= 7; s++) {
      const k = s / 8;
      const bend = Math.sin(k * Math.PI) * (t - 1) * 3.2;
      const x = tp.x * k + bend;
      const z = 22 + (tp.z - 22) * k;
      const page = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.7), pageMat);
      page.position.set(x, 0.02, z);
      page.rotation.y = -Math.atan2(tp.x, tp.z - 22) + (s % 2 ? 0.1 : -0.08);
      page.receiveShadow = true;
      scene.add(page);
    }
  }

  const colliders: { x: number; z: number; r: number }[] = [];
  const nodes: WorldNode[] = [];
  const contrails: THREE.Mesh[] = [];
  const targets: WorldNode[] = [];

  targetPositions.forEach((pos, i) => {
    const { node, contrail } = buildTargetVisual(book, i, pos, ctx);
    scene.add(node.group);
    if (contrail) {
      scene.add(contrail);
      contrails[i] = contrail;
    }
    colliders.push({ x: node.x, z: node.z, r: 1.8 });
    nodes.push(node);
    targets.push(node);
    setTargetActivated(node, savedActivated[i], true, book, contrail);
  });

  const anchorAngles = [12, 108, 194, 286];
  anchorAngles.forEach((a, i) => {
    const label = book.id === "farewell" ? "暖炉灯笼" : book.id === "outside" ? "冷泉蓝光" : book.id === "summer" ? "街角路灯" : "叶脉灯";
    const node = buildAnchor(i, polar(14, a), book.accentHex, label, ctx);
    scene.add(node.group);
    nodes.push(node);
  });

  const echoAngles = [52, 176, 266];
  const echoPositions = echoAngles.map((a, i) => polar(33.5, a + (i === 1 ? 4 : 0)));
  echoPositions.forEach((pos, i) => {
    const node = buildEchoNode(book, i, pos, ctx);
    scene.add(node.group);
    nodes.push(node);
    colliders.push({ x: pos.x, z: pos.z, r: 1.2 });
    if (book.id === "farewell") {
      const backDir = Math.atan2(pos.x, pos.z);
      const px = Math.sin(backDir) * 38.8;
      const pz = Math.cos(backDir) * 38.8;
      const pav = createHanokPavilion(0x222b3d, 0x6b3d2d, true);
      pav.position.set(px, 0, pz);
      pav.rotation.y = backDir;
      scene.add(pav);
      occluders.push(pav);
      colliders.push({ x: px, z: pz, r: 3.6 });
    }
  });

  const { solveGroup, node: altarNode } = addAltar(book, scene, ctx, colliders);
  nodes.push(altarNode);

  addPerimeterScenery(
    book,
    scene,
    colliders,
    [
      { x: 0, z: 24, r: 8 },
      ...targetPositions.map((p) => ({ x: p.x, z: p.z, r: 5 })),
      ...echoPositions.map((p) => ({ x: p.x, z: p.z, r: 4.5 })),
      ...anchorAngles.map((a) => ({ ...polar(14, a), r: 4 })),
    ],
    occluders,
    ctx,
  );

  const hazards: MistHazard[] = [42, 132, 236, 304].map((a, i) =>
    buildMistHazard(book, i, a, i % 2 === 0 ? 23 : 29, ctx),
  );
  for (const h of hazards) scene.add(h.group);

  // Ambient particles (snow for farewell, petals/pollen for others)
  const ambColor = book.id === "farewell" ? 0xeef6ff : book.id === "vegetarian" ? 0x9bf5b2 : book.id === "summer" ? 0x9fdcf2 : 0xfff2c4;
  const { points: ambientPoints, positions: ambientPositions } = makeAmbientPoints(
    book.id === "farewell" ? 950 : 260,
    ambColor,
    book.id === "farewell" ? 0.22 : 0.26,
    ctx,
  );
  ambientPoints.frustumCulled = false;
  scene.add(ambientPoints);

  let rainLines: THREE.LineSegments | undefined;
  let rainPositions: Float32Array | undefined;
  if (book.id === "summer") {
    const r = makeRain(ctx);
    rainLines = r.lines;
    rainPositions = r.positions;
    scene.add(rainLines);
  }

  // Ambient circling birds in farewell world
  const birds: { group: THREE.Group; phase: number; radius: number; height: number }[] = [];
  if (book.id === "farewell") {
    for (let i = 0; i < 7; i++) {
      const b = createBird(0xf7fbff);
      scene.add(b);
      birds.push({ group: b, phase: i * 0.9, radius: 13 + (i % 3) * 4, height: 11 + (i % 4) * 1.7 });
    }
  }

  let localTime = 0;
  const world: WorldScene = {
    key: id,
    scene,
    book,
    spawnX: 0,
    spawnZ: 24,
    boundRadius: book.id === "outside" ? 38.4 : 41.2,
    cameraRadiusLimit: book.id === "outside" ? 39.4 : 40.6,
    cameraOccluders: occluders,
    colliders,
    nodes,
    hazards,
    orbs: [],
    hemi,
    sun,
    fog,
    solveGroup,
    ambientPoints,
    ambientPositions,
    rainLines,
    rainPositions,
    contrails,
    birds,
    solved: false,
    update(dt, _time) {
      void _time;

      localTime += dt;
      let activeCount = 0;
      for (const t of targets) if (t.activated) activeCount++;
      // Gentle global brightening as more targets wake up
      const baseHemi = book.id === "outside" ? 1.2 : book.id === "vegetarian" ? 1.65 : 1.3;
      hemi.intensity = baseHemi + activeCount * (book.id === "outside" ? 0.04 : 0.08);

      for (const node of nodes) {
        if (node.kind === "target" && node.activated && node.anim < 1) {
          node.anim = Math.min(1, node.anim + dt * 0.85);
          const ease = 1 - Math.pow(1 - node.anim, 3);
          node.bloomGroup?.scale.setScalar(Math.max(0.001, ease));
          if (node.closedGroup) node.closedGroup.visible = node.anim < 0.7;
        }
        if (node.kind === "target") {
          if (node.light) node.light.intensity = node.activated ? 3.8 + Math.sin(localTime * 3 + (node.targetIndex ?? 0)) * 0.4 : 0;
          if (node.bloomGroup && node.activated) {
            node.bloomGroup.rotation.y = Math.sin(localTime * 0.4 + (node.targetIndex ?? 0)) * 0.06;
          }
        }
        if (node.kind === "echo") {
          const crane = node.group.children[1];
          if (crane) {
            crane.position.y = 2.2 + Math.sin(localTime * 2 + (node.echoIndex ?? 0) * 1.7) * 0.25;
            crane.rotation.y += dt * 0.45;
          }
        }
        if (node.ringMesh) {
          if (node.kind === "echo") (node.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(node.activated ? 0xffd27a : 0xa98ef5);
          const pulse = 1 + Math.sin(localTime * 2.2 + (node.targetIndex ?? 0)) * 0.045;
          node.ringMesh.scale.set(pulse, pulse, 1);
        }
      }

      // Mist / heat hazard drift and stun recovery
      for (const h of hazards) {
        if (h.stun > 0) h.stun = Math.max(0, h.stun - dt);
        const s = localTime * h.speed + h.phase;
        h.pushX *= Math.pow(0.08, dt);
        h.pushZ *= Math.pow(0.08, dt);
        h.posX = h.centerX + Math.cos(s) * h.orbitR + h.pushX;
        h.posZ = h.centerZ + Math.sin(s * 1.27) * h.orbitR * 0.62 + h.pushZ;
        h.group.position.set(h.posX, 0, h.posZ);
        const shrink = h.stun > 0 ? 0.42 : 1;
        const k = THREE.MathUtils.lerp(h.group.scale.x, shrink, Math.min(1, dt * 6));
        h.group.scale.set(k, k, k);
        h.coreMat.opacity = (0.3 + Math.sin(localTime * 1.8 + h.phase) * 0.06) * Math.max(0.15, k);
        h.ring.visible = h.stun <= 0;
      }

      // Ambient falling particles
      if (ambientPositions) {
        const isSnow = book.id === "farewell";
        const fallSpeed = isSnow ? 3.6 - activeCount * 0.45 : 0.8;
        for (let i = 0; i < ambientPositions.length; i += 3) {
          ambientPositions[i] += Math.sin(localTime * 0.5 + i) * dt * (isSnow ? 0.7 : 0.45);
          ambientPositions[i + 1] -= fallSpeed * dt;
          if (ambientPositions[i + 1] < 0.2) {
            ambientPositions[i + 1] = 20;
            if (isSnow) {
              ambientPositions[i] = ((i * 37.13) % 84) - 42;
              ambientPositions[i + 2] = ((i * 19.71) % 84) - 42;
            }
          }
          if (!isSnow && ambientPositions[i + 1] > 20.5) ambientPositions[i + 1] = 0.5;
          if (!isSnow) ambientPositions[i + 1] += dt * 1.1;
        }
        (ambientPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      if (rainPositions && rainLines) {
        for (let i = 0; i < rainPositions.length; i += 6) {
          rainPositions[i + 1] -= dt * 26;
          rainPositions[i + 4] -= dt * 26;
          if (rainPositions[i + 1] < 0) {
            const resetY = 26 + ((i * 13.7) % 8);
            rainPositions[i + 1] = resetY;
            rainPositions[i + 4] = resetY - 1.35;
          }
        }
        (rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (rainLines.material as THREE.LineBasicMaterial).opacity = Math.max(0.12, 0.44 - activeCount * 0.08);
      }

      for (const b of birds) {
        b.phase += dt * (0.25 + activeCount * 0.07);
        b.group.position.set(Math.cos(b.phase) * b.radius, b.height + Math.sin(localTime + b.phase) * 1.2, Math.sin(b.phase) * b.radius - 4);
        b.group.rotation.y = -b.phase;
        const flap = Math.sin(localTime * 8 + b.phase * 4) * 0.55;
        const wl = b.group.getObjectByName("wl");
        const wr = b.group.getObjectByName("wr");
        if (wl) wl.rotation.z = flap;
        if (wr) wr.rotation.z = -flap;
      }

      if (world.solved && solveGroup.visible) {
        solveGroup.rotation.y = Math.sin(localTime * 0.2) * 0.08;
      }
    },
    dispose() {
      disposeSceneGraph(scene, ctx.keepTextures);
    },
  };
  return world;
}

export function setTargetActivated(
  node: WorldNode,
  activated: boolean,
  instant: boolean,
  book: BookSpec,
  contrail?: THREE.Mesh,
): void {
  node.activated = activated;
  node.anim = activated && instant ? 1 : 0;
  if (node.closedGroup) node.closedGroup.visible = !activated;
  if (node.bloomGroup) {
    node.bloomGroup.visible = activated;
    node.bloomGroup.scale.setScalar(activated && instant ? 1 : 0.001);
  }
  if (node.marker) node.marker.visible = !activated;
  if (node.ringMesh) {
    (node.ringMesh.material as THREE.MeshBasicMaterial).opacity = activated ? 0.85 : 0.42;
    (node.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(activated ? book.glowHex : book.accentHex);
  }
  if (node.light) node.light.intensity = activated ? 4 : 0;
  if (contrail) {
    (contrail.material as THREE.MeshBasicMaterial).opacity = activated ? 0.72 : 0.07;
  }
}

export function spawnSyllableOrb(world: WorldScene, node: WorldNode, char: string, ctx: BuildContext): void {
  const sprite = hangulOrbSprite(char, world.book?.color ?? "#aaffcc");
  sprite.scale.set(2.6, 2.6, 1);
  sprite.position.set(node.x, 4.4, node.z);
  world.scene.add(sprite);
  void ctx;
  world.orbs.push({
    sprite,
    active: true,
    char,
    delay: 0.95,
    age: 0,
    vx: 0,
    vy: 1.4,
    vz: 0,
  });
}

export function buildLibraryWorld(ctx: BuildContext): WorldScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x09111f);
  const fog = new THREE.FogExp2(0x101b2e, 0.0085);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(0xb4c8f2, 0x4a3624, 1.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xc4d4ff, 2.1);
  sun.position.set(-16, 32, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -38;
  sun.shadow.camera.right = 38;
  sun.shadow.camera.top = 38;
  sun.shadow.camera.bottom = -38;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  makeStars(scene, 77, 700);
  makeMoon(scene, ctx, 0xdce9ff, new THREE.Vector3(65, 72, -120), 9);

  // Circular parquet floor with paper compass inlay
  const floorTex = makePaperTexture("#2c231d", 909, "rgba(215,175,110,0.12)");
  floorTex.repeat.set(6, 6);
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(35, 35.6, 0.8, 96),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.08 }),
  );
  floor.position.y = -0.4;
  floor.receiveShadow = true;
  scene.add(floor);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb68f50, metalness: 0.65, roughness: 0.35 });
  for (const r of [9.4, 26, 33.5]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, 96), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);
  }
  // Inlaid Korean four seasons characters on floor
  const seasons = ["봄", "여름", "가을", "겨울"];
  seasons.forEach((s, i) => {
    const sp = makeLabelSprite(s, "", "#d8b77a", "rgba(0,0,0,0)", 0.9);
    const p = polar(12.5, i * 90 + 45);
    sp.position.set(p.x, 0.4, p.z);
    // Ground flat label as plane instead so it lies on floor
    scene.remove(sp);
    const tex = (sp.material.map as THREE.Texture);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(p.x, 0.03, p.z);
    scene.add(plane);
    sp.material.dispose();
  });

  // Central sunken book dais and colossal open book with bookmark tree
  const daisMat = new THREE.MeshStandardMaterial({ color: 0x46362b, roughness: 0.7 });
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 0.55, 64), daisMat);
  dais.position.y = 0.275;
  dais.receiveShadow = true;
  scene.add(dais);
  const daisTrim = new THREE.Mesh(new THREE.TorusGeometry(8.3, 0.12, 10, 96), brassMat);
  daisTrim.rotation.x = Math.PI / 2;
  daisTrim.position.y = 0.55;
  scene.add(daisTrim);

  const centerBook = createOpenableBook(
    makeBookCoverTexture(BOOKS[0]),
    makePageTexture("서사의 밤", "#8d6b3d"),
    2.15,
  );
  centerBook.root.position.set(0, 0.56, 0);
  centerBook.setOpen(1);
  scene.add(centerBook.root);

  // Luminous bookmark tree rising from the giant book
  const grandTree = createGrandBookmarkTree(ctx);
  const tree = grandTree.group;
  tree.position.set(0, 0.85, 0);
  tree.scale.setScalar(0.86);
  scene.add(tree);
  addGlowSprite(scene, ctx.glowTex, 0xffcf87, 22, 12, 0.14);

  const bookmarkTags: { id: BookId; mesh: THREE.Object3D }[] = [];
  BOOKS.forEach((b, i) => {
    const tagGroup = new THREE.Group();
    const a = (i / BOOKS.length) * Math.PI * 2 + 0.5;
    const tagR = 5.0 + Math.floor(i / 8) * 1.6;
    tagGroup.position.set(Math.cos(a) * tagR, 11.2 + (i % 4) * 1.1, Math.sin(a) * tagR);
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 4.4, 0.08),
      new THREE.MeshStandardMaterial({ color: b.color, emissive: b.color, emissiveIntensity: 0.75, roughness: 0.4 }),
    );
    tagGroup.add(ribbon);
    addGlowSprite(tagGroup, ctx.glowTex, b.accentHex, 6, -1, 0.45);
    tagGroup.visible = false;
    scene.add(tagGroup);
    bookmarkTags.push({ id: b.id, mesh: tagGroup });
  });

  const centerLight = new THREE.PointLight(0xffcf88, 6.2, 42, 1.2);
  centerLight.position.set(0, 8.5, 0);
  scene.add(centerLight);

  const colliders: { x: number; z: number; r: number }[] = [{ x: 0, z: 0, r: 8.4 }];
  const libOccluders: THREE.Object3D[] = [];
  const nodes: WorldNode[] = [];

  // Archive tree interaction node just outside the dais
  const archiveMarker = makeLabelSprite("记忆书签树", "查看作家导读 · 终章", "#f0cf91", "rgba(24,18,12,0.74)", 0.85);
  archiveMarker.position.set(0, 4.5, 9.6);
  scene.add(archiveMarker);
  const archiveNode: WorldNode = {
    id: "library-archive",
    kind: "archive",
    x: 0,
    z: 10.2,
    hitRadius: 3.8,
    label: "记忆书签树 · 作家导读",
    sublabel: "打开书架导读，或完成终章",
    group: new THREE.Group(),
    activated: true,
    anim: 1,
    openedAt: 0,
  };
  nodes.push(archiveNode);

  // Four featured books on lecterns
  const placements: { id: BookId; angle: number; radius: number }[] = [
    { id: "vegetarian", angle: 52, radius: 15.8 },
    { id: "farewell", angle: 308, radius: 15.8 },
    { id: "summer", angle: 128, radius: 16.5 },
    { id: "outside", angle: 232, radius: 16.5 },
  ];
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4d3525, roughness: 0.62 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x2e2018, roughness: 0.78 });

  for (const pl of placements) {
    const b = getBook(pl.id);
    const p = polar(pl.radius, pl.angle);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(-p.x, -p.z); // face the center

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 0.45, 8), darkWood);
    base.position.y = 0.225;
    g.add(base);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 1.4, 8), woodMat);
    stem.position.y = 1.1;
    stem.castShadow = true;
    g.add(stem);
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 4.2), woodMat);
    top.position.y = 1.9;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const bk = createOpenableBook(makeBookCoverTexture(b), makePageTexture(b.titleKo, b.color), 0.72);
    bk.root.position.set(0, 2.04, 0);
    bk.setOpen(1);
    g.add(bk.root);
    g.userData.openableBook = bk as OpenableBook;

    const floorGlow = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 40),
      new THREE.MeshBasicMaterial({ color: b.accentHex, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.y = 0.04;
    g.add(floorGlow);
    const halo = makeRing(3.6, 0.15, b.accentHex, 0.75);
    g.add(halo);
    addGlowSprite(g, ctx.glowTex, b.accentHex, 10, 3.4, 0.32);

    const orbitGroup = new THREE.Group();
    orbitGroup.position.y = 3.35;
    b.syllables.forEach((sy, si) => {
      const os = hangulOrbSprite(sy.char, b.color);
      const oa = (si / 3) * Math.PI * 2;
      os.position.set(Math.cos(oa) * 2.35, Math.sin(si * 2) * 0.2, Math.sin(oa) * 2.35);
      os.scale.set(1.25, 1.25, 1);
      orbitGroup.add(os);
    });
    orbitGroup.userData.orbit = true;
    g.add(orbitGroup);
    g.userData.orbitGroup = orbitGroup;

    const marker = makeLabelSprite(`《${b.title}》`, `${b.author} · ${b.titleKo}`, b.color, "rgba(12,17,28,0.82)", 0.92);
    marker.position.y = 6.6;
    g.add(marker);

    tagInteractive(g, `library-book-${pl.id}`);
    scene.add(g);
    libOccluders.push(top);
    colliders.push({ x: p.x, z: p.z, r: 2.2 });
    nodes.push({
      id: `library-book-${pl.id}`,
      kind: "book",
      bookId: pl.id,
      x: p.x,
      z: p.z,
      hitRadius: 4.6,
      label: `《${b.title}》 · ${b.author}`,
      sublabel: b.introLine,
      group: g,
      marker,
      ringMesh: halo,
      activated: false,
      anim: 1,
      openedAt: 0,
    });
  }

  // Outer ring: twelve expanded literature lecterns around the hall
  const outerBooks = BOOKS.filter((b) => !["vegetarian", "farewell", "summer", "outside"].includes(b.id));
  outerBooks.forEach((b, idx) => {
    const p = polar(23.5, idx * 30 + 11);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(-p.x, -p.z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 0.42, 8), darkWood);
    base.position.y = 0.21;
    g.add(base);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 1.35, 8), woodMat);
    stem.position.y = 1.05;
    stem.castShadow = true;
    g.add(stem);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.2, 3.6), woodMat);
    top.position.y = 1.85;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const bk = createOpenableBook(makeBookCoverTexture(b), makePageTexture(b.titleKo, b.color), 0.62);
    bk.root.position.set(0, 1.98, 0);
    bk.setOpen(1);
    g.add(bk.root);
    g.userData.openableBook = bk as OpenableBook;

    const floorGlow = new THREE.Mesh(
      new THREE.CircleGeometry(3.8, 32),
      new THREE.MeshBasicMaterial({ color: b.accentHex, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.y = 0.04;
    g.add(floorGlow);
    const halo = makeRing(3.0, 0.12, b.accentHex, 0.68);
    g.add(halo);
    addGlowSprite(g, ctx.glowTex, b.accentHex, 8, 3.1, 0.26);

    const orbitGroup = new THREE.Group();
    orbitGroup.position.y = 3.05;
    b.syllables.forEach((sy, si) => {
      const os = hangulOrbSprite(sy.char, b.color);
      const oa = (si / 3) * Math.PI * 2;
      os.position.set(Math.cos(oa) * 2.05, Math.sin(si * 2) * 0.18, Math.sin(oa) * 2.05);
      os.scale.set(1.05, 1.05, 1);
      orbitGroup.add(os);
    });
    orbitGroup.userData.orbit = true;
    g.add(orbitGroup);
    g.userData.orbitGroup = orbitGroup;

    const marker = makeLabelSprite(`《${b.title}》`, `${b.author} · ${b.era ?? ""}`, b.color, "rgba(12,17,28,0.84)", 0.37);
    marker.position.y = 5.9;
    g.add(marker);

    tagInteractive(g, `library-book-${b.id}`);
    scene.add(g);
    libOccluders.push(top);
    colliders.push({ x: p.x, z: p.z, r: 2.0 });
    nodes.push({
      id: `library-book-${b.id}`,
      kind: "book",
      bookId: b.id,
      x: p.x,
      z: p.z,
      hitRadius: 4.3,
      label: `《${b.title}》 · ${b.author}`,
      sublabel: b.introLine,
      group: g,
      marker,
      ringMesh: halo,
      activated: false,
      anim: 1,
      openedAt: 0,
    });
  });

  // Paper cat librarian near the book tree (flavor + clickable guide)
  const catGroup = new THREE.Group();
  catGroup.position.set(-4.6, 0, 10.6);
  const catMat = new THREE.MeshStandardMaterial({ color: 0xf3e9d5, roughness: 0.8 });
  const catBody = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.25, 6), catMat);
  catBody.position.y = 0.62;
  catGroup.add(catBody);
  const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 8), catMat);
  catHead.position.y = 1.38;
  catGroup.add(catHead);
  for (const ex of [-0.24, 0.24]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 4), catMat);
    ear.position.set(ex, 1.76, 0);
    catGroup.add(ear);
  }
  const catEyeMat = new THREE.MeshBasicMaterial({ color: 0x1d2533 });
  for (const ex of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), catEyeMat);
    eye.position.set(ex, 1.42, 0.4);
    catGroup.add(eye);
  }
  scene.add(catGroup);
  const catMarker = makeLabelSprite("纸猫馆员", "按 E 问它该读哪本", "#f3e2bd", "rgba(22,18,14,0.7)", 0.56);
  catMarker.position.set(-4.6, 3.2, 10.6);
  scene.add(catMarker);
  tagInteractive(catGroup, "library-cat");
  nodes.push({
    id: "library-cat",
    kind: "archive",
    x: -4.6,
    z: 10.6,
    hitRadius: 3.5,
    label: "纸猫馆员 · 종이 고양이",
    sublabel: "让馆员为你推荐今晚的第一本书",
    group: catGroup,
    activated: true,
    anim: 1,
    openedAt: 0,
  });

  // Perimeter bookshelves with instanced books & arched windows
  const shelfWood = new THREE.MeshStandardMaterial({ color: 0x2b1f19, roughness: 0.8 });
  const bookGeo = new THREE.BoxGeometry(0.34, 1.35, 0.85);
  const bookMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const instBooks = new THREE.InstancedMesh(bookGeo, bookMat, 1400);
  const dummy = new THREE.Object3D();
  const bookColors = [0x7d3f35, 0x355f55, 0x3d4f73, 0x8b6c3d, 0x5a3f64, 0x9a8464, 0x273b47, 0xa8543f];
  const rand = mulberry32(4242);
  let bCount = 0;

  const bayCount = 28;
  const backIM = new THREE.InstancedMesh(new THREE.BoxGeometry(6.2, 15, 0.35), shelfWood, bayCount);
  const sideIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 15, 2.2), shelfWood, bayCount * 2);
  const boardIM = new THREE.InstancedMesh(new THREE.BoxGeometry(6.2, 0.16, 2.2), shelfWood, bayCount * 6);
  sideIM.castShadow = true;
  sideIM.receiveShadow = true;
  boardIM.receiveShadow = true;
  const bayDummy = new THREE.Object3D();
  const localM = new THREE.Matrix4();
  const worldM = new THREE.Matrix4();
  let sideCount = 0;
  let boardCount = 0;

  for (let bay = 0; bay < bayCount; bay++) {
    const angle = bay * (360 / bayCount);
    const p = polar(32.4, angle);
    const rotY = Math.atan2(-p.x, -p.z);
    bayDummy.position.set(p.x, 0, p.z);
    bayDummy.rotation.set(0, rotY, 0);
    bayDummy.scale.set(1, 1, 1);
    bayDummy.updateMatrix();
    const bayMatrix = bayDummy.matrix.clone();

    localM.makeTranslation(0, 7.5, -1.1);
    worldM.multiplyMatrices(bayMatrix, localM);
    backIM.setMatrixAt(bay, worldM);

    for (const sx of [-3.1, 3.1]) {
      localM.makeTranslation(sx, 7.5, 0);
      worldM.multiplyMatrices(bayMatrix, localM);
      sideIM.setMatrixAt(sideCount++, worldM);
    }
    for (let shelf = 0; shelf < 6; shelf++) {
      const sy = 0.6 + shelf * 2.4;
      localM.makeTranslation(0, sy, 0);
      worldM.multiplyMatrices(bayMatrix, localM);
      boardIM.setMatrixAt(boardCount++, worldM);
      for (let b = 0; b < 15; b++) {
        const lx = -2.65 + b * 0.38 + range(rand, -0.04, 0.04);
        const hScale = range(rand, 0.72, 1.2);
        dummy.position.set(
          p.x + Math.cos(rotY) * lx + Math.sin(rotY) * -0.15,
          sy + 0.68 * hScale,
          p.z - Math.sin(rotY) * lx + Math.cos(rotY) * -0.15,
        );
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        if (bCount < 1400) {
          instBooks.setMatrixAt(bCount, dummy.matrix);
          instBooks.setColorAt(bCount, new THREE.Color(bookColors[Math.floor(rand() * bookColors.length)]));
          bCount++;
        }
      }
    }
  }
  instBooks.count = bCount;
  instBooks.instanceMatrix.needsUpdate = true;
  if (instBooks.instanceColor) instBooks.instanceColor.needsUpdate = true;
  scene.add(backIM, sideIM, boardIM, instBooks);
  libOccluders.push(backIM, sideIM, boardIM);

  // Hanging paper lanterns & high coffered rings
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffe2b3, emissive: 0xffb65c, emissiveIntensity: 1.6, roughness: 0.6 });
  for (let i = 0; i < 16; i++) {
    const p = polar(i % 2 === 0 ? 15 : 25, i * 22.5);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), lanternMat);
    l.scale.y = 1.25;
    l.position.set(p.x, 13 + (i % 3) * 2.2, p.z);
    scene.add(l);
    addGlowSprite(l, ctx.glowTex, 0xffbe6b, 4.2, 0, 0.18);
  }
  for (const y of [18, 23]) {
    const domeRing = new THREE.Mesh(new THREE.TorusGeometry(y === 18 ? 31 : 23, 0.35, 10, 96), darkWood);
    domeRing.rotation.x = Math.PI / 2;
    domeRing.position.y = y;
    scene.add(domeRing);
  }

  const { points: ambientPoints, positions: ambientPositions } = makeAmbientPoints(240, 0xffdf9e, 0.2, ctx);
  ambientPoints.frustumCulled = false;
  scene.add(ambientPoints);

  let savedTime = 0;
  return {
    key: "library",
    scene,
    spawnX: 0,
    spawnZ: 16.2,
    boundRadius: 29.5,
    cameraRadiusLimit: 29.2,
    cameraOccluders: libOccluders,
    colliders,
    nodes,
    hazards: [],
    orbs: [],
    hemi,
    sun,
    fog,
    bookmarkTags,
    ambientPoints,
    ambientPositions,
    solved: false,
    update(dt, _time) {
      void _time;

      savedTime += dt;
      grandTree.canopySway.rotation.z = Math.sin(savedTime * 0.35) * 0.025;
      for (const node of nodes) {
        const og = node.group.userData?.orbitGroup as THREE.Object3D | undefined;
        if (og) og.rotation.y += dt * 0.42;
      }
      for (const t of bookmarkTags) {
        if (t.mesh.visible) t.mesh.rotation.z = Math.sin(savedTime * 1.2 + t.mesh.position.x) * 0.08;
      }
      for (const node of nodes) {
        if (node.kind === "book") {
          const halo = node.ringMesh;
          if (halo) {
            const k = 1 + Math.sin(savedTime * 2 + (node.bookId === "vegetarian" ? 0 : 1)) * 0.05;
            halo.scale.set(k, k, 1);
          }
        }
      }
      catGroup.rotation.y = Math.sin(savedTime * 0.6) * 0.18;
      if (ambientPositions) {
        for (let i = 0; i < ambientPositions.length; i += 3) {
          ambientPositions[i + 1] += dt * 0.35;
          ambientPositions[i] += Math.sin(savedTime * 0.3 + i) * dt * 0.2;
          if (ambientPositions[i + 1] > 18) ambientPositions[i + 1] = 0.5;
        }
        (ambientPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose() {
      disposeSceneGraph(scene, ctx.keepTextures);
    },
  };
}
