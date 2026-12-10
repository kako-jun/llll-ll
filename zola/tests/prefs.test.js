import { describe, it, expect, vi } from "vitest";
import { readPrefs, writePref, PREFS_KEY } from "../static/js/prefs.js";

// localStorage の単一キー 'llll-ll'（JSON {theme, lang}）の読み書き（#82）。
function store(raw) {
  const map = new Map();
  if (raw !== undefined) map.set(PREFS_KEY, raw);
  return { getItem: vi.fn((k) => (map.has(k) ? map.get(k) : null)), setItem: vi.fn((k, v) => map.set(k, String(v))), _map: map };
}
const saved = (s) => JSON.parse(s._map.get(PREFS_KEY));

describe("readPrefs", () => {
  it("キーは llll-ll", () => expect(PREFS_KEY).toBe("llll-ll"));
  it("未設定は空", () => expect(readPrefs(store())).toEqual({}));
  it("両方保存", () => expect(readPrefs(store('{"theme":"light","lang":"ja"}'))).toEqual({ theme: "light", lang: "ja" }));
  it("片方だけ保存（theme のみ → lang は未設定、逆も同様）", () => {
    expect(readPrefs(store('{"theme":"dark"}'))).toEqual({ theme: "dark" });
    expect(readPrefs(store('{"lang":"es"}'))).toEqual({ lang: "es" });
  });
  it.each(["{not json", "", "null", "5", "[1]", '"x"', "true"])("破損・型違い %j は空", (raw) => {
    expect(readPrefs(store(raw))).toEqual({});
  });
  it("未知の値・型違いの項目だけ捨てる", () => {
    expect(readPrefs(store('{"theme":"sepia","lang":"ja"}'))).toEqual({ lang: "ja" });
    expect(readPrefs(store('{"theme":["light"],"lang":5}'))).toEqual({});
  });
  it("getItem が throw しても空（例外なし）", () => {
    const s = { getItem: () => { throw new Error("denied"); } };
    expect(readPrefs(s)).toEqual({});
  });
  it("旧キーは読まない", () => {
    const s = store();
    s._map.set("llll-theme", "light");
    s._map.set("llll-lang", "ja");
    expect(readPrefs(s)).toEqual({});
  });
});

describe("writePref", () => {
  it("片方を更新しても他方が残る", () => {
    const s = store('{"theme":"light","lang":"ja"}');
    writePref(s, "theme", "dark");
    expect(saved(s)).toEqual({ theme: "dark", lang: "ja" });
    writePref(s, "lang", "zh");
    expect(saved(s)).toEqual({ theme: "dark", lang: "zh" });
  });
  it("空の状態から書いても片方だけ（他方は未設定のまま）", () => {
    const s = store();
    writePref(s, "lang", "es");
    expect(saved(s)).toEqual({ lang: "es" });
  });
  it("破損 JSON の上に書いても落ちず、有効な JSON になる", () => {
    const s = store("{broken");
    expect(() => writePref(s, "theme", "light")).not.toThrow();
    expect(saved(s)).toEqual({ theme: "light" });
  });
  it("未知の値・項目は書かない", () => {
    const s = store('{"lang":"ja"}');
    writePref(s, "theme", "sepia");
    writePref(s, "foo", "x");
    writePref(s, "lang", "fr");
    expect(s.setItem).not.toHaveBeenCalled();
  });
  it("setItem が throw しても例外なし", () => {
    const s = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    expect(() => writePref(s, "theme", "dark")).not.toThrow();
  });
  it("旧キーを書かない・消さない", () => {
    const s = store();
    s._map.set("llll-theme", "light");
    writePref(s, "theme", "dark");
    expect([...s._map.keys()].sort()).toEqual(["llll-ll", "llll-theme"]);
  });
});
