import { BOOKS, type BookId } from "./literature";
import { storage } from "./storage";

export type QualityTier = "high" | "medium" | "low";

export interface BookProgress {
  activated: [boolean, boolean, boolean];
  syllables: string[];
  echoes: number[];
}

export interface BookmarkEntry {
  choiceIndex: number;
  inscription: string;
  axis: "生长" | "守护" | "凝视";
  foil: boolean;
  earnedAt: string;
}

export interface SaveData {
  version: 1;
  bookmarks: Partial<Record<BookId, BookmarkEntry>>;
  progress: Record<BookId, BookProgress>;
  quality: QualityTier;
  tutorialDone: boolean;
  lastBook: BookId | null;
  largeText: boolean;
  minimapEnabled: boolean;
  quizBest: number;
}

function emptyProgress(): BookProgress {
  return { activated: [false, false, false], syllables: [], echoes: [] };
}

export function defaultSave(): SaveData {
  return {
    version: 1,
    bookmarks: {},
    progress: Object.fromEntries(BOOKS.map((b) => [b.id, emptyProgress()])) as Record<BookId, BookProgress>,
    quality: "high",
    tutorialDone: false,
    lastBook: null,
    largeText: false,
    minimapEnabled: true,
    quizBest: 0,
  };
}

const KEY = "night-library.save.v1";

export function loadSave(): SaveData {
  const raw = storage.get<unknown>(KEY, null);
  const base = defaultSave();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Partial<SaveData>;
  if (obj.version !== 1) return base;
  if (obj.quality === "high" || obj.quality === "medium" || obj.quality === "low") base.quality = obj.quality;
  base.tutorialDone = obj.tutorialDone === true;
  base.largeText = obj.largeText === true;
  base.minimapEnabled = obj.minimapEnabled !== false;
  base.quizBest = typeof obj.quizBest === "number" && Number.isFinite(obj.quizBest) ? Math.max(0, Math.floor(obj.quizBest)) : 0;
  base.lastBook = BOOKS.some((b) => b.id === obj.lastBook) ? (obj.lastBook as BookId) : null;
  for (const b of BOOKS) {
    const p = obj.progress?.[b.id];
    if (p && typeof p === "object") {
      base.progress[b.id] = {
        activated: [p.activated?.[0] === true, p.activated?.[1] === true, p.activated?.[2] === true],
        syllables: Array.isArray(p.syllables) ? p.syllables.filter((c) => typeof c === "string").slice(0, 3) : [],
        echoes: Array.isArray(p.echoes) ? p.echoes.filter((n) => Number.isInteger(n) && n >= 0 && n < 3) : [],
      };
    }
    const bm = obj.bookmarks?.[b.id];
    if (bm && typeof bm.inscription === "string") {
      base.bookmarks[b.id] = {
        choiceIndex: Math.max(0, Math.min(2, Number(bm.choiceIndex) || 0)),
        inscription: bm.inscription.slice(0, 80),
        axis: bm.axis === "守护" || bm.axis === "凝视" ? bm.axis : "生长",
        foil: bm.foil === true,
        earnedAt: typeof bm.earnedAt === "string" ? bm.earnedAt : "",
      };
    }
  }
  return base;
}

export function persistSave(data: SaveData): void {
  storage.set(KEY, data);
}

export function wipeSave(): void {
  storage.remove(KEY);
}
