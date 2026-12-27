import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Compass,
  Download,
  ExternalLink,
  Flame,
  GraduationCap,
  HelpCircle,
  Layers,
  Lock,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import {
  AUTHORS,
  BIBLIOGRAPHY_SOURCES,
  BOOKS,
  PROFESSOR_CORRECTIONS,
  getBook,
  type BookId,
  type VocabSpec,
} from "@/game/literature";
import { getController, hudStore, type BookshelfTab, type HudSnapshot } from "@/game/store";
import { BookCoverArt } from "./BookCoverArt";

export function ModalShell({
  children,
  onClose,
  wide = false,
  dark = false,
  accent,
  label,
  title,
}: {
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  dark?: boolean;
  accent?: string;
  label: string;
  title: string;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className={`paper-modal ${wide ? "modal-wide" : ""} ${dark ? "modal-dark" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={accent ? ({ "--modal-accent": accent } as React.CSSProperties) : undefined}
      >
        <header className="modal-header">
          <div>
            <div className="modal-kicker"><span className="mini-seal">夜</span>{label}</div>
            <h2>{title}</h2>
          </div>
          <button className="icon-btn close-btn" onClick={onClose} aria-label="关闭窗口"><X size={20} /></button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function VocabCard({ v, accent }: { v: VocabSpec; accent?: string }) {
  const c = getController();
  return (
    <div className="vocab-card" style={accent ? ({ "--vocab-accent": accent } as React.CSSProperties) : undefined}>
      <div className="vocab-head">
        <span className="vocab-word">{v.word}</span>
        <span className="vocab-roman">{v.roman}</span>
        <span className={`vocab-kind ${v.kind === "汉字词" ? "sino" : "native"}`}>
          {v.kind}{v.hanja ? ` · ${v.hanja}` : ""}
        </span>
        <button
          className="vocab-speak-btn"
          onClick={() => c.speakKorean(v.word)}
          title={`朗读 ${v.word}`}
          aria-label={`朗读 ${v.word}`}
          data-testid={`vocab-speak-${v.word}`}
        >
          <Volume2 size={14} />
        </button>
      </div>
      <div className="vocab-meaning">{v.meaning}</div>
      <p className="vocab-note">{v.note}</p>
    </div>
  );
}

export function BookshelfModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const tab = s.bookshelfTab;
  const bookmarkCount = Object.keys(s.bookmarks).length;
  const [vocabFilter, setVocabFilter] = useState<BookId | "all">("all");
  const [bookEra, setBookEra] = useState<string>("all");
  const totalVocab = BOOKS.reduce((n, b) => n + b.vocab.length, 0);
  const eraChips = [
    { key: "all", label: "全部 16 卷" },
    { key: "core", label: "当代·韩江与金爱烂" },
    { key: "古典与实学", label: "古典与实学" },
    { key: "开化与近代", label: "开化与近代" },
    { key: "战后与分断", label: "战后与分断" },
  ];
  const visibleBooks = BOOKS.filter((b) => {
    if (bookEra === "all") return true;
    if (bookEra === "core") return ["vegetarian", "farewell", "summer", "outside"].includes(b.id);
    return b.era === bookEra;
  });
  const tabs: { id: BookshelfTab; label: string }[] = [
    { id: "books", label: `${BOOKS.length} 卷可进入的书` },
    { id: "guide", label: "夜读路线与须知" },
    { id: "authors", label: "代表作家档案" },
    { id: "classroom", label: `韩语小课堂 (${totalVocab}词)` },
    { id: "bookmarks", label: `我的书签 (${bookmarkCount})` },
  ];

  return (
    <ModalShell label="서사의 밤 · 도서관 서가" title="夜航书架与作家导读" wide onClose={() => c.closeModal()} accent={s.accentColor}>
      <nav className="tab-bar" aria-label="书架分类">
        {tabs.map((t) => (
          <button key={t.id} className={`tab-btn ${tab === t.id ? "active" : ""}`} onClick={() => c.setBookshelfTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <div className="modal-body">
        {tab === "books" && (
          <>
            <div className="shelf-hall-links">
              <button className="btn btn-ink btn-sm" onClick={() => c.openAtlas()}><Compass size={15} /> 文学百科（73 位作家 · G）</button>
              <button className="btn btn-ink btn-sm" onClick={() => c.openPoetry()}><BookOpen size={15} /> 公版诗歌原典馆（26 篇 · P）</button>
              <button className="btn btn-gold btn-sm" onClick={() => c.openQuiz()}><Sparkles size={15} /> 文学知识闯关</button>
            </div>
            <div className="shelf-era-chips">
              {eraChips.map((e) => (
                <button key={e.key} className={`chip-filter ${bookEra === e.key ? "active" : ""}`} onClick={() => setBookEra(e.key)}>{e.label}</button>
              ))}
            </div>
            <div className="book-grid" data-testid="shelf-book-grid">
            {visibleBooks.map((b) => {
              const bm = s.bookmarks[b.id];
              return (
                <article className="shelf-card" key={b.id} style={{ "--card-accent": b.color } as React.CSSProperties}>
                  <div className="shelf-cover-wrap" onClick={() => c.openBookCard(b.id)}>
                    <BookCoverArt book={b} size="sm" />
                  </div>
                  <div className="shelf-card-info">
                    <div className="shelf-meta">{b.author} · {b.year} · {b.genre}</div>
                    <h3>《{b.title}》</h3>
                    <div className="shelf-ko">{b.titleKo}</div>
                    <p className="shelf-intro">{b.introLine}</p>
                    <div className="tag-row">
                      {b.themes.slice(0, 3).map((t) => <span className="soft-tag" key={t}>{t}</span>)}
                    </div>
                    <div className="card-actions">
                      <button className="btn btn-ink btn-sm" onClick={() => c.openBook(b.id)}>
                        <BookOpen size={15} /> 翻开这本书
                      </button>
                      <button className="btn btn-ghost-ink btn-sm" onClick={() => c.openBookCard(b.id)}>导读</button>
                    </div>
                    {bm && (
                      <div className="earned-ribbon-note">
                        <Award size={13} /> 已收录书签{bm.foil ? " · 烫金批注版" : ""}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
            </div>
          </>
        )}

        {tab === "guide" && (
          <div className="guide-layout">
            <section className="guide-block">
              <h3><Compass size={17} /> 三条推荐夜读路线</h3>
              <div className="route-list">
                <div className="route-card">
                  <span className="route-num">路线 A</span>
                  <h4>植物的沉默 → 雪中的名字</h4>
                  <p>想深入韩江：先走进《素食者》看“被观看而不被倾听”的身体，再带着烛火去《不做告别》面对记忆与历史。</p>
                  <div className="route-links">
                    <button className="text-link" onClick={() => c.openBook("vegetarian")}>先去《素食者》<ArrowRight size={13} /></button>
                    <button className="text-link" onClick={() => c.openBook("farewell")}>《不做告别》<ArrowRight size={13} /></button>
                  </div>
                </div>
                <div className="route-card">
                  <span className="route-num">路线 B</span>
                  <h4>雨季天台 → 烈日长街</h4>
                  <p>想读金爱烂：先在《你的夏天还好吗？》的雨夜里接通信号，再去《外面是夏天》的遮阳伞下辨认名字。</p>
                  <div className="route-links">
                    <button className="text-link" onClick={() => c.openBook("summer")}>先去雨夜天台<ArrowRight size={13} /></button>
                    <button className="text-link" onClick={() => c.openBook("outside")}>《外面是夏天》<ArrowRight size={13} /></button>
                  </div>
                </div>
                <div className="route-card">
                  <span className="route-num">路线 C</span>
                  <h4>按心情随手翻书</h4>
                  <p>疲惫、下小雨、想安静——不必按顺序。四本书各自独立成章，每完成一卷就会往记忆书签树上夹一枚书签。</p>
                </div>
              </div>
            </section>

            <section className="guide-block two-col-guide">
              <div>
                <h3><Layers size={17} /> 操作一览</h3>
                <ul className="controls-table">
                  <li><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键</span>移动（左半屏触屏拖动亦可）</li>
                  <li><span><kbd>Shift</kbd></span>疾行</li>
                  <li><span>鼠标拖动 / <kbd>Z</kbd><kbd>C</kbd></span>旋转视角（滚轮调远近）</li>
                  <li><span><kbd>Space</kbd></span>提灯共鸣：唤醒意象、驱散雾影（也可开始游戏）</li>
                  <li><span><kbd>E</kbd></span>翻书、展开折纸回声、使用句读之页</li>
                  <li><span>单击地面 / 单击物体</span>走向目标 / 查看书籍导读</li>
                  <li><span><kbd>B</kbd> · <kbd>J</kbd> · <kbd>Esc</kbd> · <kbd>M</kbd></span>书架 · 手札 · 暂停/关闭 · 静音</li>
                </ul>
              </div>
              <div>
                <h3><HelpCircle size={17} /> 内容与版本须知</h3>
                <ul className="note-list">
                  <li>本游戏的场景、任务与所有中文叙事段落均为<strong>围绕作品主题创作的原创意象文本</strong>，不是原作节选，也不复述具体情节结局。</li>
                  <li>《素食者》《不做告别》等作品涉及身体压迫、暴力与历史创伤。游戏采用非具象的象征场景，并以温柔、可退出的方式呈现。</li>
                  <li>金爱烂两部短篇集的原书名『비행운』（飛行雲／非幸運双关）与『바깥은 여름』在集内都没有同名小说；简体书名分别取自第一篇与第五篇——完整版本勘误见「韩语小课堂」底部。</li>
                  <li>点击韩字可调用系统韩语语音（若电脑装有韩语语音包）。游戏进度仅保存在当前浏览器 localStorage。</li>
                </ul>
              </div>
            </section>
          </div>
        )}

        {tab === "authors" && (
          <div className="authors-list">
            {AUTHORS.map((a) => (
              <section className="author-panel" key={a.name}>
                <div className="author-head">
                  <div className="author-badge">{a.name.slice(0, 1)}</div>
                  <div>
                    <h3>{a.name} <span className="ko-inline">{a.ko}</span> <small>{a.years}</small></h3>
                    <p className="author-tagline">“{a.tagline}”</p>
                  </div>
                </div>
                <p>{a.bio}</p>
                <p className="craft-note">{a.craft}</p>
                <div className="featured-chips">
                  {BOOKS.filter((b) => b.author === a.name).map((b) => (
                    <button key={b.id} className="chip-btn" style={{ borderColor: b.color }} onClick={() => c.openBookCard(b.id)}>
                      进入世界：《{b.title}》<ArrowRight size={13} />
                    </button>
                  ))}
                </div>
                <h4 className="subhead-more">更多作品延伸阅读</h4>
                <div className="more-works-grid">
                  {a.moreWorks.map((w) => (
                    <div className="more-work" key={w.title}>
                      <div className="more-work-title">{w.plainTitle ? w.title : `《${w.title}》`} <span>{w.ko ?? ""}</span></div>
                      <div className="more-work-year">{w.year}</div>
                      <p>{w.note}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {tab === "bookmarks" && (
          <div>
            <div className="bookmark-board">
              {BOOKS.map((b) => {
                const bm = s.bookmarks[b.id];
                const prog = s.bookProgress[b.id];
                return (
                  <div key={b.id} className={`bookmark-slot ${bm ? "filled" : "empty"}`} style={{ "--bm-color": b.color } as React.CSSProperties}>
                    {bm ? (
                      <>
                        <div className="ribbon-shape">
                          <span className="ribbon-ko">{b.word}</span>
                          <span className="ribbon-label">bookmark</span>
                        </div>
                        <h4>《{b.title}》</h4>
                        <p className="ribbon-inscription">“{bm.inscription}”</p>
                        <div className="ribbon-meta">
                          <span>共鸣倾向 · {bm.axis}</span>
                          {bm.foil && <span className="foil-badge">✦ 烫金批注</span>}
                        </div>
                        <div className="ribbon-actions">
                          <button className="btn btn-ghost-ink btn-sm" onClick={() => c.speakKorean(b.word)}><Volume2 size={14} /> 听发音</button>
                          <button className="btn btn-ghost-ink btn-sm" onClick={() => c.openBook(b.id)}>重读</button>
                        </div>
                      </>
                    ) : (
                      <div className="empty-slot-inner">
                        <div className="ghost-ribbon" style={{ background: b.color }} />
                        <h4>《{b.title}》</h4>
                        <p>回声已收集 {prog ? prog.echoes.length : 0}/3 · 尚未完成本卷</p>
                        <button className="text-link" onClick={() => c.openBook(b.id)}>去翻开它<ArrowRight size={13} /></button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="finale-bar">
              <div>
                <strong>{bookmarkCount >= 4 ? "四枚书签齐了，书签树正在等一个结尾。" : "集齐四枚书签后，可以点亮图书馆的终章。"}</strong>
                <p>提示：在一卷里找齐 3 处「回声」折纸，夹在书里的书签会升级为带批注印章的烫金版。</p>
              </div>
              <div className="card-actions">
                <button className="btn btn-gold" onClick={() => c.exportPoster()} data-testid="shelf-export-poster">
                  <Download size={15} /> 导出纪念海报
                </button>
                {bookmarkCount >= 4 ? (
                  <button className="btn btn-ink" onClick={() => c.openFinale()}><Sparkles size={16} /> 点亮终章书架</button>
                ) : (
                  <button className="btn btn-ghost-ink" disabled title={`还需 ${4 - bookmarkCount} 枚书签`}>
                    <Lock size={15} /> 还差 {4 - bookmarkCount} 枚书签
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "classroom" && (
          <div className="classroom-layout" data-testid="classroom-panel">
            <div className="classroom-intro">
              <div className="classroom-intro-title"><GraduationCap size={19} /> 教授的微课堂 · 固有词与汉字词，一次分清</div>
              <p>
                韩语词汇大体分两类：<strong>固有词</strong>是韩语自身生长出来的词（如 눈 雪、몸 身体、꿈 梦、지붕 屋顶），没有对应汉字；
                <strong>汉字词</strong>借自汉字音（如 식물 植物、상실 丧失、시차 时差），记住对应汉字就能猜出一串同根词。
                最容易掉进的坑是<strong>同音字</strong>：比如「비」在“下雨”里是固有词，在「비행운（飛行雲）」里却是汉字「飛」。
              </p>
              <p className="classroom-subnote">点击每张词卡右上角的喇叭可调用系统韩语语音朗读（若电脑装有 ko-KR 语音包）。</p>
            </div>

            <div className="vocab-filter-bar" role="group" aria-label="按作品筛选词汇">
              <button className={`chip-filter ${vocabFilter === "all" ? "active" : ""}`} onClick={() => setVocabFilter("all")}>全部 {totalVocab} 词</button>
              {BOOKS.map((b) => (
                <button
                  key={b.id}
                  className={`chip-filter ${vocabFilter === b.id ? "active" : ""}`}
                  style={vocabFilter === b.id ? { borderColor: b.color, background: b.color } : undefined}
                  onClick={() => setVocabFilter(b.id)}
                >
                  {b.title}
                </button>
              ))}
            </div>

            {BOOKS.filter((b) => vocabFilter === "all" || vocabFilter === b.id).map((b) => (
              <section className="classroom-group" key={b.id} style={{ "--group-accent": b.color } as React.CSSProperties}>
                <div className="classroom-group-head">
                  <div>
                    <h3>《{b.title}》 <span>{b.titleKo}</span></h3>
                    <small>{b.author}（{b.authorKo}） · {b.year} · 本卷句读意象：{b.word}（{b.wordRoman}）</small>
                  </div>
                  <button className="btn btn-ghost-ink btn-sm" onClick={() => c.openBookCard(b.id)}>完整导读</button>
                </div>
                <div className="vocab-grid">
                  {b.vocab.map((v) => <VocabCard key={v.word} v={v} accent={b.color} />)}
                </div>
              </section>
            ))}

            <section className="professor-audit-box">
              <h3><Check size={17} /> 最终版文献校核与版本勘误纪要</h3>
              <p className="audit-lead">以韩语文学专业出版/馆藏资料为准，最终版对常见误传做了以下纠正（此前版本中的混写也已一并清除）：</p>
              <ul>
                {PROFESSOR_CORRECTIONS.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </section>

            <section className="sources-box">
              <h3>资料出处（可点击核查原始网页）</h3>
              <ul className="sources-list">
                {BIBLIOGRAPHY_SOURCES.map((src, i) => (
                  <li key={i}>
                    {src.url ? (
                      <a href={src.url} target="_blank" rel="noreferrer" className="source-link">
                        {src.label} <ExternalLink size={12} />
                      </a>
                    ) : (
                      <strong className="source-plain">{src.label}</strong>
                    )}
                    <span className="source-detail">{src.detail}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function BookCardModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const b = getBook(s.bookCardId);
  return (
    <ModalShell label={`${b.authorKo} · ${b.chapter} · 作品导读`} title={`《${b.title}》`} onClose={() => c.closeModal()} accent={b.color}>
      <div className="bookcard-layout">
        <div className="bookcard-left">
          <div className="cover-stage"><BookCoverArt book={b} size="lg" /></div>
          <div className="ko-pron-card">
            <div className="ko-big">{b.titleKo}</div>
            <div className="ko-sub">{b.authorKo} · {b.year}</div>
            <button className="btn btn-ghost-ink btn-sm" onClick={() => c.speakKorean(b.titleKo)}>
              <Volume2 size={14} /> 听韩语书名
            </button>
          </div>
        </div>
        <div className="bookcard-right">
          <div className="meta-line">{b.author}（{b.authorKo}）· {b.year} · {b.genre} · 主题世界：{b.worldName}</div>
          <p className="lead-quote">{b.introLine}</p>
          <div className="tag-row">{b.themes.map((t) => <span className="soft-tag" key={t}>{t}</span>)}</div>
          <div className="card-actions-lg primary-enter-row">
            <button className="btn btn-ink btn-lg" onClick={() => c.openBook(b.id)} data-testid="enter-world-btn"><BookOpen size={18} /> 翻开书本，走进这个世界</button>
            <button className="btn btn-ghost-ink" onClick={() => c.openBookshelf("books")}>返回书架</button>
          </div>

          <div className="content-note-strip">{b.contentNote}</div>

          <h4 className="section-small-title">怎么读这本书（版本与获奖校核）</h4>
          <p className="body-prose">{b.readingGuide}</p>
          {b.titleNote && <div className="callout-note">{b.titleNote}</div>}

          <h4 className="section-small-title">叙事视角与结构导读</h4>
          <p className="body-prose">{b.structureNote}</p>

          {b.toc && b.toc.length > 0 && (
            <div className="toc-block" data-testid="original-toc">
              <h4 className="section-small-title">{b.tocLabel ?? "原版目录（韩文原题）"}</h4>
              <ol className="toc-list">
                {b.toc.map((item, idx) => (
                  <li key={idx} className="toc-item">
                    <span className="toc-num">{String(idx + 1).padStart(2, "0")}</span>
                    <div className="toc-text">
                      <div className="toc-ko-row">
                        <strong className="toc-ko">{item.ko}</strong>
                        <button className="mini-icon-btn" onClick={() => c.speakKorean(item.ko)} title={`朗读 ${item.ko}`} aria-label={`朗读篇名 ${item.ko}`}>
                          <Volume2 size={12} />
                        </button>
                      </div>
                      <span className="toc-note">{item.note}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <h4 className="section-small-title">本卷韩语词汇微课（点击喇叭发音）</h4>
          <div className="vocab-list">
            {b.vocab.map((v) => <VocabCard key={v.word} v={v} accent={b.color} />)}
          </div>

          <div className="seminar-box">
            <h4><GraduationCap size={15} /> 文学研讨问题（适合纸书批注或小组讨论）</h4>
            <ol>
              {b.seminarQuestions.map((q, idx) => <li key={idx}>{q}</li>)}
            </ol>
          </div>

          <div className="word-peek">
            <span>本卷要拼出的韩语意象词：</span>
            <strong>{b.word}</strong>
            <span>{b.wordMeaning}</span>
            <button className="mini-icon-btn" onClick={() => c.speakKorean(b.word)} title="朗读"><Volume2 size={14} /></button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

export function EchoModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  if (!s.activeEcho) return null;
  const book = getBook(s.activeEcho.bookId);
  const echo = book.echoes[s.activeEcho.echoIndex];
  const count = s.bookProgress[book.id]?.echoes.length ?? s.echoesFound.length;
  return (
    <ModalShell label={`折纸回声 · ${book.titleKo}`} title={echo.title} onClose={() => c.closeModal()} accent={book.color}>
      <div className="echo-paper">
        <div className="echo-topline">
          <span className="echo-ko">{echo.koTitle}</span>
          <span className="stamp-badge">原创意象文本 · 非原作引文</span>
        </div>
        <p className="echo-body">{echo.body}</p>
        <div className="motif-note">{echo.motifNote}</div>
        <div className="echo-footer">
          <span className="echo-progress">本卷回声 {count}/3 {count === 3 ? "· 已达成烫金批注书签条件 ✦" : "· 找齐三处回声可获烫金批注书签"}</span>
          <div className="card-actions">
            <button className="btn btn-ghost-ink btn-sm" onClick={() => c.speakKorean(book.titleKo)}><Volume2 size={14} /> 听作品韩文名</button>
            <button className="btn btn-ink" onClick={() => c.closeModal()}>收起折纸，继续探索</button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

export function PuzzleModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const book = s.location !== "library" ? getBook(s.location) : BOOKS[0];
  const pool = useMemo(() => {
    const found = s.syllablesFound;
    return found.length === 3 ? [...found] : book.syllables.map((x) => x.char);
  }, [s.syllablesFound, book]);
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null]);
  const [showHint, setShowHint] = useState(false);
  const [wrong, setWrong] = useState(false);

  const usedKey = slots.filter(Boolean).join("|");

  useEffect(() => {
    if (slots.some((x) => x === null)) return;
    const chars = slots as string[];
    let clearTimer: ReturnType<typeof setTimeout> | undefined;
    const checkTimer = setTimeout(() => {
      const ok = getController().submitPuzzle(chars);
      if (!ok) {
        setWrong(true);
        clearTimer = setTimeout(() => {
          setSlots([null, null, null]);
          setWrong(false);
        }, 680);
      }
    }, 360);
    return () => {
      clearTimeout(checkTimer);
      if (clearTimer) clearTimeout(clearTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usedKey]);

  const choose = (char: string) => {
    if (slots.includes(char)) return;
    const idx = slots.findIndex((x) => x === null);
    if (idx < 0) return;
    const next = [...slots];
    next[idx] = char;
    setWrong(false);
    setSlots(next);
    getController().speakKorean(char);
  };

  const clearSlot = (idx: number) => {
    if (wrong) return;
    const next = [...slots];
    next[idx] = null;
    setSlots(next);
  };

  return (
    <ModalShell label={`句读之页 · ${book.titleKo}`} title="把散落的韩字，排成它的模样" onClose={() => c.closeModal()} accent={book.color}>
      <div className="puzzle-box">
        <p className="puzzle-sub">目标意象 · {book.wordMeaning}（点击字块可听发音，也可按数字键 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 选择）</p>

        <div className={`slots-row ${wrong ? "shake-wrong" : ""}`}>
          {slots.map((ch, i) => (
            <button key={i} className={`word-slot ${ch ? "filled" : ""} ${wrong ? "wrong" : ""}`} onClick={() => clearSlot(i)} title={ch ? "点击取回这个字块" : `第 ${i + 1} 个音节`}>
              {ch ? (
                <>
                  <strong>{ch}</strong>
                  <small>{book.syllables.find((x) => x.char === ch)?.roman}</small>
                </>
              ) : (
                <span className="slot-index">{i + 1}</span>
              )}
            </button>
          ))}
        </div>

        <div className="tile-pool">
          {pool.map((ch, i) => {
            const spec = book.syllables.find((x) => x.char === ch)!;
            const used = slots.includes(ch);
            return (
              <button key={`${ch}-${i}`} disabled={used} className={`syllable-tile ${used ? "used" : ""}`} onClick={() => choose(ch)}>
                <strong>{ch}</strong>
                <span className="tile-roman">{spec.roman}</span>
                <span className="tile-clue">{spec.clue}</span>
                <Volume2 size={13} className="tile-speaker" />
              </button>
            );
          })}
        </div>

        {wrong && <p className="wrong-msg">这三个音节还没有组成那个词——顺序再换一换，或看看下方的构词线索。</p>}

        {showHint && <div className="callout-note puzzle-hint">{book.wordHint}</div>}

        <div className="puzzle-actions">
          <button className="btn btn-ghost-ink btn-sm" onClick={() => setShowHint((v) => !v)}>
            <HelpCircle size={15} /> {showHint ? "收起句序线索" : "句序线索（不会剧透难度）"}
          </button>
          <div className="card-actions">
            <button className="btn btn-ghost-ink btn-sm" onClick={() => { setSlots([null, null, null]); setWrong(false); }}><RotateCcw size={14} /> 清空重排</button>
            <button className="btn btn-ghost-ink btn-sm" onClick={() => c.closeModal()}>稍后再拼</button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

// Keyboard shortcut 1/2/3 inside puzzle handled via a lightweight listener hook attached below.
export function PuzzleKeyboardBridge() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = hudStore.get();
      if (s.modal !== "puzzle") return;
      // Delegate to DOM click so state stays inside PuzzleModal and single source of truth.
      const tiles = document.querySelectorAll<HTMLButtonElement>(".syllable-tile:not(:disabled)");
      const map: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };
      if (e.code in map && tiles[map[e.code]]) {
        e.preventDefault();
        tiles[map[e.code]].click();
      } else if (e.code === "Backspace") {
        const filled = document.querySelectorAll<HTMLButtonElement>(".word-slot.filled");
        const last = filled[filled.length - 1];
        if (last) last.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}

export function JournalModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const book = s.location !== "library" ? getBook(s.location) : null;
  const totalEchoes = Object.values(s.bookProgress).reduce((acc, p) => acc + (p?.echoes.length ?? 0), 0);
  return (
    <ModalShell label="독서 수첩 · 阅读手札" title={book ? `《${book.title}》 · 夜读手札` : "夜航书库 · 我的夜读手札"} onClose={() => c.closeModal()} accent={s.accentColor}>
      <div className="journal-body">
        <div className="journal-stats">
          <div><strong>{Object.keys(s.bookmarks).length}/{BOOKS.length}</strong><span>已夹书签</span></div>
          <div><strong>{totalEchoes}/{BOOKS.length * 3}</strong><span>折纸回声</span></div>
          <div><strong>{book ? s.syllablesFound.length : "—"}{book ? "/3" : ""}</strong><span>本卷韩字</span></div>
        </div>
        <div className="journal-quiz-line">
          文学闯关最高分：<strong>{s.quizBest}</strong> 分 · 点亮任意 4 枚书签即可解锁终章海报
          <button className="text-link" onClick={() => c.openQuiz()}>去闯关 <ArrowRight size={13} /></button>
        </div>

        {book ? (
          <>
            <section className="journal-section">
              <h3>本卷句读 · {book.wordMeaning}</h3>
              <div className="journal-syllables">
                {book.syllables.map((sy) => {
                  const got = s.syllablesFound.includes(sy.char);
                  return (
                    <div key={sy.char} className={`j-syll ${got ? "got" : ""}`}>
                      <strong>{got ? sy.char : "？"}</strong>
                      <span>{got ? `${sy.roman} · ${sy.clue}` : "尚未找到"}</span>
                      {got && <button className="mini-icon-btn" onClick={() => c.speakKorean(sy.char)}><Volume2 size={13} /></button>}
                    </div>
                  );
                })}
              </div>
              {s.syllablesFound.length === 3 && (
                <button className="btn btn-ink btn-sm" onClick={() => { c.closeModal(); setTimeout(() => hudStore.set({ modal: "puzzle" }), 30); }}>
                  现在打开句读之页拼词
                </button>
              )}
            </section>

            <section className="journal-section">
              <h3>折纸回声 · {s.echoesFound.length}/3</h3>
              <div className="journal-echoes">
                {book.echoes.map((ec, idx) => {
                  const got = s.echoesFound.includes(idx);
                  return got ? (
                    <button key={ec.title} className="echo-list-btn" onClick={() => hudStore.set({ modal: "echo", activeEcho: { bookId: book.id, echoIndex: idx } })}>
                      <BookOpen size={15} /> {ec.title} <small>点击重读</small>
                    </button>
                  ) : (
                    <div key={ec.title} className="echo-list-btn locked"><Lock size={14} /> 尚未找到的回声（留意紫色光圈） </div>
                  );
                })}
              </div>
            </section>

            <section className="journal-section">
              <h3>读书提示</h3>
              <p className="body-prose">{book.readingGuide}</p>
            </section>
          </>
        ) : (
          <section className="journal-section">
            <h3>四卷进度</h3>
            <div className="journal-books-list">
              {BOOKS.map((b) => {
                const bm = s.bookmarks[b.id];
                const p = s.bookProgress[b.id];
                return (
                  <div key={b.id} className="journal-book-row" style={{ borderLeftColor: b.color }}>
                    <div>
                      <strong>《{b.title}》</strong> <span className="ko-inline">{b.titleKo}</span>
                      <p>{bm ? `已收录书签${bm.foil ? "（烫金批注版）" : ""} · ${bm.axis}倾向` : `意象唤醒 ${p?.activated.filter(Boolean).length ?? 0}/3 · 回声 ${p?.echoes.length ?? 0}/3`}</p>
                    </div>
                    <button className="btn btn-ghost-ink btn-sm" onClick={() => c.openBookCard(b.id)}>查看</button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="modal-footer-actions">
          {book && <button className="btn btn-ghost-ink" onClick={() => c.returnToLibrary()}>合上书，回到夜航书库</button>}
          <button className="btn btn-ink" onClick={() => c.closeModal()}>合上手册，继续</button>
        </div>
      </div>
    </ModalShell>
  );
}

export function SettingsModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <ModalShell label="설정 · 阅览环境" title="声音、画质与存档设置" onClose={() => c.closeModal()} accent={s.accentColor}>
      <div className="settings-body">
        <div className="setting-row">
          <div>
            <strong>声音与自适应配乐</strong>
            <p>Web Audio 实时合成环境音与钟音，M 键快速静音。</p>
          </div>
          <button className={`toggle-btn ${s.muted ? "" : "on"}`} onClick={() => c.toggleMute()} aria-pressed={!s.muted}>
            {s.muted ? "已静音" : "开启中"}
          </button>
        </div>

        <div className="setting-row">
          <div>
            <strong>大字体阅读模式</strong>
            <p>放大导读、回声短文、词汇卡与研讨问题的正文字号，适合长时间阅读或投影展示。</p>
          </div>
          <button
            className={`toggle-btn ${s.largeText ? "on" : ""}`}
            onClick={() => c.toggleLargeText()}
            aria-pressed={s.largeText}
            data-testid="toggle-large-text"
          >
            {s.largeText ? "已开启" : "标准字号"}
          </button>
        </div>

        <div className="setting-row">
          <div>
            <strong>显示小地图</strong>
            <p>在画面左上角显示方位圆盘与目标图标；关闭后屏幕路标仍会为你指路。</p>
          </div>
          <button
            className={`toggle-btn ${s.minimapEnabled ? "on" : ""}`}
            onClick={() => c.toggleMinimap()}
            aria-pressed={s.minimapEnabled}
            data-testid="toggle-minimap"
          >
            {s.minimapEnabled ? "显示中" : "已隐藏"}
          </button>
        </div>

        <div className="setting-row column">
          <div>
            <strong>画面质量</strong>
            <p>当前渲染器：{s.rendererName || "WebGL"} · 参考帧率 {s.fps} FPS · 绘制调用 {s.drawCalls}</p>
          </div>
          <div className="quality-options">
            {([["high", "高 · 阴影 + 高分辨率"], ["medium", "均衡 · 推荐笔记本"], ["low", "省电 · 关闭实时阴影"]] as const).map(([q, label]) => (
              <button key={q} className={`quality-btn ${s.quality === q ? "active" : ""}`} onClick={() => c.setQuality(q)}>
                {s.quality === q && <Check size={14} />} {label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>
            <strong>韩语语音试听</strong>
            <p>调用本机系统的韩语语音包朗读「책을 펴 보세요.（请翻开书吧）」。</p>
          </div>
          <button className="btn btn-ghost-ink btn-sm" onClick={() => c.speakKorean("책을 펴 보세요.")}><Volume2 size={15} /> 试听</button>
        </div>

        <div className="setting-row danger-row">
          <div>
            <strong>本地阅读档案</strong>
            <p>书签与收集进度只保存在这台设备的这个浏览器里，不会上传云端；清除浏览器数据会丢失。</p>
          </div>
          {!confirmReset ? (
            <button className="btn btn-ghost-ink btn-sm" onClick={() => setConfirmReset(true)}>重置进度</button>
          ) : (
            <div className="confirm-reset-box">
              <span>确定清空所有书签？</span>
              <button className="btn btn-danger btn-sm" onClick={() => { c.resetSave(); setConfirmReset(false); }}>确认清空</button>
              <button className="btn btn-ghost-ink btn-sm" onClick={() => setConfirmReset(false)}>取消</button>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
