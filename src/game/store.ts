import type { GameState } from "./state";
import type { BookId } from "./literature";
import type { BookmarkEntry, BookProgress, QualityTier } from "./save";

export type ModalKind = null | "bookshelf" | "bookCard" | "echo" | "puzzle" | "journal" | "settings" | "atlas" | "poetry" | "quiz";
export type BookshelfTab = "books" | "guide" | "authors" | "classroom" | "bookmarks";

export interface TargetHud {
  index: number;
  name: string;
  doneName: string;
  activated: boolean;
  distance: number;
}

export interface PromptHud {
  nodeId: string;
  title: string;
  detail: string;
  keyLabel: string;
}

export interface ToastHud {
  id: number;
  text: string;
  tone: "info" | "warn" | "good";
}

export interface TransitionHud {
  active: boolean;
  progress: number;
  bookId: BookId | null;
  returning: boolean;
}

export interface MinimapNode {
  x: number;
  z: number;
  kind: "book" | "target" | "anchor" | "echo" | "altar" | "archive" | "cat";
  active: boolean;
  label: string;
}

export interface MinimapData {
  px: number;
  pz: number;
  heading: number;
  camYaw: number;
  boundRadius: number;
  nodes: MinimapNode[];
  hazards: { x: number; z: number; r: number }[];
}

export interface WaypointHud {
  xPct: number;
  yPct: number;
  angleDeg: number;
  onScreen: boolean;
  label: string;
  sublabel: string;
  distance: number;
}

export interface CoachHud {
  badge: string;
  text: string;
}

export interface HudSnapshot {
  mode: GameState;
  modal: ModalKind;
  bookshelfTab: BookshelfTab;
  bookCardId: BookId;
  activeEcho: { bookId: BookId; echoIndex: number } | null;
  location: "library" | BookId;
  locationName: string;
  locationKo: string;
  authorLine: string;
  accentColor: string;
  energy: number;
  inHazard: boolean;
  nearSafe: boolean;
  syllablesFound: string[];
  targets: TargetHud[];
  altarDistance: number;
  echoesFound: number[];
  prompt: PromptHud | null;
  toast: ToastHud | null;
  showPrologue: boolean;
  tutorialStage: number; // 0 not started, 1 library guidance, 2 world guidance, 3 done
  transition: TransitionHud;
  bookmarks: Partial<Record<BookId, BookmarkEntry>>;
  bookProgress: Record<BookId, BookProgress>;
  victoryKind: "chapter" | "finale";
  victoryBookId: BookId | null;
  endingChoice: number | null;
  chapterClaimed: boolean;
  muted: boolean;
  quality: QualityTier;
  fps: number;
  drawCalls: number;
  triangles: number;
  rendererName: string;
  largeText: boolean;
  minimapEnabled: boolean;
  minimap: MinimapData;
  waypoint: WaypointHud | null;
  coach: CoachHud | null;
  quizBest: number;
}

export interface GameController {
  startFromTitle: () => void;
  openBook: (id: BookId) => void;
  returnToLibrary: () => void;
  openBookCard: (id: BookId) => void;
  openBookshelf: (tab?: BookshelfTab) => void;
  openSettings: () => void;
  openJournal: () => void;
  closeModal: () => void;
  dismissPrologue: () => void;
  completeTutorial: () => void;
  pulse: () => void;
  interact: () => void;
  togglePause: () => void;
  resume: () => void;
  goTitle: () => void;
  respawnFromBook: () => void;
  submitPuzzle: (chars: string[]) => boolean;
  setEndingChoice: (index: number) => void;
  claimBookmark: () => void;
  openFinale: () => void;
  continueExploring: () => void;
  toggleMute: () => void;
  setQuality: (q: QualityTier) => void;
  resetSave: () => void;
  speakKorean: (text: string) => void;
  rotateCamera: (delta: number) => void;
  setBookshelfTab: (tab: BookshelfTab) => void;
  toggleLargeText: () => void;
  toggleMinimap: () => void;
  exportPoster: () => void;
  openAtlas: () => void;
  openPoetry: () => void;
  openQuiz: () => void;
  recordQuizScore: (score: number) => void;
}

let snapshot: HudSnapshot = {
  mode: "title",
  modal: null,
  bookshelfTab: "books",
  bookCardId: "vegetarian",
  activeEcho: null,
  location: "library",
  locationName: "夜航书库 · 主阅览厅",
  locationKo: "서사의 밤",
  authorLine: "韩江 · 金爱烂 与她们的文学世界",
  accentColor: "#e4c07d",
  energy: 100,
  inHazard: false,
  nearSafe: false,
  syllablesFound: [],
  targets: [],
  altarDistance: 0,
  echoesFound: [],
  prompt: null,
  toast: null,
  showPrologue: false,
  tutorialStage: 1,
  transition: { active: false, progress: 0, bookId: null, returning: false },
  bookmarks: {},
  bookProgress: {} as Record<BookId, BookProgress>,
  victoryKind: "chapter",
  victoryBookId: null,
  endingChoice: null,
  chapterClaimed: false,
  muted: false,
  quality: "high",
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  rendererName: "",
  largeText: false,
  minimapEnabled: true,
  minimap: { px: 0, pz: 24.5, heading: 0, camYaw: 0, boundRadius: 29.5, nodes: [], hazards: [] },
  waypoint: null,
  coach: null,
  quizBest: 0,
};

const listeners = new Set<() => void>();
let controller: GameController | null = null;

export const hudStore = {
  get: (): HudSnapshot => snapshot,
  getSnapshot: (): HudSnapshot => snapshot,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  set(patch: Partial<HudSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const fn of listeners) fn();
  },
};

export function setController(c: GameController | null): void {
  controller = c;
}

/** Safe lazy bridge: UI can render on the very first frame before useEffect mounts WebGL. */
const controllerBridge: GameController = {
  startFromTitle: () => controller?.startFromTitle(),
  openBook: (id) => controller?.openBook(id),
  returnToLibrary: () => controller?.returnToLibrary(),
  openBookCard: (id) => controller?.openBookCard(id),
  openBookshelf: (tab) => controller?.openBookshelf(tab),
  openSettings: () => controller?.openSettings(),
  openJournal: () => controller?.openJournal(),
  closeModal: () => controller?.closeModal(),
  dismissPrologue: () => controller?.dismissPrologue(),
  completeTutorial: () => controller?.completeTutorial(),
  pulse: () => controller?.pulse(),
  interact: () => controller?.interact(),
  togglePause: () => controller?.togglePause(),
  resume: () => controller?.resume(),
  goTitle: () => controller?.goTitle(),
  respawnFromBook: () => controller?.respawnFromBook(),
  submitPuzzle: (chars) => (controller ? controller.submitPuzzle(chars) : false),
  setEndingChoice: (index) => controller?.setEndingChoice(index),
  claimBookmark: () => controller?.claimBookmark(),
  openFinale: () => controller?.openFinale(),
  continueExploring: () => controller?.continueExploring(),
  toggleMute: () => controller?.toggleMute(),
  setQuality: (q) => controller?.setQuality(q),
  resetSave: () => controller?.resetSave(),
  speakKorean: (text) => controller?.speakKorean(text),
  rotateCamera: (delta) => controller?.rotateCamera(delta),
  setBookshelfTab: (tab) => controller?.setBookshelfTab(tab),
  toggleLargeText: () => controller?.toggleLargeText(),
  toggleMinimap: () => controller?.toggleMinimap(),
  exportPoster: () => controller?.exportPoster(),
  openAtlas: () => controller?.openAtlas(),
  openPoetry: () => controller?.openPoetry(),
  openQuiz: () => controller?.openQuiz(),
  recordQuizScore: (score) => controller?.recordQuizScore(score),
};

export function getController(): GameController {
  return controllerBridge;
}
