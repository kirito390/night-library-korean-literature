import { BOOKS, type BookId } from "./literature";
import type { BookmarkEntry } from "./save";

export type Axis = "生长" | "守护" | "凝视";

export interface ProfileBookmarkItem {
  bookId: BookId;
  title: string;
  author: string;
  word: string;
  wordRoman: string;
  color: string;
  choiceIndex: number;
  inscription: string;
  axis: Axis;
  foil: boolean;
  earnedAt: string;
}

export interface ReaderProfile {
  title: string;
  desc: string;
  counts: Record<Axis, number>;
  dominantAxis: Axis;
  routeOrder: BookId[];
  foilCount: number;
  bookmarkCount: number;
  echoTotal: number;
  items: ProfileBookmarkItem[];
}

export function computeProfile(
  bookmarks: Partial<Record<BookId, BookmarkEntry>>,
  bookProgress?: Record<BookId, { echoes: number[] }>,
): ReaderProfile {
  const counts: Record<Axis, number> = { 生长: 0, 守护: 0, 凝视: 0 };
  let foilCount = 0;
  let bookmarkCount = 0;
  for (const b of BOOKS) {
    const bm = bookmarks[b.id];
    if (bm) {
      counts[bm.axis]++;
      bookmarkCount++;
      if (bm.foil) foilCount++;
    }
  }

  const ordered: [Axis, number][] = (["生长", "守护", "凝视"] as Axis[])
    .map((ax) => [ax, counts[ax]] as [Axis, number])
    .sort((a, b) => b[1] - a[1]);
  const [topAx, topVal] = ordered[0];
  const [secondAx, secondVal] = ordered[1];
  const thirdVal = ordered[2][1];

  let title = "初启封的夜读者";
  let desc = "书架上的四盏灯刚刚亮起。去翻开任意一本书，把你喜欢的句子夹进书里，这里会记录你独特的阅读目光。";

  if (bookmarkCount > 0) {
    if (topVal === thirdVal) {
      title = "温柔的守夜人";
      desc = "你的选择均匀地落在生长、守护与凝视三种目光之间——既不把世界让给寒冷，也不急着替谁规定光应该是什么颜色。";
    } else if (topVal === secondVal) {
      const has = (a: Axis, b: Axis) => (topAx === a || secondAx === a) && (topAx === b || secondAx === b);
      if (has("生长", "守护")) {
        title = "留灯的拓荒者";
        desc = "你既愿意为微小的生命推开裂缝，又愿意在风雪里替后来的人留下一盏灯。生长与守护在你这里从来不是两件事。";
      } else if (has("生长", "凝视")) {
        title = "向光的见证者";
        desc = "你相信生命总要朝光的方向伸展，但前提是先有人肯停下来、耐心地看见它本来的样子。";
      } else {
        title = "守灯的见证者";
        desc = "你不急着用口号覆盖伤口：先长久地凝视一个人的处境，再为他留一把伞、一碗热水和一句没有被催促的话。";
      }
    } else if (topAx === "生长") {
      title = "向光的拓荒者";
      desc = "你更容易在裂缝、边缘与变化里读到自由：即使环境没有改变，生命仍能找到自己的方向。";
    } else if (topAx === "守护") {
      title = "留灯的人";
      desc = "你相信微小的照料比宏大的结论更能抵抗寒冷——一盏灯、一碗热水、一把替人撑开的伞。";
    } else {
      title = "安静的见证者";
      desc = "你愿意不急着解释和评判，先长久地注视一个人的处境，替没有说出口的名字留一个位置。";
    }
  }

  const orderedRoutes: Record<Axis, BookId[]> = {
    生长: ["vegetarian", "summer", "outside", "farewell"],
    守护: ["farewell", "summer", "outside", "vegetarian"],
    凝视: ["vegetarian", "farewell", "summer", "outside"],
  };

  const items: ProfileBookmarkItem[] = [];
  for (const b of BOOKS) {
    const bm = bookmarks[b.id];
    if (bm) {
      items.push({
        bookId: b.id,
        title: b.title,
        author: b.author,
        word: b.word,
        wordRoman: b.wordRoman,
        color: b.color,
        choiceIndex: bm.choiceIndex,
        inscription: bm.inscription,
        axis: bm.axis,
        foil: bm.foil,
        earnedAt: bm.earnedAt,
      });
    }
  }

  let echoTotal = 0;
  if (bookProgress) {
    for (const b of BOOKS) echoTotal += bookProgress[b.id]?.echoes.length ?? 0;
  } else {
    echoTotal = items.filter((i) => i.foil).length * 3;
  }

  return {
    title,
    desc,
    counts,
    dominantAxis: topAx,
    routeOrder: orderedRoutes[topAx],
    foilCount,
    bookmarkCount,
    echoTotal,
    items,
  };
}
