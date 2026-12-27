import { BOOKS, type BookId } from "../literature";
import encyKo from "./encyclopedia_ko.json";
import workNotes from "./workNotes.json";
import authorMetaZh from "./authorMetaZh.json";
import poemsJson from "./poemsData.json";

export interface AtlasWork {
  titleKo: string;
  titleZh: string;
  titleEn: string;
  year: string;
  genre: string;
  note: string;
  summaryEn: string;
  subjectTheme: string;
  mainCharacters: string;
  publisher: string;
  detailUrl: string;
  encycloUrl: string;
  bookId: BookId | null;
  poemId: string | null;
}

export interface AtlasAuthor {
  slug: string;
  nameKo: string;
  nameZh: string;
  birth: string;
  death: string;
  yearsLabel: string;
  occupation: string;
  bio: string;
  craft: string;
  awards: string[];
  url: string;
  encycloUrl: string;
  sourceName: string;
  eraKey: string;
  eraLabel: string;
  works: AtlasWork[];
}

export const ATLAS_ERAS: { key: string; label: string }[] = [
  { key: "all", label: "全部时代" },
  { key: "contemporary_main", label: "韩江与金爱烂" },
  { key: "classical", label: "古典与朝鲜实学" },
  { key: "opening", label: "开化与近代小说" },
  { key: "colonial", label: "殖民时期诗歌与现代主义" },
  { key: "postwar", label: "战后·分断与工业化" },
  { key: "contemporary", label: "当代多元群像" },
];

const CLASSICAL_SLUGS = new Set([
  "choi_chi_won", "kim_bu_sik", "il_yeon", "yi_gyu_bo", "choi_ja", "kim_si_seup", "heo_gyun",
  "heo_nanseolheon", "bak_ji_won", "yi_su_gwang", "yi_deok_mu", "kim_man_jung", "jeong_yak_yong",
  "jeong_mong_ju", "seol_chong", "anon_classical",
]);
const OPENING_SLUGS = new Set([
  "yi_gwang_su", "choi_nam_seon", "kim_dong_in", "yeom_sang_seop", "hyeon_jin_geon", "na_do_hyang",
  "chae_man_sik", "gang_gyeong_ae", "choi_seo_hae", "gye_yong_muk",
]);
const COLONIAL_SLUGS = new Set([
  "yi_sang", "kim_so_wol", "han_yong_un", "yun_dong_ju", "yi_yuk_sa", "yi_sang_hwa", "baek_seok",
  "jeong_ji_yong", "yi_hyo_seok", "seo_jeong_ju", "yu_chi_hwan", "kim_young_rang",
]);
const POSTWAR_SLUGS = new Set([
  "hwang_sun_won", "kim_dong_ni", "oh_yeong_su_pool", "son_chang_seop", "bak_gyeong_li", "choi_in_hun",
  "yi_cheong_jun", "jo_se_hui", "hwang_seok_yeong", "yi_mun_yeol", "jo_jeong_rae", "kim_won_il",
  "kim_seung_ok", "kim_su_yeong", "shin_dong_yeop", "go_eun", "lee_moonyeol_alt", "bak_wan_seo",
]);

function eraOfSlug(slug: string): string {
  if (slug === "han_kang" || slug === "kim_ae_ran") return "contemporary_main";
  if (CLASSICAL_SLUGS.has(slug)) return "classical";
  if (OPENING_SLUGS.has(slug)) return "opening";
  if (COLONIAL_SLUGS.has(slug)) return "colonial";
  if (POSTWAR_SLUGS.has(slug)) return "postwar";
  return "contemporary";
}

function eraLabelOf(key: string): string {
  return ATLAS_ERAS.find((e) => e.key === key)?.label ?? "当代多元群像";
}

type NoteEntry = { titleZh: string; genre: string; note: string };
const NOTES_MAP = workNotes as unknown as Record<string, NoteEntry>;
const META_MAP = authorMetaZh as unknown as Record<string, { bio: string; craft: string; awards: string[] }>;

const VALID_BOOK_IDS = new Set<string>(BOOKS.map((b) => b.id));

function buildAuthor(raw: (typeof encyKo.authors)[number]): AtlasAuthor {
  const meta = META_MAP[raw.slug] ?? { bio: "", craft: "", awards: [] };
  const eraKey = eraOfSlug(raw.slug);
  const works: AtlasWork[] = raw.works.map((w) => {
    const key = `${raw.slug}:${w.titleKo}`;
    const n = NOTES_MAP[key];
    let bookId: BookId | null = null;
    if (w.bookId && VALID_BOOK_IDS.has(w.bookId)) bookId = w.bookId as BookId;
    else bookId = BOOKS.find((b) => b.titleKo === w.titleKo)?.id ?? null;
    const poemId = w.poemId ?? poemsJson.poems.find((p) => p.titleKo === w.titleKo)?.id ?? null;
    return {
      titleKo: w.titleKo,
      titleZh: n?.titleZh ?? "",
      titleEn: w.titleEn || "",
      year: w.year || "",
      genre: n?.genre || w.genre || "文学作品",
      note: n?.note || "",
      summaryEn: w.summaryEn || "",
      subjectTheme: w.subjectTheme || "",
      mainCharacters: w.mainCharacters || "",
      publisher: w.publisher || "",
      detailUrl: w.detailUrl || "",
      encycloUrl: w.encyUrl || "",
      bookId,
      poemId,
    };
  });
  return {
    slug: raw.slug,
    nameKo: raw.nameKo,
    nameZh: raw.nameZh,
    birth: raw.birth || "",
    death: raw.death || "",
    yearsLabel: raw.birth ? (raw.death ? `${raw.birth}–${raw.death}` : `${raw.birth}–`) : raw.death ? `–${raw.death}` : "",
    occupation: raw.occupation || "",
    bio: meta.bio,
    craft: meta.craft,
    awards: meta.awards || [],
    url: raw.url,
    encycloUrl: raw.encyUrl || "",
    sourceName: Array.from(new Set((raw.sourceName || "").split(" · ").filter(Boolean))).join(" · "),
    eraKey,
    eraLabel: eraLabelOf(eraKey),
    works,
  };
}

const ERA_ORDER = ["contemporary_main", "classical", "opening", "colonial", "postwar", "contemporary"];

export const ATLAS_AUTHORS: AtlasAuthor[] = encyKo.authors
  .map(buildAuthor)
  .sort((a, b) => {
    if (a.slug === "han_kang") return -1;
    if (b.slug === "han_kang") return 1;
    if (a.slug === "kim_ae_ran") return -1;
    if (b.slug === "kim_ae_ran") return 1;
    const ea = ERA_ORDER.indexOf(a.eraKey);
    const eb = ERA_ORDER.indexOf(b.eraKey);
    if (ea !== eb) return ea - eb;
    const ya = parseInt(a.birth || "9999", 10);
    const yb = parseInt(b.birth || "9999", 10);
    return ya - yb;
  });

export const ATLAS_WORK_COUNT = ATLAS_AUTHORS.reduce((n, a) => n + a.works.length, 0);
export const ATLAS_POEMS = poemsJson.poems;
export type PoemItem = (typeof poemsJson.poems)[number];

/** Public-domain poems linked to an author (by Korean author name, work poemId, or bookLink). */
export function poemsForAuthor(a: AtlasAuthor): PoemItem[] {
  const out: PoemItem[] = [];
  for (const p of poemsJson.poems) {
    if (p.authorKo === a.nameKo || a.works.some((w) => w.poemId === p.id || (w.bookId && w.bookId === p.bookLink))) {
      if (!out.some((x) => x.id === p.id)) out.push(p);
    }
  }
  return out;
}

export function poemsForBook(bookId: BookId): PoemItem[] {
  return poemsJson.poems.filter((p) => p.bookLink === bookId);
}
