import { useEffect, useMemo, useState } from "react";
import { BookOpen, Compass, ExternalLink, Info, Layers, ShieldCheck, Square, Volume2 } from "lucide-react";
import { ModalShell } from "./Modals";
import { ATLAS_POEMS, type PoemItem } from "@/game/atlas/encyclopedia";
import { getBook, type BookId } from "@/game/literature";
import { getController, type HudSnapshot } from "@/game/store";
import { getKoreanVoice } from "@/game/tts";

let pendingPoemId: string | null = null;

export function focusPoem(id: string): void {
  pendingPoemId = id;
}

type EraFilter = "all" | "ancient" | "sijo" | "modern";

const ERA_FILTERS: { key: EraFilter; label: string }[] = [
  { key: "all", label: "全部篇目" },
  { key: "ancient", label: "乡歌 · 高丽歌谣" },
  { key: "sijo", label: "时调" },
  { key: "modern", label: "近现代诗" },
];

function filterPoems(filter: EraFilter): PoemItem[] {
  return ATLAS_POEMS.filter((p) => {
    if (filter === "all") return true;
    if (filter === "ancient") return p.eraKey === "hyangga" || p.eraKey === "goryeo";
    if (filter === "sijo") return p.eraKey === "sijo";
    return p.eraKey === "modern";
  });
}

function chunkText(text: string, maxLen = 80): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed ? [trimmed] : [];
  const words = trimmed.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if ((cur + " " + w).length <= maxLen) {
      cur += " " + w;
    } else {
      out.push(cur);
      cur = w;
    }
    while (cur.length > maxLen * 1.4) {
      out.push(cur.slice(0, maxLen));
      cur = cur.slice(maxLen);
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function PoetryModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const [filter, setFilter] = useState<EraFilter>("all");
  const [selectedId, setSelectedId] = useState<string>(() => {
    const id = pendingPoemId;
    pendingPoemId = null;
    return id && ATLAS_POEMS.some((p) => p.id === id) ? id : "sowol_103";
  });
  const [showZh, setShowZh] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState(false);
  const [speakingLabel, setSpeakingLabel] = useState("");
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const visible = useMemo(() => filterPoems(filter), [filter]);
  const poem = useMemo(() => ATLAS_POEMS.find((p) => p.id === selectedId) ?? ATLAS_POEMS[0], [selectedId]);
  const linkedBook = poem.bookLink ? getBook(poem.bookLink as BookId) : null;

  const stopSpeech = () => {
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {
      // ignore speech synthesis failures
    }
    setSpeaking(false);
    setSpeakingLabel("");
  };

  useEffect(() => {
    return () => {
      try {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const speakChunks = (chunks: string[], label: string) => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setTtsNotice("当前浏览器不支持语音合成（SpeechSynthesis），请使用最新版 Chrome / Edge / Safari 收听韩语朗读。");
      return;
    }
    window.speechSynthesis.cancel();
    setTtsNotice(null);
    const pieces = chunks.flatMap((t) => chunkText(t));
    if (pieces.length === 0) return;
    const koVoice = getKoreanVoice();
    if (!koVoice) {
      setTtsNotice("当前设备未检测到韩语（ko-KR）语音包。为避免用中文声调误读韩文，已停止朗读；在系统语言设置中添加韩语语音后可收听准确发音。");
      setSpeaking(false);
      setSpeakingLabel("");
      return;
    }
    setSpeaking(true);
    setSpeakingLabel(label);

    const speakAt = (idx: number) => {
      if (idx >= pieces.length) {
        setSpeaking(false);
        setSpeakingLabel("");
        return;
      }
      const u = new SpeechSynthesisUtterance(pieces[idx]);
      u.lang = "ko-KR";
      u.rate = 0.86;
      u.voice = koVoice;
      u.onend = () => speakAt(idx + 1);
      u.onerror = (ev) => {
        setSpeaking(false);
        setSpeakingLabel("");
        if (ev.error !== "canceled" && ev.error !== "interrupted") {
          setTtsNotice("语音朗读被系统中止，请确认系统已安装并启用韩语（ko-KR）语音包。");
        }
      };
      window.speechSynthesis.speak(u);
    };
    window.speechSynthesis.resume();
    speakAt(0);
  };

  const selectPoem = (id: string) => {
    stopSpeech();
    setSelectedId(id);
    setShowZh(false);
    setTtsNotice(null);
  };

  const changeFilter = (f: EraFilter) => {
    setFilter(f);
    const list = filterPoems(f);
    if (list.length > 0 && !list.some((p) => p.id === poem.id)) {
      selectPoem(list[0].id);
    }
  };

  return (
    <ModalShell
      label={`诗歌原典馆 · ${ATLAS_POEMS.length} 篇公版全文已核验`}
      title="诗歌原典馆 · 从乡歌到时调到现代诗"
      wide
      accent="#b68f50"
      onClose={() => {
        stopSpeech();
        c.closeModal();
      }}
    >
      <div className="modal-body poetry-body">
        <div className="poetry-toolbar">
          <div className="atlas-era-chips" role="group" aria-label="按诗歌体裁与时代筛选">
            {ERA_FILTERS.map((f) => {
              const count = filterPoems(f.key).length;
              return (
                <button
                  key={f.key}
                  className={`chip-filter ${filter === f.key ? "active" : ""}`}
                  onClick={() => changeFilter(f.key)}
                  data-testid={`poetry-filter-${f.key}`}
                >
                  {f.label}（{count}）
                </button>
              );
            })}
          </div>
          <span className="poetry-pd-badge"><ShieldCheck size={14} /> 全部篇目著作权保护期已届满</span>
        </div>

        <div className="poem-layout">
          <aside className="poem-list" aria-label="诗歌目录">
            {visible.map((p) => {
              const active = p.id === poem.id;
              return (
                <button
                  key={p.id}
                  className={`poem-list-item ${active ? "active" : ""}`}
                  onClick={() => selectPoem(p.id)}
                  data-testid={`poetry-poem-item-${p.id}`}
                >
                  <div className="poem-list-ko ko-font">{p.titleKo}</div>
                  <div className="poem-list-zh">{p.titleZh}</div>
                  <div className="poem-list-meta">
                    <span>{p.authorZh}</span>
                    <small>{p.eraLabelZh}</small>
                  </div>
                </button>
              );
            })}
          </aside>

          <section className="poem-detail" data-testid="poetry-sheet" data-poem-id={poem.id}>
            <div className="poem-sheet">
              <header className="poem-sheet-head">
                <div className="poem-era-line">
                  <span className="soft-tag">{poem.eraLabelZh}</span>
                  <span className="soft-tag">{poem.yearLabel}</span>
                  {poem.archaic && <span className="poem-archaic-tag">古韩字 · 原样呈现</span>}
                  {poem.mixedHanja && !poem.archaic && <span className="soft-tag">汉谚混写</span>}
                </div>
                <h3 className="poem-title-ko ko-font" data-testid="poetry-current-title" data-poem-id={poem.id}>
                  {poem.titleKo}
                </h3>
                <div className="poem-title-zh">《{poem.titleZh}》{poem.subLabel ? ` · ${poem.subLabel}` : ""}</div>
                <div className="poem-author-line">
                  <span className="ko-font">{poem.authorKo}</span>
                  <span>{poem.authorZh}</span>
                </div>
                <div className="poem-edition-line"><Layers size={12} /> <span>{poem.editionNote}</span></div>
              </header>

              {poem.authorPreface && (
                <div className="poem-preface">
                  <strong>作家原序（底本所附）</strong>
                  <p className="ko-font">{poem.authorPreface}</p>
                </div>
              )}

              <div className="poem-controls">
                {!poem.archaic ? (
                  <>
                    <button
                      className="btn btn-ink btn-sm"
                      onClick={() => speakChunks(poem.stanzas.flat(), "正在朗读全诗")}
                      disabled={speaking}
                      data-testid="poetry-tts-play"
                    >
                      <Volume2 size={14} /> 朗读全诗
                    </button>
                    <button
                      className="btn btn-ghost-ink btn-sm"
                      onClick={stopSpeech}
                      disabled={!speaking}
                      data-testid="poetry-tts-stop"
                    >
                      <Square size={12} /> 停止朗读
                    </button>
                  </>
                ) : (
                  <div className="poem-archaic-notice">
                    <Info size={15} />
                    <div>
                      <strong>古韩字文本不提供机器朗读</strong>
                      <p>
                        本篇保留谚文创制初期或早期国语诗歌的汉字音借字与古形态（如已废止的字母或古词尾拼写）。
                        现代韩语合成语音会把古字形误读为现代字音，因此本馆遵循文献保真原则，仅展示经核对的底本文字与汉字记音对照，并附中文译释，不播放失真的机器读音。
                      </p>
                    </div>
                  </div>
                )}

                {poem.stanzaZh && poem.stanzaZh.length > 0 && (
                  <button
                    className={`btn btn-sm ${showZh ? "btn-gold" : "btn-outline-ink"}`}
                    onClick={() => setShowZh((v) => !v)}
                    data-testid="poetry-toggle-zh"
                  >
                    <BookOpen size={14} /> {showZh ? "收起参考译文" : "对照中文参考译文"}
                  </button>
                )}
                {speaking && <span className="poem-speaking-badge">{speakingLabel} · 点击停止可随时中断</span>}
              </div>

              {poem.mixedHanja && !poem.archaic && (
                <p className="poem-hanja-tts-hint">说明：本篇含汉谚混写汉字，朗读时韩语语音合成会按汉字音读法读出（个别专名或生僻词读音以标准国语辞典为准）。</p>
              )}
              {ttsNotice && <p className="poem-tts-notice">{ttsNotice}</p>}

              <div className="poetry-korean-body" data-testid="poetry-korean-body" data-archaic={poem.archaic ? "1" : "0"}>
                {poem.stanzas.map((stanza, si) => {
                  const zhLines =
                    showZh && poem.stanzaZh && poem.stanzaZh[si]
                      ? poem.stanzaZh[si].split("/").map((s) => s.trim()).filter(Boolean)
                      : [];
                  return (
                    <div className="poem-stanza" key={si} data-stanza-index={si}>
                      {stanza.map((line, li) => (
                        <p className="poem-line ko-font" key={li} data-lang="ko" data-line-index={li}>
                          {line}
                        </p>
                      ))}
                      {zhLines.map((zl, zi) => (
                        <p className="poem-zh-line" key={`zh-${zi}`}>{zl}</p>
                      ))}
                      {!poem.archaic && (
                        <button
                          className="poem-stanza-tts"
                          onClick={() => speakChunks(stanza, `正在朗读第 ${si + 1} 节`)}
                        >
                          <Volume2 size={11} /> 朗读本节
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {poem.hanjaLines && poem.hanjaLines.length > 0 && (
                <div className="poem-hanja-box">
                  <strong>汉字记音 / 原记字对照</strong>
                  {poem.hanjaLines.map((hl, i) => (
                    <p key={i} className="poem-hanja-line">{hl}</p>
                  ))}
                </div>
              )}

              {poem.fullTranslationZh && (
                <div className="poem-full-zh-box">
                  <strong>中文参考译文（本馆编译）</strong>
                  <div className="poem-full-zh-text">{poem.fullTranslationZh}</div>
                  <small>说明：参考译文为本游戏教研组依据底本韩文直译/编译的学习辅助文本，非商业出版译本。</small>
                </div>
              )}

              <div className="poem-detail-note">
                <h4>教授导读 · 文本与文学史位置</h4>
                <p>{poem.detailZh}</p>
              </div>

              <div className="poem-source-box">
                <div><ShieldCheck size={13} /> {poem.publicDomainNote}</div>
                <div className="poem-license-line">底本说明：{poem.licenseTemplate}</div>
                {poem.sourceUrl && (
                  <a href={poem.sourceUrl} target="_blank" rel="noreferrer" className="atlas-link">
                    核对原始文献来源页面 <ExternalLink size={12} />
                  </a>
                )}
              </div>

              {linkedBook && (
                <div className="poem-linked-world">
                  <div>
                    <strong>这首诗通往一座 3D 世界</strong>
                    <p>翻开《{linkedBook.title}》· {linkedBook.worldName}，在场景里寻找这首诗留下的意象线索。</p>
                  </div>
                  <button
                    className="btn btn-gold"
                    onClick={() => {
                      stopSpeech();
                      c.closeModal();
                      c.openBook(linkedBook.id);
                    }}
                    data-testid={`poetry-enter-world-${linkedBook.id}`}
                  >
                    <Compass size={15} /> 进入相关 3D 世界
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
        <div className="poetry-footer-hint">提示：在「百科」（G 键）里点击金素月、尹东柱、韩龙云或薛聪的作品条目，也可以直接跳转到这里的对应诗页。</div>
      </div>
    </ModalShell>
  );
}
