import type { Todo } from "./types";

/**
 * 搜尋待辦：用空白分開的每個詞都要出現在標題、備註或標籤裡（不分大小寫）。
 * 「#微積分」只找標籤，但標題或備註裡真的寫了「#3」時也找得到。空的搜尋什麼都符合。
 */
export function searcher(query: string): (t: Todo) => boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (t) =>
    words.every((word) => {
      const inTags = (s: string) => t.tags.some((tag) => tag.toLowerCase().includes(s));
      const inText = (s: string) => t.title.toLowerCase().includes(s) || !!t.note?.toLowerCase().includes(s);
      const tag = /^[#＃](.*)$/.exec(word);
      return inText(word) || inTags(word) || (!!tag && inTags(tag[1]));
    });
}
