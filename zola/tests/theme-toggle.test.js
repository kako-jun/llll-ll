import { describe, it, expect, afterEach, vi } from "vitest";
// theme-toggle.js は island（module.exports ガード）。純粋ロジックだけ検証する（#9）。
// DOM 配線の IIFE は jsdom 下でも `.theme-toggle` が無ければ無害に終わる。
import { resolveTheme, nextTheme, bbsThemeFor, STORAGE_KEY } from "../static/js/theme-toggle.js";

describe("resolveTheme", () => {
  // #60: OS の prefers-color-scheme には追従しない。保存が 'light' のときだけライト、それ以外は既定ダーク。
  it("保存値が 'light' のときだけライト", () => {
    expect(resolveTheme("light")).toBe("light");
  });

  it("保存値が 'dark' ならダーク", () => {
    expect(resolveTheme("dark")).toBe("dark");
  });

  it("保存値が無ければ既定ダーク（OS 追従しない・#60）", () => {
    expect(resolveTheme(null)).toBe("dark");
    expect(resolveTheme(undefined)).toBe("dark");
  });

  it("不正な保存値は既定ダーク", () => {
    expect(resolveTheme("")).toBe("dark");
    expect(resolveTheme("sepia")).toBe("dark");
  });
});

describe("nextTheme", () => {
  it("light ↔ dark を反転", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
  });
});

describe("bbsThemeFor", () => {
  it("ライト=light / ダーク=retro（kako-jun: BBS もライト時はライトに）", () => {
    expect(bbsThemeFor("light")).toBe("light");
    expect(bbsThemeFor("dark")).toBe("retro");
  });
});

describe("STORAGE_KEY", () => {
  it("localStorage キーは llll-ll（_theme.html の no-flash・prefs.js と一致）", () => {
    expect(STORAGE_KEY).toBe("llll-ll");
  });
});

// DOM 配線（#82）: 実際の prefs.js を読み込み、クリック → localStorage 'llll-ll' の JSON を検証する（モックしない）。
describe("トグル配線 (jsdom + 実 prefs.js)", () => {
  async function setup(initial) {
    document.documentElement.removeAttribute("data-theme");
    document.body.innerHTML = '<button class="theme-toggle" aria-pressed="false"></button>';
    const map = new Map();
    if (initial !== undefined) map.set("llll-ll", initial);
    vi.stubGlobal("localStorage", {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
    });
    vi.resetModules();
    await import("../static/js/prefs.js");
    await import("../static/js/theme-toggle.js");
    return map;
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-theme");
  });

  it("クリックで theme が llll-ll の JSON に保存され、他方（lang）は残る", async () => {
    const map = await setup('{"lang":"ja"}');
    const btn = document.querySelector(".theme-toggle");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    btn.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(JSON.parse(map.get("llll-ll"))).toEqual({ lang: "ja", theme: "light" });
    btn.click();
    expect(JSON.parse(map.get("llll-ll"))).toEqual({ lang: "ja", theme: "dark" });
  });

  it("保存済みテーマ（light）が初期表示に適用される（書き込みはしない）", async () => {
    const map = await setup('{"theme":"light"}');
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(document.querySelector(".theme-toggle").getAttribute("aria-pressed")).toBe("true");
    expect(map.get("llll-ll")).toBe('{"theme":"light"}');
  });

  it("破損 JSON でも既定ダークで動き、クリックで有効な JSON になる", async () => {
    const map = await setup("{oops");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    document.querySelector(".theme-toggle").click();
    expect(JSON.parse(map.get("llll-ll"))).toEqual({ theme: "light" });
  });
});
