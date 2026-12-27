import * as THREE from "three";
import type { BookId, BookSpec } from "./literature";

export type NodeKind = "book" | "target" | "anchor" | "echo" | "archive";

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

export interface WorldNode {
  id: string;
  kind: NodeKind;
  x: number;
  z: number;
  hitRadius: number;
  label: string;
  sublabel: string;
  group: THREE.Group;
  bookId?: BookId;
  targetIndex?: number;
  echoIndex?: number;
  closedGroup?: THREE.Object3D;
  bloomGroup?: THREE.Object3D;
  ringMesh?: THREE.Mesh;
  marker?: THREE.Sprite;
  markerBaseY?: number;
  light?: THREE.PointLight;
  shadeDisc?: THREE.Mesh;
  activated: boolean;
  anim: number;
  openedAt: number;
}

export interface MistHazard {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  centerX: number;
  centerZ: number;
  orbitR: number;
  phase: number;
  speed: number;
  posX: number;
  posZ: number;
  radius: number;
  stun: number;
  pushX: number;
  pushZ: number;
}

export interface FlyingOrb {
  sprite: THREE.Sprite;
  active: boolean;
  char: string;
  delay: number;
  age: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface WorldScene {
  key: "library" | BookId;
  scene: THREE.Scene;
  book?: BookSpec;
  spawnX: number;
  spawnZ: number;
  boundRadius: number;
  cameraRadiusLimit?: number;
  cameraOccluders?: THREE.Object3D[];
  colliders: CircleCollider[];
  nodes: WorldNode[];
  hazards: MistHazard[];
  orbs: FlyingOrb[];
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  fog: THREE.FogExp2;
  bookmarkTags?: { id: BookId; mesh: THREE.Object3D }[];
  solveGroup?: THREE.Group;
  ambientPoints?: THREE.Points;
  ambientPositions?: Float32Array;
  rainLines?: THREE.LineSegments;
  rainPositions?: Float32Array;
  contrails?: THREE.Mesh[];
  puddleRipples?: THREE.Mesh[];
  birds?: { group: THREE.Group; phase: number; radius: number; height: number }[];
  solved: boolean;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

export interface BuildContext {
  keepTextures?: Set<THREE.Texture>;
  glowTex: THREE.Texture;
  shadowTex: THREE.Texture;
}
