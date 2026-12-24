import { expect, test } from "vitest";
import { findLinks } from "./findlinks";

const labels = (text: string) => findLinks(text).map((l) => l.label);

test("finds links and leaves out the punctuation around them", () => {
  expect(labels("題目在 https://a.edu/view.php?id=1&x=2。\n參考（https://zh.wikipedia.org/wiki/積分），先看")).toEqual(["https://a.edu/view.php?id=1&x=2", "https://zh.wikipedia.org/wiki/積分"]);
  expect(labels("See https://a.com/b. Or (http://c.com/d), ok?")).toEqual(["https://a.com/b", "http://c.com/d"]);
  expect(labels("https://en.wikipedia.org/wiki/Set_(mathematics)")).toEqual(["https://en.wikipedia.org/wiki/Set_(mathematics)"]);
});

test("only http and https, no duplicates, nothing broken", () => {
  expect(labels("javascript:alert(1) file:///c:/x ftp://a.com a.com")).toEqual([]);
  expect(labels("https://a.com https://a.com/")).toHaveLength(1);
  expect(labels("https:// http://...")).toEqual([]);
});

test("shows where a misleading link really goes", () => {
  expect(findLinks("https://google.com@evil.com/x")[0]).toEqual({ url: "https://google.com@evil.com/x", label: "https://google.com@evil.com/x" });
  expect(findLinks("https://аpple.com/")[0].label).toMatch(/^https:\/\/xn--/);
});
