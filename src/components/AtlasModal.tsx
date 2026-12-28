import { useMemo, useState } from "react";
import { Award, BookOpen, ChevronRight, Compass, ExternalLink, GraduationCap, Search, Sparkles, Volume2 } from "lucide-react";
import { ModalShell } from "./Modals";
import { ATLAS_AUTHORS, ATLAS_ERAS, ATLAS_POEMS, ATLAS_WORK_COUNT, poemsForAuthor, type AtlasAuthor } from "@/game/atlas/encyclopedia";
import { getController, type HudSnapshot } from "@/game/store";
import { focusPoem } from "./PoetryModal";

function authorScore(a: AtlasAuthor, q: string): number {
  if (!q) return 0;
  if (a.nameZh.toLowerCase().includes(q) || a.nameKo.toLowerCase().includes(q)) return 100;
  for (const w of a.works) {
    if (w.titleKo.toLowerCase() === q || (w.titleZh || "").toLowerCase() === q) return 95;
  }
  if (a.works.some((w) => w.titleKo.toLowerCase().includes(q) || (w.titleZh || "").toLowerCase().includes(q))) return 80;
  if (a.works.some((w) => (w.titleEn || "").toLowerCase().includes(q))) return 60;
  return 20;
}

export function AtlasModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const [query, setQuery] = useState("");
  const [era, setEra] = useState<string>("all");
  const [selectedSlug, setSelectedSlug] = useState<string>("han_kang");

  const filteredAuthors = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ATLAS_AUTHORS.filter((a) => {
      if (era !== "all" && a.eraKey !== era) return false;
      if (!q) return true;
      return authorMatches(a, q);
    });
    if (!q) return list;
    return list
      .map((a, i) => ({ a, i, score: authorScore(a, q) }))
      .sort((x, y) => (y.score - x.score || x.i - y.i))
      .map((x) => x.a);
  }, [query, era]);

  const selected: AtlasAuthor = useMemo(() => {
    const inFiltered = filteredAuthors.find((a) => a.slug === selectedSlug);
    if (inFiltered) return inFiltered;
    return filteredAuthors[0] ?? ATLAS_AUTHORS.find((a) => a.slug === selectedSlug) ?? ATLAS_AUTHORS[0];
  }, [selectedSlug, filteredAuthors]);

  const q = query.trim().toLowerCase();
  const visibleWorks = useMemo(() => {
    if (!q) return selected.works;
    if (selected.nameZh.toLowerCase().includes(q) || selected.nameKo.toLowerCase().includes(q)) return selected.works;
    return selected.works.filter(
      (w) =>
        w.titleKo.toLowerCase().includes(q) ||
        w.titleZh.toLowerCase().includes(q) ||
        w.titleEn.toLowerCase().includes(q) ||
        w.note.toLowerCase().includes(q) ||
        w.year.includes(q),
    );
  }, [selected, q]);

  const authorPoems = useMemo(() => poemsForAuthor(selected), [selected]);

  const openPoem = (id: string) => {
    focusPoem(id);
    c.openPoetry();
  };

  return (
    <ModalShell
      label="韩国文学三千年 · 原题已核验"
      title="韩国文学百科与作品地图"
      wide
      onClose={() => c.closeModal()}
      accent="#b68f50"
    >
      <div className="modal-body atlas-body">
        <div className="atlas-stats-row">
          <div className="atlas-stat"><strong>{ATLAS_AUTHORS.length}</strong><span>位作家与说唱传统</span></div>
          <div className="atlas-stat"><strong>{ATLAS_WORK_COUNT}</strong><span>部原题核验作品</span></div>
          <div className="atlas-stat"><strong>16</strong><span>座可进入 3D 世界</span></div>
          <div className="atlas-stat"><strong>{ATLAS_POEMS.length}</strong><span>篇公版诗原典</span></div>
          <button className="btn btn-gold btn-sm" onClick={() => c.openQuiz()}><Sparkles size={14} /> 考考自己</button>
        </div>

        <div className="atlas-toolbar">
          <label className="atlas-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="搜索中文名、韩文名、原题、译名或主题…"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setSelectedSlug(""); }}
              data-testid="atlas-search-input"
              aria-label="搜索作家或作品"
            />
            {query && <button className="atlas-clear-btn" onClick={() => setQuery("")} aria-label="清空搜索">×</button>}
          </label>
          <div className="atlas-era-chips" role="group" aria-label="按时代筛选作家">
            {ATLAS_ERAS.map((e) => (
              <button
                key={e.key}
                className={`chip-filter ${era === e.key ? "active" : ""}`}
                onClick={() => {
                  setEra(e.key);
                  if (e.key !== "all") {
                    const first = ATLAS_AUTHORS.find((a) => a.eraKey === e.key);
                    if (first) setSelectedSlug(first.slug);
                  }
                }}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>

        <div className="atlas-result-count" data-testid="atlas-result-count">
          当前筛选出 <strong>{filteredAuthors.length}</strong> 位作家 · 点左侧作家查看代表作，带徽章的条目可一键进入 3D 世界或诗歌原文
        </div>

        <div className="atlas-layout">
          <aside className="atlas-list" aria-label="作家列表" data-testid="atlas-author-list">
            {filteredAuthors.map((a) => {
              const active = a.slug === selected.slug;
              const hasBook = a.works.some((w) => w.bookId);
              return (
                <button
                  key={a.slug}
                  className={`atlas-author-item ${active ? "active" : ""}`}
                  onClick={() => setSelectedSlug(a.slug)}
                  data-testid={`atlas-author-${a.slug}`}
                >
                  <div className="atlas-author-line1">
                    <strong>{a.nameZh}</strong>
                    <span className="ko-font">{a.nameKo}</span>
                  </div>
                  <div className="atlas-author-line2">
                    <span>{a.yearsLabel || a.eraLabel}</span>
                    {hasBook && <i className="mini-world-badge" title="有可进入的 3D 世界">3D</i>}
                  </div>
                </button>
              );
            })}
            {filteredAuthors.length === 0 && (
              <div className="atlas-empty">没有匹配的作家。试试搜索「韩江」「金爱烂」「春香」「朴趾源」或某个原题。</div>
            )}
          </aside>

          <section className="atlas-detail" aria-label="作家详情" data-testid="atlas-detail">
            <header className="atlas-profile-head">
              <div className="atlas-name-row">
                <h3>{selected.nameZh}</h3>
                <span className="atlas-name-ko ko-font">{selected.nameKo}</span>
                {selected.yearsLabel && <span className="atlas-years">{selected.yearsLabel}</span>}
              </div>
              <div className="atlas-meta-badges">
                <span className="soft-tag">{selected.eraLabel}</span>
                <span className="soft-tag">{selected.works.length} 部收录作品</span>
                <button className="btn btn-ghost-ink btn-xs" onClick={() => c.speakKorean(selected.nameKo)} title="朗读作家韩文名">
                  <Volume2 size={12} /> 朗读名字
                </button>
              </div>
              <p className="atlas-bio">{selected.bio}</p>
              <div className="atlas-craft-box">
                <strong><GraduationCap size={14} /> 文体与美学关键词</strong>
                <p>{selected.craft}</p>
              </div>
              {selected.awards.length > 0 && (
                <div className="atlas-awards">
                  {selected.awards.map((aw) => (
                    <span key={aw} className="atlas-award-chip"><Award size={12} /> {aw}</span>
                  ))}
                </div>
              )}
              <div className="atlas-source-links">
                <span>文献来源：{selected.sourceName}</span>
                {selected.url && (
                  <a href={selected.url} target="_blank" rel="noreferrer" className="atlas-link">
                    官方作家页 <ExternalLink size={12} />
                  </a>
                )}
                {selected.encycloUrl && selected.encycloUrl !== selected.url && (
                  <a href={selected.encycloUrl} target="_blank" rel="noreferrer" className="atlas-link">
                    大百科作家条目 <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </header>

            {authorPoems.length > 0 && (
              <div className="atlas-poems-bar">
                <div className="atlas-poems-bar-title"><BookOpen size={14} /> 本馆已收录该作家公版诗全文与朗读：</div>
                <div className="atlas-poems-chips">
                  {authorPoems.map((p) => (
                    <button key={p.id} className="atlas-poem-chip" onClick={() => openPoem(p.id)} data-testid={`atlas-poem-link-${p.id}`}>
                      {p.titleZh} <span className="ko-font">{p.titleKo.length <= 12 ? p.titleKo : ""}</span> <ChevronRight size={12} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <h4 className="atlas-works-heading">
              代表与收录作品（{visibleWorks.length}{q ? ` / ${selected.works.length}` : ""} 部）
              {q && <span className="atlas-search-hint"> · 已按「{query}」筛选作品</span>}
            </h4>

            <div className="atlas-works-list">
              {visibleWorks.map((w) => (
                <article key={w.titleKo} className={`atlas-work-card ${w.bookId ? "has-world" : ""}`} data-testid={w.bookId ? `atlas-work-world-${w.bookId}` : undefined}>
                  <div className="atlas-work-head">
                    <div className="atlas-work-titles">
                      <div className="atlas-work-ko ko-font">{w.titleKo}</div>
                      {w.titleZh && <div className="atlas-work-zh">《{w.titleZh}》</div>}
                      {w.titleEn && <div className="atlas-work-en">{w.titleEn}</div>}
                    </div>
                    <button className="atlas-speak-icon" onClick={() => c.speakKorean(w.titleKo)} title="朗读作品原题" aria-label={`朗读 ${w.titleKo}`}>
                      <Volume2 size={15} />
                    </button>
                  </div>
                  <div className="atlas-work-badges">
                    {w.year && <span>{w.year} 年</span>}
                    <span>{w.genre}</span>
                    {w.publisher && <span>{w.publisher}</span>}
                    {w.poemId && <span className="pd-tag">公版原文已收录</span>}
                  </div>
                  {w.note && <p className="atlas-work-note">{w.note}</p>}
                  {w.subjectTheme && <p className="atlas-work-themes">官方主题标签：{w.subjectTheme}</p>}
                  {w.summaryEn && (
                    <details className="atlas-en-summary">
                      <summary>官方英文书目提要（LTI Korea 原文，点击展开）</summary>
                      <p>{w.summaryEn}</p>
                    </details>
                  )}
                  <div className="atlas-work-actions">
                    {w.bookId && (
                      <button
                        className="btn btn-ink btn-sm"
                        onClick={() => {
                          c.closeModal();
                          c.openBook(w.bookId!);
                        }}
                        data-testid={`atlas-enter-${w.bookId}`}
                      >
                        <Compass size={14} /> 翻开并进入 3D 世界
                      </button>
                    )}
                    {w.poemId && (
                      <button className="btn btn-gold btn-sm" onClick={() => openPoem(w.poemId!)} data-testid={`atlas-read-poem-${w.poemId}`}>
                        <BookOpen size={14} /> 读诗歌馆原文与译文
                      </button>
                    )}
                    {w.detailUrl && w.detailUrl !== selected.url && (
                      <a href={w.detailUrl} target="_blank" rel="noreferrer" className="atlas-work-ext">
                        官方条目 <ExternalLink size={12} />
                      </a>
                    )}
                    {w.encycloUrl && w.encycloUrl !== w.detailUrl && (
                      <a href={w.encycloUrl} target="_blank" rel="noreferrer" className="atlas-work-ext">
                        大百科词条 <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </article>
              ))}
              {visibleWorks.length === 0 && <div className="atlas-empty">该作家名下没有匹配「{query}」的收录作品；清空搜索框即可看全部 {selected.works.length} 部。</div>}
            </div>

            <footer className="atlas-footnote">
              书目说明：作家与作品韩文名均从韩国民族文化大百科（EncyKorea）或韩国文学翻译院（LTI Korea）官方页面程序提取并断言核验。
              LTI 所录「年份」部分为馆藏/再版排印年（晚于作品初刊年）；部分英文译名或体裁字段为 LTI 库原文照录，若与通行文学史归类不同（已在注释中标明），请以大百科专条与原刊为准。
              版权保护期内作品仅做原创意象改编与情节导读，不引用原文。
            </footer>
          </section>
        </div>
      </div>
    </ModalShell>
  );
}

function authorMatches(a: AtlasAuthor, q: string): boolean {
  if (a.nameZh.toLowerCase().includes(q) || a.nameKo.toLowerCase().includes(q)) return true;
  if (a.bio.toLowerCase().includes(q)) return true;
  return a.works.some(
    (w) =>
      w.titleKo.toLowerCase().includes(q) ||
      w.titleZh.toLowerCase().includes(q) ||
      w.titleEn.toLowerCase().includes(q) ||
      w.note.toLowerCase().includes(q),
  );
}
