import * as THREE from "three";
import { getBook, type BookId, type BookSpec } from "./literature";
import { createBird, createOpenableBook, disposeSceneGraph, type OpenableBook } from "./models";
import { makeBookCoverTexture, makeLabelSprite, makePageTexture, makeSignTexture } from "./textures";
import { setTargetActivated } from "./worlds";
import { placeModel, type ModelName } from "./assets3d";
import { mulberry32, polar, range } from "./rng";
import type { BuildContext, MistHazard, WorldNode, WorldScene } from "./worldTypes";

const CORE_IDS = new Set<string>(["vegetarian", "farewell", "summer", "outside"]);

export function isExpandedBookId(id: string): id is BookId {
  return !CORE_IDS.has(id) && id !== "library";
}

function tagInteractive(root: THREE.Object3D, nodeId: string): void {
  root.userData.nodeId = nodeId;
  root.traverse((o) => {
    o.userData.nodeId = nodeId;
  });
}

function makeRing(radius: number, width: number, color: number, opacity = 0.6): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.05, radius - width), radius, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.065;
  return m;
}

function makeGlow(parent: THREE.Object3D, tex: THREE.Texture, color: number, size: number, y: number, opacity = 0.55): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  s.scale.set(size, size, 1);
  s.position.y = y;
  parent.add(s);
  return s;
}

function stdMat(color: number | string, roughness = 0.7, metalness = 0.05, emissive?: number | string, emissiveIntensity = 0.5): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
  });
}

function glowBasic(color: number | string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color });
}


/** Procedural albedo texture so terrain & masonry never render as flat plastic. */
function makeGroundTexture(baseHex: number, kind: "grass" | "stone" | "water" | "ink" | "cobble"): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext("2d")!;
  const base = new THREE.Color(baseHex);
  // Lift very dark albedos slightly so surface grain survives ACES tone mapping
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  base.setHSL(hsl.h, hsl.s, Math.min(0.62, hsl.l + (hsl.l < 0.22 ? 0.075 : 0.035)));
  g.fillStyle = base.getStyle();
  g.fillRect(0, 0, 256, 256);

  let seed = Math.floor(baseHex * 7) + kind.length * 131 + 17;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (kind === "cobble" || kind === "stone") {
    const bw = kind === "cobble" ? 32 : 64;
    const bh = kind === "cobble" ? 16 : 32;
    for (let row = 0; row < 256 / bh; row++) {
      const offset = (row % 2) * (bw / 2);
      for (let col = -1; col <= 256 / bw; col++) {
        const x = col * bw + offset;
        const y = row * bh;
        const v = rand() * 0.12;
        g.fillStyle = `rgba(255,250,238,${v})`;
        g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        g.strokeStyle = "rgba(12,16,24,0.32)";
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
  } else if (kind === "water") {
    for (let i = 0; i < 70; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      g.strokeStyle = `rgba(160,245,255,${0.06 + rand() * 0.1})`;
      g.lineWidth = 1 + rand() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + 14, y - 5, x + 28, y + 5, x + 46, y);
      g.stroke();
    }
  } else {
    // Organic grass / ink-earth mottling and blade strokes
    for (let i = 0; i < 110; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 8 + rand() * 26;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rand() > 0.5 ? "rgba(235,220,170,0.07)" : "rgba(8,14,18,0.09)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      g.strokeStyle = rand() > 0.45 ? "rgba(215,230,190,0.11)" : "rgba(10,18,16,0.14)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 3, y - 3 - rand() * 4);
      g.stroke();
    }
    if (kind === "ink") {
      g.strokeStyle = "rgba(200,220,250,0.045)";
      for (let y = 12; y < 256; y += 18) {
        g.beginPath();
        g.moveTo(8, y);
        g.lineTo(248, y);
        g.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === "cobble" ? 14 : kind === "stone" ? 12 : 13, kind === "cobble" ? 14 : kind === "stone" ? 12 : 13);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBrickTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#5f5a52";
  g.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 5; col++) {
      const x = col * 32 + off;
      const y = row * 16;
      const tone = 118 + ((row * 13 + col * 7) % 28);
      g.fillStyle = `rgb(${tone},${tone - 7},${tone - 16})`;
      g.fillRect(x + 2, y + 2, 28, 12);
      g.fillStyle = "rgba(255,245,225,0.08)";
      g.fillRect(x + 2, y + 2, 28, 2);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.6, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBlossomTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext("2d")!;
  g.clearRect(0, 0, 128, 128);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
    const cx = 64 + Math.cos(a) * 27;
    const cy = 64 + Math.sin(a) * 27;
    const grad = g.createRadialGradient(cx, cy, 3, cx, cy, 30);
    grad.addColorStop(0, "#fff0f6");
    grad.addColorStop(0.55, "#ffffff");
    grad.addColorStop(1, "#e8c6d8");
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(cx, cy, 26, 22, a, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#ffe28a";
  g.beginPath();
  g.arc(64, 64, 11, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addInvisibleOccluder(scene: THREE.Scene, occluders: THREE.Object3D[], x: number, y: number, z: number, w: number, h: number, d: number, ry = 0): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  scene.add(m);
  occluders.push(m);
}

function addWalkThroughMoonGate(scene: THREE.Scene, colliders: { x: number; z: number; r: number }[], x: number, z: number, scale: number, rotY: number): void {
  scene.add(placeModel("moon_gate", { x, y: 0, z, scale, rotY }));
  for (const side of [-1, 1]) {
    const lx = side * 4.3 * scale;
    colliders.push({ x: x + Math.cos(rotY) * lx, z: z - Math.sin(rotY) * lx, r: 1.25 * scale });
  }
}

/** Shared wind vertex-sway uniform so flower/wheat/flag fields ripple on GPU at zero CPU cost. */
interface WindSystem {
  uniform: { value: number };
  apply: (mat: THREE.MeshStandardMaterial, strength: number, height: number) => void;
}

function makeWindSystem(): WindSystem {
  const uniform = { value: 0 };
  return {
    uniform,
    apply(mat, strength, height) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = uniform;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
          .replace(
            "#include <begin_vertex>",
            [
              "#include <begin_vertex>",
              "#ifdef USE_INSTANCING",
              "float wx = instanceMatrix[3].x;",
              "float wz = instanceMatrix[3].z;",
              "float hFactor = clamp(position.y / " + height.toFixed(3) + ", 0.0, 2.0);",
              "float sway = sin(uWindTime * 1.7 + wx * 0.28 + wz * 0.21) * " + strength.toFixed(3) + " * hFactor;",
              "float sway2 = cos(uWindTime * 1.25 + wx * 0.19 - wz * 0.31) * " + (strength * 0.6).toFixed(3) + " * hFactor;",
              "transformed.x += sway;",
              "transformed.z += sway2;",
              "#endif",
            ].join("\n"),
          );
      };
      mat.customProgramCacheKey = () => `wind-${strength.toFixed(3)}-${height.toFixed(3)}`;
    },
  };
}

function buildMistHazardLocal(book: BookSpec, index: number, angleDeg: number, radius: number, ctx: BuildContext): MistHazard {
  const p = polar(radius, angleDeg);
  const group = new THREE.Group();
  group.position.set(p.x, 0, p.z);
  const hex = book.id === "shower" ? 0x2f4650 : book.id === "plaza" ? 0x2a303c : 0x211833;
  const coreMat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.36, depthWrite: false });
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(2.15 - k * 0.2, 14, 10), coreMat);
    m.position.set(Math.cos(k * 1.9) * 1.5, 1.4 + k * 0.6, Math.sin(k * 1.9) * 1.5);
    m.scale.y = 0.72;
    group.add(m);
  }
  makeGlow(group, ctx.glowTex, 0x6b4d9e, 9, 2.2, 0.2);
  const ring = makeRing(4.3, 0.16, 0x9b7ae0, 0.42);
  group.add(ring);
  return {
    group,
    coreMat,
    ring,
    centerX: p.x,
    centerZ: p.z,
    orbitR: 4.6 + index * 1.1,
    phase: index * 1.7,
    speed: 0.1 + index * 0.017,
    posX: p.x,
    posZ: p.z,
    radius: 4.2,
    stun: 0,
    pushX: 0,
    pushZ: 0,
  };
}

/** Build closed & bloom sculptures specific to each of the 12 worlds. */
function populateTargetSculpture(
  id: BookId,
  index: number,
  closed: THREE.Group,
  bloom: THREE.Group,
  book: BookSpec,
  ctx: BuildContext,
): void {
  const accent = book.accentHex;
  const glow = book.glowHex;
  const petalGeo = new THREE.SphereGeometry(1, 14, 10);
  const makeFlower = (parent: THREE.Group, radius: number, petalCount: number, pColor: number, cColor: number, closedBud: boolean) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.2, 8), stdMat(0x3c6b4c, 0.8));
    stem.position.y = 1.4;
    parent.add(stem);
    if (closedBud) {
      const bud = new THREE.Mesh(petalGeo, stdMat(pColor, 0.55, 0.05, pColor, 0.15));
      bud.scale.set(0.65, 1.1, 0.65);
      bud.position.y = 3.0;
      parent.add(bud);
      return;
    }
    const head = new THREE.Group();
    head.position.y = 3.2;
    for (let p = 0; p < petalCount; p++) {
      const a = (p / petalCount) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, stdMat(pColor, 0.42, 0.08, pColor, 0.45));
      petal.scale.set(radius * 0.42, 0.16, radius * 0.88);
      petal.position.set(Math.sin(a) * radius * 0.62, 0, Math.cos(a) * radius * 0.62);
      petal.rotation.y = a;
      petal.rotation.x = 0.22;
      head.add(petal);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, 14, 10), glowBasic(cColor));
    center.position.y = 0.2;
    head.add(center);
    parent.add(head);
    makeGlow(parent, ctx.glowTex, cColor, radius * 4.2, 3.4, 0.38);
  };

  switch (id) {
    case "chunhyang": {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 3.4, 8), stdMat(0x5a3724, 0.7));
      post.position.y = 1.8;
      closed.add(post);
      const cage = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), stdMat(0x3d2a28, 0.6, 0.3, accent, 0.12));
      cage.scale.y = 1.3;
      cage.position.y = 3.6;
      closed.add(cage);
      makeFlower(bloom, 2.1, 10, 0xf5a8c8, glow, false);
      const drum = placeModel("pansori_drum", { x: 1.9, y: 0.4, z: -1.2, scale: 0.85, rotY: -0.6 });
      bloom.add(drum);
      break;
    }
    case "simcheong": {
      const shellMat = stdMat(0x4f7890, 0.45, 0.25);
      const l = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
      l.position.y = 1.1;
      l.rotation.z = 0.6;
      const r = l.clone();
      r.rotation.z = -2.5;
      r.position.y = 1.8;
      closed.add(l, r);
      makeFlower(bloom, 2.6, 12, 0xf6d573, 0xb8f8ff, false);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.72, 20, 16), glowBasic(0xd8fcff));
      pearl.position.set(0, 5.2, 0);
      bloom.add(pearl);
      makeGlow(bloom, ctx.glowTex, 0x9ef3ff, 9, 5.2, 0.55);
      break;
    }
    case "honggildong": {
      const sealStone = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 1.8), stdMat(0x4b5e58, 0.8, 0.15));
      sealStone.position.y = 1.7;
      const hat = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.85, 12), stdMat(0x8a7b52, 0.85));
      hat.position.y = 3.4;
      closed.add(sealStone, hat);
      const seal = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 2.0), stdMat(0x65d6b0, 0.3, 0.55, 0x3ac795, 0.55));
      seal.position.y = 4.1;
      const dragon = new THREE.Mesh(new THREE.TorusKnotGeometry(0.65, 0.2, 64, 8), stdMat(0xf2cf7e, 0.3, 0.7, 0xd8a950, 0.4));
      dragon.position.y = 5.6;
      bloom.add(seal, dragon);
      const cloudRing = makeRing(2.6, 0.35, 0xbfffe8, 0.55);
      cloudRing.position.y = 1.2;
      bloom.add(cloudRing);
      break;
    }
    case "yeolha": {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 4.4, 8), stdMat(0x4d3322, 0.8));
      post.position.y = 2.5;
      const unlit = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 1.1, 8), stdMat(0x7a5b3e, 0.85));
      unlit.position.y = 4.2;
      closed.add(post, unlit);
      for (const dx of [-1.5, 0, 1.5]) {
        const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.8, 8), stdMat(0x4d2d1d, 0.7));
        lp.position.set(dx, 2.6, 0);
        const lan = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), stdMat(0xffb35c, 0.4, 0.05, 0xff6e2a, 1.8));
        lan.scale.y = 1.3;
        lan.position.set(dx, 4.7, 0);
        bloom.add(lp, lan);
        makeGlow(bloom, ctx.glowTex, 0xffaa55, 4.5, 4.7, 0.35).position.x = dx;
      }
      break;
    }
    case "mujung": {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 3.2, 12), stdMat(0x3a3444, 0.6, 0.35));
      body.position.y = 1.9;
      closed.add(body);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.3, 32), stdMat(0xf0dcb4, 0.35, 0.4, 0xffd27a, 1.2));
      face.rotation.x = Math.PI / 2;
      face.position.set(0, 4.4, 0.2);
      const clockRing = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.13, 12, 40), stdMat(0xd6a75a, 0.3, 0.75, 0xd6a75a, 0.4));
      clockRing.position.set(0, 4.4, 0.32);
      const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.06), stdMat(0x2a2230, 0.5));
      hand1.position.set(0, 4.8, 0.4);
      const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.06), stdMat(0x2a2230, 0.5));
      hand2.position.set(0.32, 4.4, 0.4);
      const suitcase = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.65), stdMat(0x8f5c36, 0.7, 0.1, 0x8f5c36, 0.15));
      suitcase.position.set(1.6, 0.95, 0.6);
      bloom.add(face, clockRing, hand1, hand2, suitcase);
      makeGlow(bloom, ctx.glowTex, 0xffcf87, 8, 4.4, 0.35);
      break;
    }
    case "wings": {
      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.7, 2.4, 16),
        new THREE.MeshStandardMaterial({ color: 0xd8e8f2, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.2 }),
      );
      bottle.position.y = 1.7;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 14), stdMat(0x556070, 0.4, 0.7));
      cap.position.y = 3.1;
      closed.add(bottle, cap);
      const featherMat = stdMat(0xd8e9f6, 0.3, 0.6, 0x8cc8ff, 0.45);
      for (const side of [-1, 1]) {
        for (let f = 0; f < 8; f++) {
          const feather = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.8 + f * 0.28, 0.14), featherMat);
          const a = side * (0.35 + f * 0.13);
          feather.position.set(side * (1.0 + f * 0.38), 3.4 + f * 0.24, 0);
          feather.rotation.z = -a;
          bloom.add(feather);
        }
      }
      const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), glowBasic(0xffe7a8));
      coreOrb.position.y = 3.4;
      bloom.add(coreOrb);
      makeGlow(bloom, ctx.glowTex, 0x9ed4ff, 11, 4.2, 0.42);
      break;
    }
    case "azalea":
      makeFlower(closed, 1.5, 5, 0xb85c8a, glow, true);
      makeFlower(bloom, 2.8, 5, 0xf46fa4, 0xffe89a, false);
      for (let k = 0; k < 3; k++) {
        const mini = new THREE.Group();
        const a = (k / 3) * Math.PI * 2;
        mini.position.set(Math.cos(a) * 2.5, -0.6 + k * 0.25, Math.sin(a) * 2.5);
        mini.scale.setScalar(0.48);
        makeFlower(mini, 2.2, 5, 0xff9ec2, 0xffe89a, false);
        bloom.add(mini);
      }
      break;
    case "stars": {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.9, 2.8, 10), stdMat(0x3b4b68, 0.5, 0.4));
      stand.position.y = 1.6;
      closed.add(stand);
      const ringMat = stdMat(0xd8b56a, 0.28, 0.8, 0xd8b56a, 0.5);
      for (let r = 0; r < 3; r++) {
        const tor = new THREE.Mesh(new THREE.TorusGeometry(1.5 + r * 0.55, 0.07, 10, 56), ringMat);
        tor.position.y = 4.4;
        tor.rotation.set(r * 0.75, r * 1.05, r * 0.4);
        bloom.add(tor);
      }
      const starCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), glowBasic(0xeef6ff));
      starCore.position.y = 4.4;
      bloom.add(starCore);
      makeGlow(bloom, ctx.glowTex, 0xa8d0ff, 11, 4.4, 0.5);
      break;
    }
    case "buckwheat": {
      for (let s = 0; s < 7; s++) {
        const a = (s / 7) * Math.PI * 2;
        const r = s === 0 ? 0 : 1.2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const h = 3.2 + (s % 3) * 0.45;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, h, 6), stdMat(0x52735e, 0.8));
        stem.position.set(x, h / 2 + 0.4, z);
        bloom.add(stem);
        const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), stdMat(0xf6f7f0, 0.55, 0.02, 0xffffff, 0.85));
        head.scale.y = 0.85;
        head.position.set(x, h + 0.5, z);
        bloom.add(head);
      }
      makeGlow(bloom, ctx.glowTex, 0xffffff, 11, 4.2, 0.4);
      break;
    }
    case "shower": {
      const furled = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 10), stdMat(0x7d8a85, 0.7));
      furled.position.y = 2.2;
      furled.rotation.z = Math.PI;
      closed.add(furled);
      const canopyColors = [0xf7b2c8, 0xffe08a, 0x9fdcf5, 0xc8f0c2];
      const can = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 1.25, 8, 1, true),
        stdMat(canopyColors[index % canopyColors.length], 0.4, 0.05, canopyColors[index % canopyColors.length], 0.35),
      );
      (can.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      can.position.set(0, 4.7, 0);
      can.rotation.z = 0.12;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 8), stdMat(0x594433, 0.5, 0.3));
      shaft.position.set(0, 3.3, 0);
      bloom.add(can, shaft);
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2;
        const peb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowBasic(0xf6fbff));
        peb.scale.set(1.3, 0.65, 1);
        peb.position.set(Math.cos(a) * 2.3, 1.25, Math.sin(a) * 2.3);
        bloom.add(peb);
      }
      makeGlow(bloom, ctx.glowTex, 0xfff3c8, 10, 4.4, 0.38);
      break;
    }
    case "plaza": {
      const mono = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.6, 1.1), stdMat(0x39404c, 0.85, 0.2));
      mono.position.y = 2.5;
      closed.add(mono);
      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.05, 7.2, 4), stdMat(0xe9edf2, 0.4, 0.2, 0xcfdbe8, 0.35));
      obelisk.position.y = 4.1;
      obelisk.rotation.y = Math.PI / 4;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.09, 10, 64), glowBasic(0xffffff));
      halo.position.y = 8.2;
      halo.rotation.x = Math.PI / 2.3;
      bloom.add(obelisk, halo);
      makeGlow(bloom, ctx.glowTex, 0xffffff, 10, 7.8, 0.4);
      break;
    }
    case "ball": {
      const rusty = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), stdMat(0x5e3a28, 0.85, 0.4));
      rusty.position.y = 1.4;
      closed.add(rusty);
      const colors = [0x7de6ff, 0xffd27a, 0xff9ec4];
      const big = new THREE.Mesh(new THREE.SphereGeometry(2.0, 28, 20), glowBasic(colors[index % colors.length]));
      big.position.y = 5.4;
      bloom.add(big);
      makeGlow(bloom, ctx.glowTex, colors[index % colors.length], 15, 5.4, 0.5);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), glowBasic(colors[(k + 1) % colors.length]));
        s.position.set(Math.cos(a) * 3.1, 3.4 + k * 0.8, Math.sin(a) * 3.1);
        bloom.add(s);
      }
      break;
    }
    default:
      break;
  }
}

function buildTargetNodeLocal(
  book: BookSpec,
  index: number,
  pos: { x: number; z: number },
  saved: boolean,
  ctx: BuildContext,
  colliders: { x: number; z: number; r: number }[],
  scene: THREE.Scene,
): { node: WorldNode; contrail: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const tSpec = book.targets[index];

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.65, 1.95, 0.42, 12),
    stdMat(book.id === "plaza" ? 0x59626e : 0x35413f, 0.82, 0.12),
  );
  plinth.position.y = 0.21;
  plinth.receiveShadow = true;
  group.add(plinth);

  const ringMesh = makeRing(3.0, 0.16, book.accentHex, 0.48);
  group.add(ringMesh);

  const closedGroup = new THREE.Group();
  const bloomGroup = new THREE.Group();
  group.add(closedGroup, bloomGroup);
  populateTargetSculpture(book.id, index, closedGroup, bloomGroup, book, ctx);

  const guideBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 1.05, 17, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: book.accentHex,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  guideBeam.position.y = 8.5;
  group.add(guideBeam);

  const light = new THREE.PointLight(book.glowHex, 0, 24, 1.5);
  light.position.set(0, 4.6, 0);
  group.add(light);

  const marker = makeLabelSprite(tSpec.name, book.targetVerb, book.color, "rgba(12,17,28,0.8)", 0.88);
  marker.position.y = 8.6;
  group.add(marker);

  tagInteractive(group, `${book.id}-target-${index}`);
  scene.add(group);

  // Contrail to altar: curved glowing tube from target to near-center
  const start = new THREE.Vector3(pos.x, 3.6, pos.z);
  const mid = new THREE.Vector3(pos.x * 0.52, 6.2, pos.z * 0.52 - 2);
  const end = new THREE.Vector3(0, 3.2, 0);
  const curve = new THREE.CatmullRomCurve3([start, mid, end]);
  const contrail = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 36, 0.12, 6, false),
    new THREE.MeshBasicMaterial({
      color: book.glowHex,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(contrail);

  const node: WorldNode = {
    id: `${book.id}-target-${index}`,
    kind: "target",
    targetIndex: index,
    x: pos.x,
    z: pos.z,
    hitRadius: 3.6,
    label: tSpec.name,
    sublabel: tSpec.prompt,
    group,
    closedGroup,
    bloomGroup,
    ringMesh,
    marker,
    light,
    activated: false,
    anim: 1,
    openedAt: 0,
  };
  setTargetActivated(node, saved, true, book, contrail);
  colliders.push({ x: pos.x, z: pos.z, r: 1.85 });
  return { node, contrail };
}

function buildAnchorNodeLocal(book: BookSpec, index: number, pos: { x: number; z: number }, ctx: BuildContext, scene: THREE.Scene): WorldNode {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 0.5, 8), stdMat(0x3b342c, 0.8));
  base.position.y = 0.25;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.4, 8), stdMat(0x4f4233, 0.6, 0.4));
  pole.position.y = 1.9;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), stdMat(0xffe2ad, 0.3, 0.05, 0xffc66e, 2.4));
  bulb.position.y = 3.65;
  group.add(base, pole, bulb);
  makeGlow(group, ctx.glowTex, 0xffca7a, 6.5, 3.65, 0.5);
  group.add(makeRing(5.0, 0.1, book.glowHex, 0.25));
  group.add(makeRing(1.1, 0.12, book.glowHex, 0.45));
  const marker = makeLabelSprite("回灯柱", "灯火补给 · 安全区", "#ffe0a3", "rgba(24,18,10,0.68)", 0.58);
  marker.position.y = 5.4;
  group.add(marker);
  tagInteractive(group, `anchor-${index}`);
  scene.add(group);
  return {
    id: `anchor-${index}`,
    kind: "anchor",
    x: pos.x,
    z: pos.z,
    hitRadius: 5.2,
    label: "回灯柱",
    sublabel: "暖光正在补充你的灯火",
    group,
    activated: true,
    anim: 1,
    openedAt: 0,
  };
}

function buildEchoNodeLocal(book: BookSpec, index: number, pos: { x: number; z: number }, ctx: BuildContext, scene: THREE.Scene): WorldNode {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.35, 0.9, 7), stdMat(0x2e3749, 0.85));
  stone.position.y = 0.45;
  group.add(stone);

  // children[1] MUST be the floating object (world.update bobs & rotates children[1], matching core worlds)
  const floatWrap = new THREE.Group();
  floatWrap.position.y = 2.2;
  const bk = createOpenableBook(makeBookCoverTexture(book), makePageTexture(book.titleKo, book.color), 0.48);
  bk.setOpen(1);
  floatWrap.add(bk.root);
  const starGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowBasic(book.glowHex));
  starGem.position.y = 1.35;
  floatWrap.add(starGem);
  group.add(floatWrap);

  const echoRing = makeRing(2.1, 0.1, 0xa98ef5, 0.65);
  group.add(echoRing);
  makeGlow(group, ctx.glowTex, 0x9e86ff, 6.5, 2.2, 0.35);
  const marker = makeLabelSprite("回声", book.echoes[index].title, "#d7c8ff", "rgba(20,15,38,0.72)", 0.58);
  marker.position.y = 4.6;
  group.add(marker);
  tagInteractive(group, `${book.id}-echo-${index}`);
  scene.add(group);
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

function buildAltarLocal(book: BookSpec, scene: THREE.Scene, ctx: BuildContext, colliders: { x: number; z: number; r: number }[]): { solveGroup: THREE.Group; node: WorldNode } {
  const group = new THREE.Group();
  const daisMat = stdMat(book.id === "plaza" ? 0x6c7582 : 0x28323e, 0.76, 0.16);
  const trimMat = stdMat(0xc9a45e, 0.34, 0.72, book.accentHex, 0.14);
  const standMat = stdMat(0x3b2a20, 0.62, 0.18);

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

  for (let i = 0; i < 3; i++) {
    const a = ((180 + (i - 1) * 34) * Math.PI) / 180;
    const px = Math.sin(a) * 4.5;
    const pz = Math.cos(a) * 4.5;
    const stele = new THREE.Group();
    stele.position.set(px, 0, pz);
    stele.rotation.y = Math.atan2(-px, -pz);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.8, 8), standMat);
    foot.position.y = 0.4;
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.22), stdMat(0x1d2736, 0.4, 0.45, book.accentHex, 0.38));
    tablet.position.y = 1.75;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.32), trimMat);
    cap.position.y = 2.85;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), stdMat(book.color, 0.2, 0.2, book.glowHex, 1.6));
    gem.position.y = 3.45;
    stele.add(foot, tablet, cap, gem);
    makeGlow(stele, ctx.glowTex, book.glowHex, 3.4, 3.4, 0.32);
    group.add(stele);

    const slot = makeRing(0.65, 0.09, book.accentHex, 0.65);
    slot.position.set((i - 1) * 1.7, 0.9, 2.55);
    group.add(slot);
  }

  makeGlow(group, ctx.glowTex, book.accentHex, 11, 2.4, 0.22);
  const marker = makeLabelSprite("句读之页", "集齐三枚韩字后在此拼合词语", book.color, "rgba(14,18,28,0.8)", 0.66);
  marker.position.set(0, 5.5, -1.5);
  group.add(marker);
  group.add(makeRing(6.4, 0.08, book.accentHex, 0.28));
  scene.add(group);
  colliders.push({ x: 0, z: 0, r: 4.1 });

  const solveGroup = new THREE.Group();
  solveGroup.visible = false;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.25, 14, 72), stdMat(book.accentHex, 0.3, 0.4, book.glowHex, 1.8));
  halo.position.set(0, 12, -6);
  solveGroup.add(halo);
  makeGlow(solveGroup, ctx.glowTex, book.glowHex, 28, 12, 0.45).position.z = -6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowBasic(book.glowHex));
    spark.position.set(Math.cos(a) * 8.5, 12 + Math.sin(a * 2) * 2, -6 + Math.sin(a) * 8.5);
    solveGroup.add(spark);
  }
  scene.add(solveGroup);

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
  return { solveGroup, node };
}

function addAmbientLocal(scene: THREE.Scene, count: number, color: number, size: number, ctx: BuildContext, seed: number): { points: THREE.Points; positions: Float32Array } {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = range(rand, -42, 42);
    positions[i * 3 + 1] = range(rand, 0.4, 22);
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
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  return { points, positions };
}

function addSkyStars(scene: THREE.Scene, count: number, seed: number, color = 0xdce8ff, size = 0.85): void {
  const rand = mulberry32(seed);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const elev = range(rand, 0.12, 1.48);
    const r = 158;
    arr[i * 3] = Math.cos(a) * Math.cos(elev) * r;
    arr[i * 3 + 1] = Math.sin(elev) * r;
    arr[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false, fog: false })));
}

function addMoonDisc(scene: THREE.Scene, ctx: BuildContext, color: number, x: number, y: number, z: number, radius: number): THREE.Mesh {
  const moon = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshBasicMaterial({ color, fog: false }));
  moon.position.set(x, y, z);
  scene.add(moon);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: ctx.glowTex, color, transparent: true, opacity: 0.36, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
  );
  halo.scale.set(radius * 6.5, radius * 6.5, 1);
  moon.add(halo);
  return moon;
}


interface AnimRefs {
  birds: { group: THREE.Group; phase: number; radius: number; height: number }[];
  rainLines?: THREE.LineSegments;
  rainPositions?: Float32Array;
  puddleRipples?: THREE.Mesh[];
  tickers: ((dt: number, t: number) => void)[];
}

/** Place model and register collider only if clear of gameplay nodes & paths. */
function safeModel(
  scene: THREE.Scene,
  colliders: { x: number; z: number; r: number }[],
  clearFn: (x: number, z: number, m: number) => boolean,
  name: ModelName,
  x: number,
  z: number,
  scale: number,
  rotY: number,
  colliderR: number,
  tint?: number,
  y = 0,
): THREE.Group | null {
  if (!clearFn(x, z, colliderR * 0.6)) return null;
  const m = placeModel(name, { x, y, z, scale, rotY, ...(tint !== undefined ? { tint } : {}) });
  scene.add(m);
  if (colliderR > 0) colliders.push({ x, z, r: colliderR });
  return m;
}

/** Wind-animated instanced field helper. Geometry base must have base at y=0 for clean sway. */
function makeSwayField(
  scene: THREE.Scene,
  wind: WindSystem,
  geo: THREE.BufferGeometry,
  color: number,
  emissive: number,
  emissiveIntensity: number,
  matrices: THREE.Matrix4[],
  colors: THREE.Color[],
  swayStrength: number,
  swayHeight: number,
): THREE.InstancedMesh {
  const mat = stdMat(color, 0.65, 0.03, emissive, emissiveIntensity);
  wind.apply(mat, swayStrength, swayHeight);
  const im = new THREE.InstancedMesh(geo, mat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    im.setMatrixAt(i, matrices[i]);
    im.setColorAt(i, colors[i % colors.length]);
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = false;
  im.receiveShadow = true;
  scene.add(im);
  return im;
}

function buildLotusField(
  scene: THREE.Scene,
  spots: { x: number; z: number; scale: number }[],
  petalColor: number,
  glowColor: number,
): void {
  if (!spots.length) return;
  const petalsPerLotus = 10;
  const petalGeo = new THREE.SphereGeometry(1, 12, 8);
  const petalMat = stdMat(petalColor, 0.42, 0.08, petalColor, 0.45);
  const im = new THREE.InstancedMesh(petalGeo, petalMat, spots.length * petalsPerLotus);
  const centerIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 8), glowBasic(glowColor), spots.length);
  const d = new THREE.Object3D();
  let k = 0;
  spots.forEach((s, i) => {
    for (let p = 0; p < petalsPerLotus; p++) {
      const a = (p / petalsPerLotus) * Math.PI * 2 + i * 0.3;
      d.position.set(s.x + Math.sin(a) * 1.15 * s.scale, 0.35 * s.scale, s.z + Math.cos(a) * 1.15 * s.scale);
      d.rotation.set(0.28, a, 0);
      d.scale.set(0.58 * s.scale, 0.2 * s.scale, 1.25 * s.scale);
      d.updateMatrix();
      im.setMatrixAt(k++, d.matrix);
    }
    d.position.set(s.x, 0.45 * s.scale, s.z);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(s.scale);
    d.updateMatrix();
    centerIM.setMatrixAt(i, d.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
  centerIM.instanceMatrix.needsUpdate = true;
  scene.add(im, centerIM);
}

function buildTreeField(
  scene: THREE.Scene,
  positions: { x: number; z: number; h: number; tint: number }[],
  trunkColor: number,
  crownKind: "sphere" | "cone" = "sphere",
): void {
  if (!positions.length) return;
  const trunkIM = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.32, 1, 7),
    stdMat(trunkColor, 0.88),
    positions.length,
  );
  const crownGeo = crownKind === "cone" ? new THREE.ConeGeometry(1, 2.2, 8) : new THREE.IcosahedronGeometry(1, 1);
  const crownIM = new THREE.InstancedMesh(crownGeo, stdMat(0xffffff, 0.78, 0.02), positions.length * 3);
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  let k = 0;
  positions.forEach((p, i) => {
    d.position.set(p.x, p.h * 0.35, p.z);
    d.rotation.set(0, 0, 0);
    d.scale.set(1, p.h * 0.7, 1);
    d.updateMatrix();
    trunkIM.setMatrixAt(i, d.matrix);
    for (let j = 0; j < 3; j++) {
      const offA = (j / 3) * Math.PI * 2 + i;
      const cr = crownKind === "cone" ? 1.7 - j * 0.35 : 1.55;
      const cy = crownKind === "cone" ? p.h * (0.65 + j * 0.22) : p.h * 0.82 + (j - 1) * 0.65;
      d.position.set(p.x + (crownKind === "cone" ? 0 : Math.cos(offA) * 0.85), cy, p.z + (crownKind === "cone" ? 0 : Math.sin(offA) * 0.85));
      d.scale.setScalar(crownKind === "cone" ? cr : cr * (0.95 + (j % 2) * 0.15));
      d.scale.y *= crownKind === "cone" ? 1.0 : 0.88;
      d.updateMatrix();
      crownIM.setMatrixAt(k, d.matrix);
      c.setHex(p.tint).offsetHSL(0, 0, (j - 1) * 0.03);
      crownIM.setColorAt(k, c);
      k++;
    }
  });
  trunkIM.instanceMatrix.needsUpdate = true;
  crownIM.instanceMatrix.needsUpdate = true;
  if (crownIM.instanceColor) crownIM.instanceColor.needsUpdate = true;
  trunkIM.castShadow = true;
  crownIM.castShadow = false;
  crownIM.receiveShadow = true;
  scene.add(trunkIM, crownIM);
}

function makeWindmill(scene: THREE.Scene, x: number, z: number, scale: number, towerColor: number, anim: AnimRefs, ctx: BuildContext, colliders: { x: number; z: number; r: number }[]): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.3, 8.5, 10), stdMat(towerColor, 0.82));
  tower.position.y = 4.25;
  tower.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.2, 10), stdMat(0x5a3d2b, 0.8));
  cap.position.y = 9.6;
  const hub = new THREE.Group();
  hub.position.set(0, 8.4, 2.0);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.2, 10), stdMat(0x4a3324, 0.6));
  axle.rotation.x = Math.PI / 2;
  hub.add(axle);
  const sailMat = stdMat(0xf1e6cc, 0.75, 0.02, 0xd8c8a0, 0.12);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.6, 0.16), stdMat(0x4f3625, 0.8));
    spar.position.y = 2.8;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.4, 0.06), sailMat);
    cloth.position.set(0.62, 3.2, 0.05);
    arm.add(spar, cloth);
    hub.add(arm);
  }
  g.add(tower, cap, hub);
  makeGlow(g, ctx.glowTex, 0xffe2ad, 4, 5, 0.18);
  scene.add(g);
  colliders.push({ x, z, r: 2.6 * scale });
  anim.tickers.push((dt) => {
    hub.rotation.z += dt * 0.42;
  });
}

function buildScenery(
  book: BookSpec,
  scene: THREE.Scene,
  colliders: { x: number; z: number; r: number }[],
  occluders: THREE.Object3D[],
  clearFn: (x: number, z: number, m: number) => boolean,
  ctx: BuildContext,
  wind: WindSystem,
  anim: AnimRefs,
): void {
  const rand = mulberry32(book.seed * 13 + 7);
  const id = book.id;
  const d = new THREE.Object3D();

  switch (id) {
    case "chunhyang": {
      // Hero Gwanghallu pavilion on north stone terrace (scale 0.82 -> 10.8w x 11.1h, top at y=12.3)
      const terrace = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 10.8, 1.2, 40), stdMat(0x5a625c, 0.86));
      terrace.position.set(0, 0.6, -29);
      terrace.receiveShadow = true;
      scene.add(terrace);
      const terTrim = new THREE.Mesh(new THREE.TorusGeometry(9.3, 0.08, 8, 64), stdMat(0xc9a45e, 0.4, 0.6));
      terTrim.rotation.x = Math.PI / 2;
      terTrim.position.set(0, 1.2, -29);
      scene.add(terTrim);
      scene.add(placeModel("gwanghallu", { x: 0, y: 1.2, z: -29, scale: 0.82, rotY: 0 }));
      colliders.push({ x: 0, z: -29, r: 8.6 });
      addInvisibleOccluder(scene, occluders, 0, 6.5, -29, 11, 11, 14);

      // Two flanking hanok & a five-story stone pagoda frame the pavilion silhouette
      safeModel(scene, colliders, clearFn, "hanok_house", -21, -24, 0.68, 0.52, 4.2);
      safeModel(scene, colliders, clearFn, "hanok_house", 21, -24, 0.68, -0.52, 4.2);
      safeModel(scene, colliders, clearFn, "stone_pagoda", -14, -27, 0.62, 0.3, 2.2);

      // Two walk-through moon gates placed with clearFn guard (never overlap target/echo paths)
      for (const [mx, mz, mry] of [[-11, -15.5, 0.3], [17.5, -12.5, -0.55]] as const) {
        if (clearFn(mx, mz, 3.0)) addWalkThroughMoonGate(scene, colliders, mx, mz, 0.65, mry);
      }

      // Offset lotus pond with arched stone bridge & lotus blossoms
      const pond = new THREE.Mesh(
        new THREE.CircleGeometry(5.8, 48),
        new THREE.MeshStandardMaterial({ map: makeGroundTexture(0x1c6c70, "water"), color: 0xffffff, emissive: 0x0d3d44, emissiveIntensity: 0.45, roughness: 0.16, metalness: 0.35 }),
      );
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(-21.5, 0.045, -11);
      scene.add(pond);
      const pondRim = makeRing(5.9, 0.2, 0x7fd4c8, 0.4);
      pondRim.position.set(-21.5, 0.065, -11);
      scene.add(pondRim);
      const lotusSpots: { x: number; z: number; scale: number }[] = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const r = 2.6 + (i % 2) * 1.8;
        lotusSpots.push({ x: -21.5 + Math.cos(a) * r, z: -11 + Math.sin(a) * r, scale: 0.65 + (i % 3) * 0.12 });
      }
      buildLotusField(scene, lotusSpots, 0xf5a8c8, 0xffe19a);
      scene.add(placeModel("stone_bridge", { x: -21.5, y: 0, z: -11, scale: 0.78, rotY: 1.1 }));
      colliders.push({ x: -19.5, z: -12.2, r: 1.8 }, { x: -23.5, z: -9.8, r: 1.8 });

      // Blossom trees around garden perimeter
      const trees: { x: number; z: number; h: number; tint: number }[] = [];
      const tints = [0xf29ec0, 0xf7b8ce, 0xe98ab2, 0xf7c8d8];
      for (let i = 0; i < 80 && trees.length < 24; i++) {
        const a = range(rand, 0, 360);
        const r = range(rand, 19, 38);
        const p = polar(r, a);
        if (clearFn(p.x, p.z, 3.2)) trees.push({ x: p.x, z: p.z, h: range(rand, 5.5, 7.5), tint: tints[i % tints.length] });
      }
      buildTreeField(scene, trees, 0x4b332a, "sphere");
      for (const t of trees) colliders.push({ x: t.x, z: t.z, r: 0.7 });

      addMoonDisc(scene, ctx, 0xfff0cf, -20, 13.2, -98, 5.2);
      // Garden stone lanterns at human scale (0.62 -> 2.7m tall) + warm lantern point light
      const lanAngles = [18, 66, 118, 158, 208, 252, 296, 338];
      lanAngles.forEach((a, i) => {
        const p = polar(15.5 + (i % 2) * 3.5, a);
        safeModel(scene, colliders, clearFn, "stone_lantern", p.x, p.z, 0.62, a * 0.05, 0.65);
      });
      for (const [dx, dz] of [[-19, 14], [20, 11]] as const) {
        if (clearFn(dx, dz, 3)) {
          scene.add(placeModel("pansori_drum", { x: dx, y: 0.3, z: dz, scale: 1.05, rotY: dx < 0 ? 0.7 : -0.7 }));
          const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.3, 16), stdMat(0x6b4a32, 0.8));
          plat.position.set(dx, 0.15, dz);
          scene.add(plat);
          colliders.push({ x: dx, z: dz, r: 2.0 });
        }
      }
      break;
    }

    case "simcheong": {
      // Undersea Dragon Palace dream: luminous water caustics, golden lotus, dragon palace, translucent jellyfish
      for (let r = 8; r <= 40; r += 5.5) {
        scene.add(makeRing(r, 0.09, 0x4fd6e8, Math.max(0.07, 0.32 - r * 0.006)));
      }

      // Dragon Palace (Dragon King's underwater palace) on coral-shell terrace
      const reef = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 11.5, 1.3, 36), stdMat(0x3f7f8c, 0.7, 0.15, 0x1e5566, 0.3));
      reef.position.set(0, 0.65, -30);
      scene.add(reef);
      scene.add(placeModel("gwanghallu", { x: 0, y: 1.3, z: -30, scale: 0.8, rotY: 0, tint: 0xffd88a }));
      colliders.push({ x: 0, z: -30, r: 8.8 });
      addInvisibleOccluder(scene, occluders, 0, 6.5, -30, 11, 11, 14);
      safeModel(scene, colliders, clearFn, "stone_pagoda", -15.5, -24, 0.5, 0.2, 2.0, 0xf3c57a);
      safeModel(scene, colliders, clearFn, "stone_pagoda", 15.5, -24, 0.5, -0.2, 2.0, 0xf3c57a);

      // Coral branching clusters around outer ring
      const coralCount = 36;
      const coralIM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.45, 3.2, 5), stdMat(0xffffff, 0.5, 0.05, 0xff7d9c, 0.25), coralCount * 3);
      const coralCols = [0xff8fa8, 0xffb27a, 0x7fe6d4, 0xc59bff];
      let ck = 0;
      for (let i = 0; i < coralCount; i++) {
        const p = polar(range(rand, 31, 39), i * 10 + 4);
        if (!clearFn(p.x, p.z, 2)) continue;
        for (let b = 0; b < 3; b++) {
          d.position.set(p.x + (b - 1) * 0.7, 1.3 + b * 0.25, p.z + (b % 2) * 0.4);
          d.rotation.set((b - 1) * 0.28, i, (b - 1) * -0.3);
          d.scale.setScalar(0.7 + (b % 2) * 0.35);
          d.updateMatrix();
          coralIM.setMatrixAt(ck, d.matrix);
          coralIM.setColorAt(ck, new THREE.Color(coralCols[(i + b) % coralCols.length]));
          ck++;
        }
      }
      coralIM.count = ck;
      coralIM.instanceMatrix.needsUpdate = true;
      if (coralIM.instanceColor) coralIM.instanceColor.needsUpdate = true;
      scene.add(coralIM);

      // Golden lotus clusters floating on water
      const lotusSpots: { x: number; z: number; scale: number }[] = [];
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * 360 + 10;
        const p = polar(i % 2 === 0 ? 29 : 34.5, a);
        if (clearFn(p.x, p.z, 2.8)) lotusSpots.push({ x: p.x, z: p.z, scale: i % 2 === 0 ? 1.25 : 0.95 });
      }
      buildLotusField(scene, lotusSpots, 0xf6d573, 0x9ef3ff);

      // Soft turquoise light shafts (subtle, non-blinding)
      const colGeo = new THREE.CylinderGeometry(0.9, 1.8, 30, 16, 1, true);
      const colMat = new THREE.MeshBasicMaterial({ color: 0x4fd6f0, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const colIM = new THREE.InstancedMesh(colGeo, colMat, 10);
      for (let i = 0; i < 10; i++) {
        const p = polar(36, i * 36 + 12);
        d.position.set(p.x, 15, p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        colIM.setMatrixAt(i, d.matrix);
      }
      colIM.instanceMatrix.needsUpdate = true;
      scene.add(colIM);

      // Translucent jellyfish: bell + inner core + 5 delicate tentacles per bell (instanced)
      const jellyCount = 24;
      const bellGeo = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
      const jellyMat = new THREE.MeshStandardMaterial({ color: 0x4ec6de, emissive: 0x27a8c6, emissiveIntensity: 0.28, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
      const tentMat = new THREE.MeshBasicMaterial({ color: 0x9ef0ff, transparent: true, opacity: 0.34, depthWrite: false });
      const bellIM = new THREE.InstancedMesh(bellGeo, jellyMat, jellyCount);
      const coreIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), glowBasic(0xbaf6ff), jellyCount);
      const tentPer = 5;
      const tentIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.008, 2.4, 4), tentMat, jellyCount * tentPer);
      const jellyData = Array.from({ length: jellyCount }, (_, i) => ({
        a: range(rand, 0, 360),
        r: range(rand, 14, 35),
        y: range(rand, 7.5, 17),
        s: range(rand, 0.7, 1.35),
        ph: i * 0.7,
      }));
      scene.add(bellIM, coreIM, tentIM);
      anim.tickers.push((_dt, t) => {
        jellyData.forEach((j, i) => {
          const p = polar(j.r, j.a + Math.sin(t * 0.12 + j.ph) * 5);
          const yy = j.y + Math.sin(t * 0.8 + j.ph) * 1.1;
          const pulse = 1 + Math.sin(t * 2.1 + j.ph) * 0.12;
          d.position.set(p.x, yy, p.z);
          d.rotation.set(0, t * 0.15 + j.ph, 0);
          d.scale.set(j.s * pulse, j.s * (2 - pulse) * 0.8, j.s * pulse);
          d.updateMatrix();
          bellIM.setMatrixAt(i, d.matrix);
          d.position.y = yy + 0.25 * j.s;
          d.scale.setScalar(j.s * 0.75);
          d.updateMatrix();
          coreIM.setMatrixAt(i, d.matrix);
          for (let k = 0; k < tentPer; k++) {
            const ta = (k / tentPer) * Math.PI * 2 + j.ph;
            const sway = Math.sin(t * 1.3 + j.ph + k) * 0.16;
            d.position.set(p.x + Math.cos(ta) * 0.42 * j.s + sway, yy - 1.35 * j.s, p.z + Math.sin(ta) * 0.42 * j.s);
            d.rotation.set(sway * 0.6, ta, Math.cos(t * 1.1 + j.ph + k) * 0.12);
            d.scale.set(j.s, j.s, j.s);
            d.updateMatrix();
            tentIM.setMatrixAt(i * tentPer + k, d.matrix);
          }
        });
        bellIM.instanceMatrix.needsUpdate = true;
        coreIM.instanceMatrix.needsUpdate = true;
        tentIM.instanceMatrix.needsUpdate = true;
      });

      addMoonDisc(scene, ctx, 0xbef4ff, -20, 13.5, -98, 5);
      for (const a of [20, 112, 200, 290]) {
        const p = polar(27, a);
        safeModel(scene, colliders, clearFn, "stone_lantern", p.x, p.z, 0.65, 0, 0.7);
      }
      break;
    }

    case "honggildong": {
      // Celestial palace on floating cloud terrace
      const ter = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 12, 3.2, 32), stdMat(0x7a8a84, 0.78));
      ter.position.set(0, 1.6, -29);
      ter.receiveShadow = true;
      scene.add(ter);
      scene.add(placeModel("gwanghallu", { x: 0, y: 3.2, z: -29, scale: 0.78, rotY: 0 }));
      colliders.push({ x: 0, z: -29, r: 10.5 });
      addInvisibleOccluder(scene, occluders, 0, 8, -29, 11, 12, 14);

      // Pagoda island & sky bridge on elevated platform
      const pagTer = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.6, 4.5, 24), stdMat(0x7a8a84, 0.8));
      pagTer.position.set(21, 2.25, -26);
      scene.add(pagTer);
      scene.add(placeModel("stone_pagoda", { x: 21, y: 4.5, z: -26, scale: 0.62, rotY: 0.4 }));
      colliders.push({ x: 21, z: -26, r: 5.0 });
      scene.add(placeModel("stone_bridge", { x: 11.5, y: 3.6, z: -27.5, scale: 0.9, rotY: 0.1 }));

      // Three floating hanok islands elevated above ground on rock cones (not ground pads)
      for (const [x, z, ry] of [[-24, -18, 0.8], [27, -12, -0.8], [-26, 12, 1.3]] as const) {
        if (!clearFn(x, z, 4)) continue;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 1.2, 4.2, 10), stdMat(0x6b7d76, 0.85));
        pad.position.set(x, 1.4, z);
        scene.add(pad);
        scene.add(placeModel("hanok_house", { x, y: 3.5, z, scale: 0.62, rotY: ry }));
        colliders.push({ x, z, r: 4.2 });
        // Soft cloud puffs tucked under the floating island rim (decorative, not blocking walk view)
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const puff = new THREE.Mesh(
            new THREE.SphereGeometry(1.9, 12, 8),
            new THREE.MeshStandardMaterial({ color: 0xeafbf6, roughness: 1, transparent: true, opacity: 0.32, depthWrite: false }),
          );
          puff.scale.set(1.4, 0.45, 1.2);
          puff.position.set(x + Math.cos(a) * 3.2, 3.2, z + Math.sin(a) * 3.2);
          scene.add(puff);
        }
      }

      // Distant floating islands high in the sky ring (above & outside playable field)
      const islandCount = 14;
      const rockIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(3.8, 0.3, 6.5, 8), stdMat(0x5c6668, 0.9), islandCount);
      const grassIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(3.85, 3.75, 0.6, 8), stdMat(0x58a884, 0.85, 0.02, 0x2d6b52, 0.2), islandCount);
      const islands = Array.from({ length: islandCount }, (_, i) => {
        const a = (i / islandCount) * 360 + 8;
        const p = polar(i % 2 === 0 ? 56 : 64, a);
        return { x: p.x, z: p.z, y: 4.2 + (i % 4) * 2.0, ph: i * 0.8, s: 0.85 + (i % 3) * 0.18 };
      });
      scene.add(rockIM, grassIM);

      // Sea of clouds strictly OUTSIDE playable boundary (r = 43..64) and at varied heights -> never covers spawn/camera
      const cloudIM = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshStandardMaterial({ color: 0xe6f8f2, transparent: true, opacity: 0.36, roughness: 1, depthWrite: false }),
        64,
      );
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * 360 + range(rand, -2, 2);
        const p = polar(range(rand, 44, 64), a);
        d.position.set(p.x, range(rand, 0.5, 7.5), p.z);
        d.rotation.set(0, range(rand, 0, 3), 0);
        d.scale.set(range(rand, 4.5, 8), range(rand, 0.8, 1.6), range(rand, 3.5, 6));
        d.updateMatrix();
        cloudIM.setMatrixAt(i, d.matrix);
      }
      cloudIM.instanceMatrix.needsUpdate = true;
      scene.add(cloudIM);

      anim.tickers.push((_dt, t) => {
        islands.forEach((is, i) => {
          const bob = Math.sin(t * 0.45 + is.ph) * 0.8;
          d.position.set(is.x, is.y + bob, is.z);
          d.rotation.set(0, is.ph, 0);
          d.scale.setScalar(is.s);
          d.updateMatrix();
          rockIM.setMatrixAt(i, d.matrix);
          d.position.y += 3.4 * is.s;
          d.updateMatrix();
          grassIM.setMatrixAt(i, d.matrix);
        });
        rockIM.instanceMatrix.needsUpdate = true;
        grassIM.instanceMatrix.needsUpdate = true;
      });

      addMoonDisc(scene, ctx, 0xd8fff0, -20, 13.8, -100, 4.8);
      for (let i = 0; i < 7; i++) {
        const b = createBird(0xf4fff9);
        scene.add(b);
        anim.birds.push({ group: b, phase: i * 0.9, radius: 16 + (i % 3) * 4, height: 14 + (i % 4) * 1.6 });
      }
      break;
    }

    case "yeolha": {
      // Great Wall rampart ring at r = 41.5 (inner face ~39.9, outside player bound 37.5 & camera limit 35.5)
      const wallR = 41.5;
      const wallAngles: number[] = [];
      for (let a = 6; a < 360; a += 7) {
        if (a < 10 || a > 350) continue; // south gate behind spawn
        if (a > 173 && a < 187) continue; // grand north gate in front of spawn vista
        wallAngles.push(a);
      }
      const brickMat = new THREE.MeshStandardMaterial({ map: makeBrickTexture(), roughness: 0.88, metalness: 0.04 });
      const wallIM = new THREE.InstancedMesh(new THREE.BoxGeometry(6.8, 7.6, 3.0), brickMat, wallAngles.length);
      const merlonIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.15, 0.75), stdMat(0x8d8578, 0.88), wallAngles.length * 5);
      let mk = 0;
      wallAngles.forEach((a, i) => {
        const p = polar(wallR, a);
        const ry = Math.atan2(-p.x, -p.z);
        d.position.set(p.x, 3.8, p.z);
        d.rotation.set(0, ry, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        wallIM.setMatrixAt(i, d.matrix);
        for (let m = -2; m <= 2; m++) {
          const lx = m * 1.3;
          d.position.set(p.x + Math.cos(ry) * lx + Math.sin(ry) * 1.3, 8.15, p.z - Math.sin(ry) * lx + Math.cos(ry) * 1.3);
          d.updateMatrix();
          merlonIM.setMatrixAt(mk++, d.matrix);
        }
      });
      wallIM.instanceMatrix.needsUpdate = true;
      merlonIM.instanceMatrix.needsUpdate = true;
      wallIM.receiveShadow = true;
      scene.add(wallIM, merlonIM);
      // Continuous player colliders along inner wall ring so nobody clips through
      for (let a = 12; a <= 348; a += 5) {
        if (a > 172 && a < 188) continue;
        const cp = polar(wallR - 2.6, a);
        colliders.push({ x: cp.x, z: cp.z, r: 2.2 });
      }

      // North gatehouse with raised lintel & flanking watchtowers (visible in front vista)
      const northGz = -wallR;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(11, 2.0, 4.4), stdMat(0x7a7266, 0.88));
      lintel.position.set(0, 7.6, northGz);
      scene.add(lintel);
      scene.add(placeModel("hanok_house", { x: 0, y: 8.6, z: northGz, scale: 0.68, rotY: 0, tint: 0xc9b49a }));
      for (const sx of [-5.4, 5.4]) {
        colliders.push({ x: sx, z: northGz + 2, r: 2.2 });
        const gl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), stdMat(0xffb35c, 0.4, 0.05, 0xff6e2a, 2.0));
        gl.scale.y = 1.3;
        gl.position.set(sx, 4.8, northGz + 2.4);
        scene.add(gl);
        makeGlow(scene, ctx.glowTex, 0xff8f45, 5, 4.8, 0.4).position.set(sx, 4.8, northGz + 2.6);
      }
      // Gate name plaque from verified title
      const plaqueTex = makeSignTexture(book.titleKo, "#f5dfb0", "#3b2318");
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.4), new THREE.MeshBasicMaterial({ map: plaqueTex }));
      plaque.position.set(0, 7.6, northGz + 2.26);
      scene.add(plaque);

      // Two square beacon towers at inner-court corners for foreground-midground depth
      for (const [tx, tz] of [[-28, -29], [28, -29]] as const) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(6.5, 9, 6.5), brickMat);
        tower.position.set(tx, 4.5, tz);
        tower.castShadow = true;
        tower.receiveShadow = true;
        scene.add(tower);
        scene.add(placeModel("hanok_house", { x: tx, y: 9, z: tz, scale: 0.56, rotY: Math.atan2(-tx, -tz) }));
        colliders.push({ x: tx, z: tz, r: 4.6 });
        addInvisibleOccluder(scene, occluders, tx, 5.5, tz, 6.5, 11, 6.5);
      }

      // Layered mountain silhouettes climbing beyond the wall
      const mtnIM = new THREE.InstancedMesh(new THREE.ConeGeometry(18, 34, 7), stdMat(0x544444, 0.95), 16);
      for (let i = 0; i < 16; i++) {
        const a = i * 22.5 + 4;
        const p = polar(84 + (i % 3) * 8, a);
        const h = 28 + (i % 4) * 8;
        d.position.set(p.x, h * 0.38, p.z);
        d.rotation.set(0, a, 0);
        d.scale.set(1.25, h / 34, 1.2);
        d.updateMatrix();
        mtnIM.setMatrixAt(i, d.matrix);
      }
      mtnIM.instanceMatrix.needsUpdate = true;
      scene.add(mtnIM);

      // Post station stalls with verified Korean vocab signboards
      const stallAngles = [25, 62, 122, 158, 202, 250, 300, 335];
      stallAngles.forEach((a, i) => {
        const p = polar(27, a);
        if (!clearFn(p.x, p.z, 4)) return;
        const g = new THREE.Group();
        g.position.set(p.x, 0, p.z);
        g.rotation.y = Math.atan2(-p.x, -p.z);
        const wood = stdMat(0x5c3d28, 0.85);
        for (const sx of [-2.2, 2.2]) {
          for (const sz of [-1.5, 1.5]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 6), wood);
            post.position.set(sx, 1.8, sz);
            g.add(post);
          }
        }
        const awning = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.16, 4.0), stdMat([0xa94b38, 0x365f73, 0xb88a3e, 0x4f7254][i % 4], 0.85));
        awning.position.y = 3.65;
        awning.rotation.x = 0.12;
        awning.castShadow = true;
        const counter = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.1, 1.3), wood);
        counter.position.set(0, 0.55, 1.1);
        const signTex = makeSignTexture(book.vocab[i % book.vocab.length].word, "#f5e3bd", "#3b271b");
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.25), new THREE.MeshBasicMaterial({ map: signTex }));
        sign.position.set(0, 4.5, 1.65);
        g.add(awning, counter, sign);
        scene.add(g);
        colliders.push({ x: p.x, z: p.z, r: 2.7 });
      });

      // Warm red lantern strings high overhead (y = 7.4 sag to 6.2)
      const bulbIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 10, 8), stdMat(0xff8a45, 0.4, 0.05, 0xff5a1f, 1.6), 72);
      const wirePts: number[] = [];
      const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6), stdMat(0x4a3022, 0.85), 24);
      let poleN = 0;
      let bi = 0;
      for (let s = 0; s < 12; s++) {
        const a1 = s * 30 + 12;
        const a2 = a1 + 22;
        const p1 = polar(23, a1);
        const p2 = polar(23, a2);
        if (!clearFn((p1.x + p2.x) / 2, (p1.z + p2.z) / 2, 1.2)) continue;
        for (const p of [p1, p2]) {
          if (poleN < 24) {
            d.position.set(p.x, 3.8, p.z);
            d.rotation.set(0, 0, 0);
            d.scale.set(1, 1, 1);
            d.updateMatrix();
            poleIM.setMatrixAt(poleN++, d.matrix);
          }
        }
        for (let seg = 0; seg < 8; seg++) {
          const f1 = seg / 8, f2 = (seg + 1) / 8;
          wirePts.push(
            p1.x + (p2.x - p1.x) * f1, 7.4 - Math.sin(f1 * Math.PI) * 1.2, p1.z + (p2.z - p1.z) * f1,
            p1.x + (p2.x - p1.x) * f2, 7.4 - Math.sin(f2 * Math.PI) * 1.2, p1.z + (p2.z - p1.z) * f2,
          );
        }
        for (let k = 0; k < 6 && bi < 72; k++) {
          const f = k / 5;
          d.position.set(p1.x + (p2.x - p1.x) * f, 7.4 - Math.sin(f * Math.PI) * 1.2, p1.z + (p2.z - p1.z) * f);
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1.25, 1);
          d.updateMatrix();
          bulbIM.setMatrixAt(bi++, d.matrix);
        }
      }
      bulbIM.count = bi;
      bulbIM.instanceMatrix.needsUpdate = true;
      poleIM.count = poleN;
      poleIM.instanceMatrix.needsUpdate = true;
      scene.add(bulbIM, poleIM);
      const wgeo = new THREE.BufferGeometry();
      wgeo.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
      scene.add(new THREE.LineSegments(wgeo, new THREE.LineBasicMaterial({ color: 0x2e1f18, transparent: true, opacity: 0.75 })));

      // Scholar travel desks & ceramics on pedestals
      for (const [x, z, r] of [[-15, 14, 0.6], [15, 14, -0.6], [-16, -7, 1.2]] as const) {
        if (!clearFn(x, z, 2)) continue;
        scene.add(placeModel("desk_books", { x, y: 0.25, z, scale: 0.85, rotY: r }));
        const stand = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 2.8), stdMat(0x4d3322, 0.8));
        stand.position.set(x, 0.125, z);
        scene.add(stand);
        colliders.push({ x, z, r: 1.9 });
      }
      for (const [x, z, mName] of [[-11, 10, "moon_jar"], [11, 10, "celadon_vase"], [-10, -18, "celadon_vase"], [10, -18, "moon_jar"]] as const) {
        if (!clearFn(x, z, 0.8)) continue;
        scene.add(placeModel(mName as ModelName, { x, y: 1.0, z, scale: 0.85 }));
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 1.0, 8), stdMat(0x5e4633, 0.8));
        ped.position.set(x, 0.5, z);
        scene.add(ped);
        colliders.push({ x, z, r: 0.85 });
      }
      break;
    }

    case "mujung": {
      // 1917 Gyeongseong streetscape: brick commercial facades ringing a tram avenue offset to x = -10
      const bSpecs: { x: number; z: number; w: number; h: number; dep: number; ry: number; col: number }[] = [];
      const cols = [0x8a4d3f, 0x9b6a50, 0x6f5954, 0xac8260, 0x756074];
      // North skyline facades framing the avenue view (avoid central sightline slightly by leaving gap at x=0 for tram vanishing point)
      const northSpots: [number, number, number, number][] = [[-25, -30, 0.35, 10], [-15, -34, 0.15, 13], [11, -34, -0.15, 14], [23, -30, -0.4, 12], [32, -22, -0.75, 11], [-32, -20, 0.85, 12]];
      northSpots.forEach(([x, z, ry, h], i) => {
        bSpecs.push({ x, z, w: 9.5, h, dep: 6.5, ry, col: cols[i % cols.length] });
      });
      for (let i = 0; i < 12; i++) {
        const a = i < 6 ? 52 + i * 10.5 : 208 + (i - 6) * 12;
        const p = polar(35.5, a);
        if (!clearFn(p.x, p.z, 5)) continue;
        bSpecs.push({ x: p.x, z: p.z, w: range(rand, 7.5, 10), h: range(rand, 10, 17), dep: 6.5, ry: Math.atan2(-p.x, -p.z), col: cols[i % cols.length] });
      }
      const wallIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stdMat(0xffffff, 0.85), bSpecs.length);
      const winIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.6), glowBasic(0xffffff), 500);
      const cornIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 1), stdMat(0xd8c7ab, 0.75), bSpecs.length);
      const cTmp = new THREE.Color();
      let wi = 0;
      bSpecs.forEach((b, i) => {
        d.position.set(b.x, b.h / 2, b.z);
        d.rotation.set(0, b.ry, 0);
        d.scale.set(b.w, b.h, b.dep);
        d.updateMatrix();
        wallIM.setMatrixAt(i, d.matrix);
        wallIM.setColorAt(i, cTmp.setHex(b.col));

        d.position.set(b.x, b.h + 0.18, b.z);
        d.scale.set(b.w + 0.4, 1, b.dep + 0.4);
        d.updateMatrix();
        cornIM.setMatrixAt(i, d.matrix);

        for (let floor = 0; floor < Math.floor(b.h / 3.2); floor++) {
          for (let colIdx = -2; colIdx <= 2; colIdx++) {
            if (wi >= 500) break;
            const lx = colIdx * (b.w / 5.8);
            const ly = 2.2 + floor * 3.1;
            const lz = b.dep / 2 + 0.04;
            const wx = b.x + Math.cos(b.ry) * lx + Math.sin(b.ry) * lz;
            const wz = b.z - Math.sin(b.ry) * lx + Math.cos(b.ry) * lz;
            d.position.set(wx, ly, wz);
            d.rotation.set(0, b.ry, 0);
            d.scale.set(1, 1, 1);
            d.updateMatrix();
            winIM.setMatrixAt(wi, d.matrix);
            winIM.setColorAt(wi, cTmp.setHex((i + floor + colIdx) % 3 === 0 ? 0xf6ca82 : 0x352d42));
            wi++;
          }
        }
        colliders.push({ x: b.x, z: b.z, r: Math.min(b.w, b.dep) * 0.62 });
        addInvisibleOccluder(scene, occluders, b.x, b.h / 2, b.z, b.w, b.h, b.dep, b.ry);
      });
      winIM.count = wi;
      wallIM.instanceMatrix.needsUpdate = true;
      if (wallIM.instanceColor) wallIM.instanceColor.needsUpdate = true;
      winIM.instanceMatrix.needsUpdate = true;
      if (winIM.instanceColor) winIM.instanceColor.needsUpdate = true;
      cornIM.instanceMatrix.needsUpdate = true;
      wallIM.castShadow = true;
      scene.add(wallIM, winIM, cornIM);

      // Big bookstore/modern-lit signboard on north-east facade using verified book titleKo
      const neonTex = makeSignTexture(book.titleKo, "#ffe3a1", "#4b2033");
      const neon = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.9), new THREE.MeshBasicMaterial({ map: neonTex }));
      neon.position.set(11, 8.5, -30.7);
      neon.rotation.y = -0.15;
      scene.add(neon);

      // Hanok & brick mix on outer edges
      for (const [x, z, ry] of [[-27, 20, 0.9], [27, 19, -0.9], [-29, -4, 1.4], [28, 3, -1.4]] as const) {
        safeModel(scene, colliders, clearFn, "hanok_house", x, z, 0.72, ry, 3.8);
      }

      // Tram tracks along x = -10 (off the central altar axis) + sleepers
      for (const rx of [-11.5, -8.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 76), stdMat(0xc4beb2, 0.28, 0.85));
        rail.position.set(rx, 0.05, 0);
        scene.add(rail);
      }
      const sleeperIM = new THREE.InstancedMesh(new THREE.BoxGeometry(4.0, 0.045, 0.3), stdMat(0x4f3b2d, 0.9), 60);
      for (let i = 0; i < 60; i++) {
        d.position.set(-10, 0.03, -37 + i * 1.25);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        sleeperIM.setMatrixAt(i, d.matrix);
      }
      sleeperIM.instanceMatrix.needsUpdate = true;
      scene.add(sleeperIM);

      // Vintage tram car parked on avenue at (-10, -10), angled slightly toward viewer
      const tram = new THREE.Group();
      tram.position.set(-10, 0, -10);
      tram.rotation.y = -0.06;
      const tBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 9.2), stdMat(0x557a60, 0.5, 0.22));
      tBody.position.y = 1.9;
      tBody.castShadow = true;
      const tCream = new THREE.Mesh(new THREE.BoxGeometry(3.46, 1.2, 9.25), stdMat(0xefe0b8, 0.58, 0.1));
      tCream.position.y = 2.5;
      const tRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 9.0, 16, 1, false, 0, Math.PI), stdMat(0x3f3844, 0.6, 0.3));
      tRoof.rotation.z = Math.PI / 2;
      tRoof.rotation.y = Math.PI / 2;
      tRoof.scale.set(1, 1, 0.42);
      tRoof.position.y = 3.5;
      tram.add(tBody, tCream, tRoof);
      for (let k = -3; k <= 3; k++) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), glowBasic(0xffdca0));
        win.position.set(1.74, 2.55, k * 1.2);
        win.rotation.y = Math.PI / 2;
        tram.add(win);
        const winL = win.clone();
        winL.position.x = -1.74;
        winL.rotation.y = -Math.PI / 2;
        tram.add(winL);
      }
      const headLamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), glowBasic(0xffe6a8));
      headLamp.position.set(0, 1.5, 4.65);
      tram.add(headLamp);
      makeGlow(tram, ctx.glowTex, 0xffd27a, 6, 1.5, 0.4).position.z = 4.8;
      scene.add(tram);
      colliders.push({ x: -10, z: -10, r: 4.8 });

      // Street lamps flanking track and plaza
      for (const zPos of [17, 8, -2, -20]) {
        safeModel(scene, colliders, clearFn, "modern_lamp", -14.5, zPos, 0.85, Math.PI / 2, 0.5);
        safeModel(scene, colliders, clearFn, "modern_lamp", 7.5, zPos, 0.85, -Math.PI / 2, 0.5);
      }
      addMoonDisc(scene, ctx, 0xf7dcc0, -14, 13.8, -102, 5.2);
      break;
    }

    case "wings": {
      // 1930s modernist dark brick office block backdrop (the "company / sanatorium" city box)
      const backBldg = new THREE.Mesh(new THREE.BoxGeometry(38, 21, 7), stdMat(0x2f3e54, 0.82, 0.15));
      backBldg.position.set(0, 10.5, -36);
      backBldg.receiveShadow = true;
      scene.add(backBldg);
      colliders.push({ x: 0, z: -33, r: 6 });
      addInvisibleOccluder(scene, occluders, 0, 10.5, -36, 38, 21, 7);
      const bWinIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 2.2), glowBasic(0xffffff), 80);
      let bw = 0;
      for (let fl = 0; fl < 5; fl++) {
        for (let ci = -7; ci <= 7; ci++) {
          if (bw >= 80) break;
          if (Math.abs(ci) < 2 && fl < 2) continue;
          d.position.set(ci * 2.4, 3.4 + fl * 3.6, -32.45);
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          bWinIM.setMatrixAt(bw, d.matrix);
          bWinIM.setColorAt(bw, new THREE.Color((fl * 7 + ci + 21) % 4 === 0 ? 0xf6cf86 : 0x465d7d));
          bw++;
        }
      }
      bWinIM.count = bw;
      bWinIM.instanceMatrix.needsUpdate = true;
      if (bWinIM.instanceColor) bWinIM.instanceColor.needsUpdate = true;
      scene.add(bWinIM);
      const titleSign = makeSignTexture(book.titleKo, "#ffe4a8", "#1c2a40");
      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.5), new THREE.MeshBasicMaterial({ map: titleSign }));
      signMesh.position.set(-12, 8.5, -32.4);
      scene.add(signMesh);

      // Two monumental spiral staircases flanking midground
      const stairCenters = [{ x: 20, z: -12 }, { x: -20, z: -10 }];
      const stepsPer = 44;
      const stepIM = new THREE.InstancedMesh(new THREE.BoxGeometry(4.0, 0.22, 1.25), stdMat(0x9fb4c9, 0.32, 0.65, 0x3c5d7a, 0.25), stepsPer * stairCenters.length);
      let si = 0;
      for (const sc of stairCenters) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 18, 16), stdMat(0x53677c, 0.4, 0.7));
        col.position.set(sc.x, 9, sc.z);
        col.castShadow = true;
        scene.add(col);
        const railPts: THREE.Vector3[] = [];
        for (let s = 0; s < stepsPer; s++) {
          const a = s * 0.32 + (sc.x > 0 ? 0 : Math.PI);
          const y = 0.25 + s * 0.38;
          d.position.set(sc.x + Math.cos(a) * 2.4, y, sc.z + Math.sin(a) * 2.4);
          d.rotation.set(0, -a, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          stepIM.setMatrixAt(si++, d.matrix);
          railPts.push(new THREE.Vector3(sc.x + Math.cos(a) * 4.1, y + 1.05, sc.z + Math.sin(a) * 4.1));
        }
        const railTube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 110, 0.1, 6, false), stdMat(0xe2bc72, 0.3, 0.8, 0xd9b26c, 0.4));
        scene.add(railTube);
        colliders.push({ x: sc.x, z: sc.z, r: 4.4 });
      }
      stepIM.instanceMatrix.needsUpdate = true;
      scene.add(stepIM);

      // Glass specimen cabinets in ring (soft cyan-lit interiors)
      const cabSpots: { x: number; z: number; ry: number }[] = [];
      for (let i = 0; i < 18 && cabSpots.length < 12; i++) {
        const a = i * 20 + 12;
        const p = polar(31.5, a);
        if (clearFn(p.x, p.z, 3.4)) cabSpots.push({ x: p.x, z: p.z, ry: Math.atan2(-p.x, -p.z) });
      }
      const glassIM = new THREE.InstancedMesh(new THREE.BoxGeometry(3.0, 6.2, 3.0), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.2, roughness: 0.1, metalness: 0.35, depthWrite: false }), cabSpots.length);
      const baseIM = new THREE.InstancedMesh(new THREE.BoxGeometry(3.3, 0.6, 3.3), stdMat(0x2b394c, 0.5, 0.5), cabSpots.length);
      const innerIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 1.7, 0.35), stdMat(0xd9f0ff, 0.3, 0.3, 0x8cd2ff, 1.0), cabSpots.length);
      cabSpots.forEach((c, i) => {
        d.position.set(c.x, 3.4, c.z);
        d.rotation.set(0, c.ry, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        glassIM.setMatrixAt(i, d.matrix);
        d.position.y = 0.3;
        d.updateMatrix();
        baseIM.setMatrixAt(i, d.matrix);
        d.position.y = 3.3;
        d.rotation.y = c.ry + i * 0.4;
        d.updateMatrix();
        innerIM.setMatrixAt(i, d.matrix);
        colliders.push({ x: c.x, z: c.z, r: 2.1 });
      });
      glassIM.instanceMatrix.needsUpdate = true;
      baseIM.instanceMatrix.needsUpdate = true;
      innerIM.instanceMatrix.needsUpdate = true;
      scene.add(glassIM, baseIM, innerIM);

      // Floating lead-type cubes high in kinetic sky, never near camera corridor (z <= 18, y >= 9)
      const cubeCount = 220;
      const cubeIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), stdMat(0xffffff, 0.32, 0.5, 0x7a8fa8, 0.25), cubeCount);
      const cubeData: { x: number; y: number; z: number; ph: number; sp: number }[] = [];
      for (let i = 0; i < cubeCount; i++) {
        let x = range(rand, -32, 32);
        let z = range(rand, -32, 18);
        if (Math.hypot(x, z) < 10) x += x >= 0 ? 12 : -12;
        cubeIM.setColorAt(i, new THREE.Color(i % 4 === 0 ? 0xf3d18b : 0xbdd2e8));
        cubeData.push({ x, y: range(rand, 9, 22), z, ph: range(rand, 0, Math.PI * 2), sp: range(rand, 0.2, 0.6) });
      }
      if (cubeIM.instanceColor) cubeIM.instanceColor.needsUpdate = true;
      scene.add(cubeIM);
      anim.tickers.push((_dt, t) => {
        cubeData.forEach((c, i) => {
          d.position.set(c.x + Math.sin(t * 0.25 + c.ph) * 1.0, c.y + Math.sin(t * 0.6 + c.ph) * 0.7, c.z + Math.cos(t * 0.22 + c.ph) * 1.0);
          d.rotation.set(t * c.sp + c.ph, t * c.sp * 0.7, c.ph);
          d.scale.setScalar(1);
          d.updateMatrix();
          cubeIM.setMatrixAt(i, d.matrix);
        });
        cubeIM.instanceMatrix.needsUpdate = true;
      });

      // Giant suspended pocket watch in front of building facade, fully framed (center y=14.5, radius 4.6)
      const watch = new THREE.Group();
      watch.position.set(0, 12.8, -28.5);
      watch.rotation.x = -0.12;
      watch.scale.setScalar(0.66);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.55, 14, 64), stdMat(0xd8b26c, 0.28, 0.85, 0xd8b26c, 0.3));
      const dial = new THREE.Mesh(new THREE.CircleGeometry(6.9, 48), stdMat(0xefe6d2, 0.7, 0.05, 0xd8cdb5, 0.3));
      (dial.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      dial.position.z = 0.1;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.4, 12), stdMat(0xd8b26c, 0.3, 0.8));
      crown.position.y = 8.0;
      watch.add(rim, dial, crown);
      for (let t = 0; t < 12; t++) {
        const a = (t / 12) * Math.PI * 2;
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 0.1), stdMat(0x2d3542, 0.5));
        tick.position.set(Math.sin(a) * 5.8, Math.cos(a) * 5.8, 0.2);
        tick.rotation.z = -a;
        watch.add(tick);
      }
      const hourPiv = new THREE.Group();
      const hourH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 0.12), stdMat(0x202834, 0.5));
      hourH.position.set(0, 1.6, 0);
      hourPiv.add(hourH);
      hourPiv.position.z = 0.3;
      hourPiv.rotation.z = 0.8;
      const minPiv = new THREE.Group();
      const minH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 0.12), stdMat(0x202834, 0.5));
      minH.position.set(0, 2.4, 0);
      minPiv.add(minH);
      minPiv.position.z = 0.36;
      minPiv.rotation.z = -1.4;
      watch.add(hourPiv, minPiv);
      makeGlow(watch, ctx.glowTex, 0xffdf9e, 20, 0, 0.2);
      scene.add(watch);
      anim.tickers.push((dt) => {
        minPiv.rotation.z -= dt * 0.08;
        hourPiv.rotation.z -= dt * 0.007;
      });

      for (const [x, z, r] of [[-9.5, 11, 0.4], [10.5, 10, -0.4]] as const) {
        if (!clearFn(x, z, 2)) continue;
        scene.add(placeModel("desk_books", { x, y: 0.25, z, scale: 0.85, rotY: r }));
        colliders.push({ x, z, r: 1.8 });
      }
      break;
    }

    case "azalea": {
      // Rolling mountain basin mounds framing horizon
      const hillIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(0x3e644c, 0.92, 0.0, 0x163024, 0.12), 14);
      for (let i = 0; i < 14; i++) {
        const p = polar(46 + (i % 3) * 3, i * (360 / 14) + 7);
        d.position.set(p.x, -0.8, p.z);
        d.rotation.set(0, i * 0.6, 0);
        d.scale.set(14, 7 + (i % 4) * 2, 11);
        d.updateMatrix();
        hillIM.setMatrixAt(i, d.matrix);
      }
      hillIM.instanceMatrix.needsUpdate = true;
      hillIM.receiveShadow = true;
      scene.add(hillIM);

      // Clear footpath from spawn (0,20) to altar (z>4) so field frames a walkable trail
      const onFootpath = (x: number, z: number) => Math.abs(x) < 3.4 && z > 3.5 && z < 28;
      const earthPath = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 25), stdMat(0x6a5b50, 0.95));
      earthPath.rotation.x = -Math.PI / 2;
      earthPath.position.set(0, 0.03, 15.5);
      earthPath.receiveShadow = true;
      scene.add(earthPath);

      // 14,000 real 5-petal azalea blossoms (Canvas alphaTest map -> crisp flowers, 1 draw call, zero sorting artifacts)
      const flowerCount = 14000;
      const flowerGeo = new THREE.PlaneGeometry(0.56, 0.56);
      flowerGeo.rotateX(-Math.PI / 2);
      const flowerMat = new THREE.MeshStandardMaterial({ map: makeBlossomTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.68, metalness: 0.0, emissive: 0xb83c74, emissiveIntensity: 0.12 });
      const fIM = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
      const palette = [0xf26da2, 0xf48cb8, 0xe35490, 0xff9ec8, 0xd94788, 0xf7b4d0];
      const cTmp = new THREE.Color();
      const bushCenters: { x: number; z: number; r: number }[] = [];
      for (let b = 0; b < 90; b++) {
        const p = polar(range(rand, 9.5, 38), range(rand, 0, 360));
        if (onFootpath(p.x, p.z)) continue;
        if (clearFn(p.x, p.z, 2.0)) bushCenters.push({ x: p.x, z: p.z, r: range(rand, 2.0, 4.4) });
      }
      let fi = 0;
      for (let attempt = 0; attempt < flowerCount * 4 && fi < flowerCount; attempt++) {
        const bc = bushCenters[attempt % bushCenters.length];
        if (!bc) break;
        const a = range(rand, 0, Math.PI * 2);
        const rr = Math.sqrt(rand()) * bc.r;
        const x = bc.x + Math.cos(a) * rr;
        const z = bc.z + Math.sin(a) * rr;
        if (Math.hypot(x, z) > 40.5 || onFootpath(x, z) || !clearFn(x, z, 0.1)) continue;
        d.position.set(x, range(rand, 0.35, 0.85), z);
        d.rotation.set(range(rand, -0.25, 0.25), range(rand, 0, 6.28), range(rand, -0.25, 0.25));
        d.scale.setScalar(range(rand, 0.85, 1.45));
        d.updateMatrix();
        fIM.setMatrixAt(fi, d.matrix);
        fIM.setColorAt(fi, cTmp.setHex(palette[fi % palette.length]));
        fi++;
      }
      fIM.count = fi;
      fIM.instanceMatrix.needsUpdate = true;
      if (fIM.instanceColor) fIM.instanceColor.needsUpdate = true;
      scene.add(fIM);

      // Leafy green shrubs under blossoms
      const shrubIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.7, 0), stdMat(0x2d5940, 0.9), 3000);
      let shi = 0;
      for (let i = 0; i < 4200 && shi < 3000; i++) {
        const bc = bushCenters[i % bushCenters.length];
        if (!bc) break;
        const a = i * 2.399;
        const rr = ((i % 19) / 19) * bc.r;
        const x = bc.x + Math.cos(a) * rr;
        const z = bc.z + Math.sin(a) * rr;
        if (onFootpath(x, z) || !clearFn(x, z, 0.3)) continue;
        d.position.set(x, 0.22, z);
        d.rotation.set(0, i, 0);
        d.scale.set(1.25, 0.6, 1.25);
        d.updateMatrix();
        shrubIM.setMatrixAt(shi++, d.matrix);
      }
      shrubIM.count = shi;
      shrubIM.instanceMatrix.needsUpdate = true;
      scene.add(shrubIM);

      // Stone lanterns flanking footpath + pagoda & pavilion beneath the full moon
      for (const [x, z] of [[-4.6, 16], [4.6, 16], [-4.6, 9], [4.6, 9]] as const) {
        safeModel(scene, colliders, clearFn, "stone_lantern", x, z, 0.6, 0, 0.55);
      }
      addMoonDisc(scene, ctx, 0xffeaf2, -15, 13.8, -96, 5.4);
      safeModel(scene, colliders, clearFn, "stone_pagoda", -15, -31, 0.62, 0.3, 2.3);
      safeModel(scene, colliders, clearFn, "hanok_house", -20, -26, 0.72, 0.6, 4.2);
      safeModel(scene, colliders, clearFn, "hanok_house", 20, -25, 0.72, -0.6, 4.2);
      break;
    }

    case "stars": {
      // Star map circle inlaid into hilltop ground around altar
      const chartRingMat = new THREE.MeshBasicMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.35, depthWrite: false });
      for (const rr of [10.5, 14.2]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(rr - 0.08, rr, 96), chartRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.05;
        scene.add(ring);
      }
      // Radial spoke lines like an astronomical planisphere
      const spokePts: number[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        spokePts.push(Math.cos(a) * 10.5, 0.05, Math.sin(a) * 10.5, Math.cos(a) * 14.2, 0.05, Math.sin(a) * 14.2);
      }
      const spGeo = new THREE.BufferGeometry();
      spGeo.setAttribute("position", new THREE.Float32BufferAttribute(spokePts, 3));
      scene.add(new THREE.LineSegments(spGeo, new THREE.LineBasicMaterial({ color: 0x8dbdff, transparent: true, opacity: 0.22 })));

      // Constellations high in the sky (steeper arcs so they sit inside upper viewport)
      const linePts: number[] = [];
      for (let c = 0; c < 7; c++) {
        const baseA = (c * 51 + 15) * (Math.PI / 180);
        let prev: [number, number, number] | null = null;
        for (let k = 0; k < 6; k++) {
          const a = baseA + k * 0.055 + Math.sin(k * 3 + c) * 0.02;
          const elev = 0.03 + (k % 3) * 0.025 + (c % 3) * 0.008;
          const r = 125;
          const pt: [number, number, number] = [Math.cos(a) * Math.cos(elev) * r, Math.sin(elev) * r, Math.sin(a) * Math.cos(elev) * r];
          if (prev) linePts.push(prev[0], prev[1], prev[2], pt[0], pt[1], pt[2]);
          prev = pt;
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
      scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xa8ccff, transparent: true, opacity: 0.68, fog: false })));
      const cNodePos = new Float32Array(linePts.length / 2);
      for (let i = 0; i < linePts.length; i += 6) {
        cNodePos[i / 6] = linePts[i]; cNodePos[i / 6 + 1] = linePts[i + 1]; cNodePos[i / 6 + 2] = linePts[i + 2];
      }
      const cng = new THREE.BufferGeometry();
      cng.setAttribute("position", new THREE.BufferAttribute(cNodePos, 3));
      scene.add(new THREE.Points(cng, new THREE.PointsMaterial({ color: 0xe8f3ff, size: 2.2, map: ctx.glowTex, transparent: true, opacity: 0.95, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));

      // Milky Way soft band of glow sprites/points low over northern horizon
      const mwCount = 420;
      const mwArr = new Float32Array(mwCount * 3);
      for (let i = 0; i < mwCount; i++) {
        const t = range(rand, -0.9, 0.9);
        const r = 118;
        const elev = 0.05 + t * 0.04 + range(rand, -0.025, 0.025);
        mwArr[i * 3] = Math.sin(t) * r;
        mwArr[i * 3 + 1] = Math.sin(elev) * 118;
        mwArr[i * 3 + 2] = -Math.cos(t) * 108;
      }
      const mwGeo = new THREE.BufferGeometry();
      mwGeo.setAttribute("position", new THREE.BufferAttribute(mwArr, 3));
      scene.add(new THREE.Points(mwGeo, new THREE.PointsMaterial({ color: 0xbcd6ff, size: 1.6, transparent: true, opacity: 0.5, map: ctx.glowTex, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));

      // North observatory scaled to vista sweet spot (top of telescope ~ y=16 at z=-28)
      const obs = new THREE.Group();
      obs.position.set(0, 0, -28);
      obs.scale.setScalar(0.82);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 8.0, 7, 32), stdMat(0x425a80, 0.72, 0.18));
      drum.position.y = 3.5;
      drum.receiveShadow = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(7.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(0x6484b2, 0.38, 0.62, 0x223a5e, 0.28));
      dome.position.y = 7;
      dome.castShadow = true;
      const slit = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.2, 5.2), stdMat(0x101c34, 0.9));
      slit.position.set(0, 9.2, 3.2);
      slit.rotation.x = -0.5;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 10.5, 16), stdMat(0xd8b56a, 0.26, 0.85, 0x8a6a2a, 0.28));
      tube.position.set(0, 10.2, 2.2);
      tube.rotation.x = 0.72;
      obs.add(drum, dome, slit, tube);
      makeGlow(obs, ctx.glowTex, 0xa8d0ff, 14, 13, 0.22).position.z = 5;
      scene.add(obs);
      colliders.push({ x: 0, z: -28, r: 7.4 });
      addInvisibleOccluder(scene, occluders, 0, 7, -28, 13, 14, 13);

      // Brass refractor telescope on tripod left knoll
      const scope = new THREE.Group();
      scope.position.set(-13.5, 0, -13);
      scope.scale.setScalar(0.9);
      for (let l = 0; l < 3; l++) {
        const a = (l / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.4, 8), stdMat(0x6b4a2f, 0.7));
        leg.position.set(Math.cos(a) * 1.2, 1.9, Math.sin(a) * 1.2);
        leg.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
        scope.add(leg);
      }
      const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 8.5, 20), stdMat(0xe2c177, 0.25, 0.85, 0x9a7638, 0.28));
      sTube.position.set(0, 4.4, 0);
      sTube.rotation.x = 0.85;
      scope.add(sTube);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), glowBasic(0x9fd8ff));
      lens.position.set(0, 7.5, 3.1);
      scope.add(lens);
      scene.add(scope);
      colliders.push({ x: -13.5, z: -13, r: 2.0 });

      makeWindmill(scene, 17, -15, 0.95, 0x8d7f6b, anim, ctx, colliders);
      addMoonDisc(scene, ctx, 0xeaf2ff, -8, 14.2, -102, 4.8);

      // Birch / pine forest ring framing horizon
      const trees: { x: number; z: number; h: number; tint: number }[] = [];
      for (let i = 0; i < 120 && trees.length < 44; i++) {
        const p = polar(range(rand, 26, 39), range(rand, 0, 360));
        if (clearFn(p.x, p.z, 2.8)) trees.push({ x: p.x, z: p.z, h: range(rand, 6, 9), tint: i % 3 === 0 ? 0x4b8a7a : 0x356d5e });
      }
      buildTreeField(scene, trees, 0xe2e2d6, "cone");
      for (const t of trees) colliders.push({ x: t.x, z: t.z, r: 0.6 });

      // Warm cottage with glowing window at foot of observatory (Poet's room)
      safeModel(scene, colliders, clearFn, "hanok_house", -16, -27, 0.62, 0.5, 3.5);
      break;
    }

    case "buckwheat": {
      // Two-layer buckwheat: green swaying stalks + ivory flower clusters (18,000 instances x2 = 2 draw calls)
      const total = 18000;
      const stalkGeo = new THREE.CylinderGeometry(0.022, 0.04, 0.88, 4);
      stalkGeo.translate(0, 0.44, 0);
      const headGeo = new THREE.IcosahedronGeometry(0.115, 0);
      headGeo.scale(1, 0.72, 1);
      headGeo.translate(0, 0.9, 0);
      const mats: THREE.Matrix4[] = [];
      const stalkCols: THREE.Color[] = [];
      const headCols: THREE.Color[] = [];
      const headPalette = [0xf3ecdc, 0xebe4d4, 0xf8f3e8, 0xe5dfd2];
      const stalkPalette = [0x5f7d58, 0x6d8a60, 0x547350, 0x759468];
      const cTmp = new THREE.Color();
      const onPath = (x: number, z: number) => Math.abs(x) < 3.3 && z > 3.5 && z < 29;

      // Dirt footpath under open lane
      const pathMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 26), stdMat(0x5c4e41, 0.96));
      pathMesh.rotation.x = -Math.PI / 2;
      pathMesh.position.set(0, 0.03, 15.5);
      pathMesh.receiveShadow = true;
      scene.add(pathMesh);
      // Low rustic wooden fence along both sides of footpath
      const fenceWood = stdMat(0x6a4f38, 0.85);
      for (const fx of [-3.4, 3.4]) {
        for (let z = 5; z <= 27; z += 3.1) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), fenceWood);
          post.position.set(fx, 0.55, z);
          scene.add(post);
        }
        for (const ry of [0.45, 0.9]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 23), fenceWood);
          rail.position.set(fx, ry, 16);
          scene.add(rail);
        }
      }

      for (let attempt = 0; attempt < total * 3 && mats.length < total; attempt++) {
        const a = range(rand, 0, 360);
        const r = Math.sqrt(range(rand, 60, 1560));
        const p = polar(r, a);
        if (onPath(p.x, p.z) || !clearFn(p.x, p.z, 0.18)) continue;
        d.position.set(p.x, 0, p.z);
        d.rotation.set(0, range(rand, 0, 6.28), 0);
        d.scale.setScalar(range(rand, 0.82, 1.28));
        d.updateMatrix();
        mats.push(d.matrix.clone());
        stalkCols.push(cTmp.setHex(stalkPalette[mats.length % stalkPalette.length]).clone());
        headCols.push(new THREE.Color(headPalette[mats.length % headPalette.length]));
      }
      makeSwayField(scene, wind, stalkGeo, 0xffffff, 0x1c3322, 0.08, mats, stalkCols, 0.16, 0.9);
      makeSwayField(scene, wind, headGeo, 0xffffff, 0xd8d0c0, 0.2, mats, headCols, 0.16, 0.9);

      // Layered misty mountains & moon inside vista framing
      const mtnIM = new THREE.InstancedMesh(new THREE.ConeGeometry(18, 30, 6), stdMat(0x263b52, 0.95), 22);
      for (let i = 0; i < 22; i++) {
        const p = polar(96 + (i % 3) * 8, i * (360 / 22));
        const h = 16 + (i % 4) * 4;
        d.position.set(p.x, h * 0.4, p.z);
        d.rotation.set(0, i * 0.7, 0);
        d.scale.set(1.25, h / 30, 1.2);
        d.updateMatrix();
        mtnIM.setMatrixAt(i, d.matrix);
      }
      mtnIM.instanceMatrix.needsUpdate = true;
      scene.add(mtnIM);
      addMoonDisc(scene, ctx, 0xf4f7ff, -16, 13.8, -98, 5.8);

      // Winding moonlit stream ribbon at x ~ 22
      const ribbonPts = 48;
      const positions: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= ribbonPts; i++) {
        const z = -40 + (i / ribbonPts) * 80;
        const x = 23 + Math.sin(z * 0.11) * 3.8;
        positions.push(x - 1.8, 0.04, z, x + 1.8, 0.04, z);
        if (i < ribbonPts) {
          const k = i * 2;
          indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      rGeo.setIndex(indices);
      rGeo.computeVertexNormals();
      scene.add(new THREE.Mesh(rGeo, new THREE.MeshStandardMaterial({ map: makeGroundTexture(0x4f80b8, "water"), color: 0xffffff, emissive: 0x2b588c, emissiveIntensity: 0.4, roughness: 0.18, metalness: 0.45, side: THREE.DoubleSide })));

      safeModel(scene, colliders, clearFn, "hanok_house", -24, -25, 0.72, 0.5, 4.0);
      makeWindmill(scene, -18, 14, 0.85, 0x7a746c, anim, ctx, colliders);

      // Pack donkeys with cargo panniers along path edge
      for (const [dx, dz, ry] of [[-7.5, 10, 0.4], [-9.4, 11.6, 0.65], [-6.2, 13, 0.2]] as const) {
        if (!clearFn(dx, dz, 1.2)) continue;
        const donkey = new THREE.Group();
        donkey.position.set(dx, 0, dz);
        donkey.rotation.y = ry;
        const hide = stdMat(0x8c8882, 0.88);
        const dark = stdMat(0x55524e, 0.9);
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 1.8), hide);
        body.position.y = 1.15;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.85), hide);
        head.position.set(0, 1.68, 1.02);
        head.rotation.x = 0.25;
        donkey.add(body, head);
        for (const ex of [-0.18, 0.18]) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.48, 5), dark);
          ear.position.set(ex, 2.15, 0.85);
          donkey.add(ear);
        }
        for (const [lx, lz] of [[-0.34, -0.62], [0.34, -0.62], [-0.34, 0.62], [0.34, 0.62]] as const) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 1.0, 6), dark);
          leg.position.set(lx, 0.5, lz);
          donkey.add(leg);
        }
        for (const sx of [-0.62, 0.62]) {
          const pack = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 8), stdMat(sx < 0 ? 0xc59b58 : 0xb5794e, 0.85));
          pack.scale.set(0.75, 1.0, 1.35);
          pack.position.set(sx, 1.42, -0.05);
          donkey.add(pack);
        }
        donkey.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = true;
        });
        scene.add(donkey);
        colliders.push({ x: dx, z: dz, r: 1.3 });
      }
      break;
    }

    case "shower": {
      // Golden barley patches on hillsides (warm golden ears, swaying)
      const total = 6000;
      const geo = new THREE.ConeGeometry(0.1, 0.85, 5);
      geo.translate(0, 0.425, 0);
      const mats: THREE.Matrix4[] = [];
      const cols: THREE.Color[] = [];
      const patchCenters: { x: number; z: number }[] = [];
      for (let i = 0; i < 10; i++) {
        const p = polar(33, i * 36 + 14);
        patchCenters.push({ x: p.x, z: p.z });
      }
      for (let attempt = 0; attempt < total * 3 && mats.length < total; attempt++) {
        const pc = patchCenters[attempt % patchCenters.length];
        const x = pc.x + range(rand, -5.2, 5.2);
        const z = pc.z + range(rand, -5.2, 5.2);
        if (!clearFn(x, z, 1.4) || Math.hypot(x, z) > 40.5) continue;
        d.position.set(x, 0, z);
        d.rotation.set(0, range(rand, 0, 3), 0);
        d.scale.setScalar(range(rand, 0.85, 1.25));
        d.updateMatrix();
        mats.push(d.matrix.clone());
        cols.push(new THREE.Color(attempt % 2 === 0 ? 0xe7c76b : 0xd4ae52));
      }
      makeSwayField(scene, wind, geo, 0xffffff, 0x7a5a18, 0.1, mats, cols, 0.16, 0.85);

      // Rainbow arch over the post-shower valley (6 pastel bands, sized to fit vista frame)
      const rainbowCols = [0xf28b82, 0xfbbc04, 0xfdd663, 0x81c995, 0x8ab4f8, 0xc58af9];
      rainbowCols.forEach((col, i) => {
        const rr = 14.2 + i * 0.52;
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(rr, 0.26, 8, 72, Math.PI),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.44, depthWrite: false, fog: false }),
        );
        arc.position.set(0, 1.2, -36);
        scene.add(arc);
      });
      makeGlow(scene, ctx.glowTex, 0xfff1c8, 34, 6, 0.16).position.set(0, 6, -37);

      // Stream with animated ripple rings
      const positions: number[] = [];
      const indices: number[] = [];
      const N = 40;
      const streamX = (z: number) => 18 + Math.sin(z * 0.12) * 3.2;
      for (let i = 0; i <= N; i++) {
        const z = -38 + (i / N) * 76;
        const x = streamX(z);
        positions.push(x - 2.1, 0.04, z, x + 2.1, 0.04, z);
        if (i < N) {
          const k = i * 2;
          indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      rg.setIndex(indices);
      rg.computeVertexNormals();
      scene.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: makeGroundTexture(0x4fa8b8, "water"), color: 0xffffff, emissive: 0x276d78, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.35, side: THREE.DoubleSide })));

      anim.puddleRipples = [];
      for (let i = 0; i < 8; i++) {
        const z = -30 + i * 8.5;
        const rip = makeRing(1.0, 0.09, 0xd8fbff, 0.5);
        rip.position.set(streamX(z) + ((i % 3) - 1) * 0.7, 0.065, z);
        scene.add(rip);
        anim.puddleRipples.push(rip);
      }

      // Stone bridge across stream
      const bz = -9;
      const bx = streamX(bz);
      scene.add(placeModel("stone_bridge", { x: bx, z: bz, scale: 0.78, rotY: 0 }));
      colliders.push({ x: bx - 4.6, z: bz, r: 1.4 }, { x: bx + 4.6, z: bz, r: 1.4 });

      // Glossy puddles on ground
      for (const [px, pz, pr] of [[-7, 14, 1.6], [7, 18, 1.2], [-11, 6, 1.1], [5, -8, 1.5]] as const) {
        const pud = new THREE.Mesh(new THREE.CircleGeometry(pr, 28), new THREE.MeshStandardMaterial({ color: 0x9ad8d8, emissive: 0x3a7d82, emissiveIntensity: 0.25, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.55 }));
        pud.rotation.x = -Math.PI / 2;
        pud.position.set(px, 0.045, pz);
        scene.add(pud);
      }

      // 12 floating pastel umbrellas in sky (solid opaque colors, deeper canopy silhouette, high above eye level)
      const uCount = 12;
      const canGeo = new THREE.SphereGeometry(2.05, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.46);
      canGeo.scale(1, 0.68, 1);
      const canMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.03, side: THREE.DoubleSide });
      const canIM = new THREE.InstancedMesh(canGeo, canMat, uCount);
      const shaftIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.065, 2.5, 6), stdMat(0xd8c29a, 0.55), uCount);
      const uColors = [0xf26fa5, 0xf7c948, 0x5ec2e8, 0x7bd89c, 0xf79d65, 0xb794f6];
      const uData: { x: number; y: number; z: number; ph: number; tilt: number }[] = [];
      let ui = 0;
      for (let i = 0; i < 24 && uData.length < uCount; i++) {
        const p = polar(range(rand, 15, 32), i * (360 / 14) + 24);
        if (Math.abs(p.x) < 5.5 && p.z > -4) continue; // keep central sightline open
        canIM.setColorAt(ui, new THREE.Color(uColors[ui % uColors.length]));
        uData.push({ x: p.x, y: range(rand, 8, 14), z: p.z, ph: ui * 0.9, tilt: range(rand, -0.14, 0.14) });
        ui++;
      }
      canIM.count = uData.length;
      shaftIM.count = uData.length;
      if (canIM.instanceColor) canIM.instanceColor.needsUpdate = true;
      scene.add(canIM, shaftIM);
      anim.tickers.push((_dt, t) => {
        uData.forEach((u, i) => {
          const y = u.y + Math.sin(t * 0.7 + u.ph) * 0.65;
          d.position.set(u.x, y, u.z);
          d.rotation.set(u.tilt, t * 0.24 + u.ph, u.tilt * 0.6);
          d.scale.setScalar(1);
          d.updateMatrix();
          canIM.setMatrixAt(i, d.matrix);
          d.position.y -= 1.25;
          d.updateMatrix();
          shaftIM.setMatrixAt(i, d.matrix);
        });
        canIM.instanceMatrix.needsUpdate = true;
        shaftIM.instanceMatrix.needsUpdate = true;
      });

      // Village houses & jujube trees & pebbles
      for (const [x, z, ry] of [[-25, -23, 0.6], [25, -25, -0.6], [-28, 12, 1.2]] as const) {
        safeModel(scene, colliders, clearFn, "hanok_house", x, z, 0.75, ry, 4.0);
      }
      const trees: { x: number; z: number; h: number; tint: number }[] = [];
      for (const [x, z] of [[-21, -17], [22, -20], [-24, 8], [25, 15], [16, 27]] as const) {
        if (clearFn(x, z, 2.4)) trees.push({ x, z, h: 5.4, tint: 0x4f8a58 });
      }
      buildTreeField(scene, trees, 0x5a402c, "sphere");

      const pebIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8), stdMat(0xf7fbff, 0.28, 0.05, 0xe4f4ff, 0.3), 90);
      let pi = 0;
      for (let i = 0; i < 160 && pi < 90; i++) {
        const z = range(rand, -32, 32);
        const x = streamX(z) + (i % 2 === 0 ? 2.8 : -2.8) + range(rand, -0.6, 0.6);
        if (Math.hypot(x - streamX(-9), z - -9) < 3) continue;
        d.position.set(x, 0.12, z);
        d.rotation.set(0, range(rand, 0, 3), 0);
        d.scale.set(1.3, 0.62, 1);
        d.updateMatrix();
        pebIM.setMatrixAt(pi++, d.matrix);
      }
      pebIM.count = pi;
      pebIM.instanceMatrix.needsUpdate = true;
      scene.add(pebIM);
      break;
    }

    case "plaza": {
      // Checkerboard stone tiles (slightly toned for contrast with glowing targets)
      const tiles: { x: number; z: number; even: boolean }[] = [];
      for (let gx = -7; gx <= 7; gx++) {
        for (let gz = -7; gz <= 7; gz++) tiles.push({ x: gx * 4.2, z: gz * 4.2, even: (gx + gz) % 2 === 0 });
      }
      const tileIM = new THREE.InstancedMesh(new THREE.BoxGeometry(4.06, 0.035, 4.06), stdMat(0xffffff, 0.8, 0.05), tiles.length);
      tiles.forEach((t, i) => {
        d.position.set(t.x, 0.018, t.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        tileIM.setMatrixAt(i, d.matrix);
        tileIM.setColorAt(i, new THREE.Color(t.even ? 0x9da7b4 : 0x7f8996));
      });
      tileIM.instanceMatrix.needsUpdate = true;
      if (tileIM.instanceColor) tileIM.instanceColor.needsUpdate = true;
      tileIM.receiveShadow = true;
      scene.add(tileIM);

      // White marble colonnade arcs slightly closer so columns frame vista
      const colPositions: { x: number; z: number }[] = [];
      for (const rangeAngles of [[54, 126], [234, 306]] as const) {
        for (let a = rangeAngles[0]; a <= rangeAngles[1]; a += 9) {
          const p = polar(30.5, a);
          colPositions.push({ x: p.x, z: p.z });
        }
      }
      const colIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.8, 1.0, 12, 20), stdMat(0xdde3ec, 0.45, 0.1), colPositions.length);
      const capIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.6, 2.5), stdMat(0xcbd4e0, 0.5, 0.1), colPositions.length);
      colPositions.forEach((p, i) => {
        d.position.set(p.x, 6, p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        colIM.setMatrixAt(i, d.matrix);
        d.position.y = 12.3;
        d.updateMatrix();
        capIM.setMatrixAt(i, d.matrix);
        colliders.push({ x: p.x, z: p.z, r: 1.2 });
      });
      colIM.instanceMatrix.needsUpdate = true;
      capIM.instanceMatrix.needsUpdate = true;
      colIM.castShadow = true;
      colIM.receiveShadow = true;
      scene.add(colIM, capIM);
      occluders.push(colIM);

      // North monumental obelisk + glowing clock disc sized for frame (top ~ y=18 at z=-30)
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 2.2, 18, 4), stdMat(0xdde3ec, 0.45, 0.15));
      tower.position.set(0, 9, -30);
      tower.rotation.y = Math.PI / 4;
      tower.castShadow = true;
      scene.add(tower);
      const clockFace = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), stdMat(0xffffff, 0.3, 0, 0xe8f1ff, 1.4));
      clockFace.position.set(0, 13.8, -28.55);
      scene.add(clockFace);
      const ch1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.06), stdMat(0x252b35, 0.5));
      ch1.position.set(0, 14.3, -28.5);
      const ch2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.06), stdMat(0x252b35, 0.5));
      ch2.position.set(0.38, 13.8, -28.5);
      scene.add(ch1, ch2);
      colliders.push({ x: 0, z: -30, r: 3.2 });
      addInvisibleOccluder(scene, occluders, 0, 9, -30, 4.4, 18, 4.4);

      // 64 wordless colored flags on high catenary ropes (y = 11.5..14 so never at eye height)
      const flagMats: THREE.Matrix4[] = [];
      const flagCols: THREE.Color[] = [];
      const fColors = [0xc46a5a, 0x5a7fa8, 0xd4a956, 0x5f8d76, 0xd9d3c4, 0x8b6d99];
      const linePos: number[] = [];
      for (let s = 0; s < 4; s++) {
        const zLine = -22 + s * 12;
        const span = 54;
        const yTop = 12.5 + (s % 2) * 2.0;
        for (let seg = 0; seg < 16; seg++) {
          const f1 = seg / 16;
          const f2 = (seg + 1) / 16;
          linePos.push(-span / 2 + f1 * span, yTop - Math.sin(f1 * Math.PI) * 2.0, zLine, -span / 2 + f2 * span, yTop - Math.sin(f2 * Math.PI) * 2.0, zLine);
        }
        for (let k = 0; k < 16; k++) {
          const f = (k + 0.5) / 16;
          const x = -span / 2 + f * span;
          const y = yTop - Math.sin(f * Math.PI) * 2.0 - 1.15;
          d.position.set(x, y, zLine);
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          flagMats.push(d.matrix.clone());
          flagCols.push(new THREE.Color(fColors[(k + s * 2) % fColors.length]));
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(linePos, 3));
      scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x697382, transparent: true, opacity: 0.5 })));
      const flagGeo = new THREE.PlaneGeometry(1.7, 1.15);
      flagGeo.translate(0, 0.575, 0);
      makeSwayField(scene, wind, flagGeo, 0xffffff, 0x1a2028, 0.05, flagMats, flagCols, 0.22, 1.15);

      // Dark closed "room" monolith cubes with warm slit light
      for (const [x, z] of [[-23, -8], [24, -6]] as const) {
        const cube = new THREE.Mesh(new THREE.BoxGeometry(5.8, 6.6, 5.8), stdMat(0x232830, 0.92, 0.1));
        cube.position.set(x, 3.3, z);
        cube.castShadow = true;
        cube.receiveShadow = true;
        const slitLight = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 3.2), glowBasic(0xffe4a8));
        slitLight.position.set(x + (x < 0 ? 2.92 : -2.92), 3.2, z);
        slitLight.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(cube, slitLight);
        colliders.push({ x, z, r: 4.0 });
        occluders.push(cube);
      }

      // Cross-searchlights in sky
      for (const [sx, rz] of [[-26, 0.55], [26, -0.55]] as const) {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 3.2, 42, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xdceeff, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        beam.position.set(sx, 18, -22);
        beam.rotation.z = rz;
        scene.add(beam);
      }

      for (let i = 0; i < 9; i++) {
        const b = createBird(0xf8fbff);
        scene.add(b);
        anim.birds.push({ group: b, phase: i * 0.7, radius: 11 + (i % 4) * 4, height: 10 + (i % 5) * 1.6 });
      }
      break;
    }

    case "ball": {
      // 42 corrugated-roof hillside houses climbing the NORTH slope as a terraced amphitheater (a=180 is -z)
      interface HouseInfo { x: number; z: number; y: number; ry: number; s: number; roofCol: number; wallCol: number }
      const houses: HouseInfo[] = [];
      const roofPalette = [0xb8543e, 0x5c7d99, 0x98a2aa, 0xa56a44, 0x4d6e82, 0xc27d3a];
      const wallPalette = [0xcbb79a, 0xb8a58c, 0xd8c6ab, 0xa89a86, 0xbfa98b];
      // Dense rising village on north arc: three terraces at y = 0, 3.4, 6.8
      const northTiers = [
        { r: 26.5, y: 0, count: 13, start: 116, end: 244 },
        { r: 31.0, y: 3.4, count: 14, start: 112, end: 248 },
        { r: 35.5, y: 6.8, count: 15, start: 110, end: 250 },
      ];
      northTiers.forEach((tier, ti) => {
        for (let k = 0; k < tier.count; k++) {
          const a = tier.start + (k / (tier.count - 1)) * (tier.end - tier.start);
          const p = polar(tier.r, a);
          if (ti === 0 && !clearFn(p.x, p.z, 2.6)) continue;
          houses.push({ x: p.x, z: p.z, y: tier.y, ry: Math.atan2(-p.x, -p.z), s: range(rand, 0.85, 1.08), roofCol: roofPalette[(k + ti) % roofPalette.length], wallCol: wallPalette[(k * 2 + ti) % wallPalette.length] });
        }
      });
      // Stone retaining walls under elevated terraces
      for (const [r, h, y] of [[30.5, 3.4, 1.7], [35.0, 6.8, 3.4]] as const) {
        const wallSegIM = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, h, 2.4), stdMat(0x5d6068, 0.92), 24);
        let wsi = 0;
        for (let a = 114; a <= 246; a += 6) {
          const p = polar(r, a);
          d.position.set(p.x, y, p.z);
          d.rotation.set(0, Math.atan2(-p.x, -p.z), 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          wallSegIM.setMatrixAt(wsi++, d.matrix);
        }
        wallSegIM.count = wsi;
        wallSegIM.instanceMatrix.needsUpdate = true;
        wallSegIM.receiveShadow = true;
        scene.add(wallSegIM);
      }

      const wallIM = new THREE.InstancedMesh(new THREE.BoxGeometry(3.9, 3.0, 3.4), stdMat(0xffffff, 0.88), houses.length);
      const roofIM = new THREE.InstancedMesh(new THREE.BoxGeometry(4.5, 0.24, 4.0), stdMat(0xffffff, 0.55, 0.35), houses.length);
      const winIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 0.7), glowBasic(0xffcf7a), houses.length * 2);
      let wi = 0;
      houses.forEach((h, i) => {
        const c = new THREE.Color();
        d.position.set(h.x, h.y + 1.5 * h.s, h.z);
        d.rotation.set(0, h.ry, 0);
        d.scale.set(h.s, h.s, h.s);
        d.updateMatrix();
        wallIM.setMatrixAt(i, d.matrix);
        wallIM.setColorAt(i, c.setHex(h.wallCol));

        d.position.set(h.x, h.y + 3.15 * h.s, h.z);
        d.rotation.set(0.1, h.ry, 0.05);
        d.updateMatrix();
        roofIM.setMatrixAt(i, d.matrix);
        roofIM.setColorAt(i, c.setHex(h.roofCol));

        for (const wx of [-0.95, 0.95]) {
          const lx = wx * h.s;
          const lz = 1.72 * h.s;
          d.position.set(h.x + Math.cos(h.ry) * lx + Math.sin(h.ry) * lz, h.y + 1.75 * h.s, h.z - Math.sin(h.ry) * lx + Math.cos(h.ry) * lz);
          d.rotation.set(0, h.ry, 0);
          d.scale.set(h.s, h.s, 1);
          d.updateMatrix();
          winIM.setMatrixAt(wi, d.matrix);
          winIM.setColorAt(wi, new THREE.Color(i % 5 === 0 ? 0x5d6d8a : 0xffcf7a));
          wi++;
        }
        if (h.y < 1) colliders.push({ x: h.x, z: h.z, r: 2.5 * h.s });
      });
      for (const im of [wallIM, roofIM, winIM]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        scene.add(im);
      }
      wallIM.castShadow = true;
      wallIM.receiveShadow = true;
      occluders.push(wallIM);

      // Utility poles + high alley string bulbs on hillside slope (y = 7.5, sag to 6.2 — above head height)
      const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.15, 8.2, 6), stdMat(0x4a3a2e, 0.85), 18);
      const bulbIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 8, 6), glowBasic(0xffc466), 220);
      let bi = 0;
      let piPole = 0;
      const wirePts: number[] = [];
      for (let s = 0; s < 9; s++) {
        const a1 = 118 + s * 14;
        const a2 = a1 + 11;
        const p1 = polar(23.5, a1);
        const p2 = polar(23.5, a2);
        for (const p of [p1, p2]) {
          d.position.set(p.x, 4.1, p.z);
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          poleIM.setMatrixAt(piPole++, d.matrix);
        }
        const y1 = 7.6;
        for (let seg = 0; seg < 8; seg++) {
          const f1 = seg / 8;
          const f2 = (seg + 1) / 8;
          wirePts.push(p1.x + (p2.x - p1.x) * f1, y1 - Math.sin(f1 * Math.PI) * 1.1, p1.z + (p2.z - p1.z) * f1, p1.x + (p2.x - p1.x) * f2, y1 - Math.sin(f2 * Math.PI) * 1.1, p1.z + (p2.z - p1.z) * f2);
        }
        for (let k = 0; k < 16 && bi < 220; k++) {
          const f = k / 15;
          d.position.set(p1.x + (p2.x - p1.x) * f, y1 - Math.sin(f * Math.PI) * 1.1, p1.z + (p2.z - p1.z) * f);
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          bulbIM.setMatrixAt(bi++, d.matrix);
        }
      }
      poleIM.count = piPole;
      poleIM.instanceMatrix.needsUpdate = true;
      bulbIM.count = bi;
      bulbIM.instanceMatrix.needsUpdate = true;
      scene.add(poleIM, bulbIM);
      const wg = new THREE.BufferGeometry();
      wg.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
      scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2c3448, transparent: true, opacity: 0.7 })));

      // 8 levitating colorful balls above the hillside village with 3D shading (MeshStandardMaterial + rim rings)
      const orbColors = [0x7de6ff, 0xffd27a, 0xff9ec4, 0xf2f6ff, 0x8affd8, 0xffb36b];
      const bigOrbs: { m: THREE.Group; ph: number; baseY: number; x: number; z: number }[] = [];
      const orbSpots = [
        { x: -9, y: 12, z: -19, r: 1.7 },
        { x: 9, y: 14.5, z: -21, r: 1.9 },
        { x: -18, y: 10, z: -8, r: 1.3 },
        { x: 20, y: 10.5, z: -7, r: 1.5 },
        { x: 0, y: 16.5, z: -27, r: 2.0 },
        { x: -24, y: 13.8, z: -25, r: 1.8 },
        { x: 24, y: 13.8, z: -25, r: 1.7 },
        { x: -3, y: 10, z: -11, r: 1.2 },
      ];
      orbSpots.forEach((o, i) => {
        const col = orbColors[i % orbColors.length];
        const grp = new THREE.Group();
        const m = new THREE.Mesh(new THREE.SphereGeometry(o.r, 28, 20), stdMat(col, 0.32, 0.1, col, 0.85));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(o.r * 1.35, 0.05, 8, 48), glowBasic(col));
        ring.rotation.x = 1.15;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctx.glowTex, color: col, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.set(o.r * 5.2, o.r * 5.2, 1);
        grp.add(m, ring, glow);
        grp.position.set(o.x, o.y, o.z);
        scene.add(grp);
        bigOrbs.push({ m: grp, ph: i * 1.1, baseY: o.y, x: o.x, z: o.z });
      });
      anim.tickers.push((_dt, t) => {
        for (const o of bigOrbs) {
          o.m.position.y = o.baseY + Math.sin(t * 0.38 + o.ph) * 1.4;
          o.m.position.x = o.x + Math.cos(t * 0.2 + o.ph) * 1.2;
          o.m.rotation.y = t * 0.2 + o.ph;
        }
      });

      // Colorful kites circling
      for (let k = 0; k < 4; k++) {
        const kite = new THREE.Group();
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.1, 0, -0.75, 0, 0, 0, -0.95, 0, 0.75, 0, 0], 3));
        geo.setIndex([0, 1, 2, 0, 2, 3]);
        geo.computeVertexNormals();
        const km = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: orbColors[k], side: THREE.DoubleSide, emissive: orbColors[k], emissiveIntensity: 0.35, roughness: 0.6 }));
        kite.add(km);
        scene.add(kite);
        anim.tickers.push((_dt, t) => {
          const ph = t * 0.16 + k * 1.6;
          kite.position.set(Math.cos(ph) * (18 + k * 3), 11 + Math.sin(t * 0.6 + k) * 1.2, Math.sin(ph) * (16 + k * 2) - 8);
          kite.rotation.set(0.3, -ph + Math.PI / 2, Math.sin(t + k) * 0.2);
        });
      }
      addMoonDisc(scene, ctx, 0xdce9ff, -26, 14.2, -104, 4.6);
      break;
    }

    default:
      break;
  }
}


export function buildExpandedBookWorld(
  id: BookId,
  savedActivated: [boolean, boolean, boolean],
  ctx: BuildContext,
  savedEchoes: number[] = [],
): WorldScene {
  const book = getBook(id);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(book.id === "yeolha" ? 0x4b3330 : book.skyColor);
  const fog = new THREE.FogExp2(book.id === "yeolha" ? 0x5c3f36 : book.fogColor, book.id === "yeolha" ? 0.0105 : book.fogDensity);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(0xd8e4ff, book.groundHex, 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(book.id === "yeolha" ? 0xffcf9a : book.id === "plaza" ? 0xffffff : 0xe8eeff, book.id === "plaza" ? 2.4 : 2.2);
  sun.position.set(book.id === "yeolha" ? -34 : -20, book.id === "yeolha" ? 24 : 38, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.camera.far = 120;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Cool rim fill light for 3D volume without extra point-light shadows
  const rim = new THREE.DirectionalLight(book.accentHex, 0.62);
  rim.position.set(26, 18, -30);
  scene.add(rim);
  const heroLight = new THREE.PointLight(book.glowHex, 3.4, 64, 1.2);
  heroLight.position.set(0, 14, -24);
  scene.add(heroLight);

  const wind = makeWindSystem();
  const anim: AnimRefs = { birds: [], tickers: [] };

  // Playfield layout
  const targetPositions = [
    { ...polar(21, 35), r: 4.5 },
    { ...polar(24, 145), r: 4.5 },
    { ...polar(24, 265), r: 4.5 },
  ];
  const echoPositions = [
    { ...polar(15.5, 100), r: 3.5 },
    { ...polar(17, 200), r: 3.5 },
    { ...polar(16, 305), r: 3.5 },
  ];
  const anchorAngles = [30, 122, 212, 305];
  const anchorPositions = anchorAngles.map((a) => ({ ...polar(12.5, a), r: 3.5 }));

  const protectedSpots = [
    ...targetPositions,
    ...echoPositions,
    ...anchorPositions,
    { x: 0, z: 24, r: 6.5 },
    { x: 0, z: 20, r: 6.5 },
    { x: 0, z: 0, r: 8.5 },
    ...targetPositions.map((p) => ({ x: p.x * 0.5, z: p.z * 0.5, r: 4.2 })),
  ];
  const clearFn = (x: number, z: number, m: number): boolean => {
    if (Math.hypot(x, z) < 9.2) return false;
    return protectedSpots.every((s) => Math.hypot(x - s.x, z - s.z) > s.r + m);
  };

  // Ground plane
  const groundKind: "grass" | "stone" | "water" | "ink" | "cobble" =
    id === "simcheong" ? "water" : id === "mujung" || id === "ball" ? "cobble" : id === "wings" ? "ink" : id === "plaza" || id === "yeolha" ? "stone" : "grass";
  const groundBaseOverride: Partial<Record<BookId, number>> = { buckwheat: 0x3d4f45, azalea: 0x3c4c42, ball: 0x6c6860, stars: 0x2f4046 };
  const groundMat = new THREE.MeshStandardMaterial({
    map: makeGroundTexture(groundBaseOverride[id] ?? book.groundHex, groundKind),
    roughness: groundKind === "water" ? 0.28 : 0.88,
    metalness: groundKind === "water" ? 0.3 : 0.04,
  });
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(47, 48.5, 1.2, 96), groundMat);
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  // Outer brass/glowing horizon ring + radial path page-stones
  scene.add(makeRing(42.2, 0.22, book.accentHex, 0.42));
  scene.add(makeRing(8.2, 0.1, book.accentHex, 0.28));

  const pageStoneGeo = new THREE.BoxGeometry(1.1, 0.04, 1.5);
  const pageStoneMat = stdMat(0xd6ccb4, 0.85, 0.02, book.accentHex, 0.06);
  const pageIM = new THREE.InstancedMesh(pageStoneGeo, pageStoneMat, 90);
  const d = new THREE.Object3D();
  let pi = 0;
  for (const tp of targetPositions) {
    const dist = Math.hypot(tp.x, tp.z);
    const steps = 16;
    for (let s = 1; s < steps && pi < 90; s++) {
      const f = s / steps;
      d.position.set(tp.x * f + Math.sin(s * 1.7) * 0.35, 0.03, tp.z * f + Math.cos(s * 1.3) * 0.35);
      d.rotation.set(0, Math.atan2(tp.x, tp.z) + Math.sin(s) * 0.2, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      pageIM.setMatrixAt(pi++, d.matrix);
    }
    void dist;
  }
  pageIM.count = pi;
  pageIM.instanceMatrix.needsUpdate = true;
  pageIM.receiveShadow = true;
  scene.add(pageIM);

  addSkyStars(scene, id === "stars" ? 2200 : 620, book.seed + 19, 0xdce8ff, id === "stars" ? 1.05 : 0.85);

  const colliders: { x: number; z: number; r: number }[] = [];
  const occluders: THREE.Object3D[] = [];
  const nodes: WorldNode[] = [];

  const contrails: THREE.Mesh[] = [];
  const targetNodes: WorldNode[] = [];
  for (let ti = 0; ti < 3; ti++) {
    const built = buildTargetNodeLocal(book, ti, targetPositions[ti], savedActivated[ti], ctx, colliders, scene);
    nodes.push(built.node);
    targetNodes.push(built.node);
    contrails.push(built.contrail);
  }
  for (let ai = 0; ai < anchorAngles.length; ai++) {
    nodes.push(buildAnchorNodeLocal(book, ai, anchorPositions[ai], ctx, scene));
  }
  for (let ei = 0; ei < echoPositions.length; ei++) {
    const en = buildEchoNodeLocal(book, ei, echoPositions[ei], ctx, scene);
    if (savedEchoes.includes(ei)) {
      en.activated = true;
      (en.ringMesh?.material as THREE.MeshBasicMaterial).color.setHex(0xffd27a);
    }
    nodes.push(en);
  }

  const { solveGroup, node: altarNode } = buildAltarLocal(book, scene, ctx, colliders);
  nodes.push(altarNode);

  const hazards: MistHazard[] = [58, 164, 248, 326].map((a, i) => buildMistHazardLocal(book, i, a, i % 2 === 0 ? 27 : 29, ctx));
  for (const h of hazards) scene.add(h.group);

  buildScenery(book, scene, colliders, occluders, clearFn, ctx, wind, anim);

  const ambColors: Partial<Record<BookId, number>> = {
    chunhyang: 0xffb7d5,
    simcheong: 0x9ef3ff,
    honggildong: 0x9ef7d8,
    yeolha: 0xffd08a,
    mujung: 0xe8c8a0,
    wings: 0xb9d3e6,
    azalea: 0xff8fc0,
    stars: 0xc8e2ff,
    buckwheat: 0xffffff,
    shower: 0xfff2c8,
    plaza: 0xeef4ff,
    ball: 0xffd27a,
  };
  const riseWorlds = new Set<BookId>(["simcheong", "honggildong", "stars", "yeolha", "wings", "plaza", "ball"]);
  const ambientRise = riseWorlds.has(id);
  const ambCount = id === "azalea" ? 900 : id === "chunhyang" ? 680 : 440;
  const { points: ambientPoints, positions: ambientPositions } = addAmbientLocal(scene, ambCount, ambColors[id] ?? book.accentHex, 0.25, ctx, book.seed + 31);
  scene.add(ambientPoints);

  if (id === "shower") {
    const rCount = 180;
    const rPos = new Float32Array(rCount * 6);
    const rRand = mulberry32(77);
    for (let i = 0; i < rCount; i++) {
      const x = range(rRand, -40, 40);
      const y = range(rRand, 0, 26);
      const z = range(rRand, -40, 40);
      rPos[i * 6] = x;
      rPos[i * 6 + 1] = y;
      rPos[i * 6 + 2] = z;
      rPos[i * 6 + 3] = x + 0.1;
      rPos[i * 6 + 4] = y - 1.2;
      rPos[i * 6 + 5] = z;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(rPos, 3));
    anim.rainLines = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xcdeef2, transparent: true, opacity: 0.22, depthWrite: false }));
    anim.rainPositions = rPos;
    scene.add(anim.rainLines);
  }

  const baseHemi = id === "plaza" ? 1.75 : id === "stars" ? 1.3 : id === "chunhyang" ? 1.35 : id === "simcheong" ? 1.35 : id === "yeolha" ? 1.85 : 1.5;
  let localTime = 0;

  const world: WorldScene = {
    key: id,
    scene,
    book,
    spawnX: 0,
    spawnZ: 20,
    boundRadius: id === "yeolha" ? 37.5 : 40.5,
    cameraRadiusLimit: id === "yeolha" ? 35.5 : 39.8,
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
    rainLines: anim.rainLines,
    rainPositions: anim.rainPositions,
    contrails,
    puddleRipples: anim.puddleRipples,
    birds: anim.birds,
    solved: false,
    update(dt, _time) {
      void _time;
      localTime += dt;
      wind.uniform.value = localTime;

      let activeCount = 0;
      for (const t of targetNodes) if (t.activated) activeCount++;
      hemi.intensity = baseHemi + activeCount * 0.08;

      for (const node of nodes) {
        if (node.kind === "target" && node.activated && node.anim < 1) {
          node.anim = Math.min(1, node.anim + dt * 0.85);
          const ease = 1 - Math.pow(1 - node.anim, 3);
          node.bloomGroup?.scale.setScalar(Math.max(0.001, ease));
          if (node.closedGroup) node.closedGroup.visible = node.anim < 0.7;
        }
        if (node.kind === "target") {
          if (node.light) node.light.intensity = node.activated ? 3.8 + Math.sin(localTime * 3 + (node.targetIndex ?? 0)) * 0.4 : 0;
          if (node.bloomGroup && node.activated) node.bloomGroup.rotation.y = Math.sin(localTime * 0.4 + (node.targetIndex ?? 0)) * 0.06;
        }
        if (node.kind === "echo") {
          const floatObj = node.group.children[1];
          if (floatObj) {
            floatObj.position.y = 2.2 + Math.sin(localTime * 2 + (node.echoIndex ?? 0) * 1.7) * 0.25;
            floatObj.rotation.y += dt * 0.45;
          }
        }
        if (node.ringMesh) {
          if (node.kind === "echo") {
            (node.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(node.activated ? 0xffd27a : 0xa98ef5);
          }
          const pulse = 1 + Math.sin(localTime * 2.2 + (node.targetIndex ?? 0)) * 0.045;
          node.ringMesh.scale.set(pulse, pulse, 1);
        }
      }

      // Mist hazard drift & stun recovery (engine contract identical to core worlds)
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

      // Ambient particles (falling petals vs rising motes/bubbles)
      for (let i = 0; i < ambientPositions.length; i += 3) {
        ambientPositions[i] += Math.sin(localTime * 0.5 + i) * dt * 0.45;
        if (ambientRise) {
          ambientPositions[i + 1] += dt * (0.7 + activeCount * 0.1);
          if (ambientPositions[i + 1] > 22) ambientPositions[i + 1] = 0.3;
        } else {
          ambientPositions[i + 1] -= dt * (1.8 + (i % 5) * 0.2);
          if (ambientPositions[i + 1] < 0.2) ambientPositions[i + 1] = 21;
        }
      }
      (ambientPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      if (anim.rainPositions && anim.rainLines) {
        const rp = anim.rainPositions;
        for (let i = 0; i < rp.length; i += 6) {
          rp[i + 1] -= dt * 16;
          rp[i + 4] -= dt * 16;
          if (rp[i + 1] < 0) {
            const resetY = 22 + ((i * 7.3) % 6);
            rp[i + 1] = resetY;
            rp[i + 4] = resetY - 1.2;
          }
        }
        (anim.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (anim.rainLines.material as THREE.LineBasicMaterial).opacity = Math.max(0.06, 0.2 - activeCount * 0.04);
      }

      if (anim.puddleRipples) {
        anim.puddleRipples.forEach((rip, i) => {
          const phase = (localTime * 0.45 + i * 0.23) % 1;
          const s = 0.5 + phase * 2.2;
          rip.scale.set(s, s, 1);
          (rip.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.45;
        });
      }

      for (const b of anim.birds) {
        b.phase += dt * (0.25 + activeCount * 0.07);
        b.group.position.set(Math.cos(b.phase) * b.radius, b.height + Math.sin(localTime + b.phase) * 1.2, Math.sin(b.phase) * b.radius - 4);
        b.group.rotation.y = -b.phase;
        const flap = Math.sin(localTime * 8 + b.phase * 4) * 0.55;
        const wl = b.group.getObjectByName("wl");
        const wr = b.group.getObjectByName("wr");
        if (wl) wl.rotation.z = flap;
        if (wr) wr.rotation.z = -flap;
      }

      for (const tick of anim.tickers) tick(dt, localTime);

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
