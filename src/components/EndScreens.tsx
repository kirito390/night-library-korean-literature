import {
  Award,
  BookOpen,
  Check,
  Download,
  Flame,
  GraduationCap,
  Home,
  Moon,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { BOOKS, getBook, type BookId } from "@/game/literature";
import { getController, type HudSnapshot } from "@/game/store";
import { computeProfile } from "@/game/profile";
import { BookCoverArt } from "./BookCoverArt";

export function TitleScreen({ s }: { s: HudSnapshot }) {
  const c = getController();
  const bmCount = Object.keys(s.bookmarks).length;
  return (
    <div className="title-screen">
      <div className="title-left-veil" />
      <div className="title-corner-actions">
        <button className="glass-pill-btn" onClick={() => c.toggleMute()} title="开关声音 (M)">
          {s.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          {s.muted ? "已静音" : "声音开启"}
        </button>
        <button className="glass-pill-btn" onClick={() => c.openSettings()}><Settings size={16} /> 设置</button>
      </div>

      <div className="title-content">
        <div className="title-eyebrow">
          <span className="seal-stamp">夜航</span>
          <span>韩国文学三千年 · 意象探索与公版原典 · KOREAN LITERATURE NOCTURNE</span>
          <span className="final-ed-badge" data-testid="final-ed-badge">最终版 · FINAL EDITION</span>
        </div>
        <h1 className="main-title">夜航书库</h1>
        <div className="title-ko">서사의 밤 · 책을 펴고, 그 안으로 걸어가다</div>
        <p className="title-tagline">翻开一本书，走到句号以外的地方。</p>

        <div className="title-shelf-preview">
          <div className="ts-row">
            <div className="ts-author">韩江 <span>한강</span></div>
            <div className="ts-works">
              <button onClick={() => c.openBookCard("vegetarian")}>《素食者》</button>
              <button onClick={() => c.openBookCard("farewell")}>《不做告别》</button>
            </div>
          </div>
          <div className="ts-row">
            <div className="ts-author">金爱烂 <span>김애란</span></div>
            <div className="ts-works">
              <button onClick={() => c.openBookCard("summer")}>《你的夏天还好吗？》</button>
              <button onClick={() => c.openBookCard("outside")}>《外面是夏天》</button>
            </div>
          </div>
        </div>

        <div className="title-actions">
          <button className="title-primary-btn" onClick={() => c.startFromTitle()}>
            <Moon size={20} />
            <span>{bmCount > 0 ? "继续夜读 · 推门入馆" : "推门入馆 · 开始夜读"}</span>
            <kbd>Space</kbd>
          </button>
          <button className="title-secondary-btn" onClick={() => c.openBookshelf("books")}>
            <BookOpen size={18} /> 书架选书与导读
          </button>
          <div className="title-hall-entry-row">
            <button className="title-hall-entry" onClick={() => c.openAtlas()} data-testid="title-open-atlas">
              <GraduationCap size={15} /> 文学百科 <small>73 位作家 · 462 部作品</small>
            </button>
            <button className="title-hall-entry" onClick={() => c.openPoetry()} data-testid="title-open-poetry">
              <BookOpen size={15} /> 诗歌原典馆 <small>26 篇公版全文</small>
            </button>
            <button className="title-hall-entry" onClick={() => c.openQuiz()} data-testid="title-open-quiz">
              <Sparkles size={15} /> 文学闯关 <small>十题制挑战</small>
            </button>
          </div>
          <div className="title-text-links">
            <button className="title-text-btn" onClick={() => c.openBookshelf("guide")}>玩法与版本说明</button>
            <button className="title-text-btn classroom-link" onClick={() => c.openBookshelf("classroom")}><GraduationCap size={14} /> 韩语小课堂</button>
          </div>
        </div>
        {bmCount > 0 && (
          <div className="title-progress-note">本机阅读档案：已收录 {bmCount}/16 枚书签（满 4 枚点亮终章） · 进度自动保存</div>
        )}

        <p className="title-disclaimer">
          文学意象改编 · 场景与叙事段落均为围绕作品主题的原创表达，非作品原文节选<br />
          WASD 移动 · 鼠标拖动视角 · Space 提灯共鸣 · E 翻开书页
        </p>
      </div>
    </div>
  );
}

export function PauseOverlay({ s }: { s: HudSnapshot }) {
  const c = getController();
  const inBook = s.location !== "library";
  return (
    <div className="overlay-backdrop soft">
      <div className="dark-card pause-card">
        <div className="pause-kicker">서사의 밤 · 暂停的一页</div>
        <h2>合上书页，歇一口气</h2>
        <p className="pause-loc">当前位置：{s.locationName}</p>
        <div className="pause-buttons">
          <button className="btn btn-paper btn-lg full" onClick={() => c.resume()}><Play size={17} /> 继续阅读 <kbd>Esc</kbd></button>
          <div className="two-btn-row">
            <button className="btn btn-outline-paper" onClick={() => c.openBookshelf("books")}><BookOpen size={16} /> 书架导读</button>
            <button className="btn btn-outline-paper" onClick={() => c.openSettings()}><Settings size={16} /> 设置与画质</button>
          </div>
          <div className="pause-hall-row">
            <button className="btn btn-outline-paper" onClick={() => c.openAtlas()}>文学百科</button>
            <button className="btn btn-outline-paper" onClick={() => c.openPoetry()}>诗歌馆</button>
            <button className="btn btn-outline-paper" onClick={() => c.openQuiz()}>去闯关</button>
          </div>
          {inBook && (
            <button className="btn btn-outline-paper full" onClick={() => c.returnToLibrary()}><Home size={16} /> 合上此书，回到夜航书库</button>
          )}
          <button className="text-btn-paper" onClick={() => c.goTitle()}>返回游戏封面</button>
        </div>
        <div className="pause-controls-mini">
          <span><kbd>WASD</kbd> 移动</span><span><kbd>Shift</kbd> 疾行</span><span><kbd>Space</kbd> 提灯共鸣</span><span><kbd>E</kbd> 互动</span><span><kbd>B</kbd> 书架</span><span><kbd>J</kbd> 手札</span>
        </div>
      </div>
    </div>
  );
}

export function GameoverOverlay({ s }: { s: HudSnapshot }) {
  const c = getController();
  return (
    <div className="overlay-backdrop mist">
      <div className="dark-card gameover-card">
        <div className="candle-icon"><Flame size={40} /></div>
        <div className="pause-kicker">불이 잠시 꺼진 자리</div>
        <h2>灯火暂熄 · 你在字里行间迷了路</h2>
        <p>雾影合拢了书页，但你已经拾得的字片（{s.syllablesFound.length}/3）和读过的回声都不会消失。</p>
        <div className="pause-buttons">
          <button className="btn btn-paper btn-lg full" onClick={() => c.respawnFromBook()}><Flame size={17} /> 在书页入口重新点亮提灯</button>
          <button className="btn btn-outline-paper full" onClick={() => c.returnToLibrary()}>合上书，回图书馆休整</button>
        </div>
      </div>
    </div>
  );
}

export function ChapterVictory({ s }: { s: HudSnapshot }) {
  const c = getController();
  const book = getBook((s.victoryBookId ?? "vegetarian") as BookId);
  const bmCount = Object.keys(s.bookmarks).length;
  const bm = s.bookmarks[book.id];

  return (
    <div className="victory-backdrop">
      <div className="paper-modal victory-modal" style={{ "--modal-accent": book.color } as React.CSSProperties}>
        <div className="victory-accent-bar" />
        <div className="victory-head">
          <div className="modal-kicker"><span className="mini-seal">成</span>{book.chapter}完成 · {book.titleKo}</div>
          <div className="victory-word-row">
            <h2>{book.word}</h2>
            <button className="btn btn-ghost-ink btn-sm" onClick={() => c.speakKorean(book.word)}><Volume2 size={15} /> 朗读</button>
          </div>
          <div className="victory-word-meta">{book.wordRoman} — {book.wordMeaning}</div>
        </div>

        <div className="victory-scroll">
          <p className="victory-epilogue">{book.epilogue}</p>

          <div className="seminar-box" data-testid="victory-seminar">
            <h4><GraduationCap size={15} /> 教授导读 · 合上书后可以慢慢想的两个问题</h4>
            <ol>
              {book.seminarQuestions.map((q, idx) => <li key={idx}>{q}</li>)}
            </ol>
          </div>

          {!s.chapterClaimed ? (
            <div className="choice-section">
              <h3>临走前，选一句你想夹进书里的批注</h3>
              <div className="choice-list">
                {book.choices.map((ch, i) => (
                  <button key={ch.label} className={`choice-card ${s.endingChoice === i ? "selected" : ""}`} onClick={() => c.setEndingChoice(i)}>
                    <span className="choice-radio">{s.endingChoice === i && <Check size={14} />}</span>
                    <div>
                      <strong>{ch.label}</strong>
                      <p>“{ch.inscription}” · 共鸣倾向：{ch.axis}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="claimed-bookmark-banner" style={{ "--bm-color": book.color } as React.CSSProperties}>
              <div className="claimed-ribbon"><Award size={18} /> <span>{book.word}</span></div>
              <div>
                <strong>书签已夹好{bm?.foil ? " · 烫金批注版 ✦" : ""}</strong>
                <p>“{bm?.inscription ?? ""}”</p>
                <small>书签树已亮起新的光 · 已收集 {bmCount}/16 枚书签（满 4 枚点亮终章）</small>
              </div>
            </div>
          )}
        </div>

        <div className="victory-footer">
          {!s.chapterClaimed ? (
            <>
              <span className="choice-hint">{s.endingChoice === null ? "先选一句最打动你的批注，才能夹好书签" : "书签上的话将出现在你的终章档案里"}</span>
              <button className="btn btn-ink btn-lg" disabled={s.endingChoice === null} onClick={() => c.claimBookmark()}>
                <BookmarkIcon /> 夹好书签
              </button>
            </>
          ) : (
            <div className="victory-actions-wrap">
              {bmCount >= 4 && (
                <button className="btn btn-gold btn-lg" onClick={() => c.openFinale()}><Sparkles size={17} /> 点亮终章书架</button>
              )}
              <button className="btn btn-ink" onClick={() => c.returnToLibrary()}>合上书，回到夜航书库</button>
              <button className="btn btn-ghost-ink" onClick={() => c.continueExploring()}>继续在此地漫步</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BookmarkIcon() {
  return <span className="bookmark-glyph">▮</span>;
}

export function FinaleScreen({ s }: { s: HudSnapshot }) {
  const c = getController();
  const bms = s.bookmarks;
  const profile = computeProfile(s.bookmarks, s.bookProgress);
  const counts = profile.counts;
  const profileTitle = profile.title;
  const profileDesc = profile.desc;
  const readOrder = profile.routeOrder;
  const foilCount = profile.foilCount;

  return (
    <div className="finale-backdrop">
      <div className="finale-dossier">
        <div className="finale-top-row">
          <div>
            <div className="finale-kicker">서사의 밤 · {Object.keys(bms).length >= BOOKS.length ? "记忆书签树已完全点亮" : "四卷灯火已相聚 · 记忆书签树长明"}</div>
            <h2>闭馆之后，灯火不灭</h2>
            <p className="finale-subtitle">你穿过书页里的夜晚，把自己的目光留在了书里——随时还能再翻开其余书卷。</p>
          </div>
          <div className="finale-stats-badges">
            <span>书签 {Object.keys(bms).length}/{BOOKS.length}</span>
            <span>回声 {Object.values(s.bookProgress).reduce((a, p) => a + (p?.echoes.length ?? 0), 0)}/{BOOKS.length * 3}</span>
            <span>烫金批注 {foilCount}</span>
          </div>
        </div>

        <div className="profile-card">
          <div className="profile-seal">你的<br />阅读侧写</div>
          <div>
            <h3>{profileTitle}</h3>
            <p>{profileDesc}</p>
            <div className="axis-bars">
              {(["生长", "守护", "凝视"] as const).map((ax) => (
                <div key={ax} className="axis-bar-item">
                  <span>{ax}</span>
                  <div className="axis-track"><div className="axis-fill" style={{ width: `${Math.min(100, (counts[ax] / Math.max(1, Object.keys(bms).length)) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="finale-bookmarks-grid">
          {BOOKS.filter((b) => bms[b.id]).map((b) => {
            const bm = bms[b.id]!;
            return (
              <div key={b.id} className="finale-bookmark" style={{ "--bm-color": b.color } as React.CSSProperties}>
                <div className="fb-ribbon">
                  <span>{b.word}</span>
                  <small>{b.title}</small>
                </div>
                <div className="fb-body">
                  <div className="fb-head">
                    <strong>《{b.title}》</strong>
                    <button className="mini-icon-btn dark" onClick={() => c.speakKorean(b.word)} title={`朗读 ${b.word}`}><Volume2 size={14} /></button>
                  </div>
                  <p>“{bm.inscription}”</p>
                  <span className="fb-tag">{bm.axis}共鸣 {bm.foil ? "· ✦ 烫金批注" : ""}</span>
                </div>
              </div>
            );
          })}
        </div>
        {Object.keys(bms).length < BOOKS.length && (
          <div className="finale-uncollected-row">
            <span>尚未夹入书签的书卷：</span>
            {BOOKS.filter((b) => !bms[b.id]).map((b) => (
              <button key={b.id} className="finale-uncollected-chip" onClick={() => { c.closeModal(); c.openBook(b.id); }}>《{b.title}》</button>
            ))}
          </div>
        )}

        <div className="reread-route">
          <h3>如果你明天重新打开纸质书 · 推荐顺序</h3>
          <div className="reread-steps">
            {readOrder.map((id, idx) => (
              <div key={id} className="reread-step">
                <span>{idx + 1}</span>
                <div><strong>《{getBook(id).title}》</strong><small>{getBook(id).word} · {getBook(id).wordMeaning.split("·")[0]}</small></div>
              </div>
            ))}
          </div>
          <p className="save-note">阅读档案保存在当前浏览器 localStorage 中（不同设备间不同步，清除浏览器数据会丢失）。</p>
        </div>

        <div className="finale-actions">
          <button className="btn btn-gold btn-lg" onClick={() => c.exportPoster()} data-testid="export-poster-btn">
            <Download size={17} /> 导出纪念海报 PNG
          </button>
          <button className="btn btn-ink btn-lg" onClick={() => c.continueExploring()}><Moon size={16} /> 在点亮的图书馆里散步</button>
          <button className="btn btn-ghost-ink" onClick={() => c.openBookshelf("books")}><BookOpen size={15} /> 再翻一本书</button>
          <button className="btn btn-ghost-ink" onClick={() => c.goTitle()}><RotateCcw size={14} /> 回到封面</button>
        </div>
        <p className="poster-export-note">海报包含你的专属阅读侧写、三条共鸣轴与你收集到的前四枚书签批注（集满四枚书签即可导出，继续收集会让书签树更明亮），可直接保存或打印收藏。</p>
      </div>
    </div>
  );
}
