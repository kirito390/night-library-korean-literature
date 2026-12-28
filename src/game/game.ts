import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GameLoop } from "./engine";
import { Input } from "./input";
import { AudioSystem } from "./audio";
import { GameStateMachine } from "./state";
import { ParticlePool, RipplePool, createOpenableBook, createPlayerRig, disposeSceneGraph, type OpenableBook, type PlayerRig } from "./models";
import { makeBookCoverTexture, makeGlowTexture, makePageTexture, makeShadowTexture, makeSignTexture } from "./textures";
import { BOOKS, getBook, type BookId, type BookSpec } from "./literature";
import { loadSave, persistSave, wipeSave, defaultSave, type QualityTier, type SaveData } from "./save";
import { buildBookWorld, buildLibraryWorld, setTargetActivated, spawnSyllableOrb } from "./worlds";
import { buildExpandedBookWorld, isExpandedBookId } from "./worldsExpanded";
import { clearPendingPlacements } from "./assets3d";
import type { BuildContext, WorldNode, WorldScene } from "./worldTypes";
import {
  hudStore,
  setController,
  type BookshelfTab,
  type CoachHud,
  type GameController,
  type MinimapData,
  type MinimapNode,
  type ModalKind,
  type PromptHud,
  type WaypointHud,
} from "./store";
import { computeProfile } from "./profile";
import { downloadPoster } from "./poster";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number; [k: string]: unknown };
    __GAME_READY__?: boolean;
    __nightLibrary?: {
      enterWorldNow: (key: "library" | BookId) => void;
      teleport: (x: number, z: number) => void;
      getTargets: () => { x: number; z: number; activated: boolean; index: number }[];
      getNodes: () => { id: string; kind: string; x: number; z: number }[];
      getHazards: () => { x: number; z: number; radius: number }[];
      setEnergy: (v: number) => void;
      step: (seconds: number) => void;
      pauseLoop: () => void;
      resumeLoop: () => void;
      stepFrames: (count: number) => void;
      getRenderStats: () => { calls: number; triangles: number; renderer: string };
      getBookWord: () => string;
    };
  }
}

interface TransitionRuntime {
  active: boolean;
  t: number;
  startMs: number;
  duration: number;
  targetKey: "library" | BookId;
  returning: boolean;
  swapped: boolean;
  tempBook: OpenableBook | null;
  basePos: THREE.Vector3;
  particleAcc: number;
}

export class NightLibraryGame implements GameController {
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private loop: GameLoop;
  private input: Input;
  private audio = new AudioSystem();
  private machine = new GameStateMachine();
  private save: SaveData;
  private ctx: BuildContext;
  private world!: WorldScene;
  private player!: PlayerRig;
  private particles!: ParticlePool;
  private ripples!: RipplePool;
  private destMarker!: THREE.Mesh;

  private px = 0;
  private pz = 24.5;
  private vx = 0;
  private vz = 0;
  private heading = 0;
  private camYaw = 0;
  private camPitch = 0.72;
  private camDist = 20.5;
  private energy = 100;
  private inHazard = false;
  private nearSafe = false;
  private collectedChars: string[] = [];
  private tutorialStage = 1;

  private time = 0;
  private walkClock = 0;
  private pulseCooldown = 0;
  private lanternFlash = 0;
  private healSoundTimer = 0;
  private hazardToastTimer = 0;
  private echoHintTimer = 0;
  private uiTimer = 0;
  private toastTimer = 0;
  private toastId = 0;
  private pendingVictoryTimer: number | null = null;
  private pendingVictoryBook: BookId | null = null;
  private moveTarget: { x: number; z: number } | null = null;
  private fpsSmooth = 60;
  private lastRenderNow = performance.now();
  private destroyed = false;

  private tr: TransitionRuntime = {
    active: false,
    t: 0,
    startMs: performance.now(),
    duration: 2.65,
    targetKey: "library",
    returning: false,
    swapped: false,
    tempBook: null,
    basePos: new THREE.Vector3(),
    particleAcc: 0,
  };

  private raycaster = new THREE.Raycaster();
  private camHits: THREE.Intersection[] = [];
  private ndc = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tmpVec = new THREE.Vector3();
  private tmpCamDesired = new THREE.Vector3();
  private tmpLookAt = new THREE.Vector3();
  private tmpRayDir = new THREE.Vector3();
  private tmpFocus = new THREE.Vector3();
  private tmpWaypointVec = new THREE.Vector3();
  private pointerDownPos = { x: 0, y: 0 };

  private readonly onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.01, 12, 28);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6 || e.button !== 0) return;
    if (this.machine.state !== "playing" || hudStore.get().modal || this.tr.active) return;
    this.handleSceneClick(e.clientX, e.clientY);
  };

  constructor(private canvas: HTMLCanvasElement) {
    this.save = loadSave();
    this.tutorialStage = this.save.tutorialDone ? 3 : 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    this.camera = new THREE.PerspectiveCamera(47, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 320);

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.5, 0.86);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.input = new Input(canvas);

    const glowTex = makeGlowTexture();
    const shadowTex = makeShadowTexture();
    this.ctx = { glowTex, shadowTex, keepTextures: new Set([glowTex, shadowTex]) };
    this.player = createPlayerRig(glowTex, shadowTex);
    this.particles = new ParticlePool(900, glowTex, 0.36);
    this.ripples = new RipplePool(10);
    this.destMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xf3cf8b, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.destMarker.rotation.x = -Math.PI / 2;
    this.destMarker.position.y = 0.08;
    this.destMarker.visible = false;

    this.loadWorld("library");
    this.applyQuality(this.save.quality);

    window.addEventListener("resize", this.onResize);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);

    this.loop = new GameLoop({ update: (dt) => this.update(dt), render: () => this.render() });
    this.machine.onChange(() => {
      if (!this.destroyed) this.syncHud(true);
    });
    this.loop.start();
    setController(this);

    hudStore.set({
      muted: this.audio.muted,
      quality: this.save.quality,
      bookmarks: { ...this.save.bookmarks },
      bookProgress: this.snapshotProgress(),
      tutorialStage: this.tutorialStage,
      largeText: this.save.largeText,
      minimapEnabled: this.save.minimapEnabled,
      quizBest: this.save.quizBest,
    });

    const gl = this.renderer.getContext();
    let rendererName = "";
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    } catch {
      rendererName = "WebGL";
    }
    hudStore.set({ rendererName });

    window.__gameProbe = () => ({
      x: this.px,
      y: 0,
      z: this.pz,
      state: this.machine.state,
      location: this.world.key,
      energy: this.energy,
      modal: hudStore.get().modal,
    });
    window.__nightLibrary = {
      enterWorldNow: (key) => {
        if (this.machine.state === "title") this.machine.transition("playing");
        else if (this.machine.state !== "playing") this.machine.transition("playing");
        this.cancelTransition();
        this.loadWorld(key);
        this.energy = 100;
        hudStore.set({ modal: null, showPrologue: false });
        this.syncHud(true);
      },
      teleport: (x, z) => {
        this.px = x;
        this.pz = z;
        this.vx = 0;
        this.vz = 0;
        this.moveTarget = null;
        this.syncCamera(1);
      },
      getTargets: () =>
        this.world.nodes
          .filter((n) => n.kind === "target")
          .map((n) => ({ x: n.x, z: n.z, activated: n.activated, index: n.targetIndex ?? 0 })),
      getNodes: () => this.world.nodes.map((n) => ({ id: n.id, kind: n.kind, x: n.x, z: n.z })),
      getHazards: () => this.world.hazards.map((h) => ({ x: h.posX, z: h.posZ, radius: h.radius })),
      setEnergy: (v) => {
        this.energy = THREE.MathUtils.clamp(v, 0, 100);
      },
      step: (seconds) => {
        const steps = Math.min(1200, Math.ceil(seconds * 60));
        for (let i = 0; i < steps; i++) this.update(1 / 60);
      },
      pauseLoop: () => this.loop.stop(),
      resumeLoop: () => this.loop.start(),
      stepFrames: (count: number) => {
        const steps = Math.min(600, Math.max(1, Math.floor(count)));
        for (let i = 0; i < steps; i++) this.update(1 / 60);
        this.render();
      },
      getRenderStats: () => ({
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        renderer: hudStore.get().rendererName,
      }),
      getBookWord: () => this.world.book?.word ?? "",
    };

    this.syncCamera(1);
  }

  // ─── World management ──────────────────────────────────────────────

  private loadWorld(key: "library" | BookId): void {
    clearPendingPlacements();
    if (this.world) {
      this.world.scene.remove(
        this.player.group,
        this.player.shadow,
        this.particles.points,
        this.ripples.group,
        this.destMarker,
      );
      this.world.dispose();
    }

    if (key === "library") {
      this.world = buildLibraryWorld(this.ctx);
      this.collectedChars = [];
    } else {
      const p = this.save.progress[key];
      const activated = [...p.activated] as [boolean, boolean, boolean];
      this.world = isExpandedBookId(key)
        ? buildExpandedBookWorld(key, activated, this.ctx, p.echoes)
        : buildBookWorld(key, activated, this.ctx);
      this.collectedChars = [...p.syllables];
    }
    if (this.renderPass) this.renderPass.scene = this.world.scene;

    this.world.scene.add(this.player.group, this.player.shadow, this.particles.points, this.ripples.group, this.destMarker);
    this.px = this.world.spawnX;
    this.pz = this.world.spawnZ;
    this.vx = 0;
    this.vz = 0;
    this.heading = 0;
    this.camYaw = 0;
    this.camPitch = key === "library" ? 0.74 : isExpandedBookId(key) ? 0.5 : 0.72;
    this.camDist = key === "library" ? 16.5 : isExpandedBookId(key) ? 19.5 : 20.5;
    this.energy = 100;
    this.inHazard = false;
    this.nearSafe = false;
    this.moveTarget = null;
    this.pendingVictoryTimer = null;
    this.pendingVictoryBook = null;
    this.toastTimer = 0;
    this.renderer.toneMappingExposure = this.world.book?.exposure ?? (key === "outside" ? 1.0 : key === "vegetarian" ? 1.15 : 1.08);
    hudStore.set({ toast: null });
    this.destMarker.visible = false;
    this.applyWorldQuality();
    this.updateBookmarkTags();
    this.audio.setMood(this.world.key);
    this.syncCamera(1);
  }

  private updateBookmarkTags(): void {
    if (!this.world.bookmarkTags) return;
    for (const t of this.world.bookmarkTags) {
      t.mesh.visible = !!this.save.bookmarks[t.id];
    }
  }

  private snapshotProgress() {
    const out = {} as Record<BookId, SaveData["progress"][BookId]>;
    for (const b of BOOKS) {
      const p = this.save.progress[b.id];
      out[b.id] = {
        activated: [...p.activated] as [boolean, boolean, boolean],
        syllables: [...p.syllables],
        echoes: [...p.echoes],
      };
    }
    return out;
  }

  // ─── Public GameController actions ─────────────────────────────────

  startFromTitle(): void {
    if (this.machine.state !== "title") return;
    this.audio.startMusic();
    this.audio.sfx("page");
    this.machine.transition("playing");
    if (this.world.key !== "library") this.loadWorld("library");
    this.camYaw = 0;
    this.camPitch = 0.74;
    this.camDist = 16.5;
    this.energy = 100;
    this.tutorialStage = this.save.tutorialDone ? 3 : 1;
    hudStore.set({ modal: null, showPrologue: false, tutorialStage: this.tutorialStage });
    this.toast("欢迎来到夜航书库 · 走向发光的书，按 E 翻开（也可以直接点击书架导读选书）", "info");
    this.syncHud(true);
  }

  openBook(id: BookId): void {
    this.beginTransition(id, false);
  }

  returnToLibrary(): void {
    if (this.world.key === "library" && !this.tr.active && this.machine.state === "playing") {
      this.hudCloseToPlay();
      return;
    }
    this.beginTransition("library", true);
  }

  openBookCard(id: BookId): void {
    this.audio.sfx("ui");
    this.moveTarget = null;
    hudStore.set({ modal: "bookCard", bookCardId: id });
  }

  openBookshelf(tab: BookshelfTab = "books"): void {
    this.audio.sfx("ui");
    this.moveTarget = null;
    hudStore.set({ modal: "bookshelf", bookshelfTab: tab });
  }

  openSettings(): void {
    this.audio.sfx("ui");
    hudStore.set({ modal: "settings" });
  }

  openJournal(): void {
    this.audio.sfx("ui");
    hudStore.set({ modal: "journal" });
  }

  openAtlas(): void {
    this.audio.sfx("ui");
    this.moveTarget = null;
    hudStore.set({ modal: "atlas" });
  }

  openPoetry(): void {
    this.audio.sfx("ui");
    this.moveTarget = null;
    hudStore.set({ modal: "poetry" });
  }

  openQuiz(): void {
    this.audio.sfx("ui");
    this.moveTarget = null;
    hudStore.set({ modal: "quiz" });
  }

  recordQuizScore(score: number): void {
    const s = Math.max(0, Math.round(score));
    if (s > this.save.quizBest) this.save.quizBest = s;
    persistSave(this.save);
    hudStore.set({ quizBest: this.save.quizBest });
    this.toast(`文学闯关本轮得 ${s} 分 · 最高纪录 ${this.save.quizBest} 分`, "good");
  }

  closeModal(): void {
    hudStore.set({ modal: null, activeEcho: null });
  }

  dismissPrologue(): void {
    hudStore.set({ showPrologue: false });
  }

  completeTutorial(): void {
    this.tutorialStage = 3;
    this.save.tutorialDone = true;
    persistSave(this.save);
    hudStore.set({ tutorialStage: 3 });
    this.toast("操作提示已收进手札（按 J 或右上角手札按钮可随时查看）。", "info");
  }

  pulse(): void {
    if (this.machine.state === "title") {
      this.startFromTitle();
      return;
    }
    this.triggerPulse();
  }

  interact(): void {
    if (this.machine.state !== "playing" || this.tr.active) return;
    if (hudStore.get().modal) return;
    const node = this.findNearestInteractable();
    if (!node) {
      this.triggerPulse();
      return;
    }
    this.activateNodeByKind(node);
  }

  togglePause(): void {
    if (hudStore.get().modal) {
      this.closeModal();
      return;
    }
    if (this.machine.state === "playing") this.machine.transition("paused");
    else if (this.machine.state === "paused") this.machine.transition("playing");
    this.syncHud(true);
  }

  resume(): void {
    if (this.machine.state === "paused") this.machine.transition("playing");
    hudStore.set({ modal: null });
    this.syncHud(true);
  }

  goTitle(): void {
    this.cancelTransition();
    hudStore.set({ modal: null, showPrologue: false, prompt: null });
    if (this.world.key !== "library") this.loadWorld("library");
    if (this.machine.state !== "title") this.machine.transition("title");
    this.audio.setMood("library");
    this.syncHud(true);
  }

  respawnFromBook(): void {
    if (this.machine.state !== "gameover") return;
    this.energy = 100;
    this.px = this.world.spawnX;
    this.pz = this.world.spawnZ;
    this.vx = 0;
    this.vz = 0;
    this.camYaw = 0;
    this.syncCamera(1);
    this.machine.transition("playing");
    this.ripples.trigger(this.px, this.pz, 0xffc978, 9, 1);
    this.audio.sfx("awaken");
    this.toast("提灯在书页入口重新点亮了。已收集的字片与回声都还在。", "good");
    this.syncHud(true);
  }

  submitPuzzle(chars: string[]): boolean {
    if (this.world.key === "library" || chars.length !== 3 || chars.some((c) => !c)) return false;
    const book = this.world.book!;
    if (chars.join("") !== book.word) {
      this.audio.sfx("error");
      return false;
    }

    this.closeModal();
    this.world.solved = true;
    if (this.world.solveGroup) this.world.solveGroup.visible = true;
    this.save.progress[book.id].syllables = book.syllables.map((s) => s.char);
    this.save.tutorialDone = true;
    this.tutorialStage = 3;
    persistSave(this.save);
    this.audio.sfx("win");
    this.ripples.trigger(0, 0, book.accentHex, 20, 1.6);
    this.ripples.trigger(0, 0, book.glowHex, 26, 2.0);
    this.particles.burst(0, 3, 0, book.accentHex, 140, 9, 3.0);
    this.particles.burst(0, 5, 0, book.glowHex, 90, 7, 2.8);
    this.energy = 100;
    this.pendingVictoryTimer = 2.7;
    this.pendingVictoryBook = book.id;
    this.toast(`「${book.word}」拼合完成！${book.wordMeaning}`, "good");
    this.syncHud(true);
    return true;
  }

  setEndingChoice(index: number): void {
    this.audio.sfx("ui");
    hudStore.set({ endingChoice: THREE.MathUtils.clamp(index, 0, 2) });
  }

  claimBookmark(): void {
    const bookId = hudStore.get().victoryBookId;
    const choiceIndex = hudStore.get().endingChoice;
    if (!bookId || choiceIndex === null) return;
    const book = getBook(bookId);
    const choice = book.choices[choiceIndex];
    const foil = this.save.progress[bookId].echoes.length === 3;
    this.save.bookmarks[bookId] = {
      choiceIndex,
      inscription: choice.inscription,
      axis: choice.axis,
      foil,
      earnedAt: new Date().toISOString().slice(0, 10),
    };
    persistSave(this.save);
    this.updateBookmarkTags();
    this.audio.sfx("win");
    hudStore.set({
      chapterClaimed: true,
      bookmarks: { ...this.save.bookmarks },
      bookProgress: this.snapshotProgress(),
    });
    this.toast(`书签已夹进《${book.title}》${foil ? " · 集齐三处回声，获得烫金批注版！" : ""}`, "good");
    this.particles.burst(this.px, 3, this.pz, book.accentHex, 60, 5, 2);
  }

  openFinale(): void {
    if (Object.keys(this.save.bookmarks).length < 4) {
      this.toast("四枚书签全部收集后，就能点亮终章书架。目前还差一点。", "info");
      this.openBookshelf("bookmarks");
      return;
    }
    this.cancelTransition();
    hudStore.set({ modal: null, showPrologue: false });
    if (this.world.key !== "library") this.loadWorld("library");
    this.px = 0;
    this.pz = 17.5;
    this.camYaw = 0;
    this.syncCamera(1);
    this.updateBookmarkTags();
    if (this.machine.state !== "victory") this.machine.transition("victory");
    this.audio.sfx("win");
    this.particles.burst(0, 12, 0, 0xffd98c, 160, 8, 3.5);
    hudStore.set({ victoryKind: "finale", victoryBookId: null, mode: "victory" });
    this.syncHud(true);
  }

  continueExploring(): void {
    if (this.machine.state === "victory") this.machine.transition("playing");
    hudStore.set({ modal: null, showPrologue: false });
    this.syncHud(true);
  }

  toggleMute(): void {
    const muted = this.audio.toggleMute();
    hudStore.set({ muted });
  }

  setQuality(q: QualityTier): void {
    this.applyQuality(q);
    this.save.quality = q;
    persistSave(this.save);
    hudStore.set({ quality: q });
  }

  resetSave(): void {
    const q = this.save.quality;
    wipeSave();
    this.save = defaultSave();
    this.save.quality = q;
    this.tutorialStage = 1;
    this.updateBookmarkTags();
    // Reset current world's runtime targets/orbs cleanly
    if (this.world.key !== "library") {
      const book = this.world.book!;
      this.collectedChars = [];
      this.world.solved = false;
      if (this.world.solveGroup) this.world.solveGroup.visible = false;
      for (const o of this.world.orbs) {
        this.world.scene.remove(o.sprite);
        o.sprite.material.map?.dispose();
        o.sprite.material.dispose();
      }
      this.world.orbs.length = 0;
      for (const n of this.world.nodes) {
        if (n.kind === "target") {
          const ti = n.targetIndex ?? 0;
          setTargetActivated(n, false, true, book, this.world.contrails?.[ti]);
        }
        if (n.kind === "echo") n.activated = false;
      }
    }
    this.pendingVictoryTimer = null;
    this.energy = 100;
    this.audio.sfx("page");
    this.toast("本地阅读档案已清空，书签树回到了光秃秃的模样。可以重新开始夜读。", "info");
    hudStore.set({
      bookmarks: {},
      bookProgress: this.snapshotProgress(),
      tutorialStage: 1,
      modal: null,
    });
    if (this.machine.state !== "playing" && this.machine.state !== "title") this.machine.transition("title");
    this.syncHud(true);
  }

  speakKorean(text: string): void {
    const ok = this.audio.speakKorean(text);
    this.audio.sfx("ui");
    if (!ok) this.toast("当前设备未安装韩语（ko-KR）语音包，为避免用中文声调误读，已停止朗读。可在系统语言设置中添加韩语语音。", "info");
  }

  rotateCamera(delta: number): void {
    this.camYaw += delta;
  }

  setBookshelfTab(tab: BookshelfTab): void {
    hudStore.set({ bookshelfTab: tab });
  }

  toggleLargeText(): void {
    this.save.largeText = !this.save.largeText;
    persistSave(this.save);
    hudStore.set({ largeText: this.save.largeText });
    this.toast(this.save.largeText ? "已开启大字体阅读模式：导读、回声与对话字号已放大。" : "已恢复标准阅读字号。", "info");
  }

  toggleMinimap(): void {
    this.save.minimapEnabled = !this.save.minimapEnabled;
    persistSave(this.save);
    hudStore.set({ minimapEnabled: this.save.minimapEnabled });
  }

  exportPoster(): void {
    const profile = computeProfile(this.save.bookmarks, this.save.progress);
    this.audio.sfx("page");
    void downloadPoster(profile).then((ok) => {
      if (this.destroyed) return;
      this.audio.sfx(ok ? "win" : "error");
      this.toast(ok ? "纪念海报已导出为 PNG（请在浏览器下载记录中查看）。" : "海报导出失败，请再试一次。", ok ? "good" : "warn");
    });
  }

  // ─── Transitions ───────────────────────────────────────────────────

  private beginTransition(targetKey: "library" | BookId, returning: boolean): void {
    if (this.tr.active) return;
    if (this.machine.state === "title") this.machine.transition("playing");
    else if (this.machine.state !== "playing") this.machine.transition("playing");

    this.audio.startMusic();
    this.audio.sfx("page");
    this.input.moveX = 0;
    this.input.moveZ = 0;
    this.moveTarget = null;
    this.pendingVictoryTimer = null;

    const coverTex = returning
      ? makeSignTexture("서사의 밤", "#e6c686", "#17243b")
      : makeBookCoverTexture(getBook(targetKey as BookId));
    const pageTex = makePageTexture(returning ? "서사의 밤" : getBook(targetKey as BookId).titleKo, returning ? "#d8b26a" : getBook(targetKey as BookId).color);
    const tempBook = createOpenableBook(coverTex, pageTex, 1.05);
    tempBook.setOpen(0);
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const pos = new THREE.Vector3(this.px + fx * 4.4, 2.3, this.pz + fz * 4.4);
    tempBook.root.position.copy(pos);
    tempBook.root.rotation.order = "YXZ";
    tempBook.root.rotation.set(0.42, this.camYaw, 0);
    this.world.scene.add(tempBook.root);

    this.tr = {
      active: true,
      t: 0,
      startMs: performance.now(),
      duration: 2.65,
      targetKey,
      returning,
      swapped: false,
      tempBook,
      basePos: pos,
      particleAcc: 0,
    };
    hudStore.set({
      modal: null,
      showPrologue: false,
      prompt: null,
      transition: { active: true, progress: 0, bookId: returning ? null : (targetKey as BookId), returning },
    });
    this.syncHud(true);
  }

  private cancelTransition(): void {
    if (!this.tr.active) return;
    if (this.tr.tempBook && this.tr.tempBook.root.parent) {
      this.tr.tempBook.root.parent.remove(this.tr.tempBook.root);
      disposeSceneGraph(this.tr.tempBook.root, this.ctx.keepTextures);
    }
    this.tr.active = false;
    this.tr.tempBook = null;
    hudStore.set({ transition: { active: false, progress: 0, bookId: null, returning: false } });
  }

  private updateTransition(dt: number): void {
    this.tr.t += dt;
    const wallT = (performance.now() - this.tr.startMs) / 1000;
    const p = Math.min(1, Math.max(this.tr.t, wallT) / this.tr.duration);
    hudStore.set({ transition: { active: true, progress: p, bookId: this.tr.returning ? null : (this.tr.targetKey as BookId), returning: this.tr.returning } });

    if (!this.tr.swapped && this.tr.tempBook) {
      const openK = THREE.MathUtils.clamp(p / 0.46, 0, 1);
      this.tr.tempBook.setOpen(openK);
      this.tr.tempBook.root.position.y = this.tr.basePos.y + Math.sin(this.time * 3) * 0.08 + p * 1.5;
      this.tr.tempBook.root.rotation.y = this.camYaw + p * 0.35;

      this.tr.particleAcc += dt;
      if (this.tr.particleAcc > 0.06) {
        this.tr.particleAcc = 0;
        this.particles.burst(this.tr.basePos.x, this.tr.tempBook.root.position.y, this.tr.basePos.z, 0xffe0a8, 5, 3, 1.3);
      }

      // Cinematic close orbit around opening pages
      const ang = this.camYaw + p * 1.25;
      this.tmpCamDesired.set(
        this.tr.basePos.x + Math.sin(ang) * 7.8,
        this.tr.tempBook.root.position.y + 3.4,
        this.tr.basePos.z + Math.cos(ang) * 7.8,
      );
      this.camera.position.lerp(this.tmpCamDesired, Math.min(1, dt * 5));
      this.tmpLookAt.set(this.tr.basePos.x, this.tr.tempBook.root.position.y, this.tr.basePos.z);
      this.camera.lookAt(this.tmpLookAt);
    }

    if (p >= 0.5 && !this.tr.swapped) {
      if (this.tr.tempBook && this.tr.tempBook.root.parent) {
        this.tr.tempBook.root.parent.remove(this.tr.tempBook.root);
        disposeSceneGraph(this.tr.tempBook.root, this.ctx.keepTextures);
      }
      this.tr.tempBook = null;
      this.tr.swapped = true;
      this.loadWorld(this.tr.targetKey);
      // Pre-compile shaders while the paper veil is still opaque so reveal is hitch-free
      this.renderer.compile(this.world.scene, this.camera);
    }

    if (p >= 1) {
      this.tr.active = false;
      hudStore.set({ transition: { active: false, progress: 0, bookId: null, returning: false } });
      if (this.tr.targetKey !== "library") {
        const b = getBook(this.tr.targetKey);
        this.toast(`${b.chapter} · 《${b.title}》已翻开。${b.targetVerb}`, "info");
        hudStore.set({ showPrologue: true, tutorialStage: this.save.tutorialDone ? 3 : 2 });
      } else {
        this.toast(`回到夜航书库 · 记忆书签树已收录 ${Object.keys(this.save.bookmarks).length}/4 枚书签`, "info");
      }
      this.syncHud(true);
    }
  }

  // ─── Fixed-step simulation ─────────────────────────────────────────

  private update(dt: number): void {
    if (this.destroyed) return;
    this.time += dt;
    this.audio.updateMusic(this.machine.state !== "playing" || !!hudStore.get().modal);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) hudStore.set({ toast: null });
    }

    // Global keys that work regardless of free-roam state
    if (this.input.consumeAction("Escape")) {
      if (hudStore.get().modal) this.closeModal();
      else if (this.machine.state === "playing" || this.machine.state === "paused") this.togglePause();
    }
    if (this.input.consumeAction("KeyM")) this.toggleMute();

    if (this.machine.state === "title") {
      if (this.input.consumeAction("Space") && !hudStore.get().modal) this.startFromTitle();
      this.world.update(dt * 0.7, this.time);
      this.particles.update(dt);
      this.ripples.update(dt);
      this.input.actions.clear();
      this.input.consumeLook();
      this.uiTimer += dt;
      if (this.uiTimer > 0.25) {
        this.uiTimer = 0;
        this.syncHud(false);
      }
      return;
    }

    if (this.tr.active) {
      this.updateTransition(dt);
      this.world.update(dt, this.time);
      this.particles.update(dt);
      this.ripples.update(dt);
      this.input.actions.clear();
      this.input.consumeLook();
      if (this.tr.swapped) this.syncCamera(dt);
      return;
    }

    if (this.machine.state !== "playing") {
      if (this.machine.state === "victory" && hudStore.get().victoryKind === "finale") {
        this.camYaw += dt * 0.08;
        this.syncCamera(dt);
      } else {
        this.syncCamera(dt);
      }
      this.world.update(dt * 0.35, this.time);
      this.particles.update(dt);
      this.ripples.update(dt);
      if (this.machine.state === "victory" && !hudStore.get().modal) {
        if (this.input.consumeAction("KeyB")) this.openBookshelf("books");
        if (this.input.consumeAction("KeyJ")) this.openJournal();
      }
      this.input.actions.clear();
      this.input.consumeLook();
      this.uiTimer += dt;
      if (this.uiTimer > 0.25) {
        this.uiTimer = 0;
        this.syncHud(false);
      }
      return;
    }

    const modalOpen = hudStore.get().modal !== null;

    if (modalOpen) {
      this.world.update(dt * 0.25, this.time);
      this.particles.update(dt);
      this.ripples.update(dt);
      this.input.actions.clear();
      this.input.consumeLook();
      this.uiTimer += dt;
      if (this.uiTimer > 0.2) {
        this.uiTimer = 0;
        this.syncHud(false);
      }
      return;
    }

    // Free-roam gameplay
    if (this.input.consumeAction("KeyB")) {
      this.openBookshelf("books");
      return;
    }
    if (this.input.consumeAction("KeyJ")) {
      this.openJournal();
      return;
    }
    if (this.input.consumeAction("KeyG")) {
      this.openAtlas();
      return;
    }
    if (this.input.consumeAction("KeyP")) {
      this.openPoetry();
      return;
    }

    if (this.pulseCooldown > 0) this.pulseCooldown -= dt;
    if (this.lanternFlash > 0) this.lanternFlash -= dt;
    if (this.healSoundTimer > 0) this.healSoundTimer -= dt;
    if (this.hazardToastTimer > 0) this.hazardToastTimer -= dt;
    if (this.echoHintTimer > 0) this.echoHintTimer -= dt;

    const look = this.input.consumeLook();
    this.camYaw += look.yaw;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + look.pitch * 0.85, 0.28, 1.05);
    if (this.input.consumeAction("KeyZ")) this.camYaw += 0.55;
    if (this.input.consumeAction("KeyC")) this.camYaw -= 0.55;

    if (this.input.consumeAction("Space")) this.triggerPulse();
    if (this.input.consumeAction("KeyE")) this.triggerInteractInternal();

    // Movement relative to camera yaw (W = forward along view direction, D = right)
    let moveZ = this.input.moveZ;
    let moveX = this.input.moveX;
    if (Math.abs(moveZ) > 0.05 || Math.abs(moveX) > 0.05) {
      this.moveTarget = null;
      this.destMarker.visible = false;
    }

    const forwardX = -Math.sin(this.camYaw);
    const forwardZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    if (this.moveTarget) {
      const dx = this.moveTarget.x - this.px;
      const dz = this.moveTarget.z - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < 0.75) {
        this.moveTarget = null;
        this.destMarker.visible = false;
      } else {
        const wx = dx / d;
        const wz = dz / d;
        moveZ = wx * forwardX + wz * forwardZ;
        moveX = wx * rightX + wz * rightZ;
      }
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }
    const sprint = this.isSprintHeld() ? 9.2 : 6.5;
    const hazardSlow = this.inHazard ? 0.82 : 1;
    const targetVx = (forwardX * moveZ + rightX * moveX) * sprint * hazardSlow;
    const targetVz = (forwardZ * moveZ + rightZ * moveX) * sprint * hazardSlow;
    const blend = Math.min(1, dt * 12);
    this.vx += (targetVx - this.vx) * blend;
    this.vz += (targetVz - this.vz) * blend;

    this.px += this.vx * dt;
    this.pz += this.vz * dt;
    this.resolveCollisions();

    const speedNow = Math.hypot(this.vx, this.vz);
    if (speedNow > 0.35) {
      const desiredHeading = Math.atan2(-this.vx, -this.vz);
      let diff = desiredHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heading += diff * Math.min(1, dt * 12);
      this.walkClock += dt * speedNow * 1.55;
      this.audio.sfx("step");
      if (Math.floor(this.walkClock * 1.4) !== Math.floor((this.walkClock - dt * speedNow * 1.55) * 1.4)) {
        this.particles.spawn(this.px, 0.12, this.pz, 0xd8c59c, (this.vx * -0.1), 0.7, (this.vz * -0.1), 0.65, -1.5);
      }
    }

    this.updateLanternAndHazards(dt);
    this.updateOrbs(dt);
    this.checkEchoProximityHint();

    // Player mesh pose
    this.player.group.position.set(this.px, 0, this.pz);
    this.player.group.rotation.y = this.heading;
    const moving = speedNow > 0.5;
    this.player.body.position.y = moving ? Math.abs(Math.sin(this.walkClock)) * 0.1 : Math.sin(this.time * 2) * 0.025;
    this.player.lanternArm.rotation.x = moving ? Math.sin(this.walkClock) * 0.24 : Math.sin(this.time * 1.5) * 0.05;
    this.player.shadow.position.set(this.px, 0.035, this.pz);
    const energyScale = 0.45 + (this.energy / 100) * 0.75 + (this.lanternFlash > 0 ? 0.6 : 0);
    this.player.light.intensity = (2.6 + Math.sin(this.time * 7) * 0.18) * energyScale;
    (this.player.lanternCore.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.8 + energyScale * 1.2;

    if (this.destMarker.visible) {
      const s = 1 + Math.sin(this.time * 6) * 0.15;
      this.destMarker.scale.set(s, s, 1);
    }

    if (this.pendingVictoryTimer !== null) {
      this.pendingVictoryTimer -= dt;
      if (this.pendingVictoryTimer <= 0 && this.pendingVictoryBook) {
        const bookId = this.pendingVictoryBook;
        this.pendingVictoryTimer = null;
        this.pendingVictoryBook = null;
        const existing = this.save.bookmarks[bookId];
        hudStore.set({
          victoryKind: "chapter",
          victoryBookId: bookId,
          endingChoice: existing ? existing.choiceIndex : null,
          chapterClaimed: !!existing,
          prompt: null,
        });
        this.machine.transition("victory");
        this.syncHud(true);
      }
    }

    // Scene animation & particle pools
    this.world.update(dt, this.time);
    this.particles.update(dt);
    this.ripples.update(dt);
    this.syncCamera(dt);

    this.uiTimer += dt;
    if (this.uiTimer >= 0.09) {
      this.uiTimer = 0;
      this.fadeNearCameraLabels();
      this.syncHud(false);
    }
  }

  private isSprintHeld(): boolean {
    // Read Shift via a non-destructive check through actions not needed; track via Input held proxy below.
    return this.input.sprint;
  }

  private resolveCollisions(): void {
    for (const c of this.world.colliders) {
      const dx = this.px - c.x;
      const dz = this.pz - c.z;
      const minD = c.r + 0.55;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        this.px = c.x + (dx / d) * minD;
        this.pz = c.z + (dz / d) * minD;
      }
    }
    const r = Math.hypot(this.px, this.pz);
    if (r > this.world.boundRadius) {
      this.px = (this.px / r) * this.world.boundRadius;
      this.pz = (this.pz / r) * this.world.boundRadius;
    }
  }

  private updateLanternAndHazards(dt: number): void {
    if (this.world.key === "library") {
      this.energy = 100;
      this.inHazard = false;
      this.nearSafe = false;
      return;
    }
    let safe = false;
    for (const n of this.world.nodes) {
      if (n.kind === "anchor" && Math.hypot(this.px - n.x, this.pz - n.z) < n.hitRadius) safe = true;
      if (n.kind === "target" && n.activated && Math.hypot(this.px - n.x, this.pz - n.z) < 7.5) safe = true;
    }
    this.nearSafe = safe;

    let danger = false;
    for (const h of this.world.hazards) {
      if (h.stun > 0) continue;
      if (Math.hypot(this.px - h.posX, this.pz - h.posZ) < h.radius) {
        danger = true;
        break;
      }
    }
    this.inHazard = danger && !safe;

    if (safe) {
      this.energy = Math.min(100, this.energy + 20 * dt);
      if (this.healSoundTimer <= 0) {
        this.healSoundTimer = 1.5;
        this.audio.sfx("heal");
        this.particles.burst(this.px, 1.5, this.pz, 0xffdca0, 5, 1.5, 1);
      }
    } else if (this.inHazard) {
      this.energy -= 10.5 * dt;
      if (this.hazardToastTimer <= 0) {
        this.hazardToastTimer = 6;
        this.toast("灯火正在被雾影吞吃！按 Space 释放共鸣把它推开，或离开暗色圆环。", "warn");
      }
      if (this.energy <= 0) {
        this.energy = 0;
        this.audio.sfx("lose");
        this.machine.transition("gameover");
        this.syncHud(true);
      }
    }
  }

  private updateOrbs(dt: number): void {
    const orbs = this.world.orbs;
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.age += dt;
      if (o.delay > 0) {
        o.delay -= dt;
        o.sprite.position.y += dt * 1.8;
        continue;
      }
      const tx = this.px;
      const ty = 2.0;
      const tz = this.pz;
      const dx = tx - o.sprite.position.x;
      const dy = ty - o.sprite.position.y;
      const dz = tz - o.sprite.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const speed = Math.min(40, 15 + o.age * 18);
      const step = speed * dt;
      if (dist < Math.max(1.6, step) || o.age > 7) {
        this.world.scene.remove(o.sprite);
        o.sprite.material.map?.dispose();
        o.sprite.material.dispose();
        orbs.splice(i, 1);
        this.collectSyllable(o.char);
      } else {
        const k = Math.min(1, dt * 7);
        o.vx += ((dx / dist) * speed - o.vx) * k;
        o.vy += ((dy / dist) * speed - o.vy) * k;
        o.vz += ((dz / dist) * speed - o.vz) * k;
        o.sprite.position.x += o.vx * dt;
        o.sprite.position.y += o.vy * dt;
        o.sprite.position.z += o.vz * dt;
      }
    }
  }

  private collectSyllable(char: string): void {
    if (this.world.key === "library") return;
    const book = this.world.book!;
    if (!this.collectedChars.includes(char)) this.collectedChars.push(char);
    this.save.progress[book.id].syllables = [...this.collectedChars];
    persistSave(this.save);
    this.audio.sfx("syllable");
    this.particles.burst(this.px, 2, this.pz, book.accentHex, 24, 3.5, 1.1);
    const n = this.collectedChars.length;
    this.toast(
      n >= 3
        ? `三枚韩字已集齐！回到中央发光的「句读之页」按 E 拼合词语`
        : `拾得韩字「${char}」（${n}/3）· 还可继续寻找折纸回声`,
      "good",
    );
    this.syncSaveToHud();
  }

  private checkEchoProximityHint(): void {
    if (this.world.key === "library" || this.echoHintTimer > 0) return;
    for (const n of this.world.nodes) {
      if (n.kind === "echo" && !n.activated && Math.hypot(this.px - n.x, this.pz - n.z) < 7) {
        this.echoHintTimer = 14;
        this.toast("附近有一页折纸在发光——走近按 E 可以读到一段回声。", "info");
        break;
      }
    }
  }

  private triggerPulse(): void {
    if (this.machine.state !== "playing" || hudStore.get().modal || this.tr.active) return;
    if (this.pulseCooldown > 0) return;
    if (this.energy < 10) {
      this.pulseCooldown = 0.7;
      this.audio.sfx("error");
      this.toast("灯火太弱了——寻找地图上发光的暖灯圆环，走进去恢复灯火。", "warn");
      return;
    }
    this.pulseCooldown = 0.32;
    this.lanternFlash = 0.45;
    this.energy = Math.max(0, this.energy - 10);
    const accent = this.world.book?.accentHex ?? 0xffd080;
    this.audio.sfx("pulse");
    this.ripples.trigger(this.px, this.pz, accent, 12, 0.85);
    this.particles.burst(this.px, 1.8, this.pz, accent, 36, 6, 1.2);

    // Repel mist hazards around player
    for (const h of this.world.hazards) {
      const dx = h.posX - this.px;
      const dz = h.posZ - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < 14) {
        const inv = d > 0.01 ? 1 / d : 1;
        h.pushX += dx * inv * 11;
        h.pushZ += dz * inv * 11;
        h.stun = 5.5;
        this.particles.burst(h.posX, 2, h.posZ, 0xc4a7ff, 20, 4, 1.2);
      }
    }

    // Awaken dormant targets within resonance radius
    for (const n of this.world.nodes) {
      if (n.kind === "target" && !n.activated && Math.hypot(this.px - n.x, this.pz - n.z) < 7.5) {
        this.activateTarget(n);
      }
    }
    this.syncHud(false);
  }

  private activateTarget(node: WorldNode): void {
    if (this.world.key === "library" || node.activated) return;
    const book = this.world.book!;
    const ti = node.targetIndex ?? 0;
    if (this.save.progress[book.id].activated[ti]) {
      node.activated = true;
      return;
    }
    setTargetActivated(node, true, false, book, this.world.contrails?.[ti]);
    node.anim = 0;
    node.openedAt = this.time;
    this.save.progress[book.id].activated[ti] = true;
    persistSave(this.save);

    // Activation rewards warmth and creates a new recharge oasis
    this.energy = Math.min(100, this.energy + 16);
    this.audio.sfx("awaken");
    this.particles.burst(node.x, 2.4, node.z, book.glowHex, 65, 6, 2);
    this.ripples.trigger(node.x, node.z, book.accentHex, 13, 1.3);

    const spec = book.targets[ti];
    const char = book.syllables[spec.syllableIndex].char;
    if (!this.collectedChars.includes(char)) {
      spawnSyllableOrb(this.world, node, char, this.ctx);
    }
    this.toast(`「${spec.doneName}」苏醒了！附近区域现在可以补充灯火。`, "good");
    this.syncSaveToHud();
  }

  private triggerInteractInternal(): void {
    if (this.machine.state !== "playing" || this.tr.active || hudStore.get().modal) return;
    const node = this.findNearestInteractable();
    if (!node) {
      this.toast("附近没有可翻动的书页。跟随右侧目标提示或走近发光物体。", "info");
      return;
    }
    this.activateNodeByKind(node);
  }

  private activateNodeByKind(node: WorldNode): void {
    if (this.world.key === "library") {
      if (node.kind === "book" && node.bookId) {
        this.beginTransition(node.bookId, false);
        return;
      }
      if (node.id === "library-cat") {
        const recs: [BookId, string][] = [
          ["vegetarian", "纸猫馆员：今晚想读冷冽而倔强的绿色吗？从韩江《素食者》开始吧。"],
          ["farewell", "纸猫馆员：外面如果很冷，就先带着一盏灯去读《不做告别》。"],
          ["summer", "纸猫馆员：心里下着小雨的时候，金爱烂的《你的夏天还好吗？》最懂你。"],
          ["outside", "纸猫馆员：想哭一场又说不出口的时候，去《外面是夏天》的伞下坐一会儿。"],
        ];
        const pick = recs[(this.toastId + Object.keys(this.save.bookmarks).length) % recs.length];
        this.toast(pick[1], "info");
        this.openBookshelf("guide");
        return;
      }
      if (node.id === "library-archive") {
        if (Object.keys(this.save.bookmarks).length >= 4) this.openFinale();
        else this.openBookshelf("bookmarks");
        return;
      }
    } else {
      const book = this.world.book!;
      if (node.kind === "target") {
        if (node.activated) this.toast(`「${book.targets[node.targetIndex ?? 0].doneName}」正在发光，站在光环里能恢复灯火。`, "info");
        else this.triggerPulse();
        return;
      }
      if (node.kind === "echo" && node.echoIndex !== undefined) {
        const ei = node.echoIndex;
        const p = this.save.progress[book.id];
        const isNew = !p.echoes.includes(ei);
        if (isNew) {
          p.echoes.push(ei);
          persistSave(this.save);
          this.energy = Math.min(100, this.energy + 30);
          this.audio.sfx("echo");
          this.particles.burst(node.x, 2.5, node.z, 0xc8b4ff, 36, 4, 1.6);
        } else {
          this.audio.sfx("page");
        }
        node.activated = true;
        this.syncSaveToHud();
        hudStore.set({ modal: "echo", activeEcho: { bookId: book.id, echoIndex: ei } });
        return;
      }
      if (node.id.endsWith("-altar")) {
        if (this.collectedChars.length >= 3) {
          this.audio.sfx("page");
          hudStore.set({ modal: "puzzle" });
        } else {
          const missing = 3 - this.collectedChars.length;
          this.audio.sfx("error");
          this.toast(`句读之页还缺 ${missing} 枚韩字。看右侧目标列表，去唤醒尚未发光的意象！`, "warn");
        }
        return;
      }
    }
    this.triggerPulse();
  }

  private findNearestInteractable(): WorldNode | null {
    let best: WorldNode | null = null;
    let bestScore = Infinity;
    for (const n of this.world.nodes) {
      if (n.kind === "anchor") continue;
      if (n.kind === "target" && n.activated) continue; // pulsing/recharge passive, don't block nearby echo prompts
      const d = Math.hypot(this.px - n.x, this.pz - n.z);
      if (d <= n.hitRadius && d / n.hitRadius < bestScore) {
        bestScore = d / n.hitRadius;
        best = n;
      }
    }
    return best;
  }

  private buildPrompt(): PromptHud | null {
    const n = this.findNearestInteractable();
    if (!n) return null;
    if (n.kind === "book" && n.bookId) {
      const b = getBook(n.bookId);
      const done = this.save.bookmarks[b.id] ? " · 已收录书签" : "";
      return { nodeId: n.id, title: `翻开《${b.title}》${done}`, detail: `${b.author} · ${b.titleKo} — ${b.introLine}`, keyLabel: "E" };
    }
    if (n.id === "library-cat") {
      return { nodeId: n.id, title: "和纸猫馆员聊聊", detail: "让它按你此刻的心情推荐一本书", keyLabel: "E" };
    }
    if (n.id === "library-archive") {
      const count = Object.keys(this.save.bookmarks).length;
      return count >= 4
        ? { nodeId: n.id, title: "点亮终章书架", detail: "四枚书签已经集齐，听它们一起作响吧", keyLabel: "E" }
        : { nodeId: n.id, title: "触摸记忆书签树", detail: `已收录 ${count}/4 枚书签 · 查看书签与阅读档案`, keyLabel: "E" };
    }
    if (n.kind === "target" && !n.activated) {
      return { nodeId: n.id, title: n.label, detail: `${n.sublabel}（消耗 10 灯火，唤醒后返还能量并形成补光区）`, keyLabel: "Space / E" };
    }
    if (n.kind === "echo") {
      return { nodeId: n.id, title: n.label, detail: n.sublabel, keyLabel: "E" };
    }
    if (n.id.endsWith("-altar")) {
      return this.collectedChars.length >= 3
        ? { nodeId: n.id, title: `拼合词语 · ${this.collectedChars.join(" · ")}`, detail: "三枚韩字已经集齐，在句读之页排出正确的词", keyLabel: "E" }
        : { nodeId: n.id, title: "句读之页", detail: `还缺 ${3 - this.collectedChars.length} 枚韩字才能拼出这一卷的词语`, keyLabel: "查看" };
    }
    return null;
  }

  private handleSceneClick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const groups = this.world.nodes.filter((n) => n.group.parent).map((n) => n.group);
    const hits = this.raycaster.intersectObjects(groups, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      let nodeId: string | undefined;
      while (obj && !nodeId) {
        nodeId = obj.userData?.nodeId as string | undefined;
        obj = obj.parent;
      }
      const node = this.world.nodes.find((n) => n.id === nodeId);
      if (node) {
        const d = Math.hypot(this.px - node.x, this.pz - node.z);
        if (this.world.key === "library" && node.kind === "book" && node.bookId) {
          this.openBookCard(node.bookId);
          return;
        }
        if (d <= node.hitRadius + 1) {
          this.activateNodeByKind(node);
          return;
        }
        // Walk toward clicked interactive landmark and notify
        this.setMoveTarget(node.x, node.z, node.hitRadius * 0.75);
        this.toast(`正在走向「${node.label}」，靠近后按 E 互动。`, "info");
        return;
      }
    }

    const hitPoint = this.raycaster.ray.intersectPlane(this.groundPlane, this.tmpVec);
    if (hitPoint) this.setMoveTarget(hitPoint.x, hitPoint.z, 0.7);
  }

  private setMoveTarget(x: number, z: number, stopDist: number): void {
    const r = Math.hypot(x, z);
    if (r > this.world.boundRadius - 1) {
      x = (x / r) * (this.world.boundRadius - 1);
      z = (z / r) * (this.world.boundRadius - 1);
    }
    // For interactables stop slightly before collider edge
    if (stopDist > 1) {
      const dx = this.px - x;
      const dz = this.pz - z;
      const d = Math.hypot(dx, dz);
      if (d > stopDist) {
        this.moveTarget = { x: x + (dx / d) * stopDist, z: z + (dz / d) * stopDist };
      } else {
        this.moveTarget = { x, z };
      }
    } else {
      this.moveTarget = { x, z };
    }
    this.destMarker.position.set(this.moveTarget.x, 0.08, this.moveTarget.z);
    this.destMarker.visible = true;
  }

  private hudCloseToPlay(): void {
    if (this.machine.state === "victory") this.machine.transition("playing");
    if (this.machine.state === "paused") this.machine.transition("playing");
    this.closeModal();
    this.syncHud(true);
  }

  // ─── Camera, rendering, HUD sync ───────────────────────────────────

  private syncCamera(dt: number, forceSnap = false): void {
    if (this.machine.state === "title") {
      const a = this.time * 0.085;
      this.tmpCamDesired.set(Math.sin(a) * 24, 10.5 + Math.sin(this.time * 0.2) * 1.2, Math.cos(a) * 24);
      this.camera.position.lerp(this.tmpCamDesired, forceSnap ? 1 : Math.min(1, dt * 1.5));
      this.tmpLookAt.set(0, 5.5, 0);
      this.camera.lookAt(this.tmpLookAt);
      return;
    }

    const cosP = Math.cos(this.camPitch);
    this.tmpCamDesired.set(
      this.px + Math.sin(this.camYaw) * cosP * this.camDist,
      2.2 + Math.sin(this.camPitch) * this.camDist,
      this.pz + Math.cos(this.camYaw) * cosP * this.camDist,
    );
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const vista = isExpandedBookId(this.world.key);
    this.tmpLookAt.set(
      this.px + fx * (vista ? 8.0 : 3.2),
      vista ? 4.0 : 3.0,
      this.pz + fz * (vista ? 8.0 : 3.2),
    );

    // Candidate camera position (smooth follow, then hard anti-obstruction constraints)
    if (forceSnap) this.camera.position.copy(this.tmpCamDesired);
    else this.camera.position.lerp(this.tmpCamDesired, Math.min(1, dt * 9.5));

    const camPos = this.camera.position;
    const maxR = this.world.cameraRadiusLimit ?? (this.world.boundRadius - 1);
    const hr = Math.hypot(camPos.x, camPos.z);
    if (hr > maxR) {
      camPos.x = (camPos.x / hr) * maxR;
      camPos.z = (camPos.z / hr) * maxR;
    }

    // Raycast from focus toward camera against large walls / roofs / shelves to never sit behind them
    const focus = this.tmpFocus.set(this.px, 2.4, this.pz);
    const dirX = camPos.x - focus.x;
    const dirY = camPos.y - focus.y;
    const dirZ = camPos.z - focus.z;
    const dist = Math.hypot(dirX, dirY, dirZ);
    const occ = this.world.cameraOccluders;
    if (occ && occ.length && dist > 1) {
      this.raycaster.set(focus, this.tmpRayDir.set(dirX / dist, dirY / dist, dirZ / dist));
      this.raycaster.far = dist;
      this.camHits.length = 0;
      this.raycaster.intersectObjects(occ, true, this.camHits);
      if (this.camHits.length > 0) {
        const hitD = this.camHits[0].distance;
        if (hitD < dist - 0.3) {
          const safeD = Math.max(4.6, hitD - 0.95);
          camPos.set(focus.x + (dirX / dist) * safeD, focus.y + (dirY / dist) * safeD, focus.z + (dirZ / dist) * safeD);
          const hr2 = Math.hypot(camPos.x, camPos.z);
          if (hr2 > maxR) {
            camPos.x = (camPos.x / hr2) * maxR;
            camPos.z = (camPos.z / hr2) * maxR;
          }
          camPos.y = Math.max(3.2, camPos.y);
        }
      }
    }
    this.raycaster.far = Infinity;
    this.camera.lookAt(this.tmpLookAt);
  }

  private readonly tmpMarkerPos = new THREE.Vector3();

  private fadeNearCameraLabels(): void {
    for (const n of this.world.nodes) {
      if (!n.marker) continue;
      n.marker.getWorldPosition(this.tmpMarkerPos);
      const d = this.tmpMarkerPos.distanceTo(this.camera.position);
      const mat = n.marker.material as THREE.SpriteMaterial;
      mat.opacity = d < 9.5 ? THREE.MathUtils.clamp((d - 4.5) / 5.0, 0, 1) : 1;
    }
  }

  private render(): void {
    if (this.destroyed) return;
    this.renderer.info.reset();
    if (this.save.quality === "low" || !this.composer) this.renderer.render(this.world.scene, this.camera);
    else this.composer.render();
    const now = performance.now();
    const frameDt = Math.max(1, now - this.lastRenderNow);
    this.lastRenderNow = now;
    const instFps = Math.min(120, 1000 / frameDt);
    this.fpsSmooth += (instFps - this.fpsSmooth) * 0.05;
    window.__GAME_READY__ = true;
  }

  private syncSaveToHud(): void {
    hudStore.set({
      bookmarks: { ...this.save.bookmarks },
      bookProgress: this.snapshotProgress(),
    });
    this.syncHud(true);
  }

  private syncHud(force: boolean): void {
    void force;
    const s = this.machine.state;
    const book = this.world.book;
    const targetHuds = book
      ? this.world.nodes
          .filter((n) => n.kind === "target")
          .sort((a, b) => (a.targetIndex ?? 0) - (b.targetIndex ?? 0))
          .map((n) => ({
            index: n.targetIndex ?? 0,
            name: n.activated ? book.targets[n.targetIndex ?? 0].doneName : n.label,
            doneName: book.targets[n.targetIndex ?? 0].doneName,
            activated: n.activated,
            distance: Math.hypot(this.px - n.x, this.pz - n.z),
          }))
      : [];

    const bookProg = book ? this.save.progress[book.id] : null;
    hudStore.set({
      mode: s,
      location: this.world.key,
      locationName: book ? `${book.title} · ${book.worldName}` : "夜航书库 · 主阅览厅",
      locationKo: book ? book.titleKo : "서사의 밤 · 도서관",
      authorLine: book ? `${book.author}（${book.authorKo}） · ${book.year} · ${book.genre}` : "从乡歌时调到韩江与金爱烂 · 十六座文学世界",
      quizBest: this.save.quizBest,
      accentColor: book ? book.color : "#e4c07d",
      energy: this.energy,
      inHazard: this.inHazard,
      nearSafe: this.nearSafe,
      syllablesFound: [...this.collectedChars],
      targets: targetHuds,
      altarDistance: Math.hypot(this.px, this.pz),
      echoesFound: bookProg ? [...bookProg.echoes] : [],
      prompt: s === "playing" && !hudStore.get().modal && !this.tr.active ? this.buildPrompt() : null,
      muted: this.audio.muted,
      bookmarks: { ...this.save.bookmarks },
      bookProgress: this.snapshotProgress(),
      fps: Math.round(this.fpsSmooth),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      tutorialStage: this.tutorialStage,
      largeText: this.save.largeText,
      minimapEnabled: this.save.minimapEnabled,
      minimap: this.buildMinimap(),
      waypoint: s === "playing" && !hudStore.get().modal && !this.tr.active ? this.buildWaypoint() : null,
      coach: this.buildCoach(),
    });
  }

  private buildMinimap(): MinimapData {
    const nodes: MinimapNode[] = [];
    for (const n of this.world.nodes) {
      if (n.kind === "anchor") {
        nodes.push({ x: n.x, z: n.z, kind: "anchor", active: true, label: n.label });
        continue;
      }
      if (n.kind === "book" || n.kind === "target" || n.kind === "echo") {
        nodes.push({ x: n.x, z: n.z, kind: n.kind, active: n.activated, label: n.label });
        continue;
      }
      if (n.id.endsWith("-altar")) nodes.push({ x: n.x, z: n.z, kind: "altar", active: this.world.solved, label: "句读之页" });
      else if (n.id === "library-cat") nodes.push({ x: n.x, z: n.z, kind: "cat", active: true, label: "纸猫馆员" });
      else if (n.id === "library-archive") nodes.push({ x: n.x, z: n.z, kind: "archive", active: true, label: "记忆书签树" });
    }
    return {
      px: this.px,
      pz: this.pz,
      heading: this.heading,
      camYaw: this.camYaw,
      boundRadius: this.world.boundRadius,
      nodes,
      hazards: this.world.hazards.map((h) => ({ x: h.posX, z: h.posZ, r: h.radius })),
    };
  }

  private buildWaypoint(): WaypointHud | null {
    let wx = 0;
    let wz = 0;
    let label = "";
    let sublabel = "";

    if (this.world.key === "library") {
      // Point to a book without a bookmark first (nearest), else bookmark tree
      let best: WorldNode | null = null;
      let bestD = Infinity;
      for (const n of this.world.nodes) {
        if (n.kind !== "book" || !n.bookId) continue;
        const hasBm = !!this.save.bookmarks[n.bookId];
        const d = Math.hypot(this.px - n.x, this.pz - n.z) + (hasBm ? 60 : 0);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      if (Object.keys(this.save.bookmarks).length >= 4) {
        const tree = this.world.nodes.find((n) => n.id === "library-archive");
        if (tree) {
          wx = tree.x;
          wz = tree.z;
          label = "记忆书签树";
          sublabel = "四枚书签已齐 · 可点亮终章";
        }
      } else if (best && best.bookId) {
        wx = best.x;
        wz = best.z;
        const b = getBook(best.bookId);
        label = `《${b.title}》`;
        sublabel = this.save.bookmarks[b.id] ? "重读书籍" : "靠近按 E 翻开";
      }
    } else {
      const book = this.world.book!;
      if (this.collectedChars.length >= 3) {
        const altar = this.world.nodes.find((n) => n.id.endsWith("-altar"));
        wx = altar ? altar.x : 0;
        wz = altar ? altar.z : 0;
        label = "句读之页";
        sublabel = "三枚韩字已齐 · 按 E 拼词";
      } else {
        let best: WorldNode | null = null;
        let bestD = Infinity;
        for (const n of this.world.nodes) {
          if (n.kind !== "target" || n.activated) continue;
          const d = Math.hypot(this.px - n.x, this.pz - n.z);
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
        if (!best) {
          const altar = this.world.nodes.find((n) => n.id.endsWith("-altar"));
          wx = altar ? altar.x : 0;
          wz = altar ? altar.z : 0;
          label = "句读之页";
          sublabel = "回句读之页看看";
        } else {
          wx = best.x;
          wz = best.z;
          label = best.label;
          sublabel = book.targetVerb;
        }
      }
    }

    if (!label) return null;
    this.tmpWaypointVec.set(wx, 2.4, wz).project(this.camera);
    const rawX = (this.tmpWaypointVec.x + 1) / 2;
    const rawY = (1 - this.tmpWaypointVec.y) / 2;
    const depth = this.tmpWaypointVec.z;

    // Horizontal view-space direction relative to camera heading (camYaw=0 looks toward -Z)
    const dx = wx - this.px;
    const dz = wz - this.pz;
    const cosY = Math.cos(this.camYaw);
    const sinY = Math.sin(this.camYaw);
    const localRight = dx * cosY - dz * sinY;
    const localForward = -dx * sinY - dz * cosY;
    const rad = Math.atan2(localRight, localForward);
    const angleDeg = (rad * 180) / Math.PI;

    const compact = window.innerWidth <= 640;
    const onScreen =
      depth > -1 &&
      depth < 1 &&
      localForward > -2 &&
      rawX >= 0.16 &&
      rawX <= (compact ? 0.78 : 0.67) &&
      rawY >= (compact ? 0.2 : 0.17) &&
      rawY <= (compact ? 0.44 : 0.77);

    const distance = Math.hypot(dx, dz);
    if (onScreen) {
      return { xPct: rawX * 100, yPct: rawY * 100, angleDeg, onScreen: true, label, sublabel, distance };
    }
    // Off-screen: place on safe perimeter in the true screen direction (kept above mobile sidebar)
    const xPct = (compact ? 33 : 38) + Math.sin(rad) * (compact ? 21 : 24);
    const yPct = (compact ? 31 : 46) - Math.cos(rad) * (compact ? 12.5 : 27);
    return { xPct, yPct, angleDeg, onScreen: false, label, sublabel, distance };
  }

  private buildCoach(): CoachHud | null {
    if (this.tutorialStage >= 3 || this.save.tutorialDone) return null;
    if (this.world.key === "library") {
      return {
        badge: "新手引导 · 第一步：翻开一本书",
        text: "用 WASD 走向发光的书封，靠近按 E 翻开；也可以按 B 打开书架直接选书，或单击地面自动走过去。左上小地图能帮你认路。",
      };
    }
    const found = this.collectedChars.length;
    if (found === 0) {
      return {
        badge: "新手引导 · 第二步：唤醒第一处意象",
        text: `跟着屏幕金色路标或左上小地图，走近「未点亮」的圆环，按 Space（或 E）释放提灯共鸣。紫色菱形是「折纸回声」，按 E 可读导读短文。`,
      };
    }
    if (found < 3) {
      return {
        badge: `新手引导 · 已收集 ${found}/3 枚韩字`,
        text: `干得漂亮！小地图上空心圆环是还没唤醒的意象，金色三角代表你当前的位置。再唤醒 ${3 - found} 处意象，就能回中央的句读之页拼词了。`,
      };
    }
    return {
      badge: "新手引导 · 最后一步：回句读之页",
      text: "三枚韩字已经飞进你的提灯！跟随屏幕路标回到小地图正中心的金色星标「句读之页」，按 E 把韩字排成正确的词。",
    };
  }

  private toast(text: string, tone: "info" | "warn" | "good" = "info"): void {
    this.toastId++;
    this.toastTimer = tone === "warn" ? 6.5 : 5.2;
    hudStore.set({ toast: { id: this.toastId, text, tone } });
  }

  private applyQuality(q: QualityTier): void {
    const dpr = q === "high" ? Math.min(window.devicePixelRatio || 1, 2) : q === "medium" ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
    this.renderer.setPixelRatio(dpr);
    this.composer?.setPixelRatio(dpr);
    if (this.bloomPass) this.bloomPass.strength = q === "medium" ? 0.22 : 0.32;
    this.renderer.shadowMap.enabled = q !== "low";
    this.applyWorldQuality();
    this.onResize();
  }

  private applyWorldQuality(): void {
    if (!this.world) return;
    const shadows = this.save.quality !== "low";
    this.world.sun.castShadow = shadows;
    this.world.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.needsUpdate = true;
      }
    });
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.loop.stop();
    this.cancelTransition();
    setController(null);
    window.removeEventListener("resize", this.onResize);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.input.dispose();
    this.audio.dispose();

    this.ctx.keepTextures = new Set();
    this.world.scene.remove(this.player.group);
    disposeSceneGraph(this.player.group);
    this.particles.dispose();
    this.ripples.dispose();
    this.world.dispose();
    this.ctx.glowTex.dispose();
    this.ctx.shadowTex.dispose();
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    delete window.__gameProbe;
    delete window.__nightLibrary;
    window.__GAME_READY__ = false;
  }
}

