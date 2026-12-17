import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// JSON はテストファイル基準で Vite が解決・パースする（jsdom 下では import.meta.url が
// file:// にならず fs+URL が使えないため、直接 import が確実）。
import products from "../data/products.json";
import { parseVideo } from "../static/js/app-gallery.js";

// products.json は4言語サイト（en/ja/zh/es）のデータ正本。
// #14 で日本語(ja)を master にした。en/zh/es の title/description は省略可で、
// テンプレ（index.html / app.html）は表示言語のキーが欠けると **ja にフォールバック**する。
// draft:true のエントリは「公開予定だが未完成」の記録で、説明文を持たず描画もされない（grid/詳細ページ対象外）。
//
// 契約:
//   - 全エントリが非空の文字列 id を持ち、id は一意。
//   - 公開エントリ（!draft）は **title.ja / description.ja を非空**で必ず持つ
//     （master が欠けると、その言語にフォールバックする先が無く表示が空になる）。

// 専用ランディングは templates/landing-<id>.ja.html の有無で決まる（products.json に項目は持たない・#100）。
const templatesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const jaLandingFile = (id) => `landing-${id}.ja.html`;
const hasJaLanding = (p) => existsSync(join(templatesDir, jaLandingFile(p.id)));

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

// landing（#78）: ランディングのデータ契約。
// 全面リニューアル（ティザー化）で、全アプリの ja ページはアプリ固有デザインの
// スタンドアロン・テンプレ（landing-<id>.ja.html）で描く形に統一された。従来の
// データ駆動ランディング節（landing）は全件が ja 専用テンプレへ移行し、
// データとしては残っていない（app.html の節自体は汎用機構として残る）。
// chunkundo だけは自前テンプレを持たず、landingWith で chillout.nvim の
// スタンドアロンページを共有する。形が崩れるとページが無言で欠けるため、
// ここで「どのアプリが何を持つか」を固定する。
describe("products.json landing (#78)", () => {
  const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;

  it("landing（データ駆動の節）を持つエントリはもう無い（全件 ja 専用テンプレへ移行済み）", () => {
    expect(products.filter((p) => p.landing).map((p) => p.id)).toEqual([]);
  });

  it("ja 専用ランディングのテンプレを持つのは25件（templates/landing-<id>.ja.html の有無）で、products.json に landingTemplate は残っていない", () => {
    expect(products.filter(hasJaLanding).map((p) => p.id).sort()).toEqual(
      ["3min", "agasteer", "anomaly2-corona-road", "avel", "chillout.nvim", "diffai", "diffx", "ear-sky", "gitpp", "hacker-noroshi", "hanoba", "jiwa", "lawkit", "machigai-salad", "mypace", "nostalgic", "noun-gender", "orber", "osaka-kenpo", "riscfetch", "sasso", "sid-note", "sync-stone", "tail-match", "theo-hayami"]
    );
    expect(products.filter((p) => "landingTemplate" in p)).toEqual([]);
    for (const p of products) {
      if (!hasJaLanding(p)) continue;
      expect(p.landingWith, `${p.id} landingWith との併記`).toBeUndefined();
      expect(p.draft, `${p.id} draft`).toBeFalsy();
    }
  });

  it("スタンドアロン保持者の demoUrl 有無は固定（有り=ページの CTA の飛び先、無し=GitHub / crates.io 導線）", () => {
    const templateEntries = products.filter(hasJaLanding);
    const withDemo = templateEntries
      .filter((p) => isNonEmptyString(p.demoUrl))
      .map((p) => p.id)
      .sort();
    const withoutDemo = templateEntries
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
      "machigai-salad",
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
      "diffx",
      "gitpp",
      "lawkit",
      "riscfetch",
      "sync-stone",
    ]);
  });

  // ランディング共通化（#78）: chunkundo は自前テンプレを持たず、landingWith で
  // chillout.nvim のスタンドアロン・ランディングを指す。app.html はこの参照を辿って
  // ポインタ節を出し、ポップアップは data-standalone-target を印に別タブで開く。
  it("landingWith を持つのは chunkundo → chillout.nvim の1件だけで、chunkundo に自前の ja テンプレは無い", () => {
    const withRef = Object.fromEntries(
      products
        .filter((p) => p.landingWith !== undefined)
        .map((p) => [p.id, p.landingWith])
    );
    expect(withRef).toEqual({ chunkundo: "chillout.nvim" });
    const chunkundo = products.find((p) => p.id === "chunkundo");
    expect(chunkundo).toBeTruthy();
    expect(hasJaLanding(chunkundo)).toBe(false);
  });

  it("landingWith の参照整合性: 実在する ja 専用テンプレの保持者を指し、チェーンは無い", () => {
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const p of products) {
      expect(
        hasJaLanding(p) && p.landingWith,
        `${p.id} ja テンプレ/landingWith 併記`
      ).toBeFalsy();
      if (p.landingWith === undefined) continue;
      expect(isNonEmptyString(p.landingWith), `${p.id} landingWith`).toBe(true);
      const target = byId.get(p.landingWith);
      expect(target, `${p.id} -> ${p.landingWith} が実在する`).toBeTruthy();
      expect(
        hasJaLanding(target),
        `${p.id} の統合先が ja 専用テンプレを持つ`
      ).toBe(true);
      // 統合先自身は landingWith を持たない（参照は1段だけ・チェーン禁止）。
      expect(target.landingWith, `${p.id} の統合先に landingWith は無い`).toBeUndefined();
    }
  });

  it("公開済み26件は全件 ja 専用テンプレか landingWith のどちらかで到達できる", () => {
    expect(released).toHaveLength(26);
    expect(
      released.every((p) => hasJaLanding(p) || p.landingWith)
    ).toBe(true);
    const reachable = released
      .filter((p) => hasJaLanding(p) || p.landingWith)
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

  it("demoUrl だけを持ってランディング導線の無いアプリはもう無い（#78 完走状態）", () => {
    expect(
      products.filter((p) => p.demoUrl && !p.landingWith && !hasJaLanding(p))
    ).toEqual([]);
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

  it("diffx は ja 専用テンプレを持ち images / articles の素材を保持し、demoUrl は持たない", () => {
    const diffx = products.find((p) => p.id === "diffx");
    expect(diffx).toBeTruthy();
    expect(hasJaLanding(diffx)).toBe(true);
    expect(diffx.demoUrl).toBeUndefined();
    // 自前のスクショ3枚（外部直リンクは残さない）。
    expect(diffx.images).toEqual([
      "/images/diffx/pc-top.webp",
      "/images/diffx/feature-a.webp",
      "/images/diffx/feature-b.webp",
    ]);
    // 外部記事リンクは Dev.to / Zenn の2件で、各々に URL がある。
    expect(diffx.articles).toHaveLength(2);
    expect(diffx.articles.map((a) => a.label)).toEqual(["Dev.to", "Zenn"]);
    for (const a of diffx.articles) {
      expect(isNonEmptyString(a.url), a.label).toBe(true);
    }
  });

  it("riscfetch は ja 専用テンプレを持ちながらも images の素材を保持し、demoUrl は持たない", () => {
    const riscfetch = products.find((p) => p.id === "riscfetch");
    expect(riscfetch).toBeTruthy();
    expect(hasJaLanding(riscfetch)).toBe(true);
    expect(riscfetch.demoUrl).toBeUndefined();
    expect(riscfetch.images).toHaveLength(3);
  });

  it("orber は自前の4枚（うち feature-b はアニメ WebP）を持つ", () => {
    const orber = products.find((p) => p.id === "orber");
    expect(orber.images).toEqual([
      "/images/orber/pc-top.webp",
      "/images/orber/sp-top.webp",
      "/images/orber/feature-a.webp",
      "/images/orber/feature-b.webp",
    ]);
  });

  it("machigai-salad は自前の4枚（うち feature-a はアニメ WebP）を持つ", () => {
    const ms = products.find((p) => p.id === "machigai-salad");
    expect(ms.images).toEqual([
      "/images/machigai-salad/pc-top.webp",
      "/images/machigai-salad/sp-top.webp",
      "/images/machigai-salad/feature-a.webp",
      "/images/machigai-salad/feature-b.webp",
    ]);
  });

  it("3min は自前スクショ4枚を images に持つ", () => {
    const threeMin = products.find((p) => p.id === "3min");
    expect(threeMin).toBeTruthy();
    expect(threeMin.images).toEqual([
      "/images/3min/pc-top.webp",
      "/images/3min/sp-top.webp",
      "/images/3min/feature-a.webp",
      "/images/3min/feature-b.webp",
    ]);
  });

  it("osaka-kenpo は自前の4枚を持つ", () => {
    const ok = products.find((p) => p.id === "osaka-kenpo");
    expect(ok.images).toEqual([
      "/images/osaka-kenpo/pc-top.webp",
      "/images/osaka-kenpo/sp-top.webp",
      "/images/osaka-kenpo/feature-a.webp",
      "/images/osaka-kenpo/feature-b.webp",
    ]);
  });

  it("agasteer は自前の4枚（うち feature-b はアニメ WebP）を持つ", () => {
    const agasteer = products.find((p) => p.id === "agasteer");
    expect(agasteer.images).toEqual([
      "/images/agasteer/pc-top.webp",
      "/images/agasteer/sp-top.webp",
      "/images/agasteer/feature-a.webp",
      "/images/agasteer/feature-b.webp",
    ]);
  });

  it("mypace は自前の4枚（うち feature-a はアニメ WebP）を持つ", () => {
    const mypace = products.find((p) => p.id === "mypace");
    expect(mypace.images).toEqual([
      "/images/mypace/pc-top.webp",
      "/images/mypace/sp-top.webp",
      "/images/mypace/feature-a.webp",
      "/images/mypace/feature-b.webp",
    ]);
  });

  it("avel は自前の4枚の静止画を持つ", () => {
    const avel = products.find((p) => p.id === "avel");
    expect(avel.images).toEqual([
      "/images/avel/pc-top.webp",
      "/images/avel/sp-top.webp",
      "/images/avel/feature-a.webp",
      "/images/avel/feature-b.webp",
    ]);
  });

  it("sasso は自前の4枚（うち feature-a はアニメ WebP）を持つ", () => {
    const sasso = products.find((p) => p.id === "sasso");
    expect(sasso.images).toEqual([
      "/images/sasso/pc-top.webp",
      "/images/sasso/sp-top.webp",
      "/images/sasso/feature-a.webp",
      "/images/sasso/feature-b.webp",
    ]);
  });

  it("hanoba は自前の4枚（撮影用の架空データ）を持つ", () => {
    const hanoba = products.find((p) => p.id === "hanoba");
    expect(hanoba.images).toEqual([
      "/images/hanoba/pc-top.webp",
      "/images/hanoba/sp-top.webp",
      "/images/hanoba/feature-a.webp",
      "/images/hanoba/feature-b.webp",
    ]);
  });

  it("hacker-noroshi は自前の4枚のスクショ（pc-top → sp-top → feature-a → feature-b）を持つ", () => {
    const hn = products.find((p) => p.id === "hacker-noroshi");
    expect(hn).toBeTruthy();
    expect(hn.images).toEqual([
      "/images/hacker-noroshi/pc-top.webp",
      "/images/hacker-noroshi/sp-top.webp",
      "/images/hacker-noroshi/feature-a.webp",
      "/images/hacker-noroshi/feature-b.webp",
    ]);
  });

  it("sid-note は ja 専用テンプレを持ちながらも images / articles / videos の素材を保持する", () => {
    const sidNote = products.find((p) => p.id === "sid-note");
    expect(sidNote).toBeTruthy();
    expect(hasJaLanding(sidNote)).toBe(true);
    expect(sidNote.images).toHaveLength(4);
    expect(sidNote.images).toEqual([
      "/images/sid-note/pc-top.webp",
      "/images/sid-note/sp-top.webp",
      "/images/sid-note/feature-a.webp",
      "/images/sid-note/feature-b.webp",
    ]);
    expect(sidNote.articles).toHaveLength(1);
    expect(sidNote.articles).toEqual([
      { label: "Zenn", url: "https://zenn.dev/kako_jun/articles/00dde8f9a28524" },
    ]);
    // videos は _app_gallery.html が最大2件まで参照する（YouTube はファサードで埋め込み）。データ保持もここで固定する。
    expect(sidNote.videos).toHaveLength(2);
    expect(sidNote.videos).toEqual([
      "https://youtu.be/bE_fR3AcX78",
      "https://youtu.be/MatsIe3Pgoc",
    ]);
  });

  it("anomaly2-corona-road は自前のスクショ4枚（pc-top → sp-top → feature-a → feature-b）を持つ", () => {
    const a = products.find((p) => p.id === "anomaly2-corona-road");
    expect(a).toBeTruthy();
    expect(a.images).toEqual([
      "/images/anomaly2-corona-road/pc-top.webp",
      "/images/anomaly2-corona-road/sp-top.webp",
      "/images/anomaly2-corona-road/feature-a.webp",
      "/images/anomaly2-corona-road/feature-b.webp",
    ]);
  });

  it("nostalgic は自前のスクショ4枚を images に持つ", () => {
    const nostalgic = products.find((p) => p.id === "nostalgic");
    expect(nostalgic).toBeTruthy();
    expect(nostalgic.images).toEqual([
      "/images/nostalgic/pc-top.webp",
      "/images/nostalgic/sp-top.webp",
      "/images/nostalgic/feature-a.webp",
      "/images/nostalgic/feature-b.webp",
    ]);
  });

  it("sync-stone は ja 専用テンプレを持ちながらも articles の素材を保持し、demoUrl は持たない", () => {
    const syncStone = products.find((p) => p.id === "sync-stone");
    expect(syncStone).toBeTruthy();
    expect(hasJaLanding(syncStone)).toBe(true);
    expect(syncStone.demoUrl).toBeUndefined();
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
  });
});

// ギャラリー・動画のデータ契約（#96）。
describe("products.json images / videos (#96)", () => {
  const staticRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "static");
  const withImages = products.filter((p) => p.images !== undefined);
  const withVideos = products.filter((p) => p.videos !== undefined);
  const isLocalImage = (s) => s.startsWith("/");

  it("images は未設定か文字列配列", () => {
    const bad = withImages.filter((p) => !Array.isArray(p.images) || p.images.some((s) => typeof s !== "string" || !s));
    expect(bad.map((p) => p.id)).toEqual([]);
  });

  it("images の要素は /images/<id>/… の webp・gif・png か https:// の URL", () => {
    const bad = [];
    for (const p of withImages) {
      for (const s of p.images) {
        const ok = /^https:\/\//.test(s) || new RegExp(`^/images/${p.id.replace(/[.]/g, "\\.")}/.+\\.(webp|gif|png)$`).test(s);
        if (!ok) bad.push(`${p.id}: ${s}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("ローカル画像（/images/…）は static 配下に実在する", () => {
    const missing = [];
    for (const p of withImages) {
      for (const s of p.images.filter(isLocalImage)) {
        if (!existsSync(join(staticRoot, s.split(/[?#]/)[0]))) missing.push(`${p.id}: ${s}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("ローカルの foo.webp（-thumb でないもの）には foo-thumb.webp が実在する", () => {
    const missing = [];
    for (const p of withImages) {
      for (const s of p.images.filter(isLocalImage)) {
        const path = s.split(/[?#]/)[0];
        if (!/\.webp$/i.test(path) || /-thumb\.webp$/i.test(path)) continue;
        const thumb = path.replace(/\.webp$/i, "-thumb.webp");
        if (!existsSync(join(staticRoot, thumb))) missing.push(`${p.id}: ${thumb}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("theo-hayami は自前のスクリーンショット4枚を images に持つ", () => {
    const theoHayami = products.find((p) => p.id === "theo-hayami");
    expect(theoHayami).toBeTruthy();
    expect(theoHayami.images).toEqual([
      "/images/theo-hayami/pc-top.webp",
      "/images/theo-hayami/sp-top.webp",
      "/images/theo-hayami/feature-a.webp",
      "/images/theo-hayami/feature-b.webp",
    ]);
  });

  it("videos は未設定か文字列配列で、長さは2以下", () => {
    const bad = withVideos.filter((p) => !Array.isArray(p.videos) || p.videos.some((s) => typeof s !== "string") || p.videos.length > 2);
    expect(bad.map((p) => p.id)).toEqual([]);
  });

  it("videos の各要素は parseVideo が受理する形式（YouTube か mp4/webm）", () => {
    const bad = [];
    for (const p of withVideos) {
      for (const v of p.videos) if (parseVideo(v) === null) bad.push(`${p.id}: ${v}`);
    }
    expect(bad).toEqual([]);
  });

  it("ear-sky は自前の4枚（PC・スマホ・アニメ字幕・投稿フォーム）を images に持つ", () => {
    const earSky = products.find((p) => p.id === "ear-sky");
    expect(earSky).toBeTruthy();
    expect(earSky.images).toEqual([
      "/images/ear-sky/pc-top.webp",
      "/images/ear-sky/sp-top.webp",
      "/images/ear-sky/feature-a.webp",
      "/images/ear-sky/feature-b.webp",
    ]);
  });

  it("lawkit は実行結果の自前スクショ3枚を images に持つ", () => {
    const lawkit = products.find((p) => p.id === "lawkit");
    expect(lawkit.images).toEqual([
      "/images/lawkit/pc-top.webp",
      "/images/lawkit/feature-a.webp",
      "/images/lawkit/feature-b.webp",
    ]);
  });

  it("diffai は自前の3枚（実行例・全体出力・YAML 出力）を images に持つ", () => {
    const diffai = products.find((p) => p.id === "diffai");
    expect(diffai).toBeTruthy();
    expect(diffai.images).toEqual([
      "/images/diffai/pc-top.webp",
      "/images/diffai/feature-a.webp",
      "/images/diffai/feature-b.webp",
    ]);
  });

  it("gitpp は自前のスクショ3枚（実行結果・設定 YAML・ヘルプ）を images に持つ", () => {
    const gitpp = products.find((p) => p.id === "gitpp");
    expect(gitpp).toBeTruthy();
    expect(gitpp.images).toEqual([
      "/images/gitpp/pc-top.webp",
      "/images/gitpp/feature-a.webp",
      "/images/gitpp/feature-b.webp",
    ]);
  });

  it("chillout.nvim は自前のスクショ3枚を持つ", () => {
    const chillout = products.find((p) => p.id === "chillout.nvim");
    expect(chillout).toBeTruthy();
    expect(chillout.images).toEqual([
      "/images/chillout.nvim/pc-top.webp",
      "/images/chillout.nvim/feature-a.webp",
      "/images/chillout.nvim/feature-b.webp",
    ]);
  });

  it("sync-stone は自前のスクショ3枚（拡張ポップアップの進捗・記事情報・書き出された Markdown）を images に持つ", () => {
    const syncStone = products.find((p) => p.id === "sync-stone");
    expect(syncStone).toBeTruthy();
    expect(syncStone.images).toEqual([
      "/images/sync-stone/pc-top.webp",
      "/images/sync-stone/feature-a.webp",
      "/images/sync-stone/feature-b.webp",
    ]);
  });

  it("chunkundo は自前のスクショ3枚（標準 undo との対比・段階的な undo・コマンド一覧）を images に持つ", () => {
    const chunkundo = products.find((p) => p.id === "chunkundo");
    expect(chunkundo).toBeTruthy();
    expect(chunkundo.landingWith).toBe("chillout.nvim");
    expect(chunkundo.images).toEqual([
      "/images/chunkundo/pc-top.webp",
      "/images/chunkundo/feature-a.webp",
      "/images/chunkundo/feature-b.webp",
    ]);
  });

  it("jiwa は自前のスクショ3枚（浮かび上がり・アニメ・ヘルプ）を images に持つ", () => {
    const jiwa = products.find((p) => p.id === "jiwa");
    expect(jiwa).toBeTruthy();
    expect(jiwa.images).toEqual([
      "/images/jiwa/pc-top.webp",
      "/images/jiwa/feature-a.webp",
      "/images/jiwa/feature-b.webp",
    ]);
  });

  it("riscfetch は自前のスクショ3枚（実行結果・全拡張の一覧・別ボード）を images に持ち、外部 URL を直リンクしない", () => {
    const riscfetch = products.find((p) => p.id === "riscfetch");
    expect(riscfetch).toBeTruthy();
    expect(riscfetch.images).toEqual([
      "/images/riscfetch/pc-top.webp",
      "/images/riscfetch/feature-a.webp",
      "/images/riscfetch/feature-b.webp",
    ]);
  });

  it("noun-gender は自前の4枚を images に持つ", () => {
    const ng = products.find((p) => p.id === "noun-gender");
    expect(ng.images).toEqual([
      "/images/noun-gender/pc-top.webp",
      "/images/noun-gender/sp-top.webp",
      "/images/noun-gender/feature-a.webp",
      "/images/noun-gender/feature-b.webp",
    ]);
  });
});
