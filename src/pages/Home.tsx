import { Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Award,
  BookOpen,
  Bookmark,
  ChevronRight,
  Compass,
  Flame,
  Hand,
  NotebookPen,
  Pause,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { startGame, stopGame } from "@/game/boot";
import { BOOKS, getBook } from "@/game/literature";
import { getController, hudStore } from "@/game/store";
import {
  BookshelfModal,
  BookCardModal,
  EchoModal,
  JournalModal,
  PuzzleKeyboardBridge,
  PuzzleModal,
  SettingsModal,
} from "@/components/Modals";
import { ChapterVictory, FinaleScreen, GameoverOverlay, PauseOverlay, TitleScreen } from "@/components/EndScreens";
import { Minimap } from "@/components/Minimap";
import { subscribeModelProgress } from "@/game/assets3d";

const LazyAtlasModal = lazy(() => import("@/components/AtlasModal").then((m) => ({ default: m.AtlasModal })));
const LazyPoetryModal = lazy(() => import("@/components/PoetryModal").then((m) => ({ default: m.PoetryModal })));
const LazyQuizModal = lazy(() => import("@/components/QuizModal").then((m) => ({ default: m.QuizModal })));

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const s = useSyncExternalStore(hudStore.subscribe, hudStore.getSnapshot);
  const [modelProgress, setModelProgress] = useState({ loaded: 11, total: 11 });

  useEffect(() => subscribeModelProgress((loaded, total) => setModelProgress({ loaded, total })), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    startGame(canvas);
    return () => stopGame();
  }, []);

  const c = getControllerSafe();
  const playingFree = s.mode === "playing" && !s.modal && !s.transition.active;
  const showHud = s.mode === "playing";
  const veil = veilOpacity(s.transition.progress);
  const captionAlpha = s.transition.progress < 0.42
    ? Math.min(1, s.transition.progress / 0.12)
    : s.transition.progress < 0.8 ? 1 : Math.max(0, 1 - (s.transition.progress - 0.8) / 0.15);
  const transBook = s.transition.bookId ? getBook(s.transition.bookId) : null;
  const currentBook = s.location !== "library" ? getBook(s.location) : null;

  return (
    <div id="game-root" className={s.largeText ? "large-text" : ""} style={{ "--accent": s.accentColor } as React.CSSProperties}>
      <canvas id="game-canvas" ref={canvasRef} />
      <PuzzleKeyboardBridge />

      {/* Atmospheric edge vignette and hazard / low-flame tint */}
      <div className={`edge-vignette ${s.inHazard ? "hazard-active" : ""}`} />

      {s.mode === "title" && <TitleScreen s={s} />}

      {showHud && (
        <div className={`hud-layer ${s.modal ? "hud-dimmed" : ""}`}>
          <header className="hud-top">
            <div className="hud-location-card">
              <div className="loc-seal">서사</div>
              <div>
                <div className="loc-name">{s.locationName}</div>
                <div className="loc-sub">{s.locationKo} · {s.authorLine}</div>
              </div>
            </div>

            <div className="hud-center-meter">
              <div className={`lantern-meter ${s.inHazard ? "danger" : s.nearSafe ? "charging" : ""}`}>
                <Flame size={16} className="flame-ico" />
                <div className="meter-track">
                  <div className="meter-fill" style={{ width: `${Math.max(0, Math.min(100, s.energy))}%` }} />
                </div>
                <span className="meter-val">{Math.round(s.energy)}</span>
              </div>
              <div className="meter-caption">
                {s.inHazard ? "雾影正在吞吃灯火 · Space 驱散" : s.nearSafe ? "✦ 暖光补能中" : s.location === "library" ? "提灯常明" : "灯火余量"}
              </div>
            </div>

            <nav className="hud-actions">
              <button className="hud-btn" onClick={() => c?.openBookshelf("books")} title="书架与作家导读 (B)">
                <BookOpen size={16} /> <span>书架</span><kbd>B</kbd>
              </button>
              <button className="hud-btn icon-only-mobile" onClick={() => c?.openJournal()} title="阅读手札 (J)">
                <NotebookPen size={16} /> <span>手札</span>
              </button>
              <button className="hud-btn square" onClick={() => c?.toggleMute()} title="静音开关 (M)">
                {s.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button className="hud-btn square" onClick={() => c?.openSettings()} title="设置">
                <Settings size={16} />
              </button>
              <button className="hud-btn square" onClick={() => c?.togglePause()} title="暂停 (Esc)">
                <Pause size={16} />
              </button>
            </nav>
          </header>

          {playingFree && (
            <>
              {/* Minimap */}
              <Minimap s={s} />

              {/* Screen-space waypoint marker (never blocks mouse) */}
              {s.waypoint && !s.showPrologue && (
                <div
                  className={`waypoint-marker ${s.waypoint.onScreen ? "wp-onscreen" : "wp-offscreen"}`}
                  style={{ left: `${s.waypoint.xPct}%`, top: `${s.waypoint.yPct}%` }}
                  data-testid="waypoint-marker"
                  data-onscreen={s.waypoint.onScreen}
                >
                  {!s.waypoint.onScreen && (
                    <div className="wp-arrow-wrap">
                      <svg viewBox="0 0 32 32" width={34} height={34} style={{ transform: `rotate(${s.waypoint.angleDeg}deg)` }} aria-hidden="true">
                        <circle cx={16} cy={16} r={14} fill="rgba(16, 24, 40, 0.86)" stroke="#ffd27d" strokeWidth={2} />
                        <polygon points="16,6 23,22 16,18.5 9,22" fill="#ffd27d" />
                      </svg>
                    </div>
                  )}
                  <div className="wp-tag">
                    <span className="wp-diamond">◈</span>
                    <div className="wp-tag-txt">
                      <strong>{s.waypoint.label}</strong>
                      <small className="wp-sub">{s.waypoint.sublabel} · {Math.round(s.waypoint.distance)}m</small>
                      <small className="wp-compact-dist">{Math.round(s.waypoint.distance)}m</small>
                    </div>
                  </div>
                </div>
              )}

              {/* Right objective card */}
              <aside className="hud-sidebar">
                {s.location === "library" ? (
                  <>
                    <div className="side-title">今晚想翻哪一本书？</div>
                    <div className="side-hall-links">
                      <button className="side-hall-btn" onClick={() => c?.openAtlas()} data-testid="side-open-atlas">百科 <kbd>G</kbd></button>
                      <button className="side-hall-btn" onClick={() => c?.openPoetry()} data-testid="side-open-poetry">诗歌 <kbd>P</kbd></button>
                      <button className="side-hall-btn" onClick={() => c?.openQuiz()} data-testid="side-open-quiz">闯关</button>
                    </div>
                    <div className="side-books" style={{ maxHeight: "min(34vh, 280px)", overflowY: "auto" }}>
                      {BOOKS.map((b) => {
                        const bm = s.bookmarks[b.id];
                        return (
                          <div className="side-book-row" key={b.id} style={{ "--book-c": b.color } as React.CSSProperties}>
                            <button className="side-book-main" onClick={() => c?.openBookCard(b.id)}>
                              <span className="book-dot" />
                              <span className="side-book-txt">
                                <strong>《{b.title}》</strong>
                                <small>{b.author} · {b.titleKo}</small>
                              </span>
                              {bm ? <Bookmark size={14} className="bm-filled" fill={b.color} /> : <ChevronRight size={14} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="side-divider" />
                    <div className="side-stat-line">
                      <span><Award size={13} /> 书签 {Object.keys(s.bookmarks).length}/{BOOKS.length}（终章需 4）</span>
                      <button className="mini-side-btn" onClick={() => c?.openBookshelf("bookmarks")}>查看书签树</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="side-title">本卷夜读进度</div>
                    <div className="syllable-slots-mini">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={`mini-syl-slot ${s.syllablesFound[i] ? "got" : ""}`}>
                          {s.syllablesFound[i] ?? i + 1}
                        </span>
                      ))}
                      {s.syllablesFound.length === 3 && <span className="mini-ready-tag">可拼词</span>}
                    </div>
                    <div className="side-target-list">
                      {s.targets.map((t) => (
                        <div key={t.index} className={`side-target ${t.activated ? "done" : ""}`}>
                          <span className="target-status-dot">{t.activated ? "✦" : t.index + 1}</span>
                          <span className="target-label">{t.activated ? t.doneName : t.name}</span>
                          <span className="target-dist">{t.activated ? "光域" : `${Math.round(t.distance)}m`}</span>
                        </div>
                      ))}
                    </div>
                    <div className="side-divider" />
                    <div className="side-stat-line">
                      <span>回声 {s.echoesFound.length}/3</span>
                      <span>距句读之页 {Math.round(s.altarDistance)}m</span>
                    </div>
                    {s.syllablesFound.length === 3 && (
                      <div className="altar-hint-box">三枚韩字齐了！回到中央「句读之页」按 E。</div>
                    )}
                    <button className="side-return-btn" onClick={() => c?.returnToLibrary()} title="合上书回馆">
                      <RotateCcw size={13} /> 合上此书，回到书库
                    </button>
                  </>
                )}
              </aside>

              {/* Prologue card (non-blocking) */}
              {s.showPrologue && currentBook && (
                <section className="prologue-card">
                  <div className="prologue-head">
                    <span>{s.locationKo} · 入卷引子</span>
                    <button className="mini-icon-btn light" onClick={() => c?.dismissPrologue()} aria-label="关闭引子"><X size={16} /></button>
                  </div>
                  <h3>{s.locationName.split("·")[1]?.trim()}</h3>
                  <p className="prologue-intro-text">{currentBook.introText}</p>
                  <div className="prologue-energy-note"><Sun size={14} /> {currentBook.energyNote}</div>
                  <div className="prologue-actions">
                    <button className="btn btn-paper btn-sm" onClick={() => c?.dismissPrologue()}>好，我走进去 <ChevronRight size={14} /></button>
                    <button className="text-btn-paper sm" onClick={() => c?.speakKorean(currentBook.titleKo)}><Volume2 size={13} /> 听韩语标题</button>
                  </div>
                </section>
              )}

              {/* Context-aware coach marks driven by real progress */}
              {s.tutorialStage < 3 && s.coach && !s.showPrologue && (
                <div className="coach-card" data-testid="coach-card">
                  <div className="coach-badge">{s.coach.badge}</div>
                  <p>{s.coach.text}</p>
                  <button className="coach-skip" onClick={() => c?.completeTutorial()}>明白，收起提示</button>
                </div>
              )}

              {/* Contextual interaction prompt */}
              {s.prompt && (
                <button className="interact-prompt" onClick={() => c?.interact()}>
                  <kbd>{s.prompt.keyLabel}</kbd>
                  <span className="prompt-text">
                    <strong>{s.prompt.title}</strong>
                    <small>{s.prompt.detail}</small>
                  </span>
                </button>
              )}

              {/* Action buttons (mouse & touch accessible) */}
              <div className="action-cluster">
                <div className="camera-turn-btns">
                  <button onClick={() => c?.rotateCamera(0.45)} title="向左旋转视角 (Z)">↺</button>
                  <button onClick={() => c?.rotateCamera(-0.45)} title="向右旋转视角 (C)">↻</button>
                </div>
                <button className="act-btn pulse-btn" onClick={() => c?.pulse()} title="提灯共鸣 (Space)">
                  <Sparkles size={19} />
                  <span>提灯共鸣</span>
                  <kbd>Space</kbd>
                </button>
                <button className="act-btn interact-btn" onClick={() => c?.interact()} title="互动 (E)">
                  <Hand size={19} />
                  <span>互动</span>
                  <kbd>E</kbd>
                </button>
              </div>

              {/* Controls strip */}
              <div className="controls-strip">
                <span><kbd>WASD</kbd> 移动</span>
                <span><kbd>Shift</kbd> 疾行</span>
                <span>拖动鼠标 视角</span>
                <span>单击地面 走过去</span>
                <span><kbd>Space</kbd> 共鸣</span>
                <span><kbd>E</kbd> 互动</span>
                <span><kbd>Esc</kbd> 暂停</span>
              </div>
              <div className="touch-stick-hint"><span>左半屏拖动移动</span></div>
            </>
          )}
        </div>
      )}

      {/* Global toast feedback (visible on title, playing, pause and gameover) */}
      {s.toast && !s.modal && s.mode !== "victory" && !s.showPrologue && (
        <div key={s.toast.id} className={`toast-banner toast-${s.toast.tone}`} role="status">
          {s.toast.tone === "warn" ? <Flame size={15} /> : s.toast.tone === "good" ? <Sparkles size={15} /> : <Compass size={15} />}
          <span>{s.toast.text}</span>
        </div>
      )}

      {/* Full-screen states */}
      {s.mode === "paused" && !s.modal && <PauseOverlay s={s} />}
      {s.mode === "gameover" && !s.modal && <GameoverOverlay s={s} />}
      {s.mode === "victory" && !s.modal && (s.victoryKind === "finale" ? <FinaleScreen s={s} /> : <ChapterVictory s={s} />)}

      {/* Reading & system modals */}
      {s.modal === "bookshelf" && <BookshelfModal s={s} />}
      {s.modal === "bookCard" && <BookCardModal s={s} />}
      {s.modal === "echo" && <EchoModal s={s} />}
      {s.modal === "puzzle" && <PuzzleModal s={s} />}
      {s.modal === "journal" && <JournalModal s={s} />}
      {s.modal === "settings" && <SettingsModal s={s} />}
      <Suspense fallback={<div className="modal-lazy-backdrop" role="status"><div className="modal-lazy-card">正在翻开卷宗…</div></div>}>
        {s.modal === "atlas" && <LazyAtlasModal s={s} />}
        {s.modal === "poetry" && <LazyPoetryModal s={s} />}
        {s.modal === "quiz" && <LazyQuizModal s={s} />}
      </Suspense>

      {modelProgress.loaded < modelProgress.total && (
        <div className="model-loading-pill" data-testid="model-loading-badge" role="status">
          正在装帧 Blender 书库模型… {modelProgress.loaded}/{modelProgress.total}
        </div>
      )}

      {/* Book opening transition */}
      {s.transition.active && (
        <div className="transition-layer">
          <div className="paper-veil" style={{ opacity: veil }}>
            <div className="veil-watermark">서사의 밤</div>
          </div>
          <div
            className={`transition-caption ${s.transition.progress < 0.43 ? "caption-bottom" : "caption-center"} ${veil > 0.6 ? "on-paper" : ""}`}
            style={{ opacity: captionAlpha }}
          >
            <div className="tc-kicker">{s.transition.returning ? "合上书页 · 回归书架之间" : `${transBook?.chapter} · ${transBook?.author}（${transBook?.authorKo}）`}</div>
            <div className="tc-ko">{s.transition.returning ? "서사의 밤" : transBook?.titleKo}</div>
            <div className="tc-title">{s.transition.returning ? "夜航书库" : `《${transBook?.title}》`}</div>
            <p className="tc-line">{s.transition.returning ? "书签树上的光还在等你回来。" : transBook?.introLine}</p>
            <div className="tc-progress-bar"><span style={{ width: `${s.transition.progress * 100}%` }} /></div>
          </div>
        </div>
      )}
    </div>
  );
}

function getControllerSafe() {
  try {
    return getController();
  } catch {
    return null;
  }
}

function veilOpacity(p: number): number {
  if (p <= 0) return 0;
  if (p < 0.43) return 0;
  if (p < 0.52) return smooth((p - 0.43) / 0.09);
  if (p < 0.75) return 1;
  return Math.max(0, 1 - (p - 0.75) / 0.25);
}

function smooth(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
}
