import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const MODEL_NAMES = [
  "gwanghallu",
  "hanok_house",
  "stone_pagoda",
  "stone_lantern",
  "moon_jar",
  "celadon_vase",
  "desk_books",
  "moon_gate",
  "stone_bridge",
  "modern_lamp",
  "pansori_drum",
] as const;

export type ModelName = (typeof MODEL_NAMES)[number];

export interface PlaceOptions {
  x: number;
  y?: number;
  z: number;
  scale?: number;
  rotY?: number;
  tint?: number;
}

const templates = new Map<string, THREE.Group>();
let preloadPromise: Promise<void> | null = null;

interface PendingPlaceholder {
  node: THREE.Group;
  name: ModelName;
  tint?: number;
}
const pendingPlaceholders = new Set<PendingPlaceholder>();

type ProgressListener = (loaded: number, total: number) => void;
const progressListeners = new Set<ProgressListener>();

function emitProgress(): void {
  for (const cb of progressListeners) {
    try { cb(templates.size, MODEL_NAMES.length); } catch { /* listener isolated */ }
  }
}

export function subscribeModelProgress(cb: ProgressListener): () => void {
  progressListeners.add(cb);
  cb(templates.size, MODEL_NAMES.length);
  return () => { progressListeners.delete(cb); };
}

function markShared(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.userData.shared = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        m.userData.shared = true;
        const matRec = m as unknown as Record<string, unknown>;
        for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"] as const) {
          const t = matRec[key];
          if (t instanceof THREE.Texture) t.userData.shared = true;
        }
      }
    }
  });
}

function buildFromTemplate(tpl: THREE.Group, scale: number, tint?: number): THREE.Group {
  const out = tpl.clone(true);
  out.scale.multiplyScalar(scale);
  if (tint !== undefined) {
    const tintColor = new THREE.Color(tint);
    out.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const cloneMat = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          c.userData = { ...m.userData, shared: false };
          if (c instanceof THREE.MeshStandardMaterial) c.color.lerp(tintColor, 0.45);
          return c;
        };
        o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
      }
    });
  }
  out.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return out;
}

function disposeFallbackTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (!m.userData.shared) m.dispose();
    }
  });
}

function upgradePendingForModel(name: ModelName): void {
  const tpl = templates.get(name);
  if (!tpl) return;
  for (const entry of [...pendingPlaceholders]) {
    if (entry.name !== name) continue;
    const parent = entry.node.parent;
    if (!parent) {
      pendingPlaceholders.delete(entry);
      continue;
    }
    const inst = buildFromTemplate(tpl, 1, entry.tint);
    inst.position.copy(entry.node.position);
    inst.quaternion.copy(entry.node.quaternion);
    inst.scale.copy(entry.node.scale);
    parent.add(inst);
    parent.remove(entry.node);
    disposeFallbackTree(entry.node);
    pendingPlaceholders.delete(entry);
  }
}

/**
 * Load all Blender GLB landmarks. Each model triggers an in-place upgrade of any procedural
 * fallback placeholders currently in the live scene, so entering a world before download
 * completes never permanently strands placeholder boxes. Failed fetches retry once after 2s.
 */
export function preloadModels(timeoutMs = 60000): Promise<void> {
  if (preloadPromise) return preloadPromise;
  const loader = new GLTFLoader();
  const loadOne = async (name: ModelName): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const gltf = await loader.loadAsync(`./models/${name}.glb`);
        const g = gltf.scene;
        g.updateMatrixWorld(true);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        markShared(g);
        templates.set(name, g);
        emitProgress();
        upgradePendingForModel(name);
        return;
      } catch (err) {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 2000));
        } else {
          console.warn(`[assets3d] model ${name} unavailable after retry, keeping procedural fallback`, err);
        }
      }
    }
  };

  // Progressive background preload: give critical UI/JS and initial title paint priority on constrained networks,
  // then fetch at most 3 GLBs concurrently. Any model already placed as fallback hot-swaps in on arrival.
  const runPool = (async () => {
    await new Promise((r) => window.setTimeout(r, 2000));
    const queue: ModelName[] = [...MODEL_NAMES];
    const worker = async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        await loadOne(next);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  })();

  // Safety bound for callers waiting on initial batch; late arrivals still hot-swap via upgradePendingForModel.
  preloadPromise = Promise.race([
    runPool,
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
  return preloadPromise;
}

/** Drop tracked pending placeholders from a previous world before a new world is built. */
export function clearPendingPlacements(): void {
  pendingPlaceholders.clear();
}

export function loadedModelCount(): number {
  return templates.size;
}

function fallbackProp(name: ModelName, scale: number): THREE.Group {
  const g = new THREE.Group();
  const isVessel = name === "moon_jar" || name === "celadon_vase";
  const mat = new THREE.MeshStandardMaterial({
    color: isVessel ? 0xcfd8d2 : name === "modern_lamp" ? 0x2d3038 : 0x8d8a82,
    roughness: 0.8,
  });
  const body = new THREE.Mesh(
    isVessel ? new THREE.SphereGeometry(0.7, 16, 12) : new THREE.BoxGeometry(3.2, 2.2, 2.6),
    mat,
  );
  body.position.y = isVessel ? 0.7 : 1.1;
  g.add(body);
  if (!isVessel && name !== "modern_lamp") {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 4), mat);
    roof.position.y = 2.8;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
  }
  g.scale.setScalar(scale);
  return g;
}

/**
 * Clone a preloaded landmark. Geometries & materials are shared (marked userData.shared)
 * so scene disposal never disposes the master template. When a template has not finished
 * downloading yet, returns a lightweight fallback that is replaced in-place once ready.
 */
export function placeModel(name: ModelName, opts: PlaceOptions): THREE.Group {
  const tpl = templates.get(name);
  const scale = opts.scale ?? 1;
  const out = tpl ? buildFromTemplate(tpl, 1, opts.tint) : fallbackProp(name, 1);
  out.position.set(opts.x, opts.y ?? 0, opts.z);
  out.scale.multiplyScalar(scale);
  out.rotation.y = opts.rotY ?? 0;

  if (!tpl) {
    pendingPlaceholders.add({ node: out, name, ...(opts.tint !== undefined ? { tint: opts.tint } : {}) });
  }
  return out;
}
