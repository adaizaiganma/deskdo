/** 滑過這麼遠再放開才算數 */
export const SWIPE_AT = 84;
/** 手指最多把那一列拉開這麼遠，過了 SWIPE_AT 之後越拉越緊 */
const MAX = 132;

/** 手指移動了 dx，那一列要移動多少 */
export function swipeOffset(dx: number): number {
  const far = Math.abs(dx);
  const x = far <= SWIPE_AT ? far : Math.min(MAX, SWIPE_AT + (far - SWIPE_AT) * 0.35);
  return Math.sign(dx) * x;
}

/** 這一次觸控是左右滑還是上下捲；移動得還不夠多時回傳 null */
export function swipeAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? "x" : "y";
}

/** 放開時要做的事：往右完成、往左延後 */
export function swipeAction(offset: number): "done" | "later" | null {
  if (Math.abs(offset) < SWIPE_AT) return null;
  return offset > 0 ? "done" : "later";
}
