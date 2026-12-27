import { BOOKS } from "./literature";
import type { ReaderProfile } from "./profile";

const SERIF = '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", "Microsoft YaHei", serif';
const SANS = '"Malgun Gothic", "Microsoft YaHei", "PingFang SC", sans-serif';
const HANGUL = '"Malgun Gothic", "Microsoft YaHei", "Apple SD Gothic Neo", sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const NO_LINE_START = new Set(["。", "，", "、", "；", "：", "？", "！", "”", "’", "）", "】", "》", "…", "—"]);
const NO_LINE_END = new Set(["“", "‘", "（", "【", "《"]);

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ch === "\n") {
      out.push(line);
      line = "";
      continue;
    }
    const test = line + ch;
    const wouldOverflow = line.length > 0 && ctx.measureText(test).width > maxWidth;
    // Kinsoku: never start a line with closing punctuation; never end a line with an opening quote/bracket
    if (wouldOverflow && !NO_LINE_START.has(ch)) {
      if (NO_LINE_END.has(line.slice(-1))) {
        const head = line.slice(0, -1);
        const tail = line.slice(-1) + ch;
        if (head) out.push(head);
        line = tail;
      } else {
        out.push(line);
        line = ch;
      }
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  return out;
}

export function renderPosterCanvas(profile: ReaderProfile): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1680;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");

  // 1. Deep indigo night backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 1680);
  bg.addColorStop(0, "#0a1224");
  bg.addColorStop(0.55, "#132342");
  bg.addColorStop(1, "#0c162b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1680);

  // Soft radial glow behind the paper cards
  const glow = ctx.createRadialGradient(540, 700, 40, 540, 700, 760);
  glow.addColorStop(0, "rgba(232, 194, 118, 0.14)");
  glow.addColorStop(1, "rgba(232, 194, 118, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1680);

  // Faint concentric tree-ring lines
  ctx.save();
  ctx.strokeStyle = "rgba(228, 192, 125, 0.07)";
  ctx.lineWidth = 1.5;
  for (let r = 90; r <= 860; r += 48) {
    ctx.beginPath();
    ctx.arc(540, 760, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Star dust (deterministic pseudo-random)
  let seed = 2024;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 150; i++) {
    const x = rand() * 1080;
    const y = rand() * 1680;
    const rad = 0.8 + rand() * 2.1;
    ctx.fillStyle = `rgba(245, 224, 178, ${0.12 + rand() * 0.35})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Giant subtle Hangul watermark
  ctx.save();
  ctx.fillStyle = "rgba(228, 192, 125, 0.045)";
  ctx.font = `bold 210px ${HANGUL}`;
  ctx.textAlign = "center";
  ctx.fillText("서사의 밤", 540, 1040);
  ctx.restore();

  // Double gold hairline frame
  ctx.strokeStyle = "rgba(222, 184, 110, 0.85)";
  ctx.lineWidth = 2.5;
  roundRect(ctx, 30, 30, 1020, 1620, 14);
  ctx.stroke();
  ctx.strokeStyle = "rgba(222, 184, 110, 0.38)";
  ctx.lineWidth = 1;
  roundRect(ctx, 40, 40, 1000, 1600, 10);
  ctx.stroke();

  // Corner ornaments
  ctx.fillStyle = "#ddb46e";
  for (const [cx, cy] of [
    [30, 30],
    [1050, 30],
    [30, 1650],
    [1050, 1650],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Header
  ctx.fillStyle = "#b84537";
  roundRect(ctx, 80, 86, 74, 74, 8);
  ctx.fill();
  ctx.fillStyle = "#fbf3e2";
  ctx.font = `bold 30px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("夜", 117, 114);
  ctx.fillText("航", 117, 144);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e4c07d";
  ctx.font = `600 22px ${SANS}`;
  ctx.fillText("서사의 밤 · 韩国文学三千年意象纪念", 176, 116);
  ctx.fillStyle = "rgba(245, 235, 214, 0.78)";
  ctx.font = `20px ${SANS}`;
  const hanAuthor = BOOKS[0];
  const kimAuthor = BOOKS[2];
  ctx.fillText(`${hanAuthor.author} ${hanAuthor.authorKo} · ${kimAuthor.author} ${kimAuthor.authorKo} · 及古今 16 卷群像`, 176, 148);

  ctx.textAlign = "right";
  ctx.fillStyle = "#e4c07d";
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText("FINAL EDITION · 最终版", 1000, 114);
  ctx.fillStyle = "rgba(245, 235, 214, 0.62)";
  ctx.font = `17px ${SANS}`;
  ctx.fillText(`书签 ${profile.bookmarkCount}/16 · 回声 ${profile.echoTotal}/48`, 1000, 144);

  ctx.textAlign = "left";
  ctx.fillStyle = "#f7ecd5";
  ctx.font = `bold 62px ${SERIF}`;
  ctx.fillText(profile.bookmarkCount >= 4 ? "闭馆之后，灯火不灭" : "夜航书库 · 我的阅读纪念", 80, 248);

  ctx.fillStyle = "rgba(238, 224, 198, 0.8)";
  ctx.font = `23px ${SERIF}`;
  ctx.fillText("翻开一本书，走到句号以外的地方。", 82, 294);

  // 3. Profile warm-paper card
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = "#f5eedf";
  roundRect(ctx, 76, 332, 928, 288, 18);
  ctx.fill();
  ctx.restore();

  // Profile seal circle
  ctx.strokeStyle = "#b98a3d";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(184, 424, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#fbf6eb";
  ctx.beginPath();
  ctx.arc(184, 424, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#a33e32";
  ctx.font = `bold 25px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.fillText("阅读", 184, 416);
  ctx.fillText("侧写", 184, 446);
  ctx.fillStyle = "#8c6b35";
  ctx.font = `17px ${HANGUL}`;
  ctx.fillText("서사", 184, 512);

  ctx.textAlign = "left";
  ctx.fillStyle = "#1d2738";
  ctx.font = `bold 38px ${SERIF}`;
  ctx.fillText(profile.title, 268, 398);

  ctx.fillStyle = "#3b4557";
  ctx.font = `23px ${SERIF}`;
  const descLines = wrapLines(ctx, profile.desc, 690);
  descLines.slice(0, 3).forEach((ln, i) => {
    ctx.fillText(ln, 268, 442 + i * 35);
  });

  // Axis bars
  const axes: { key: "生长" | "守护" | "凝视"; color: string }[] = [
    { key: "生长", color: "#5e9d72" },
    { key: "守护", color: "#d99b45" },
    { key: "凝视", color: "#6f8dd6" },
  ];
  axes.forEach((ax, idx) => {
    const bx = 268 + idx * 232;
    const by = 564;
    ctx.fillStyle = "#4c566a";
    ctx.font = `600 20px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(ax.key, bx, by);
    ctx.fillStyle = "#a58243";
    ctx.font = `bold 20px ${SANS}`;
    ctx.textAlign = "right";
    const denom = Math.max(1, profile.bookmarkCount);
    ctx.fillText(`${profile.counts[ax.key]}/${denom}`, bx + 206, by);
    ctx.fillStyle = "#e5dcc8";
    roundRect(ctx, bx, by + 10, 206, 11, 5.5);
    ctx.fill();
    ctx.fillStyle = ax.color;
    roundRect(ctx, bx, by + 10, Math.min(206, Math.max(10, (206 * profile.counts[ax.key]) / denom)), 11, 5.5);
    ctx.fill();
  });

  // 4. Four bookmark cards (2x2)
  const positions = [
    { x: 76, y: 658 },
    { x: 556, y: 658 },
    { x: 76, y: 990 },
    { x: 556, y: 990 },
  ];
  const collectedBooks = profile.items.map((it) => BOOKS.find((b) => b.id === it.bookId)).filter((b): b is NonNullable<typeof b> => Boolean(b));
  const posterBooks = [...collectedBooks, ...BOOKS.filter((b) => !collectedBooks.some((cb) => cb.id === b.id))].slice(0, 4);
  posterBooks.forEach((b, i) => {
    const pos = positions[i];
    const bm = profile.items.find((it) => it.bookId === b.id);
    const { x, y } = pos;
    const w = 448;
    const h = 304;

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = bm ? "#fbf6eb" : "rgba(246, 239, 224, 0.92)";
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.restore();

    // Top accent stripe
    ctx.save();
    roundRect(ctx, x, y, w, h, 16);
    ctx.clip();
    ctx.fillStyle = b.color;
    ctx.fillRect(x, y, w, 10);
    ctx.restore();

    // Vertical bookmark ribbon on left with stacked Hangul syllables
    const ribbonColor = bm ? b.color : "#cfc6b4";
    ctx.fillStyle = ribbonColor;
    ctx.beginPath();
    ctx.moveTo(x + 24, y + 26);
    ctx.lineTo(x + 82, y + 26);
    ctx.lineTo(x + 82, y + 178);
    ctx.lineTo(x + 53, y + 160);
    ctx.lineTo(x + 24, y + 178);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = b.id === "summer" || b.id === "outside" ? "#1e2636" : "#12202b";
    ctx.font = `bold 26px ${HANGUL}`;
    ctx.textAlign = "center";
    const chars = Array.from(b.word);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, x + 53, y + 62 + idx * 32);
    });

    // Book title and meta
    ctx.textAlign = "left";
    ctx.fillStyle = "#1e283a";
    ctx.font = `bold 28px ${SERIF}`;
    ctx.fillText(`《${b.title}》`, x + 100, y + 56);
    ctx.fillStyle = "#687084";
    ctx.font = `17px ${SANS}`;
    ctx.fillText(`${b.author} ${b.authorKo} · ${b.year}`, x + 100, y + 84);

    if (bm?.foil) {
      ctx.fillStyle = "#b3842e";
      ctx.font = `bold 19px ${SERIF}`;
      ctx.fillText("✦ 烫金批注版", x + w - 122, y + 56);
    }

    ctx.fillStyle = "#2b3548";
    ctx.font = `bold 32px ${HANGUL}`;
    ctx.fillText(b.word, x + 100, y + 134);
    ctx.fillStyle = "#858b9a";
    ctx.font = `16px ${SANS}`;
    ctx.fillText(b.wordRoman, x + 100, y + 158);

    ctx.fillStyle = "#252d3d";
    ctx.font = `22px ${SERIF}`;
    const quote = bm ? `“${bm.inscription}”` : "（这一卷的书签还没有夹进来——去故事里点亮它吧。）";
    const lines = wrapLines(ctx, quote, w - 128);
    lines.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, x + 100, y + 206 + idx * 33);
    });

    // Footer line inside card
    ctx.fillStyle = b.color;
    ctx.fillRect(x + 100, y + 260, 18, 4);
    ctx.fillStyle = "#6f7687";
    ctx.font = `17px ${SANS}`;
    const foot = bm ? `共鸣倾向 · ${bm.axis}${bm.earnedAt ? ` · ${bm.earnedAt}` : ""}` : `主题 · ${b.themes.slice(0, 2).join(" / ")}`;
    ctx.fillText(foot, x + 126, y + 267);
  });

  // 5. Footer: motto, provenance, seal
  ctx.textAlign = "left";
  ctx.fillStyle = "#e4c07d";
  ctx.font = `bold 28px ${SERIF}`;
  ctx.fillText("“有些词需要被念出来，有些世界需要亲自走进去。”", 80, 1388);

  ctx.fillStyle = "rgba(238, 226, 204, 0.82)";
  ctx.font = `20px ${SERIF}`;
  ctx.fillText("批注与场景均为原创意象表达（非原作引文）", 80, 1430);
  ctx.fillStyle = "rgba(238, 226, 204, 0.66)";
  ctx.font = `16.5px ${SANS}`;
  ctx.fillText("校核来源：NobelPrize.org · 韩国文学翻译院 · 国会电子图书馆", 80, 1462);

  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  ctx.fillStyle = "rgba(238, 226, 204, 0.62)";
  ctx.font = `17px ${SANS}`;
  ctx.fillText(`夜航书库 · 最终版纪念卡 ｜ 生成日期 ${dateStr}`, 80, 1520);

  // Vermilion stamp at bottom right
  ctx.save();
  ctx.translate(938, 1494);
  ctx.rotate(-0.08);
  ctx.fillStyle = "rgba(184, 69, 55, 0.92)";
  roundRect(ctx, -54, -54, 108, 108, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 236, 214, 0.7)";
  ctx.lineWidth = 2;
  roundRect(ctx, -45, -45, 90, 90, 6);
  ctx.stroke();
  ctx.fillStyle = "#fff1dc";
  ctx.font = `bold 30px ${HANGUL}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("서사", 0, -20);
  ctx.fillText("의 밤", 0, 20);
  ctx.restore();

  return canvas;
}

export async function downloadPoster(profile: ReaderProfile, filename = "夜航书库-阅读纪念海报.png"): Promise<boolean> {
  try {
    const canvas = renderPosterCanvas(profile);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (blob) setTimeout(() => URL.revokeObjectURL(url), 8000);
    return true;
  } catch {
    return false;
  }
}
