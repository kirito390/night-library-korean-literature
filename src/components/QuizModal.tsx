import { useEffect, useRef, useState } from "react";
import { hasKoreanVoice, onKoreanVoiceChange } from "@/game/tts";
import { Award, BookOpen, CheckCircle2, Compass, GraduationCap, RotateCcw, Trophy, Volume2, XCircle } from "lucide-react";
import { ModalShell } from "./Modals";
import { ATLAS_AUTHORS, ATLAS_POEMS } from "@/game/atlas/encyclopedia";
import { BOOKS, type BookSpec } from "@/game/literature";
import { getController, type HudSnapshot } from "@/game/store";

interface QuizQuestion {
  id: string;
  category: "原题识读" | "作家作品" | "核心词汇" | "听力辨义" | "诗句接龙" | "文学史常识";
  prompt: string;
  subPrompt?: string;
  koreanBlock?: string;
  speakText?: string;
  hintText?: string;
  options: string[];
  answerIndex: number;
  explain: string;
}

interface AnswerRecord {
  q: QuizQuestion;
  picked: number;
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickDistractors(pool: string[], answer: string, count: number): string[] {
  const unique = Array.from(new Set(pool.filter((x) => x && x !== answer)));
  return shuffle(unique).slice(0, count);
}

function makeQuestion(opts: Omit<QuizQuestion, "options" | "answerIndex"> & { answer: string; distractors: string[] }): QuizQuestion | null {
  const d = pickDistractors(opts.distractors, opts.answer, 3);
  if (d.length < 3) return null;
  const options = shuffle([opts.answer, ...d]);
  return {
    id: opts.id,
    category: opts.category,
    prompt: opts.prompt,
    subPrompt: opts.subPrompt,
    koreanBlock: opts.koreanBlock,
    speakText: opts.speakText,
    hintText: opts.hintText,
    options,
    answerIndex: options.indexOf(opts.answer),
    explain: opts.explain,
  };
}

function buildQuestionBank(): QuizQuestion[] {
  const bank: QuizQuestion[] = [];
  const byId = (id: BookSpec["id"]): BookSpec => BOOKS.find((b) => b.id === id)!;
  const push = (q: QuizQuestion | null) => {
    if (q) bank.push(q);
  };

  const titleKoPool = BOOKS.map((b) => b.titleKo);
  const titleZhPool = BOOKS.map((b) => b.title);

  for (const b of BOOKS) {
    push(
      makeQuestion({
        id: `t2k-${b.id}`,
        category: "原题识读",
        prompt: `中译书名《${b.title}》（${b.author}）对应的韩文原题是哪一个？`,
        subPrompt: "提示：点击朗读按钮可先听一遍发音",
        speakText: b.titleKo,
        answer: b.titleKo,
        distractors: titleKoPool,
        explain: `《${b.title}》的韩文原题为「${b.titleKo}」（${b.authorKo}，${b.year} 年）。`,
      }),
    );
    push(
      makeQuestion({
        id: `k2t-${b.id}`,
        category: "原题识读",
        prompt: "下面这个韩文书名对应哪一部作品？",
        koreanBlock: b.titleKo,
        speakText: b.titleKo,
        answer: `《${b.title}》 · ${b.author}`,
        distractors: BOOKS.map((o) => `《${o.title}》 · ${o.author}`),
        explain: `「${b.titleKo}」是 ${b.author} 的《${b.title}》，本馆收录卷次：${b.chapter}。`,
      }),
    );
  }

  const authorZhPool = ATLAS_AUTHORS.slice(0, 40).map((a) => a.nameZh);
  const mainAuthors = ATLAS_AUTHORS.filter((a) =>
    ["han_kang", "kim_ae_ran", "kim_su_yeong", "shin_kyung_sook", "lee_chang_dong", "park_kyung_ri", "yi_gwangsu", "yi_hyoseok", "hwang_sunwon", "choi_inhun", "cho_sehui", "yi_sang", "kim_sowol", "yun_dongju", "han_yongun", "park_jiwon", "pak_jiwon", "kim_younghwan"].includes(a.slug),
  );
  for (const a of mainAuthors.slice(0, 14)) {
    const notable = a.works.find((w) => w.titleZh && !w.bookId) ?? a.works[0];
    if (!notable || !notable.titleZh) continue;
    push(
      makeQuestion({
        id: `author-${a.slug}`,
        category: "作家作品",
        prompt: `作品《${notable.titleZh}》（${notable.titleKo}）的作者是谁？`,
        speakText: notable.titleKo,
        answer: a.nameZh,
        distractors: authorZhPool,
        explain: `《${notable.titleZh}》作者是 ${a.nameZh}（${a.nameKo}，${a.yearsLabel || a.eraLabel}）。${a.craft.split("；")[0]}。`,
      }),
    );
  }

  const allVocab = BOOKS.flatMap((b) => b.vocab.map((v) => ({ ...v, book: b })));
  const meaningPool = allVocab.map((v) => v.meaning);
  for (const b of BOOKS) {
    const v = b.vocab[0];
    if (!v) continue;
    push(
      makeQuestion({
        id: `vocab-${b.id}`,
        category: "核心词汇",
        prompt: `在《${b.title}》词库中，下面这个韩文词的意思是？`,
        koreanBlock: v.word,
        subPrompt: `${v.roman} · ${v.kind}${v.hanja ? ` · 汉字「${v.hanja}」` : ""}`,
        speakText: v.word,
        answer: v.meaning,
        distractors: meaningPool,
        explain: `「${v.word}」（${v.roman}）意为「${v.meaning}」。${v.note}`,
      }),
    );
    const v2 = b.vocab[2];
    if (v2) {
      push(
        makeQuestion({
          id: `listen-${b.id}`,
          category: "听力辨义",
          prompt: "点击播放按钮听韩语发音，选出你听到的词对应的中文意思。",
          subPrompt: "可以反复点击播放；无韩语语音包时显示文字辅助",
          speakText: v2.word,
          hintText: v2.roman,
          answer: v2.meaning,
          distractors: meaningPool,
          explain: `你听到的是「${v2.word}」（${v2.roman}），意思是「${v2.meaning}」。${v2.note}`,
        }),
      );
    }
  }
  // Extra listening from title reading
  for (const b of [BOOKS[0], BOOKS[4], BOOKS[8], BOOKS[13]]) {
    if (!b) continue;
    push(
      makeQuestion({
        id: `listen-title-${b.id}`,
        category: "听力辨义",
        prompt: "仔细听这段韩语朗读——它是哪一本书的标题？",
        speakText: b.titleKo,
        hintText: b.titleKo,
        answer: `《${b.title}》`,
        distractors: BOOKS.map((o) => `《${o.title}》`),
        explain: `这段朗读是「${b.titleKo}」，即 ${b.author} 的《${b.title}》。`,
      }),
    );
  }

  const modernPoems = ATLAS_POEMS.filter((p) => !p.archaic && !p.id.startsWith("ogamdo"));
  const allModernLines = modernPoems.flatMap((p) => p.stanzas.flat());
  for (const p of modernPoems) {
    const lines = p.stanzas.flat();
    const idx = lines.findIndex((l, i) => l.length >= 4 && i + 1 < lines.length && lines[i + 1].length >= 3);
    if (idx < 0 || !lines[idx + 1]) continue;
    const answerLine = lines[idx + 1];
    push(
      makeQuestion({
        id: `poem-${p.id}`,
        category: "诗句接龙",
        prompt: `公版诗接下句 · 出自 ${p.authorZh}《${p.titleZh}》`,
        subPrompt: "下面是上一行（或上半句），请选择紧接着的原诗句子",
        koreanBlock: lines[idx],
        speakText: `${lines[idx]} ${answerLine}`,
        answer: answerLine,
        distractors: [...lines, ...allModernLines],
        explain: `出自 ${p.authorZh}《${p.titleZh}》（公版原典，诗歌馆可查全文与出处链接）。`,
      }),
    );
  }

  const facts: { prompt: string; answer: string; distractors: string[]; explain: string }[] = [
    {
      prompt: "古典小说《春香传》中，春香与梦龙初次相会在哪座名楼？",
      answer: "广寒楼（全罗北道南原）",
      distractors: ["景福宫庆会楼（首尔）", "浮石寺无量寿殿（荣州）", "海印寺藏经板殿（陕川）"],
      explain: "《春香传》的名场面「端午广寒楼」发生在南原广寒楼；本游戏「春香传」世界的核心地标即依此建模。",
    },
    {
      prompt: "《沈清传》中，沈清为让双目失明的父亲重见光明，把自己卖给了谁、换取三百石供米？",
      answer: "贩运「人类祭品」的船商，投江祭海（人党水）",
      distractors: ["进京赶考的两班书生", "地方郡守的宴会帮工", "开城商团的绸缎掌柜"],
      explain: `沈清以三百石供米之价以身殉孝，投人党水（${byId("simcheong").word}），后乘莲花复苏，最终唤醒父亲的眼睛。`,
    },
    {
      prompt: "金素月的代表诗集《金达莱花》初版于哪一年、哪个城市刊行？",
      answer: "1925 年，京城（今首尔）与南原两地版本",
      distractors: ["1919 年，平壤", "1937 年，釜山", "1945 年，北京"],
      explain: "《金达莱花》1925 年首版（京城版与完州版存在篇目差异），标题诗本篇最早于 1922 年 7 月刊于《开辟》。",
    },
    {
      prompt: "尹东柱的名作《序诗》这个标题，是在什么时候被加上的？",
      answer: "1948 年诗人逝世后的遗稿集出版时",
      distractors: ["1934 年作者亲笔定名", "1941 年日本留学毕业前", "1945 年光复当日狱中"],
      explain: `原稿只有日期，1948 年遗稿集《天空与风与星星与诗》出版时才加上「序诗」题名；诗题书《${byId("stars").titleKo}》亦在死后出版。`,
    },
    {
      prompt: "李箱的小说《翅膀》中，主人公在妻子工作的「组合」诊所/茶室结构下，赖以入睡的药物是什么？",
      answer: "阿达林（安眠药）",
      distractors: ["红参液", "薄荷脑", "鸦片酊（吗啡）"],
      explain: `主人公靠安眠药阿达林（${byId("wings").word}）维系昏睡与半清醒的日常；「翅膀」结尾的飞行冲动正是对这种窒息生活的反叛。`,
    },
    {
      prompt: "朴趾源的《热河日记》属于哪一种文体与旅程的记录？",
      answer: "汉文游记/日记体「燕行录」（随使团出使中国清朝热河等地）",
      distractors: ["日文殖民视察报告", "韩文谚文弹词小说", "英文远洋航海志"],
      explain: "《热河日记》是 1780 年朴趾源随燕行使赴清的汉文燕行录，以「利用厚生」实学精神观察长城、市集与工艺。",
    },
    {
      prompt: "赵世熙的连作小说《矮子射上来的小球》共由 12 篇连作组成，作为全书书名的标题作排在第几篇？",
      answer: "第 4 篇",
      distractors: ["第 1 篇", "第 7 篇", "第 12 篇（末篇）"],
      explain: `本作 12 篇目录里标题作「${byId("ball").titleKo}」位于第 4 篇（1976 年发表），本馆目录已按大百科正文核对。`,
    },
    {
      prompt: "韩江《素食者》的叙事视角是如何分配的？",
      answer: "三个中篇分别由丈夫、姐夫（影像艺术家）、姐姐仁惠的视角叙述",
      distractors: ["全程由主人公英惠第一人称自述", "全篇由精神科医生一人独白", "父母与邻居轮流写日记"],
      explain: "《素食者》由《素食者》《胎记》《树火》三部中篇构成，英惠本人几乎不掌握叙述权——这正是小说形式上的核心残酷。",
    },
    {
      prompt: "金爱烂《外面是夏天》这部短篇集的篇目与书名句的关系，下列哪项准确？",
      answer: "以《立冬》开篇，集名「外面是夏天」出自其中《风景的用途》相关篇目语境",
      distractors: ["书名同名作是全书第一篇", "全书只有两篇短篇", "集名取自韩龙云的诗"],
      explain: "《外面是夏天》2012 年出版，共收七篇短篇，开篇为《立冬》，书写衰老、丧失与内心季节和外部季节的「时差」。",
    },
    {
      prompt: `金爱烂《你的夏天还好吗？》中的《飞行云》一篇，标题「${byId("summer").word}」的妙处在于什么？`,
      answer: "汉字「飛行雲」与「非幸運（不幸）」完全同音",
      distractors: ["与「晚霞」同音", "与「自由」同音", "与「大海」同音"],
      explain: `「${byId("summer").word}」（飛行雲）与「${byId("summer").word}」（非幸運）发音一模一样：抬头看见飞机尾迹云的年轻人，正站在失业与账单的压力之下。`,
    },
    {
      prompt: "关于古典小说《洪吉童传》的作者归属与文本层次，学界较审慎的看法是？",
      answer: "传统归为许筠，但存在作者争议与后出增补层次，存世有国文/汉文系统差异",
      distractors: ["已有唯一铁证证明作者为朴趾源", "是 20 世纪才写成的现代小说", "原文用英文写于伦敦"],
      explain: "许筠传说虽流传极广，但现代文献学对文本成书过程与作者归属保持审慎；洪吉童建立的「律岛国」寄托了对身份秩序的理想重构。",
    },
    {
      prompt: "崔仁勋《广场》的主人公李明俊，战后身处的「广场」与「密室」象征什么？",
      answer: "意识形态广场与个体内心密室的分裂（北方为广场，南方/海外处境牵连着密室）",
      distractors: ["单纯的首尔市政广场改造工程", "古代科举考场", "农村集市贸易区"],
      explain: `李明俊从北方逃往南方又滞留日本，「广场」（政治共同体）与「密室」（私人自我）的撕扯是小说的核心结构，谜词「${byId("plaza").word}」即中立国。`,
    },
    {
      prompt: `黄顺元《阵雨》（${byId("shower").titleKo}）的结尾，少年在乡村婚礼上送少女回家时遇到的天气与意象是？`,
      answer: "突如其来的阵雨（雷阵雨）",
      distractors: ["漫天暴风雪", "沙尘暴", "冰雹"],
      explain: "少年与京畿道城里来的少女之间朦胧的情愫，在一场骤然而至的阵雨与溪水上涨中被永远定格。",
    },
    {
      prompt: `李孝石《荞麦花开的时节》（${byId("buckwheat").titleKo}）常被归入哪一类小说？`,
      answer: "1930 年代乡村风物与官能感性结合的风俗小说（代表性短篇）",
      distractors: ["长篇科幻小说", "古典讽刺汉诗", "儿童童话剧剧本"],
      explain: "李孝石以清凉里—江原道一带集市与山路行商为背景，白色荞麦花田成为现代文学史上著名的官能风景。",
    },
    {
      prompt: `李光洙《无情》（${byId("mujung").titleKo}）于 1917 年连载发表时，它在韩国文学史上的经典定位是？`,
      answer: "韩国第一部长篇现代小说（新小说向近代长篇小说过渡的里程碑）",
      distractors: ["第一篇乡歌", "第一首时调", "第一部盘索里唱本"],
      explain: `《无情》1917 年在《每日申报》连载，李炯植与仙花等人物围绕「旧道德」与「新文明」展开争论；人名「${byId("mujung").word}」也是本卷拼词谜题。`,
    },
  ];
  facts.forEach((f, i) => {
    push(
      makeQuestion({
        id: `fact-${i}`,
        category: "文学史常识",
        prompt: f.prompt,
        answer: f.answer,
        distractors: f.distractors,
        explain: f.explain,
      }),
    );
  });

  return bank;
}

function buildRound(): QuizQuestion[] {
  const bank = buildQuestionBank();
  const listening = shuffle(bank.filter((q) => q.category === "听力辨义"));
  const rest = shuffle(bank.filter((q) => q.category !== "听力辨义"));
  const chosen = [...listening.slice(0, 2), ...rest.slice(0, 8)];
  return shuffle(chosen).slice(0, 10);
}

export function QuizModal({ s }: { s: HudSnapshot }) {
  const c = getController();
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => buildRound());
  const [phase, setPhase] = useState<"quiz" | "result">("quiz");
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const recordedRef = useRef(false);
  const [koVoiceReady, setKoVoiceReady] = useState(() => hasKoreanVoice());

  useEffect(() => {
    const update = () => setKoVoiceReady(hasKoreanVoice());
    const off = onKoreanVoiceChange(update);
    const timer = window.setTimeout(update, 800);
    return () => { off(); window.clearTimeout(timer); };
  }, []);

  const current = questions[index];
  const total = questions.length;

  const chooseOption = (i: number) => {
    if (picked !== null || phase !== "quiz") return;
    setPicked(i);
    if (i === current.answerIndex) setScore((sc) => sc + 10);
    setRecords((r) => [...r, { q: current, picked: i }]);
  };

  const nextStep = () => {
    if (picked === null) return;
    if (index + 1 < total) {
      setIndex(index + 1);
      setPicked(null);
    } else {
      if (!recordedRef.current) {
        recordedRef.current = true;
        c.recordQuizScore(score);
      }
      setPhase("result");
    }
  };

  const restart = () => {
    recordedRef.current = false;
    setQuestions(buildRound());
    setPhase("quiz");
    setIndex(0);
    setPicked(null);
    setScore(0);
    setRecords([]);
  };

  return (
    <ModalShell
      label="文学闯关 · 三千年文脉与韩文原典"
      title={phase === "quiz" ? `文学闯关 · 第 ${index + 1} / ${total} 题` : "文学闯关 · 结算卷"}
      wide
      accent="#9b6b3d"
      onClose={() => c.closeModal()}
    >
      <div className="modal-body quiz-body">
        {phase === "quiz" && current ? (
          <div className="quiz-shell" data-testid="quiz-shell" data-question-index={index}>
            <div className="quiz-progress-row">
              <span className="quiz-cat-badge">{current.category}</span>
              <div className="quiz-progress-track">
                <div className="quiz-progress-fill" style={{ width: `${((index + (picked !== null ? 1 : 0)) / total) * 100}%` }} />
              </div>
              <span className="quiz-score-now">当前得分 {score}</span>
            </div>

            <div className="quiz-card">
              <h3 className="quiz-prompt">{current.prompt}</h3>
              {current.subPrompt && <p className="quiz-subprompt">{current.subPrompt}</p>}
              {current.koreanBlock && <div className="quiz-ko-box ko-font">{current.koreanBlock}</div>}

              {current.speakText && (
                koVoiceReady ? (
                  <button className="btn btn-gold btn-sm quiz-listen-btn" onClick={() => c.speakKorean(current.speakText!)} data-testid="quiz-tts-play">
                    <Volume2 size={15} /> 播放韩语朗读
                  </button>
                ) : current.category === "听力辨义" ? (
                  <div className="quiz-voice-fallback" data-testid="quiz-voice-fallback">
                    <p className="quiz-voice-note">当前设备未安装韩语（ko-KR）语音包，已切换为文字提示辅助作答（不播放中文替代音）。</p>
                    <div className="quiz-ko-box ko-font">{current.speakText}{current.hintText && current.hintText !== current.speakText ? `（${current.hintText}）` : ""}</div>
                  </div>
                ) : (
                  <div className="quiz-voice-fallback" data-testid="quiz-voice-fallback">
                    <p className="quiz-voice-note">当前设备未安装韩语（ko-KR）语音包，朗读功能已停用（不会用其他语言误读），可直接对照文字作答。</p>
                  </div>
                )
              )}

              <div className="quiz-options">
                {current.options.map((opt, i) => {
                  const isAnswer = i === current.answerIndex;
                  const isPicked = i === picked;
                  const cls = picked === null ? "" : isAnswer ? "correct" : isPicked ? "wrong" : "dimmed";
                  return (
                    <button
                      key={`${current.id}-${i}`}
                      className={`quiz-option ${cls}`}
                      onClick={() => chooseOption(i)}
                      disabled={picked !== null}
                      data-testid={`quiz-option-${i}`}
                    >
                      <span className="quiz-opt-num">{["A", "B", "C", "D"][i]}</span>
                      <span className="quiz-opt-text ko-auto">{opt}</span>
                      {picked !== null && isAnswer && <CheckCircle2 size={17} className="quiz-opt-icon ok" />}
                      {picked !== null && isPicked && !isAnswer && <XCircle size={17} className="quiz-opt-icon no" />}
                    </button>
                  );
                })}
              </div>

              {picked !== null && (
                <div className={`quiz-explain ${picked === current.answerIndex ? "ok" : "no"}`} data-testid="quiz-explain">
                  <div className="quiz-explain-head">
                    <strong>{picked === current.answerIndex ? "答对了 · +10 分" : "这一题没有答对 · 看看解析"}</strong>
                    <div className="quiz-explain-actions" style={{ marginTop: 0 }}>
                      {current.speakText && (
                        <button className="btn btn-ghost-ink btn-xs" onClick={() => c.speakKorean(current.speakText!)}>
                          <Volume2 size={12} /> 再听一遍
                        </button>
                      )}
                      <button className="btn btn-ink btn-sm" onClick={nextStep} data-testid="quiz-next">
                        {index + 1 < total ? "下一题" : "查看结算"}
                      </button>
                    </div>
                  </div>
                  <p>{current.explain}</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="quiz-result" data-testid="quiz-result">
            <div className="quiz-trophy-ring">
              <Trophy size={42} />
            </div>
            <div className="quiz-result-kicker">本局成绩 · 每题 10 分</div>
            <h3 className="quiz-result-score" data-testid="quiz-final-score">{score} <small>/ 100</small></h3>
            <p className="quiz-best-line">
              历史最高分：<strong data-testid="quiz-best-value">{Math.max(s.quizBest, score)}</strong> 分
              {score >= Math.max(s.quizBest, score) && score > 0 ? " · 已刷新纪录！" : ""}
            </p>
            <p className="quiz-result-comment">
              {score >= 90
                ? "教授的评语：原题、诗句与文学史脉络都很扎实，可以直接去 3D 世界里为同伴做导览了。"
                : score >= 60
                  ? "教授的评语：主干已经握在手里，不妨去百科和诗歌馆补一补错题涉及的文本。"
                  : "教授的评语：没关系，翻书本身就是夜航。先去百科读两页作家导读，再来闯一次。"}
            </p>

            <div className="quiz-review-list">
              <h4><GraduationCap size={15} /> 本局答题回顾</h4>
              {records.map((r, i) => {
                const ok = r.picked === r.q.answerIndex;
                return (
                  <div key={r.q.id} className={`quiz-review-item ${ok ? "ok" : "no"}`}>
                    <div className="quiz-review-head">
                      <span>{i + 1}. [{r.q.category}]</span>
                      <strong>{ok ? "正确" : "需复习"}</strong>
                    </div>
                    <p className="quiz-review-prompt">{r.q.prompt}</p>
                    <div className="quiz-review-ans">
                      正确答案：{r.q.options[r.q.answerIndex]}
                      {!ok && <span> · 你选了：{r.q.options[r.picked]}</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="quiz-result-actions">
              <button className="btn btn-ink btn-lg" onClick={restart} data-testid="quiz-restart">
                <RotateCcw size={16} /> 再来一局
              </button>
              <button className="btn btn-gold" onClick={() => c.openAtlas()}>
                <Compass size={15} /> 去文学百科复习
              </button>
              <button className="btn btn-ghost-ink" onClick={() => c.openPoetry()}>
                <BookOpen size={15} /> 去诗歌馆读原典
              </button>
            </div>
            <div className="quiz-award-hint"><Award size={13} /> 最高分自动保存在本机浏览器阅读档案中</div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
