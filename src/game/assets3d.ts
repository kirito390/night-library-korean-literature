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

/**
 * Preload all Blender GLB landmarks. Resolves even on network/parse failure (with a timeout guard)
 * so the game always boots; individual models fall back to procedural silhouettes when absent.
 */
export function preloadModels(timeoutMs = 9000): Promise<void> {
  if (preloadPromise) return preloadPromise;
  const run = (async () => {
    const loader = new GLTFLoader();
    const jobs = MODEL_NAMES.map(async (name) => {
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
      } catch (err) {
        console.warn(`[assets3d] model ${name} unavailable, using procedural fallback`, err);
      }
    });
    await Promise.allSettled(jobs);
  })();

  preloadPromise = Promise.race([
    run,
    new Promise<void>((resolve) => {
      window.setTimeout(() => {
        if (templates.size === 0) console.warn("[assets3d] model preload timed out; continuing with fallback props");
        resolve();
      }, timeoutMs);
    }),
  ]);
  return preloadPromise;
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
 * so scene disposal never disposes the master template.
 */
export function placeModel(name: ModelName, opts: PlaceOptions): THREE.Group {
  const tpl = templates.get(name);
  const scale = opts.scale ?? 1;
  const out = tpl ? tpl.clone(true) : fallbackProp(name, 1);
  out.position.set(opts.x, opts.y ?? 0, opts.z);
  out.scale.multiplyScalar(scale);
  out.rotation.y = opts.rotY ?? 0;

  if (opts.tint !== undefined && tpl) {
    const tintColor = new THREE.Color(opts.tint);
    out.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const cloneMat = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          c.userData = { ...m.userData, shared: false };
          if (c instanceof THREE.MeshStandardMaterial) c.color.lerp(tintColor, 0.45);
          return c;
        };
        o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
        // Cloned meshes share geometry via o.geometry (shared=true) and are safe on dispose
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }
  return out;
}
