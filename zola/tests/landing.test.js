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
    // ガードは landingWith・統合先・統合先の表示言語 landing の全部が揃ったときだけ。
    expect(appHtml).toMatch(
      /\{%\s*if app and app\.landingWith and landing_target and landing_target\.landing and landing_target\.landing\[lang\]\s*%\}/
    );
    expect(appHtml.indexOf("app.landingWith and landing_target")).toBeLessThan(refIdx);
    expect(appHtml).toContain('href="{{ nav_prefix | safe }}/apps/{{ app.landingWith }}/"');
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

  it("ja: ランディング13アプリに節が出て、中身が products.json の verbatim（節の並びと CTA は demoUrl の有無で変わる）", () => {
    expect(landingApps.map((p) => p.id).sort()).toEqual([
      "3min",
      "agasteer",
      "anomaly2-corona-road",
      "avel",
      "chillout.nvim",
      "diffai",
      "diffx",
      "ear-sky",
      "gitpp",
      "hacker-noroshi",
      "hanoba",
      "jiwa",
      "sasso",
    ]);
    for (const app of landingApps) {
      const doc = page("ja", app.id);
      const panels = [...doc.querySelectorAll(".app-landing")];
      const hasDemo = typeof app.demoUrl === "string" && app.demoUrl.length > 0;

      // 節の並び: demoUrl が有れば はじめかた → デモ → 特徴 → FAQ、無ければデモ節が抜けて3節。
      expect(
        panels.map((p) => p.querySelector(".label")?.textContent.trim()),
        app.id
      ).toEqual(
        hasDemo
          ? [
              trans("ja", "landing_start"),
              trans("ja", "landing_demo"),
              trans("ja", "landing_features"),
              trans("ja", "landing_faq"),
            ]
          : [
              trans("ja", "landing_start"),
              trans("ja", "landing_features"),
              trans("ja", "landing_faq"),
            ]
      );
      // 最初の節の見出しは start.title（全アプリ共通で「はじめかた」）。
      expect(panels[0].querySelector("h2")?.textContent.trim(), app.id).toBe("はじめかた");

      // デモ節: demoUrl への別タブリンクで、リンク文字列そのものが URL。
      if (hasDemo) {
        const demoLink = panels[1].querySelector("a");
        expect(demoLink, app.id).not.toBeNull();
        expect(demoLink.getAttribute("href"), app.id).toBe(app.demoUrl);
        expect(demoLink.textContent.trim(), app.id).toBe(app.demoUrl);
        expect(demoLink.getAttribute("target"), app.id).toBe("_blank");
        expect(demoLink.getAttribute("rel"), app.id).toContain("noopener");
      }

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

      // 最下部 CTA: demoUrl が有るアプリだけ。demoUrl への別タブリンクで、ラベルは landing_launch。節の後ろにある。
      const cta = doc.querySelector("a.landing-cta");
      if (hasDemo) {
        expect(cta, app.id).not.toBeNull();
        expect(cta.getAttribute("href")).toBe(app.demoUrl);
        expect(cta.getAttribute("target")).toBe("_blank");
        expect(cta.getAttribute("rel")).toContain("noopener");
        expect(cta.textContent).toContain(trans("ja", "landing_launch"));
        // DOCUMENT_POSITION_FOLLOWING = 4
        expect(panels[panels.length - 1].compareDocumentPosition(cta) & 4, app.id).toBeTruthy();
      } else {
        expect(cta, app.id).toBeNull();
      }
    }
  });

  it("ja: 第2弾アプリの代表文言がスポットチェックどおり出ている", () => {
    const spotChecks = {
      "anomaly2-corona-road": ["8分間の監視サバイバル", "1プレイはどのくらいかかりますか？"],
      avel: ["JavaScript ゼロで瞬時に表示"],
      "chillout.nvim": [
        "debounce / throttle / batch の3点セット",
        // 統合ランディング（#78）: chunkundo の特徴・FAQ も chillout.nvim のページに出る。
        "時間ベースのチャンク化（chunkundo）",
        "なぜ chunkundo が必要ですか？",
        "chunkundo には chillout.nvim が必要ですか？",
      ],
      diffai: ["「Binary files differ」で終わらない"],
    };
    for (const [id, needles] of Object.entries(spotChecks)) {
      const text = page("ja", id).body.textContent;
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle);
    }
  });

  it("ja: 第3弾アプリの代表文言がスポットチェックどおり出ている", () => {
    const spotChecks = {
      diffx: ["構造を理解する意味的 diff", "通常の diff と何が違いますか？"],
      "ear-sky": ["カラオケ字幕で再生", "登録は必要ですか？"],
      gitpp: ["10コマンドを並列実行", "push が勝手に走ることはありますか？"],
      "hacker-noroshi": ["本家 Hacker News の体験をそのままに", "閲覧にアカウントは必要ですか？"],
      jiwa: ["パイプにそのまま挟める", "出力をファイルにリダイレクトするとどうなりますか？"],
    };
    for (const [id, needles] of Object.entries(spotChecks)) {
      const text = page("ja", id).body.textContent;
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle);
    }
  });

  it("ja: {text, code} ステップは はじめかた節の中で <code> として描かれ、コード列は products.json と一致する（全アプリ）", () => {
    for (const app of landingApps) {
      const doc = page("ja", app.id);
      const startPanel = doc.querySelector(".app-landing");
      expect(startPanel, app.id).not.toBeNull();
      const codeSteps = app.landing.ja.start.steps.filter(
        (s) => typeof s === "object" && s.code !== undefined
      );
      const codes = [...startPanel.querySelectorAll(".landing-steps code")];
      // コードはデータの出現順どおりに全部出る（文字列だけのステップには <code> が付かない）。
      expect(codes.map((c) => c.textContent), app.id).toEqual(codeSteps.map((s) => s.code));
      // 各コードは、そのステップのテキストと同じ <li> の中にある。
      codes.forEach((code, i) => {
        const li = code.closest("li");
        expect(li, `${app.id} code[${i}] li`).not.toBeNull();
        expect(li.textContent, `${app.id} code[${i}]`).toContain(codeSteps[i].text);
      });
    }
  });

  it("ja: コード列は具体値どおり（agasteer の literal pin 含む・anomaly2-corona-road はコード無し）", () => {
    const expectedCodes = {
      agasteer: ["https://github.com/ユーザー名/リポジトリ名"],
      avel: [
        "git submodule add https://github.com/kako-jun/avel themes/avel",
        'theme = "avel"',
      ],
      "chillout.nvim": [
        '{ "kako-jun/chunkundo.nvim", dependencies = { "kako-jun/chillout.nvim" } }',
        '{ "kako-jun/chillout.nvim", config = true }',
        'local chillout = require("chillout")\nlocal debounced = chillout.debounce(function(text) print("Input finished: " .. text) end, 300)',
        'require("chunkundo").setup()',
        ":ChunkUndo status",
        ":checkhealth chillout\n:checkhealth chunkundo",
      ],
      diffai: [
        "cargo install diffai",
        "diffai model1.pt model2.pt",
        "diffai model1.safetensors model2.safetensors --output json",
        "diffai weights1.npy weights2.npy --epsilon 0.001",
      ],
      diffx: [
        "cargo install diffx",
        "diffx file1.json file2.json",
        "diffx file1.json file2.json --output json",
        "diffx dir1 dir2 -r",
      ],
      gitpp: [
        "cargo install gitpp",
        'config:\n  user.name: your-name\n  user.email: your-email@example.com\nrepos:\n  - enabled: true\n    remote: git@github.com:user/repo-a.git\n    branch: main\n    group: "projects"',
        "gitpp pull",
        "gitpp pull -q",
      ],
      jiwa: [
        "cargo install jiwa",
        'echo "Hello" | jiwa --fade 200ms',
        'echo "Hello" | jiwa --fade 200ms --stagger 50ms --from "#444" --to "#fff"',
        "cat novel.txt | jiwa --read --by paragraph",
      ],
      // 全ステップが素の文字列なので <code> は1つも出ない。
      "anomaly2-corona-road": [],
      "ear-sky": [],
      "hacker-noroshi": [],
    };
    for (const [id, codes] of Object.entries(expectedCodes)) {
      const startPanel = page("ja", id).querySelector(".app-landing");
      expect(startPanel, id).not.toBeNull();
      expect(
        [...startPanel.querySelectorAll(".landing-steps code")].map((c) => c.textContent),
        id
      ).toEqual(codes);
    }
    // agasteer は第1弾の literal pin: コードだけでなくステップ文言も固定値で固定する。
    expect(page("ja", "agasteer").body.textContent).toContain(
      "右上の歯車（設定）を開き、リポジトリURLとトークンを入力して「テスト接続」で接続を確認する"
    );
  });

  it("ja: chillout.nvim の統合ランディングは demoUrl が無いので3節のみで CTA は出ない", () => {
    const chillout = products.find((p) => p.id === "chillout.nvim");
    expect(chillout.demoUrl).toBeUndefined();
    const doc = page("ja", "chillout.nvim");
    expect(doc.querySelectorAll(".app-landing")).toHaveLength(3);
    expect(doc.querySelector(".landing-cta")).toBeNull();
  });

  it("ja: chillout.nvim ページには .app-landing があり .app-landing-ref は無い（統合する側）", () => {
    const doc = page("ja", "chillout.nvim");
    expect(doc.querySelectorAll(".app-landing").length).toBeGreaterThan(0);
    expect(doc.querySelectorAll(".app-landing-ref")).toHaveLength(0);
  });

  it("ja: chunkundo ページは自前ランディングを持たず、chillout.nvim へのポインタ節が1つだけ出る", () => {
    const doc = page("ja", "chunkundo");
    expect(doc.querySelectorAll(".app-landing")).toHaveLength(0);
    expect(doc.querySelector(".landing-cta")).toBeNull();
    const refs = doc.querySelectorAll(".app-landing-ref");
    expect(refs).toHaveLength(1);
    const anchor = refs[0].querySelector("a[href]");
    expect(anchor).not.toBeNull();
    expect(anchor.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
    // ポインタ節は .app-detail の外・後ろ（ポップアップに混ざらない）。
    expect(doc.querySelector(".app-detail .app-landing-ref")).toBeNull();
    const detail = doc.querySelector(".app-detail");
    expect(detail).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING = 4
    expect(detail.compareDocumentPosition(refs[0]) & 4).toBeTruthy();
  });

  it("en/zh/es: chunkundo ページには .app-landing も .app-landing-ref も出ない（統合先の landing が ja だけのため）", () => {
    for (const lang of ["en", "zh", "es"]) {
      const doc = page(lang, "chunkundo");
      expect(doc.querySelectorAll(".app-landing").length, lang).toBe(0);
      expect(doc.querySelectorAll(".app-landing-ref").length, lang).toBe(0);
    }
  });

  it("その他のアプリ・言語では .app-landing / .app-landing-ref のどちらも出ない", () => {
    const others = products.filter(
      (p) => !p.draft && !p.landing && p.id !== "chunkundo"
    );
    expect(others.length).toBeGreaterThan(0);
    for (const lang of ["en", "ja", "zh", "es"]) {
      for (const app of others) {
        const doc = page(lang, app.id);
        expect(doc.querySelectorAll(".app-landing").length, `${lang}/${app.id}`).toBe(0);
        expect(doc.querySelectorAll(".app-landing-ref").length, `${lang}/${app.id}`).toBe(0);
      }
      // ランディング保持者も ja 以外ではどちらのマーカーも出ない。
      for (const app of landingApps) {
        if (lang === "ja") continue;
        const doc = page(lang, app.id);
        expect(doc.querySelectorAll(".app-landing-ref").length, `${lang}/${app.id}`).toBe(0);
      }
    }
  });

  it("en/zh/es: ランディング13アプリでも .app-landing は出ない（landing は ja だけ）", () => {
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

  it("ja: diffx はヒーロー画像と記事リンクを保持したまま、ランディング3節が追加で出る", () => {
    const diffx = products.find((p) => p.id === "diffx");
    const doc = page("ja", "diffx");
    // ヒーローに products.json の画像がそのまま出ている。
    const heroImgs = [...doc.querySelectorAll(".app-detail .hero img")].map((img) =>
      img.getAttribute("src")
    );
    expect(heroImgs).toContain(diffx.images[0]);
    // 記事リンク（Dev.to / Zenn）がラベル付きで出ている。
    const linkByHref = new Map(
      [...doc.querySelectorAll(".app-links a")].map((a) => [a.getAttribute("href"), a])
    );
    for (const article of diffx.articles) {
      const link = linkByHref.get(article.url);
      expect(link, article.label).toBeTruthy();
      expect(link.textContent.trim()).toBe(article.label);
    }
    // demoUrl が無いのでランディングは はじめかた / 特徴 / FAQ の3節だけ。
    expect(doc.querySelectorAll(".app-landing").length).toBe(3);
    expect(doc.querySelector("a.landing-cta")).toBeNull();
  });

  it("ja: 公開済みの非保持者12アプリには節も CTA も出ない", () => {
    const nonHolders = [
      "theo-hayami",
      "orber",
      "machigai-salad",
      "osaka-kenpo",
      "mypace",
      "riscfetch",
      "sync-stone",
      "lawkit",
      "nostalgic",
      "tail-match",
      "noun-gender",
      "sid-note",
    ];
    for (const id of nonHolders) {
      const doc = page("ja", id);
      expect(doc.querySelectorAll(".app-landing").length, id).toBe(0);
      expect(doc.querySelector("a.landing-cta"), id).toBeNull();
    }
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
