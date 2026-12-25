import { expect, test } from "vitest";
import { SWIPE_AT, swipeAction, swipeAxis, swipeOffset } from "./swipe";

test("the row follows the finger, then resists", () => {
  expect(swipeOffset(-40)).toBe(-40);
  expect(swipeOffset(SWIPE_AT)).toBe(SWIPE_AT);
  expect(swipeOffset(SWIPE_AT + 20)).toBe(SWIPE_AT + 7);
  expect(swipeOffset(900)).toBe(132);
});

test("scrolling up and down never swipes", () => {
  expect(swipeAxis(4, 5)).toBeNull();
  expect(swipeAxis(12, 11)).toBe("y");
  expect(swipeAxis(-20, 6)).toBe("x");
});

test("a short swipe does nothing", () => {
  expect([80, 90, -90, 0].map(swipeAction)).toEqual([null, "done", "later", null]);
});
