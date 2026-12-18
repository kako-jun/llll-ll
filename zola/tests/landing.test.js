import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ランディング（#78）のテンプレ契約。
// 全面ティザー化のロールアウトで、公開済み25件は全て landing-<id>.ja.html のスタンドアロン・
// テンプレ（ja のみ・ファイルの有無で判定 #100）になり、chunkundo だけが landingWith で chillout.nvim のページを共有する。
// データ駆動の均一節（app.html の .app-landing）は汎用機構としてソースに残るが、
// landing データを持つアプリはもう無いので、実ビルドではどこにも出ないことを固定する.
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

  it("カードとモーダルのラベルは単一の more 定義を参照する（翻訳キーなし・#97）", () => {
    expect(indexHtml.match(/\{% set more_label = "more" %\}/g)).toHaveLength(1);
    const links = src("templates/_app_links.html");
    const card = links.match(/<a class="card-more"[^>]*>([^<]*)<\/a>/);
    expect(card?.[1]).toBe("{{ more_label }}");
    // open・repo と同じく別タブ（#147）
    // 属性の並び順に依存しないよう、タグを DOM として読んで属性値を検査する
    const cardTags = [...links.matchAll(/<a class="card-more"[^>]*>/g)];
    expect(cardTags.length).toBeGreaterThan(0);
    for (const [tag] of cardTags) {
      const el = new DOMParser().parseFromString(tag, "text/html").querySelector("a.card-more");
      expect(el).not.toBeNull();
      expect(el.getAttribute("target")).toBe("_blank");
      expect(el.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(indexHtml).toContain("card_more_href");
    expect(indexHtml).not.toMatch(/\.card-more\s*\{/); // 専用スタイルを持たない（repo と同じ素の文字リンク）
    const tag = indexHtml.match(/<a class="modal-landing"[^>]*>/);
    expect(tag).not.toBeNull();
    expect(tag[0]).toMatch(/\bhidden\b/);
    const modal = indexHtml.match(/<a class="modal-landing"[^>]*>([^<]*)<\/a>/);
    expect(modal?.[1]).toBe(card?.[1]);
  });

  it("CSS に .modal-landing[hidden] { display: none } がある（display:block に hidden を効かせる）", () => {
    expect(indexHtml).toMatch(/\.modal-landing\[hidden\]\s*\{\s*display:\s*none/);
  });
});

describe("ランディング共通化の汎用性（#78・ソース）", () => {
  // app.html / app-popup.js は特定アプリ名をロジックに埋め込まない（landingWith は汎用フィールド）。
  // 両ファイルともコメントにはアプリ名が出るので、コメントを除いたコード側だけを見る。
  const stripTeraComments = (s) => s.replace(/\{#[\s\S]*?#\}/g, "");
  const stripJsComments = (s) =>
    s
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");

  it("app.html のロジック（コメント除く）に chunkundo / chillout の直書きは無い", () => {
    const code = stripTeraComments(appHtml);
    expect(code).not.toContain("chunkundo");
    expect(code).not.toContain("chillout");
  });

  it("app-popup.js のロジック（コメント除く）に chunkundo / chillout の直書きは無い", () => {
    const code = stripJsComments(src("static/js/app-popup.js"));
    expect(code).not.toContain("chunkundo");
    expect(code).not.toContain("chillout");
  });

  it("app-popup.js のロジック（コメント除く）に machigai-salad / diffx の直書きは無い（スタンドアロン判定はマーカー汎用）", () => {
    const code = stripJsComments(src("static/js/app-popup.js"));
    expect(code).not.toContain("machigai");
    expect(code).not.toContain("diffx");
    // スタンドアロン判定は meta マーカーだけに寄せる。
    expect(code).toContain('meta[name="x-standalone-landing"]');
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

  it("landingWith の統合先は p.id == app.landingWith で線形探索される", () => {
    expect(appHtml).toMatch(/p\.id == app\.landingWith/);
  });

  it(".app-landing-ref ポインタ節はちょうど1つで、</main> の後ろにあり、完全な条件でガードされ、href は nav_prefix + 統合先 id で組む", () => {
    const refIdx = appHtml.indexOf('<section class="panel app-landing-ref">');
    expect(appHtml.match(/<section class="panel app-landing-ref">/g) || []).toHaveLength(1);
    expect(refIdx).toBeGreaterThanOrEqual(0);
    // .app-detail の <main> を閉じた後ろ（ネストしない）。
    expect(refIdx).toBeGreaterThan(appHtml.indexOf("</main>"));
    // ガードは landingWith・統合先があり、統合先の表示言語 landing か（ja の）言語別の専用テンプレ（landing_target_standalone）が揃ったときだけ。
    expect(appHtml).toMatch(
      /\{%\s*if app and app\.landingWith and landing_target and \(\(landing_target\.landing and landing_target\.landing\[lang\]\) or landing_target_standalone\)\s*%\}/
    );
    expect(appHtml.indexOf("app.landingWith and landing_target")).toBeLessThan(refIdx);
    expect(appHtml).toContain('href="{{ nav_prefix | safe }}/apps/{{ app.landingWith }}/"');
  });

  it("デモ節はガードの中で {% if app.demoUrl %} に包まれている（最下部 CTA は #94 で廃止）", () => {
    const demoIfIdxs = [...appHtml.matchAll(/\{% if app\.demoUrl %\}/g)]
      .map((m) => m.index)
      .filter((i) => i > guardIdx);
    expect(demoIfIdxs.length).toBeGreaterThanOrEqual(1);
    expect(demoIfIdxs[0]).toBeLessThan(appHtml.indexOf('trans(key="landing_demo"', guardIdx));
    expect(appHtml).not.toContain("landing-cta");
  });
});

// ── 実ビルド検査（zola が無い環境では skip・app-blog-links.test.js と同じガード）──
const hasZola =
  spawnSync("zola", ["--version"]).status === 0 &&
  existsSync(join(zolaRoot, "themes/avel/theme.toml"));

const landingApps = products.filter((p) => p.landing && !p.draft);
const standaloneApps = products.filter(
  (p) => !p.draft && existsSync(join(zolaRoot, "templates", `landing-${p.id}.ja.html`))
);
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

  // ── スタンドアロン・ランディング（#78 全面ティザー化）──
  // 各アプリ固有デザインの印: 自前 CSS のカスタムプロパティと、そのアプリだけの文言。
  // どちらも生 HTML（<style> / <title> / 本文）に必ず残る文字列で固定する。
  const ownDesign = {
    "3min": ["--tm3-bg:", "営業カレンダーは、3分でできる"],
    agasteer: ["--ag-paper:", "ノートは、自分の GitHub にある"],
    "anomaly2-corona-road": ["--cr-bg:", "何も、起きていない"],
    avel: ["--av-bg:", "JavaScript、ゼロ。"],
    "chillout.nvim": ["--co-bg:", "打ちすぎを、静かな一度に", "chunkundo"],
    diffai: ["--da-bg:", "「Binary files differ」で、終わらない"],
    diffx: ["--dx-bg:", "意味のある変更だけを、静かに"],
    "ear-sky": ["--es-bg:", "その歌、そう聞こえる！"],
    gitpp: ["--gp-bg:", "リポジトリは、いくつあっても1回でいい"],
    "hacker-noroshi": ["--hn-orange:", "ハッカーのろし"],
    hanoba: ["--hb-base:", "植物の写真と、ひとことだけ"],
    jiwa: ["--jw-bg:", "じわっと、文字が浮かぶ"],
    lawkit: ["--lk-bg:", "数字の嘘は、分布に出る"],
    "machigai-salad": ["--salad-bg:", "はじめかた"],
    mypace: ["--mp-bg:", "急がなくていい"],
    nostalgic: ["--ng-bg:", "あの頃のホームページの部品、ぜんぶ入り"],
    "noun-gender": ["--ng-paper:", "太陽は、女性か、男性か"],
    orber: ["--orb-bg:", "写真が、光の玉になる"],
    "osaka-kenpo": ["--ok-paper:", "法律が、おおさか弁でしゃべりだす"],
    riscfetch: ["--rf-bg:", "RISC-V専用。他では、動きません"],
    sasso: ["--ss-body:", "計算して、そろえて、消す"],
    "sid-note": ["--sn-bg:", "その音の役割が、指板で見える"],
    "sync-stone": ["--ss-bg:", "消える前に、紡いでおく。"],
    "tail-match": ["--tm-bg:", "新しい家族を、待っている。"],
    "theo-hayami": ["--st-deep:", "消えるのが、怖い。"],
  };

  it("ja: スタンドアロン25件はマーカー＋自前デザインを持ち、llll-ll の chrome と均一節を持たない", () => {
    expect(standaloneApps.map((p) => p.id).sort()).toEqual(Object.keys(ownDesign).sort());
    expect(landingApps).toEqual([]);
    for (const app of standaloneApps) {
      const raw = html(`ja/apps/${app.id}/index.html`);
      const doc = new DOMParser().parseFromString(raw, "text/html");
      // スタンドアロンの印（ポップアップが別タブで開く判定に使う）。
      expect(
        doc.querySelector('meta[name="x-standalone-landing"]'),
        `${app.id} marker`
      ).not.toBeNull();
      // llll-ll の共通 chrome は持たない。
      expect(doc.querySelector(".app-nav"), app.id).toBeNull();
      expect(doc.querySelectorAll(".panel").length, app.id).toBe(0);
      expect(doc.querySelectorAll(".app-landing").length, app.id).toBe(0);
      expect(doc.querySelectorAll(".app-landing-ref").length, app.id).toBe(0);
      // <title> はサイト名サフィックス無しの自前文言。
      expect(doc.title, app.id).not.toContain("llll-ll");
      expect(doc.title.length, app.id).toBeGreaterThan(0);
      // 自前デザインの印（CSS 変数＋固有文言）が生 HTML に残る。
      for (const needle of ownDesign[app.id]) {
        expect(raw, `${app.id} needle: ${needle}`).toContain(needle);
      }
      // ポップアップ互換の .app-detail は保持し、タイトルと説明を含む。
      const details = doc.querySelectorAll(".app-detail");
      expect(details).toHaveLength(1);
      expect(details[0].querySelector("h1").textContent, app.id).toBe(app.title.ja);
      expect(details[0].textContent, app.id).toContain(app.description.ja);
      // demoUrl があればページ内の導線（CTA）が指す。
      if (app.demoUrl) {
        expect(raw, `${app.id} demoUrl`).toContain(`href="${app.demoUrl}"`);
      }
    }
  });

  it("ja: 25件の最後の本文要素は共通 summary で、タイトル・説明・導線を実データから描く", () => {
    expect(standaloneApps).toHaveLength(25);
    for (const app of standaloneApps) {
      const doc = page("ja", app.id);
      const summary = doc.querySelector("main.app-detail.landing-summary");
      expect(summary, app.id).not.toBeNull();
      expect(doc.querySelectorAll(".landing-summary"), app.id).toHaveLength(1);
      expect(summary.querySelector("h1")?.textContent.trim(), app.id).toBe(app.title.ja);
      expect(summary.querySelector(".app-desc")?.textContent.trim(), app.id).toBe(app.description.ja);
      expect(summary.querySelector(".app-links"), app.id).not.toBeNull();
      // 断片（ポップアップへ運ばれる）には #142 前と同じ要素を残す。LP 本体での非表示は head 側 CSS（断片の外）。
      const order = [...summary.children].map((c) => c.className.split(" ")[0]).filter((c) => /^app-(head|desc|tags|links|meta|qr)$/.test(c));
      const expected = ["app-head", ...(app.description?.ja ? ["app-desc"] : []), ...(app.tags?.length ? ["app-tags"] : []), "app-links", "app-meta", ...(/^https:\/\/[^/]+\.llll-ll\.com(\/|$)/.test(app.demoUrl || "") ? ["app-qr"] : [])];
      expect(order, app.id).toEqual(expected);
      expect(doc.head.innerHTML, app.id).toMatch(/\.landing-summary \.app-tags, [^{]*\.app-meta[^{]*\{ display:none; \}/);
      const laterSections = [...doc.querySelectorAll("main, section, footer")]
        .filter((el) => el !== summary && !summary.contains(el) && (summary.compareDocumentPosition(el) & 4));
      expect(laterSections, app.id).toEqual([]);
    }
  });

  it("ja: 選定した実素材と文面は表示ページに一致する", () => {
    for (const [id, selector, asset] of [
      ["3min", "img.tm3-real-cal", "/images/3min/calendar-ja-izakaya.png"],
      ["mypace", "img.mp-star", "/images/mypace/star.webp"],
    ]) {
      const el = page("ja", id).querySelector(selector);
      expect(el?.getAttribute("src"), id).toBe(asset);
      expect(existsSync(join(zolaRoot, "static", asset.slice(1))), id).toBe(true);
    }
    expect(html("ja/apps/noun-gender/index.html")).toContain('/images/noun-gender/paper.webp');
    expect(existsSync(join(zolaRoot, "static/images/noun-gender/paper.webp"))).toBe(true);
    const osaka = page("ja", "osaka-kenpo");
    expect(osaka.title).toContain("おおさか弁");
    expect(osaka.querySelector(".landing-summary .app-desc")?.textContent).toContain("おおさか弁");
    expect(page("ja", "hanoba").querySelector(".landing-summary h1")?.textContent).toContain("Hanöba");
  });

  it("en/zh/es: スタンドアロン25件にもマーカーは出ない（自前テンプレは ja だけ）", () => {
    for (const lang of ["en", "zh", "es"]) {
      for (const app of standaloneApps) {
        const doc = page(lang, app.id);
        expect(
          doc.querySelector('meta[name="x-standalone-landing"]'),
          `${lang}/${app.id}`
        ).toBeNull();
        // 他言語は従来どおり app.html（共通 chrome あり）で描かれる。
        expect(doc.querySelector(".app-nav"), `${lang}/${app.id}`).not.toBeNull();
        expect(doc.querySelectorAll(".app-landing").length, `${lang}/${app.id}`).toBe(0);
      }
    }
  });

  it("全アプリ・全言語で均一ランディング節 .app-landing はもう出ない（landing データは全件移行済み）", () => {
    const all = products.filter((p) => !p.draft);
    for (const lang of ["en", "ja", "zh", "es"]) {
      for (const app of all) {
        expect(
          page(lang, app.id).querySelectorAll(".app-landing").length,
          `${lang}/${app.id}`
        ).toBe(0);
      }
    }
  });

  it("ja: chunkundo ページは自前ランディングを持たず、chillout.nvim へのポインタ節が1つだけ出て、別タブ印が付く", () => {
    const doc = page("ja", "chunkundo");
    expect(doc.querySelectorAll(".app-landing")).toHaveLength(0);
    expect(doc.querySelector('meta[name="x-standalone-landing"]')).toBeNull();
    const refs = doc.querySelectorAll(".app-landing-ref");
    expect(refs).toHaveLength(1);
    const anchor = refs[0].querySelector("a[href]");
    expect(anchor).not.toBeNull();
    expect(anchor.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
    // 統合先はスタンドアロン・ページなので、ポップアップが別タブで開くための印が付く。
    expect(anchor.getAttribute("data-standalone-target")).toBe("1");
    // ポインタ節は .app-detail の外・後ろ（ポップアップに混ざらない）。
    expect(doc.querySelector(".app-detail .app-landing-ref")).toBeNull();
    const detail = doc.querySelector(".app-detail");
    expect(detail).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING = 4
    expect(detail.compareDocumentPosition(refs[0]) & 4).toBeTruthy();
  });

  it("en/zh/es: chunkundo ページには .app-landing も .app-landing-ref も出ない（統合先のスタンドアロンは ja だけのため）", () => {
    for (const lang of ["en", "zh", "es"]) {
      const doc = page(lang, "chunkundo");
      expect(doc.querySelectorAll(".app-landing").length, lang).toBe(0);
      expect(doc.querySelectorAll(".app-landing-ref").length, lang).toBe(0);
    }
  });

  it("その他のアプリは無い（公開済み全件がスタンドアロンかポインタ節で到達できる）", () => {
    const others = products.filter(
      (p) => !p.draft && !p.landing && !standaloneApps.includes(p) && p.id !== "chunkundo"
    );
    expect(others).toEqual([]);
  });

  it("ja: 公開済み全アプリはスタンドアロンかポインタ節のどちらか一方だけを持つ（XOR）", () => {
    const released = products.filter((p) => !p.draft);
    expect(released).toHaveLength(26);
    for (const app of released) {
      const doc = page("ja", app.id);
      const isStandalone = doc.querySelector('meta[name="x-standalone-landing"]') !== null;
      const refs = doc.querySelectorAll(".app-landing-ref").length;
      // スタンドアロン（25件）はポインタ節を持たず、chunkundo だけがポインタ節1つを持つ。
      if (app.id === "chunkundo") {
        expect(isStandalone, app.id).toBe(false);
        expect(refs, app.id).toBe(1);
      } else {
        expect(isStandalone, app.id).toBe(true);
        expect(refs, app.id).toBe(0);
      }
    }
  });

  it("ja: diffx / riscfetch / sid-note / sync-stone のスタンドアロン版はヒーロー画像と記事リンクを保持する", () => {
    // .app-detail 断片が products.json の素材（images / articles）をそのまま描くことの回帰ピン。
    const heroCases = [
      ["diffx", 3, 2],
      ["riscfetch", 3, 0],
      ["sid-note", 4, 1],
      ["sync-stone", 3, 1],
    ];
    for (const [id, imageCount, articleCount] of heroCases) {
      const app = products.find((p) => p.id === id);
      const doc = page("ja", id);
      const detail = doc.querySelector(".app-detail");
      expect(detail, id).not.toBeNull();
      // スタンドアロンの断片は products.images を素の <img> で描く（.app-images の
      // ラッパは app.html 側だけ）。アイコン（.app-icon）を除いた src 列で比べる。
      const imgs = [...detail.querySelectorAll("img")].filter(
        (i) => !i.classList.contains("app-icon")
      );
      expect(imgs.map((i) => i.getAttribute("src")), id).toEqual(app.images);
      expect(imgs).toHaveLength(imageCount);
      const links = [...detail.querySelectorAll(".app-links a")];
      const articleLinks = links.filter((a) =>
        (app.articles || []).some((x) => x.url === a.getAttribute("href"))
      );
      expect(articleLinks).toHaveLength(articleCount);
    }
  });

  it("全言語のトップでカードとモーダルが小文字 more を表示する", () => {
    for (const lang of ["en", "ja", "zh", "es"]) {
      const doc = new DOMParser().parseFromString(html(`${prefix[lang]}index.html`), "text/html");
      const anchor = doc.querySelector("a.modal-landing");
      expect(anchor, lang).not.toBeNull();
      expect(anchor.hidden, lang).toBe(true);
      expect(anchor.textContent.trim(), lang).toBe("more");
      const cards = doc.querySelectorAll("a.card-more");
      expect(cards.length, lang).toBeGreaterThan(0);
      for (const card of cards) {
        expect(card.textContent.trim(), lang).toBe("more");
        expect(card.getAttribute("target"), lang).toBe("_blank");
        expect(card.getAttribute("rel"), lang).toBe("noopener noreferrer");
      }
    }
  });
});

// アプリ紹介のギャラリー・動画枠（#96・テンプレ文字列検査）。実描画は実ブラウザで確認済み。
describe("ギャラリー・動画枠のテンプレ（#96・ソース）", () => {
  const gallery = src("templates/_app_gallery.html");
  const landingFiles = readdirSync(join(zolaRoot, "templates"))
    .filter((f) => /^landing-.+\.ja\.html$/.test(f))
    .map((f) => `templates/${f}`);
  const stripTeraComments = (s) => s.replace(/\{#[\s\S]*?#\}/g, "");
  const galleryCode = stripTeraComments(gallery);

  it("画像枠は app.images が非空のときだけ出す（0枚なら .gallery を出さない）", () => {
    expect(galleryCode).toContain("{% if app.images and app.images | length > 0 %}");
  });

  it("画像は先頭以外だけ loading=lazy にする", () => {
    expect(galleryCode).toContain('{% if not loop.first %} loading="lazy"{% endif %}');
  });

  it("動画枠は最大2件（loop.index <= 2）", () => {
    expect(galleryCode).toContain("loop.index <= 2");
  });

  it("動画リンクは https:// か / 始まり（// は除く）だけ出す", () => {
    expect(galleryCode).toContain('starting_with(pat="https://")');
    expect(galleryCode).toContain('starting_with(pat="/")');
    expect(galleryCode).toContain('starting_with(pat="//")');
    expect(galleryCode).toContain("ok or (ok2 and not ok3)");
  });

  it("_app_gallery.html は <noscript> を持たず、_gallery_css.html は強化前の先頭以外 display:none を持たない（ポップアップ注入で全画像が出る回帰の防止）", () => {
    expect(stripTeraComments(galleryCode)).not.toMatch(/<noscript/i);
    expect(src("templates/_gallery_css.html")).not.toMatch(/!important/);
    expect(src("templates/_gallery_css.html")).not.toMatch(/\.gallery:not\(\.is-enhanced\)/);
  });

  it("landing-*.ja.html が25件ある（導出元の健全性）", () => {
    expect(landingFiles).toHaveLength(25);
  });

  it("app.html と全 landing-*.html は _app_gallery.html を include し、旧 hero の画像ループを持たない", () => {
    for (const f of ["templates/app.html", "templates/_landing_summary.html"]) {
      const code = stripTeraComments(src(f));
      expect(code, f).toContain('{% include "_app_gallery.html" %}');
      expect(code, f).not.toMatch(/\{% for img in app\.images %\}/);
    }
  });

  it("アイコンはアプリ名 h1 の左に固定（.app-head 内で _app_icon.html が h1 の直前・ギャラリーは h1 の後ろ）", () => {
    for (const f of ["templates/app.html", "templates/_landing_summary.html"]) {
      const code = stripTeraComments(src(f));
      const icon = code.indexOf('{% include "_app_icon.html" %}');
      const h1 = code.indexOf("<h1>");
      const gal = code.indexOf('{% include "_app_gallery.html" %}');
      expect(icon, f).toBeGreaterThan(-1);
      expect(code, f).toMatch(/<div class="app-head">\{% include "_app_icon\.html" %\}<h1>/);
      expect(icon, f).toBeLessThan(h1);
      expect(gal, f).toBeGreaterThan(code.indexOf("</h1></div>"));
    }
    expect(stripTeraComments(src("templates/_app_gallery.html"))).not.toContain("app.icon");
  });

  it("_gallery_css.html に .app-icon の 48px・cover 規則（一覧カードの .card-thumb と同じ見た目）がある", () => {
    const css = src("templates/_gallery_css.html");
    expect(css).toMatch(/\.app-detail \.app-head \.app-icon\s*\{[^}]*width:\s*48px;\s*height:\s*48px;\s*object-fit:\s*cover/);
    expect(css).toMatch(/\.app-detail \.app-head\s*\{[^}]*display:\s*flex/);
  });

  it("index.html・app.html・全 landing-*.html は _gallery_css.html を include する", () => {
    for (const f of ["templates/index.html", "templates/app.html", ...landingFiles]) {
      expect(src(f), f).toContain('{% include "_gallery_css.html" %}');
    }
  });

  it("lightbox の CSS（[hidden] 併記込み）は _lightbox_css.html にあり、app.html と全 landing-*.html が include する", () => {
    const css = src("templates/_lightbox_css.html");
    expect(css).toMatch(/\.lightbox-overlay\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
    for (const f of ["templates/app.html", ...landingFiles]) {
      expect(src(f), f).toContain('{% include "_lightbox_css.html" %}');
    }
  });

  it("index.html は app-gallery.js を defer で読む", () => {
    expect(indexHtml).toContain('<script defer src="/js/app-gallery.js"></script>');
  });

  it("_gallery_js.html は overlay markup と lightbox-core.js → app-gallery.js（defer・この順）を持つ", () => {
    const js = src("templates/_gallery_js.html");
    expect(js).toContain('class="lightbox-overlay" hidden');
    const core = js.indexOf('<script defer src="/js/lightbox-core.js"></script>');
    const gal = js.indexOf('<script defer src="/js/app-gallery.js"></script>');
    expect(core).toBeGreaterThan(-1);
    expect(gal).toBeGreaterThan(core);
  });

  it("app.html と全 landing-*.html は _gallery_js.html を </body> 直前・.app-detail の外で1回だけ include する", () => {
    for (const f of ["templates/app.html", ...landingFiles]) {
      const code = src(f);
      const inc = '{% include "_gallery_js.html" %}';
      expect(code.split(inc).length - 1, f).toBe(1);
      expect(code.indexOf(inc), f).toBeGreaterThan(code.lastIndexOf("</main>"));
      expect(code.indexOf(inc), f).toBeLessThan(code.lastIndexOf("</body>"));
    }
    // ポップアップ側（index.html）は自前の島を持つので二重に読まない。
    expect(indexHtml).not.toContain("_gallery_js.html");
  });

  it("og:image は images の先頭（app.images[0]）を使い、無ければ footer-bg.webp にする", () => {
    expect(appHtml).toContain("{% if app.images and app.images | length > 0 %}");
    expect(appHtml).toContain("{% set first_img = app.images[0] %}");
    expect(appHtml).toContain('config.base_url ~ "/images/footer-bg.webp"');
  });
});
