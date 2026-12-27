import * as THREE from "three";
import { mulberry32 } from "./rng";
import type { BookSpec } from "./literature";

const KOREAN_FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Microsoft YaHei", sans-serif';
const SERIF_FONT = '"Songti SC", "SimSun", "Noto Serif SC", "Malgun Gothic", serif';

export function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.75)");
  g.addColorStop(0.6, "rgba(255,255,255,0.18)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function makePaperTexture(baseColor: string, seed = 11, accent = "rgba(50,40,30,0.14)"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);
  const rand = mulberry32(seed);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.04)";
    ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  for (let y = 28; y < 512; y += 34) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(498, y);
    ctx.stroke();
  }
  const chars = ["봄", "빛", "물", "바람", "이름", "숲", "밤", "꿈", "별", "기억", "말", "온기"];
  ctx.font = `600 22px ${KOREAN_FONT}`;
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = accent;
    ctx.fillText(chars[Math.floor(rand() * chars.length)], 24 + rand() * 450, 30 + rand() * 455);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makePageTexture(titleKo: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#efe3c8";
  ctx.fillRect(0, 0, 512, 640);
  ctx.strokeStyle = "rgba(115,84,45,0.5)";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 592);
  ctx.lineWidth = 1;
  ctx.strokeRect(32, 32, 448, 576);

  // Ornamental emblem and large Hangul typography so pages read beautifully from 3D camera
  ctx.save();
  ctx.translate(256, 178);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.font = `700 58px ${KOREAN_FONT}`;
  ctx.fillStyle = "#2b241b";
  ctx.fillText(titleKo.slice(0, 3), 256, 198);

  ctx.font = `600 15px ${SERIF_FONT}`;
  ctx.fillStyle = "rgba(70,52,30,0.78)";
  ctx.fillText("서사의 밤 · 나이트 라이브러리", 256, 298);

  for (let i = 0; i < 11; i++) {
    const w = i % 4 === 3 ? 250 : 370 - ((i * 61) % 80);
    ctx.fillStyle = "rgba(45,35,24,0.52)";
    ctx.fillRect(68, 338 + i * 21, w, 4);
    if (i % 3 !== 2) ctx.fillRect(68, 348 + i * 21, Math.max(120, w - 34), 2);
  }

  // Vermilion seal stamp
  ctx.fillStyle = "#b84c3c";
  ctx.fillRect(398, 538, 36, 36);
  ctx.strokeStyle = "#f4ead8";
  ctx.lineWidth = 2;
  ctx.strokeRect(403, 543, 26, 26);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeBookCoverTexture(book: BookSpec): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 700;
  const ctx = c.getContext("2d")!;
  const palettes: Record<string, [string, string, string]> = {
    vegetarian: ["#e8e4d8", "#173d2c", "#62b47b"],
    farewell: ["#17233e", "#f1f5fb", "#e6a07a"],
    summer: ["#223549", "#f5d7a1", "#f09d5b"],
    outside: ["#f4e6cc", "#243d5a", "#de7455"],
  };
  const [bg, fg, accent] = palettes[book.id] ?? [book.secondaryColor, "#f7f1e3", book.color];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 700);

  // Decorative cover illustration per world
  ctx.save();
  ctx.translate(256, 330);
  if (book.id === "vegetarian") {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 170);
    ctx.quadraticCurveTo(-18, 30, 10, -150);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const y = 110 - i * 46;
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(dir * 56, y - 12, 58, 22, dir * -0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (book.id === "farewell") {
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 5;
    for (let a = 0; a < 6; a++) {
      ctx.save();
      ctx.rotate((a * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -145);
      ctx.moveTo(0, -80);
      ctx.lineTo(-28, -108);
      ctx.moveTo(0, -80);
      ctx.lineTo(28, -108);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, 130, 22, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (book.id === "summer") {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(-180, 90);
    ctx.bezierCurveTo(-40, 30, 50, -50, 175, -120);
    ctx.stroke();
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo(-170 + i * 34, -100 + ((i * 37) % 180));
      ctx.lineTo(-186 + i * 34, -42 + ((i * 37) % 180));
      ctx.stroke();
    }
  } else {
    const motif = book.coverMotif ?? "moon";
    ctx.strokeStyle = accent;
    ctx.fillStyle = accent;
    ctx.lineWidth = 7;
    ctx.globalAlpha = 0.92;
    if (motif === "moon") {
      ctx.beginPath();
      ctx.arc(0, -20, 96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(22, -32, 78, 0, Math.PI * 2);
      ctx.globalAlpha = 0.32;
      ctx.fill();
    } else if (motif === "lotus") {
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        ctx.beginPath();
        ctx.ellipse(0, -62, 26, 64, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
    } else if (motif === "cloud") {
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(i * 46, Math.abs(i) * 16 - 20, 44 - Math.abs(i) * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (motif === "gate") {
      ctx.strokeRect(-110, -90, 220, 170);
      ctx.beginPath();
      ctx.moveTo(-135, -90);
      ctx.lineTo(0, -150);
      ctx.lineTo(135, -90);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 80, 42, Math.PI, 0);
      ctx.stroke();
    } else if (motif === "train") {
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 32, -110);
        ctx.lineTo(i * 32, 100);
        ctx.stroke();
      }
      for (let y = -100; y <= 100; y += 28) {
        ctx.fillRect(-160, y, 320, 6);
      }
    } else if (motif === "spiral") {
      ctx.beginPath();
      for (let t = 0; t < Math.PI * 8; t += 0.08) {
        const r = 5 + t * 5.2;
        const x = Math.cos(t) * r;
        const y = Math.sin(t) * r;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (motif === "flower") {
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 52, Math.sin(a) * 52, 42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
    } else if (motif === "star") {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 120 : 50;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (motif === "field") {
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 30, 100);
        ctx.quadraticCurveTo(i * 30 + 12, 0, i * 26, -80);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(i * 26, -82, 10, 26, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (motif === "rain") {
      ctx.beginPath();
      ctx.arc(0, -10, 110, Math.PI, 0);
      ctx.closePath();
      ctx.stroke();
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 36, 30 + (i % 2) * 14);
        ctx.lineTo(i * 36 - 14, 78 + (i % 2) * 14);
        ctx.stroke();
      }
    } else if (motif === "pillar") {
      for (const x of [-90, 0, 90]) {
        ctx.fillRect(x - 18, -110, 36, 200);
        ctx.fillRect(x - 30, -126, 60, 16);
      }
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, 76, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  ctx.strokeStyle = fg;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 464, 652);
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.fillStyle = fg;
  ctx.font = `500 28px ${SERIF_FONT}`;
  ctx.fillText(`${book.author}  ${book.authorKo}`, 256, 82);

  ctx.font = `700 52px ${KOREAN_FONT}`;
  const titleKo = book.titleKo;
  if (titleKo.length > 6) {
    ctx.fillText(titleKo.slice(0, Math.ceil(titleKo.length / 2)), 256, 546);
    ctx.fillText(titleKo.slice(Math.ceil(titleKo.length / 2)), 256, 606);
  } else {
    ctx.fillText(titleKo, 256, 556);
  }
  ctx.font = `600 28px ${SERIF_FONT}`;
  ctx.fillText(`《${book.title}》`, 256, 648);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeLabelSprite(title: string, sub = "", color = "#ffffff", bg = "rgba(10,16,26,0.72)", scale = 1): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = sub ? 180 : 128;
  const ctx = c.getContext("2d")!;
  const r = 28;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(8, 8, c.width - 16, c.height - 16, r);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Lighten dark accent colors so title text always reads crisply on dark pills
  let fg = color;
  const mHex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (mHex) {
    const n = parseInt(mHex[1], 16);
    const r0 = (n >> 16) & 255, g0 = (n >> 8) & 255, b0 = n & 255;
    const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    if (lum < 165) {
      const t = Math.min(1, (195 - lum) / Math.max(1, 235 - lum));
      const r1 = Math.round(r0 + (255 - r0) * t);
      const g1 = Math.round(g0 + (232 - g0) * t);
      const b1 = Math.round(b0 + (188 - b0) * t);
      fg = `rgb(${r1},${g1},${b1})`;
    }
  }
  ctx.textAlign = "center";
  const fitFont = (text: string, weight: string, basePx: number, fontFam: string, maxW: number) => {
    let px = basePx;
    while (px > 20) {
      ctx.font = `${weight} ${px}px ${fontFam}`;
      if (ctx.measureText(text).width <= maxW) break;
      px -= 2;
    }
  };
  fitFont(title, "700", sub ? 54 : 58, `${KOREAN_FONT}, ${SERIF_FONT}`, 560);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(6,10,18,0.55)";
  ctx.strokeText(title, 320, sub ? 84 : 82);
  ctx.fillStyle = fg;
  ctx.fillText(title, 320, sub ? 84 : 82);
  if (sub) {
    fitFont(sub, "400", 30, `${SERIF_FONT}`, 566);
    ctx.fillStyle = "rgba(244,238,224,0.88)";
    ctx.fillText(sub, 320, 138);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 20;
  sprite.scale.set(6.4 * scale, (sub ? 1.8 : 1.28) * scale, 1);
  return sprite;
}

export function makeSignTexture(text: string, fg: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.font = `700 86px ${KOREAN_FONT}`;
  ctx.fillText(text, 256, 130);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
