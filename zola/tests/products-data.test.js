import { describe, it, expect } from "vitest";
// JSON はテストファイル基準で Vite が解決・パースする（jsdom 下では import.meta.url が
// file:// にならず fs+URL が使えないため、直接 import が確実）。
import products from "../data/products.json";

// products.json は4言語サイト（en/ja/zh/es）のデータ正本。
// #14 で日本語(ja)を master にした。en/zh/es の title/description は省略可で、
// テンプレ（index.html / app.html）は表示言語のキーが欠けると **ja にフォールバック**する。
// draft:true のエントリは「公開予定だが未完成」の記録で、説明文を持たず描画もされない（grid/詳細ページ対象外）。
//
// 契約:
//   - 全エントリが非空の文字列 id を持ち、id は一意。
//   - 公開エントリ（!draft）は **title.ja / description.ja を非空**で必ず持つ
//     （master が欠けると、その言語にフォールバックする先が無く表示が空になる）。

const released = products.filter((p) => !p.draft);
const featuredIds = [
  "anomaly2-corona-road",
  "theo-hayami",
  "hanoba",
  "orber",
  "machigai-salad",
  "avel",
  "osaka-kenpo",
];

describe("products.json", () => {
  it("配列で1件以上ある", () => {
    expect(Array.isArray(products)).toBe(true);
    expect(products.length).toBeGreaterThan(0);
  });

  it("全エントリが文字列の id を持つ", () => {
    const bad = products.filter((p) => typeof p.id !== "string" || !p.id.trim());
    expect(bad.map((p) => JSON.stringify(p))).toEqual([]);
  });

  it("id は重複しない", () => {
    const ids = products.map((p) => p.id);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect([...new Set(dup)]).toEqual([]);
  });

  it("アプリ一覧の先頭は注目アプリを指定順で並べる", () => {
    expect(products.slice(0, featuredIds.length).map((p) => p.id)).toEqual(featuredIds);
  });

  it("注目フラグは指定アプリだけに立てる", () => {
    expect(products.filter((p) => p.featured).map((p) => p.id)).toEqual(featuredIds);
  });

  it("Hanoba のタイトルは過疎に見える静かな表現を使わない", () => {
    const hanoba = products.find((p) => p.id === "hanoba");

    expect(hanoba).toBeTruthy();
    expect(Object.values(hanoba.title).join("\n")).not.toMatch(
      /quiet|tranquilo|安静|静かな/
    );
  });

  it("公開エントリ（!draft）が1件以上ある", () => {
    expect(released.length).toBeGreaterThan(0);
  });

  // ja マスター: 公開エントリは title.ja / description.ja を非空で持つ。
  for (const field of ["title", "description"]) {
    it(`公開エントリは全件 ${field}.ja を非空文字列で持つ`, () => {
      const missing = released
        .filter(
          (p) =>
            !(
              p[field] &&
              typeof p[field].ja === "string" &&
              p[field].ja.trim()
            )
        )
        .map((p) => p.id);
      expect(missing, `欠落 (${field}.ja): ${missing.join(", ")}`).toEqual([]);
    });
  }
});

// landing（#78）: 詳細ページのランディング節のデータ契約。
// app.html は landing[lang] があるアプリ・言語だけ節を描き、ポップアップの導線ボタンも
// 描画済みページに .app-landing があるかで判定する。形が崩れると節が無言で欠けるため、
// ここで「どのアプリが持つか」「中身の形」を固定する。
// landingTemplate（#78 サンプル）は landing の代替: ja ページ全体をアプリ固有デザインの
// スタンドアロン・テンプレで描く2件だけが持ち、landing とは併記しない。
describe("products.json landing (#78)", () => {
  const landingEntries = products.filter((p) => p.landing);
  const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;

  it("自前の landing を持つのは23件だけ（25件から machigai-salad / diffx が landingTemplate のスタンドアロン化で外れた）", () => {
    expect(landingEntries.map((p) => p.id).sort()).toEqual([
      "3min",
      "agasteer",
      "anomaly2-corona-road",
      "avel",
      "chillout.nvim",
      "diffai",
      "ear-sky",
      "gitpp",
      "hacker-noroshi",
      "hanoba",
      "jiwa",
      "lawkit",
      "mypace",
      "nostalgic",
      "noun-gender",
      "orber",
      "osaka-kenpo",
      "riscfetch",
      "sasso",
      "sid-note",
      "sync-stone",
      "tail-match",
      "theo-hayami",
    ]);
  });

  it("landing の言語キーは ja だけ（他言語は節を出さない）", () => {
    for (const p of landingEntries) {
      expect(Object.keys(p.landing), p.id).toEqual(["ja"]);
    }
  });

  it("landing.ja のキーは start / features / faq の3つだけ", () => {
    for (const p of landingEntries) {
      expect(Object.keys(p.landing.ja).sort(), p.id).toEqual([
        "faq",
        "features",
        "start",
      ]);
    }
  });

  it("start は非空の title と steps を持ち、step は文字列か {text, code?} だけ", () => {
    for (const p of landingEntries) {
      const start = p.landing.ja.start;
      expect(isNonEmptyString(start.title), `${p.id} start.title`).toBe(true);
      expect(Array.isArray(start.steps), `${p.id} start.steps`).toBe(true);
      expect(start.steps.length, `${p.id} start.steps`).toBeGreaterThan(0);
      for (const step of start.steps) {
        if (typeof step === "string") {
          expect(step.trim().length, `${p.id} step`).toBeGreaterThan(0);
        } else {
          // オブジェクト形式は text 必須・code 任意・それ以外のキー禁止。
          expect(
            Object.keys(step).sort(),
            `${p.id} step keys`
          ).toEqual(step.code === undefined ? ["text"] : ["code", "text"]);
          expect(isNonEmptyString(step.text), `${p.id} step.text`).toBe(true);
          if (step.code !== undefined) {
            expect(isNonEmptyString(step.code), `${p.id} step.code`).toBe(true);
          }
        }
      }
    }
  });

  it("features は {title, body} 非空文字列の組が1件以上", () => {
    for (const p of landingEntries) {
      const features = p.landing.ja.features;
      expect(Array.isArray(features), p.id).toBe(true);
      expect(features.length, p.id).toBeGreaterThan(0);
      for (const f of features) {
        expect(Object.keys(f).sort(), `${p.id} feature keys`).toEqual([
          "body",
          "title",
        ]);
        expect(isNonEmptyString(f.title), `${p.id} feature.title`).toBe(true);
        expect(isNonEmptyString(f.body), `${p.id} feature.body`).toBe(true);
      }
    }
  });

  it("faq は {q, a} 非空文字列の組が1件以上", () => {
    for (const p of landingEntries) {
      const faq = p.landing.ja.faq;
      expect(Array.isArray(faq), p.id).toBe(true);
      expect(faq.length, p.id).toBeGreaterThan(0);
      for (const item of faq) {
        expect(Object.keys(item).sort(), `${p.id} faq keys`).toEqual(["a", "q"]);
        expect(isNonEmptyString(item.q), `${p.id} faq.q`).toBe(true);
        expect(isNonEmptyString(item.a), `${p.id} faq.a`).toBe(true);
      }
    }
  });

  it("landing 保持者の demoUrl 有無は固定（有り=デモ節と CTA の飛び先、無し=節も CTA も出ない）", () => {
    // demoUrl が有るアプリだけデモ節と最下部 CTA が出る（app.html の {% if app.demoUrl %}）。
    // CLI / プラグイン系（chillout.nvim / diffai / gitpp / lawkit / riscfetch / sync-stone）は飛び先が無いので demoUrl を持たない。
    const withDemo = landingEntries
      .filter((p) => isNonEmptyString(p.demoUrl))
      .map((p) => p.id)
      .sort();
    const withoutDemo = landingEntries
      .filter((p) => !isNonEmptyString(p.demoUrl))
      .map((p) => p.id)
      .sort();
    expect(withDemo).toEqual([
      "3min",
      "agasteer",
      "anomaly2-corona-road",
      "avel",
      "ear-sky",
      "hacker-noroshi",
      "hanoba",
      "jiwa",
      "mypace",
      "nostalgic",
      "noun-gender",
      "orber",
      "osaka-kenpo",
      "sasso",
      "sid-note",
      "tail-match",
      "theo-hayami",
    ]);
    expect(withoutDemo).toEqual([
      "chillout.nvim",
      "diffai",
      "gitpp",
      "lawkit",
      "riscfetch",
      "sync-stone",
    ]);
  });

  // ランディング共通化（#78）: chunkundo は自前の landing を持たず、landingWith で
  // chillout.nvim の統合ランディングを指す。app.html はこの参照を辿ってポインタ節を出す。
  it("landingWith を持つのは chunkundo → chillout.nvim の1件だけで、chunkundo に landing キーは無い", () => {
    const withRef = Object.fromEntries(
      products
        .filter((p) => p.landingWith !== undefined)
        .map((p) => [p.id, p.landingWith])
    );
    expect(withRef).toEqual({ chunkundo: "chillout.nvim" });
    const chunkundo = products.find((p) => p.id === "chunkundo");
    expect(chunkundo).toBeTruthy();
    expect("landing" in chunkundo).toBe(false);
  });

  it("landingWith の参照整合性: 実在する landing 保持者を指し、チェーンも landing との併記も無い", () => {
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const p of products) {
      // landing と landingWith の併記はどのエントリにも無い。
      expect(p.landing && p.landingWith, `${p.id} landing/landingWith 併記`).toBeFalsy();
      if (p.landingWith === undefined) continue;
      expect(isNonEmptyString(p.landingWith), `${p.id} landingWith`).toBe(true);
      const target = byId.get(p.landingWith);
      expect(target, `${p.id} -> ${p.landingWith} が実在する`).toBeTruthy();
      expect(target.landing, `${p.id} の統合先が landing を持つ`).toBeTruthy();
      // 統合先自身は landingWith を持たない（参照は1段だけ・チェーン禁止）。
      expect(target.landingWith, `${p.id} の統合先に landingWith は無い`).toBeUndefined();
    }
  });

  // スタンドアロン・ランディング（#78 サンプル）: landingTemplate を持つアプリは
  // ja ページだけ gen-app-pages.mjs が自前テンプレに差し替える。テンプレ実在は
  // landing.test.js の実ビルド（テンプレ欠落で zola build が落ちる）が保証する。
  it("landingTemplate を持つのは machigai-salad / diffx の2件だけで、landing / landingWith との併記は無い", () => {
    const withTemplate = Object.fromEntries(
      products
        .filter((p) => p.landingTemplate !== undefined)
        .map((p) => [p.id, p.landingTemplate])
    );
    expect(withTemplate).toEqual({
      "machigai-salad": "landing-machigai-salad.html",
      diffx: "landing-diffx.html",
    });
    for (const p of products) {
      if (p.landingTemplate === undefined) continue;
      expect(isNonEmptyString(p.landingTemplate), p.id).toBe(true);
      expect(p.landing, `${p.id} landing との併記`).toBeUndefined();
      expect(p.landingWith, `${p.id} landingWith との併記`).toBeUndefined();
    }
  });

  it("公開済み26件は全件 landing か landingWith か landingTemplate のどれかで到達できる", () => {
    expect(released).toHaveLength(26);
    expect(
      released.every((p) => p.landing || p.landingWith || p.landingTemplate)
    ).toBe(true);
    const reachable = released
      .filter((p) => p.landing || p.landingWith || p.landingTemplate)
      .map((p) => p.id)
      .sort();
    expect(reachable).toEqual([
      "3min",
      "agasteer",
      "anomaly2-corona-road",
      "avel",
      "chillout.nvim",
      "chunkundo",
      "diffai",
      "diffx",
      "ear-sky",
      "gitpp",
      "hacker-noroshi",
      "hanoba",
      "jiwa",
      "lawkit",
      "machigai-salad",
      "mypace",
      "nostalgic",
      "noun-gender",
      "orber",
      "osaka-kenpo",
      "riscfetch",
      "sasso",
      "sid-note",
      "sync-stone",
      "tail-match",
      "theo-hayami",
    ]);
  });

  it("demoUrl だけを持って landing の無いアプリはもう無い（#78 完走状態）", () => {
    expect(
      products.filter(
        (p) => p.demoUrl && !p.landing && !p.landingWith && !p.landingTemplate
      )
    ).toEqual([]);
  });

  it("chillout.nvim の landing.ja start コード列は統合版の6件を順序どおり固定する", () => {
    const chillout = products.find((p) => p.id === "chillout.nvim");
    const codes = chillout.landing.ja.start.steps
      .filter((s) => typeof s === "object" && s.code !== undefined)
      .map((s) => s.code);
    expect(codes).toEqual([
      '{ "kako-jun/chunkundo.nvim", dependencies = { "kako-jun/chillout.nvim" } }',
      '{ "kako-jun/chillout.nvim", config = true }',
      'local chillout = require("chillout")\nlocal debounced = chillout.debounce(function(text) print("Input finished: " .. text) end, 300)',
      'require("chunkundo").setup()',
      ":ChunkUndo status",
      ":checkhealth chillout\n:checkhealth chunkundo",
    ]);
  });

  it("chillout.nvim の landing.ja は chunkundo の特徴・FAQ を統合している", () => {
    const ja = products.find((p) => p.id === "chillout.nvim").landing.ja;
    const featureTitles = ja.features.map((f) => f.title);
    for (const title of [
      "時間ベースのチャンク化（chunkundo）",
      "単語ベースのチャンク化（chunkundo）",
      "タイピングの癖を学ぶ auto-adjust（chunkundo）",
      "ステータスライン連携（chunkundo）",
      "chillout.nvim の実用例",
    ]) {
      expect(featureTitles, title).toContain(title);
    }
    const faqQuestions = ja.faq.map((item) => item.q);
    expect(faqQuestions).toContain("なぜ chunkundo が必要ですか？");
    expect(faqQuestions).toContain("chunkundo には chillout.nvim が必要ですか？");
  });

  it("第3弾アプリの demoUrl は具体値どおり（diffx / gitpp は持たない）", () => {
    const byId = (id) => products.find((p) => p.id === id);
    expect(byId("ear-sky").demoUrl).toBe("https://ear-sky.llll-ll.com");
    expect(byId("hacker-noroshi").demoUrl).toBe("https://hn.llll-ll.com");
    expect(byId("jiwa").demoUrl).toBe("https://crates.io/crates/jiwa");
    expect(byId("diffx").demoUrl).toBeUndefined();
    expect(byId("gitpp").demoUrl).toBeUndefined();
  });

  it("第4弾アプリの demoUrl は具体値どおり（lawkit は持たない）", () => {
    const byId = (id) => products.find((p) => p.id === id);
    expect(byId("machigai-salad").demoUrl).toBe("https://machigai-salad.llll-ll.com");
    expect(byId("mypace").demoUrl).toBe("https://mypace.llll-ll.com");
    // nostalgic は末尾スラッシュ付きが正本（意図的なのでそのまま固定する）。
    expect(byId("nostalgic").demoUrl).toBe("https://nostalgic.llll-ll.com/");
    expect(byId("noun-gender").demoUrl).toBe("https://noun-gender.llll-ll.com");
    expect(byId("lawkit").demoUrl).toBeUndefined();
  });

  it("第5弾アプリの demoUrl は具体値どおり（riscfetch / sync-stone は持たない）", () => {
    const byId = (id) => products.find((p) => p.id === id);
    expect(byId("orber").demoUrl).toBe("https://orber.llll-ll.com");
    expect(byId("osaka-kenpo").demoUrl).toBe("https://osaka-kenpo.llll-ll.com");
    expect(byId("sid-note").demoUrl).toBe("https://sid-note.llll-ll.com");
    expect(byId("tail-match").demoUrl).toBe("https://tail-match.llll-ll.com");
    expect(byId("theo-hayami").demoUrl).toBe("https://theo-hayami.llll-ll.com");
    expect(byId("riscfetch").demoUrl).toBeUndefined();
    expect(byId("sync-stone").demoUrl).toBeUndefined();
  });

  it("diffx は landingTemplate を持ち（landing は持たず）images / articles の素材を保持し、demoUrl は持たない", () => {
    const diffx = products.find((p) => p.id === "diffx");
    expect(diffx).toBeTruthy();
    expect(diffx.landing).toBeUndefined();
    expect(diffx.landingTemplate).toBe("landing-diffx.html");
    expect(diffx.demoUrl).toBeUndefined();
    // ヒーロー画像は1件だけ残る。
    expect(diffx.images).toHaveLength(1);
    expect(isNonEmptyString(diffx.images[0])).toBe(true);
    // 外部記事リンクは Dev.to / Zenn の2件で、各々に URL がある。
    expect(diffx.articles).toHaveLength(2);
    expect(diffx.articles.map((a) => a.label)).toEqual(["Dev.to", "Zenn"]);
    for (const a of diffx.articles) {
      expect(isNonEmptyString(a.url), a.label).toBe(true);
    }
  });

  it("riscfetch は landing を持ちながらも images の素材を保持し、demoUrl は持たない", () => {
    const riscfetch = products.find((p) => p.id === "riscfetch");
    expect(riscfetch).toBeTruthy();
    expect(riscfetch.landing).toBeTruthy();
    expect(riscfetch.demoUrl).toBeUndefined();
    expect(riscfetch.images).toHaveLength(1);
    expect(riscfetch.images).toEqual([
      "https://raw.githubusercontent.com/kako-jun/riscfetch/main/assets/screenshot.webp",
    ]);
  });

  it("sid-note は landing を持ちながらも images / articles / videos の素材を保持する", () => {
    const sidNote = products.find((p) => p.id === "sid-note");
    expect(sidNote).toBeTruthy();
    expect(sidNote.landing).toBeTruthy();
    expect(sidNote.images).toHaveLength(2);
    expect(sidNote.images).toEqual([
      "https://storage.googleapis.com/zenn-user-upload/5f02c372318d-20250622.png",
      "https://storage.googleapis.com/zenn-user-upload/10b0af181da2-20250622.png",
    ]);
    expect(sidNote.articles).toHaveLength(1);
    expect(sidNote.articles).toEqual([
      { label: "Zenn", url: "https://zenn.dev/kako_jun/articles/00dde8f9a28524" },
    ]);
    // videos はテンプレートが参照していないため、データレベルでのみ保持を固定する。
    expect(sidNote.videos).toHaveLength(2);
    expect(sidNote.videos).toEqual([
      "https://youtu.be/bE_fR3AcX78",
      "https://youtu.be/MatsIe3Pgoc",
    ]);
  });

  it("sync-stone は landing を持ちながらも articles の素材を保持し、images は空で demoUrl は持たない", () => {
    const syncStone = products.find((p) => p.id === "sync-stone");
    expect(syncStone).toBeTruthy();
    expect(syncStone.landing).toBeTruthy();
    expect(syncStone.demoUrl).toBeUndefined();
    expect(syncStone.images).toHaveLength(0);
    expect(syncStone.articles).toHaveLength(1);
    expect(syncStone.articles).toEqual([
      { label: "Zenn", url: "https://zenn.dev/kako_jun/scraps/38ef9ae285ed5b" },
    ]);
  });

  it("riscfetch の拡張数は全言語で 151 に固定する（147 ではない）", () => {
    const riscfetch = products.find((p) => p.id === "riscfetch");
    expect(riscfetch).toBeTruthy();
    const phrasings = {
      ja: "151の拡張をカテゴリ別にそろえる",
      en: "ships 151 extensions",
      zh: "收录 151 项扩展",
      es: "trae 151 extensiones",
    };
    for (const [lang, phrase] of Object.entries(phrasings)) {
      expect(riscfetch.description[lang], lang).toContain(phrase);
      expect(riscfetch.description[lang], lang).not.toContain("147");
    }
    expect(riscfetch.landing.ja.features[0].title).toBe(
      "151の拡張をカテゴリ別に表示"
    );
  });

  it("landing を持つエントリに draft は無い", () => {
    expect(landingEntries.filter((p) => p.draft).map((p) => p.id)).toEqual([]);
  });
});
