import { copyText } from "./clipboard";
import { compareDue, monthDay } from "./dates";
import { plural, t } from "./i18n.svelte";
import { parseDue } from "./quickadd";
import { repeatWord } from "./repeatlabel";
import { toast } from "./toast.svelte";
import type { Todo } from "./types";

/**
 * 清單變成文字，一行一筆：「- [ ] 期中考 #微積分 @12/27 10:10 !」。
 * 用的就是快速新增的寫法，貼回快速新增（別台裝置、別人的 Deskdo）會變回一樣的待辦
 */
export function listText(todos: Todo[], today: string): string {
  const line = (x: Todo) => {
    // 只寫月日會被當成別年的（例如很久以前的）就寫完整的日期
    const short = x.due && monthDay(x.due, today);
    const day = short && parseDue(short, today) === x.due ? short : x.due;
    const due = !x.done && day ? `@${day}${x.dueTime ? ` ${x.dueTime}` : ""}` : "";
    const priority = x.done ? "" : { high: "!", low: "~", normal: "" }[x.priority];
    const repeat = !x.done && x.repeat ? `@${repeatWord(x.repeat)}` : "";
    return [x.done ? "- [x]" : "- [ ]", x.title, ...x.tags.map((g) => `#${g}`), due, repeat, priority].filter(Boolean).join(" ");
  };
  const open = todos.filter((x) => !x.done).sort(compareDue);
  return [...open, ...todos.filter((x) => x.done)].map(line).join("\n");
}

export async function copyList(todos: Todo[], today: string) {
  const n = todos.length;
  if (await copyText(listText(todos, today))) toast.show(t(`已複製 ${n} 項，可以貼到訊息或筆記裡`, `Copied ${plural(n, "to-do")}. Paste into a message or a note`));
  else toast.error(t("沒辦法複製", "Couldn't copy"));
}
