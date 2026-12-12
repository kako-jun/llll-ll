import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ランディング（#78）のテンプレ契約。
// - ソース検査: index.html のモーダル導線アンカーと app.html のランディング節の置き場所・ガードを
//   readFileSync で粗く固定する（lang-redirect.test.js / blog-infra.test.js の作法。書式には寄せない）。
// - 実ビルド検査: テンプレは zola でしかレンダリングできないので、app-blog-links.test.js と同じく
//   実ビルド出力を検査する（zola が無い環境では skip）。

const __dirname = dirname(fileURLToPath(import.meta.url));
const zolaRoot = join(__dirname, "..");
const src = (rel) => readFileSync(join(zolaRoot, rel), "utf8");

const indexHtml = src("templates/index.html");
const appHtml = src("templates/app.html");
const config = src("config.toml");
const products = JSON.parse(src("data/products.json"));

/** config.toml の指定セクションから key = "value" の値を1つ取り出す（簡易パース）。 */
function translationValue(toml, header, key) {
  let inSection = false;
  for (const raw of toml.split(/\r?\n/)) {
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
const trans = (lang, key) =>
  translationValue(
    config,
    lang === "en" ? "[translations]" : `[languages.${lang}.translations]`,
    key
  );

describe("index.html のモーダル導線アンカー（#78・ソース）", () => {
  it(".modal-landing 要素はちょうど1つ", () => {
    expect(indexHtml.match(/class="modal-landing"/g) || []).toHaveLength(1);
  });

  it(".modal の中で .modal-body の後ろにある", () => {
    const modalIdx = indexHtml.indexOf('class="modal"');
    const bodyIdx = indexHtml.indexOf('class="modal-body"');
    const landingIdx = indexHtml.indexOf('class="modal-landing"');
    expect(modalIdx).toBeGreaterThanOrEqual(0);
    expect(bodyIdx).toBeGreaterThan(modalIdx);
    expect(landingIdx).toBeGreaterThan(bodyIdx);
  });

  it("静的 markup で hidden を持ち、ラベルは trans(key=\"modal_landing\") で出す", () => {
    const tag = indexHtml.match(/<a class="modal-landing"[^>]*>/);
    expect(tag).not.toBeNull();
    expect(tag[0]).toMatch(/\bhidden\b/);
    const after = indexHtml.slice(indexHtml.indexOf('class="modal-landing"'), indexHtml.indexOf('class="modal-landing"') + 200);
    expect(after).toContain('trans(key="modal_landing"');
  });

  it("CSS に .modal-landing[hidden] { display: none } がある（display:block に hidden を効かせる）", () => {
    expect(indexHtml).toMatch(/\.modal-landing\[hidden\]\s*\{\s*display:\s*none/);
  });
});

describe("app.html のランディング節（#78・ソース）", () => {
  const guardIdx = appHtml.indexOf("app.landing[lang]");
  const firstSectionIdx = appHtml.indexOf('<section class="panel app-landing">');

  it("ランディング節は app.landing[lang] でガードされている", () => {
    expect(appHtml).toMatch(/\{%\s*if app and app\.landing and app\.landing\[lang\]\s*%\}/);
    expect(guardIdx).toBeGreaterThanOrEqual(0);
    expect(firstSectionIdx).toBeGreaterThan(guardIdx);
  });

  it(".app-landing の markup は .app-detail の <main> を閉じた後ろにある（ネストしない）", () => {
    const mainCloseIdx = appHtml.indexOf("</main>");
    expect(mainCloseIdx).toBeGreaterThanOrEqual(0);
    expect(firstSectionIdx).toBeGreaterThan(mainCloseIdx);
  });

  it("デモ節と最下部 CTA はガードの中でそれぞれ {% if app.demoUrl %} に包まれている", () => {
    const demoIfIdxs = [...appHtml.matchAll(/\{% if app\.demoUrl %\}/g)]
      .map((m) => m.index)
      .filter((i) => i > guardIdx);
    expect(demoIfIdxs.length).toBeGreaterThanOrEqual(2);
    // 1つ目はデモ節（landing_demo）より前、2つ目は CTA（.landing-cta）より前。
    expect(demoIfIdxs[0]).toBeLessThan(appHtml.indexOf('trans(key="landing_demo"', guardIdx));
    expect(demoIfIdxs[1]).toBeLessThan(appHtml.indexOf('class="landing-cta"'));
    expect(demoIfIdxs[1]).toBeGreaterThan(demoIfIdxs[0]);
  });
});

// ── 実ビルド検査（zola が無い環境では skip・app-blog-links.test.js と同じガード）──
const hasZola =
  spawnSync("zola", ["--version"]).status === 0 &&
  existsSync(join(zolaRoot, "themes/avel/theme.toml"));

const landingApps = products.filter((p) => p.landing && !p.draft);
const prefix = { en: "", ja: "ja/", zh: "zh/", es: "es/" };

describe.skipIf(!hasZola)("ランディング節（実ビルド）", () => {
  let work;
  let out;
  const html = (rel) => readFileSync(join(out, rel), "utf8");
  const page = (lang, id) =>
    new DOMParser().parseFromString(html(`${prefix[lang]}apps/${id}/index.html`), "text/html");

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), "llll-landing-"));
    for (const d of ["content", "data", "templates"]) cpSync(join(zolaRoot, d), join(work, d), { recursive: true });
    cpSync(join(zolaRoot, "config.toml"), join(work, "config.toml"));
    for (const d of ["static", "themes"]) symlinkSync(join(zolaRoot, d), join(work, d));
    out = join(work, "public");
    const r = spawnSync("zola", ["build", "-o", out], { cwd: work, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
  }, 120000);

  afterAll(() => {
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it("ja: ランディング4アプリに節が はじめかた → デモ → 特徴 → FAQ → CTA の順で出て、中身が products.json の verbatim", () => {
    expect(landingApps.map((p) => p.id).sort()).toEqual(["3min", "agasteer", "hanoba", "sasso"]);
    for (const app of landingApps) {
      const doc = page("ja", app.id);
      const panels = [...doc.querySelectorAll(".app-landing")];
      expect(
        panels.map((p) => p.querySelector(".label")?.textContent.trim()),
        app.id
      ).toEqual([
        trans("ja", "landing_start"),
        trans("ja", "landing_demo"),
        trans("ja", "landing_features"),
        trans("ja", "landing_faq"),
      ]);

      // products.json の文言がそのまま出ている（ステップ・特徴・FAQ）。
      const ja = app.landing.ja;
      const text = doc.body.textContent;
      expect(text, `${app.id} start.title`).toContain(ja.start.title);
      for (const step of ja.start.steps) {
        const parts = typeof step === "string" ? [step] : [step.text, step.code].filter(Boolean);
        for (const part of parts) expect(text, `${app.id} step`).toContain(part);
      }
      for (const f of ja.features) {
        expect(text, `${app.id} feature.title`).toContain(f.title);
        expect(text, `${app.id} feature.body`).toContain(f.body);
      }
      for (const item of ja.faq) {
        expect(text, `${app.id} faq.q`).toContain(item.q);
        expect(text, `${app.id} faq.a`).toContain(item.a);
      }

      // 最下部 CTA: demoUrl への別タブリンクで、ラベルは landing_launch。節の後ろにある。
      const cta = doc.querySelector("a.landing-cta");
      expect(cta, app.id).not.toBeNull();
      expect(cta.getAttribute("href")).toBe(app.demoUrl);
      expect(cta.getAttribute("target")).toBe("_blank");
      expect(cta.getAttribute("rel")).toContain("noopener");
      expect(cta.textContent).toContain(trans("ja", "landing_launch"));
      // DOCUMENT_POSITION_FOLLOWING = 4
      expect(panels[panels.length - 1].compareDocumentPosition(cta) & 4, app.id).toBeTruthy();
    }
  });

  it("ja: agasteer の {text, code} ステップは はじめかた節の中で <code> として描かれる", () => {
    const doc = page("ja", "agasteer");
    const startPanel = doc.querySelector(".app-landing");
    expect(startPanel).not.toBeNull();
    const code = startPanel.querySelector(".landing-steps code");
    expect(code).not.toBeNull();
    expect(code.textContent).toBe("https://github.com/ユーザー名/リポジトリ名");
    // コードはそのステップの <li> の中にある（テキストと一緒に出る）。
    expect(code.closest("li")).not.toBeNull();
    expect(code.closest("li").textContent).toContain(
      "右上の歯車（設定）を開き、リポジトリURLとトークンを入力して「テスト接続」で接続を確認する"
    );
  });

  it("en/zh/es: ランディング4アプリでも .app-landing は出ない（landing は ja だけ）", () => {
    for (const lang of ["en", "zh", "es"]) {
      for (const app of landingApps) {
        expect(page(lang, app.id).querySelectorAll(".app-landing").length, `${lang}/${app.id}`).toBe(0);
      }
    }
  });

  it("ja: demoUrl はあるが landing の無いアプリ（mypace）には節も CTA も出ない", () => {
    const mypace = products.find((p) => p.id === "mypace");
    expect(mypace.demoUrl).toBeTruthy();
    expect(mypace.landing).toBeUndefined();
    const doc = page("ja", "mypace");
    expect(doc.querySelectorAll(".app-landing").length).toBe(0);
    expect(doc.querySelector(".landing-cta")).toBeNull();
  });

  it("ビルド済みランディングページで .app-landing は .app-detail の外・後ろにある", () => {
    for (const app of landingApps) {
      const doc = page("ja", app.id);
      expect(doc.querySelector(".app-detail .app-landing"), app.id).toBeNull();
      const detail = doc.querySelector(".app-detail");
      const firstLanding = doc.querySelector(".app-landing");
      expect(detail, app.id).not.toBeNull();
      expect(firstLanding, app.id).not.toBeNull();
      // DOCUMENT_POSITION_FOLLOWING = 4
      expect(detail.compareDocumentPosition(firstLanding) & 4, app.id).toBeTruthy();
    }
  });

  it("全言語のトップに .modal-landing アンカー（hidden・その言語のラベル）がある", () => {
    for (const lang of ["en", "ja", "zh", "es"]) {
      const doc = new DOMParser().parseFromString(html(`${prefix[lang]}index.html`), "text/html");
      const anchor = doc.querySelector("a.modal-landing");
      expect(anchor, lang).not.toBeNull();
      expect(anchor.hidden, lang).toBe(true);
      expect(anchor.textContent.trim(), lang).toBe(trans(lang, "modal_landing"));
    }
  });
});
