import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// config.toml の翻訳キー網羅。Zola は欠落キーをエラーにせずキー名をそのまま素出しするため、
// en の [translations] にあるキーが ja/zh/es の [languages.xx.translations] に全て揃っているかを守る。
// （依存追加を避けるため簡易パース。値は見ず、各セクション内の `key = ...` の左辺だけ集める。）

const __dirname = dirname(fileURLToPath(import.meta.url));
const configPath = join(__dirname, "..", "config.toml");
const config = readFileSync(configPath, "utf8");

/** TOML 本文から、指定ヘッダ（[section]）直後〜次のヘッダ手前までのキー左辺集合を取り出す。 */
function translationKeys(toml, header) {
  const lines = toml.split(/\r?\n/);
  const keys = new Set();
  let inSection = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inSection = line === header;
      continue;
    }
    if (!inSection) continue;
    if (line === "" || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z0-9_]+)\s*=/);
    if (m) keys.add(m[1]);
  }
  return keys;
}

const baseKeys = translationKeys(config, "[translations]");

describe("config.toml translation key coverage", () => {
  it("既定言語(en) の [translations] にキーが存在する（パースの健全性）", () => {
    expect(baseKeys.size).toBeGreaterThan(0);
    // 代表キーが拾えていること。
    expect(baseKeys.has("welcome")).toBe(true);
  });

  for (const lang of ["ja", "zh", "es"]) {
    it(`${lang} は en の全翻訳キーを揃えている（欠落でキー名素出し事故を防ぐ）`, () => {
      const langKeys = translationKeys(config, `[languages.${lang}.translations]`);
      const missing = [...baseKeys].filter((k) => !langKeys.has(k));
      expect(missing).toEqual([]);
    });
  }

  // ランディング（#78）で足したキーは en と各言語の両方に明示的にあること
  // （全キー網羅テストの対象を #78 のキーにも固定する）。
  const landingKeys = [
    "landing_start",
    "landing_demo",
    "landing_features",
    "landing_faq",
    "landing_ref_label",
    "landing_ref_prefix",
    "landing_ref_suffix",
    "landing_ref_link_prefix",
    "landing_ref_link_suffix",
  ];

  it("ランディング用キー（#78）が en の [translations] に全てある", () => {
    const missing = landingKeys.filter((k) => !baseKeys.has(k));
    expect(missing).toEqual([]);
  });

  for (const lang of ["ja", "zh", "es"]) {
    it(`ランディング用キー（#78）が ${lang} の翻訳に全てある`, () => {
      const langKeys = translationKeys(config, `[languages.${lang}.translations]`);
      const missing = landingKeys.filter((k) => !langKeys.has(k));
      expect(missing).toEqual([]);
    });
  }

  it("modal_landing は全4言語から廃止済み（導線の文言は more 固定・#97）", () => {
    expect(baseKeys.has("modal_landing")).toBe(false);
    for (const lang of ["ja", "zh", "es"]) {
      expect(translationKeys(config, `[languages.${lang}.translations]`).has("modal_landing")).toBe(false);
    }
  });
});

// ギャラリー・動画・拡大表示（#96）で使うキーが全言語にある。
// Zola は欠落キーをエラーにせずキー名を素出しするため、非空の値まで見る。
describe("config.toml ギャラリー用翻訳キー（#96）", () => {
  const galleryKeys = ["video_play_aria", "lightbox_open_aria", "lightbox_aria", "modal_close_aria"];
  const sections = {
    en: "[translations]",
    ja: "[languages.ja.translations]",
    zh: "[languages.zh.translations]",
    es: "[languages.es.translations]",
  };

  function valueOf(header, key) {
    let inSection = false;
    for (const raw of config.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith("[")) {
        inSection = line === header;
        continue;
      }
      if (!inSection) continue;
      const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*"(.*)"\s*$/);
      if (m && m[1] === key) return m[2];
    }
    return null;
  }

  for (const [lang, header] of Object.entries(sections)) {
    it(`${lang}: ギャラリー用キーが全て非空で存在する`, () => {
      const empty = galleryKeys.filter((k) => !(valueOf(header, k) || "").trim());
      expect(empty).toEqual([]);
    });
  }

  it("テンプレが参照するキーは galleryKeys に含まれる（キー名の取り違え検知）", () => {
    const tpl = readFileSync(join(__dirname, "..", "templates/_app_gallery.html"), "utf8") +
      readFileSync(join(__dirname, "..", "templates/_gallery_js.html"), "utf8");
    for (const k of ["video_play_aria", "lightbox_open_aria", "lightbox_aria", "modal_close_aria"]) {
      expect(tpl, k).toContain(`trans(key='${k}'`);
    }
  });
});
