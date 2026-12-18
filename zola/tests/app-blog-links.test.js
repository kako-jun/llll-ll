import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Issue #84: アプリのリンク行（open / repo / blog… / articles）。
// 記事の front matter `[extra] app = "<id>"` を、どれか1言語のファイルに書けば全言語の画面に出る（同じ slug は同じ記事）。
// テンプレは zola でしかレンダリングできないので、実ビルド出力を検査する（zola が無い環境では skip）。
// 実記事・実データ（products.json の articles 以外）には依存せず、一時コピーにフィクスチャ記事を足して検証する。
// 使うアプリ id は products.json から「open/repo があり articles が無く、実記事が紐づいていない」ものを順に借りる。
const zolaRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const hasZola = spawnSync("zola", ["--version"]).status === 0 && existsSync(join(zolaRoot, "themes/avel/theme.toml"));

const products = JSON.parse(readFileSync(join(zolaRoot, "data/products.json"), "utf8"));
const realLinked = new Set(
  readdirSync(join(zolaRoot, "content/posts"))
    .filter((f) => f.endsWith(".md") && !f.startsWith("_"))
    .map((f) => readFileSync(join(zolaRoot, "content/posts", f), "utf8").match(/^app = "(.+)"$/m)?.[1])
    .filter(Boolean),
);
const plain = products.filter((p) => !p.draft && p.demoUrl && p.repositoryUrl && !p.articles && !realLinked.has(p.id)).map((p) => p.id);
const withArticles = products.find((p) => !p.draft && p.articles && p.articles.length >= 2 && !realLinked.has(p.id));
const [ID_EN, ID_JA, ID_EN_ONLY_APP, ID_JA_ONLY_APP, ID_BOTH, ID_NONE, ID_MULTI] = plain;

// front matter。app を省略すると紐づけなし（同 slug の他言語ファイルの app が引き継がれることを検査する）。
const post = (title, date, app) => `+++\ntitle = "${title}"\ndate = ${date}\n${app ? `\n[extra]\napp = "${app}"\n` : ""}+++\n\n${title}\n`;
const FILES = {
  // en だけ（app は en に）
  "zz-en.md": post("EN only", "2026-05-01", ID_EN),
  // ja だけ（app は ja に）
  "zz-ja.ja.md": post("JA only", "2026-05-02", ID_JA),
  // en+ja・app は en だけ
  "zz-enapp.md": post("EN app", "2026-05-03", ID_EN_ONLY_APP),
  "zz-enapp.ja.md": post("EN app (ja)", "2026-05-03"),
  // en+ja・app は ja だけ
  "zz-jaapp.md": post("JA app", "2026-05-04"),
  "zz-jaapp.ja.md": post("JA app (ja)", "2026-05-04", ID_JA_ONLY_APP),
  // en+ja・両方に app（1記事として数える）
  "zz-both.md": post("both", "2026-05-05", ID_BOTH),
  "zz-both.ja.md": post("both (ja)", "2026-05-05", ID_BOTH),
  // app なし → どのアプリにも出ない
  "zz-none.md": post("none", "2026-05-06"),
  "zz-none.ja.md": post("none (ja)", "2026-05-06"),
  // 複数記事（slug 3つ・言語ファイル4つ）: m1(en) 06-01 / m2(ja のみ) 06-02 / m3(en+ja・app は ja のみ) 06-02（同日は slug 順）
  "zz-m1.md": post("M1", "2026-06-01", ID_MULTI),
  "zz-m2.ja.md": post("M2", "2026-06-02", ID_MULTI),
  "zz-m3.md": post("M3", "2026-06-02"),
  "zz-m3.ja.md": post("M3 (ja)", "2026-06-02", ID_MULTI),
  // articles（外部記事）を持つアプリ
  "zz-w.md": post("W", "2026-05-07", withArticles.id),
};

let work;
let out;
const html = (rel) => readFileSync(join(out, rel), "utf8");
const prefix = { en: "", ja: "ja/", zh: "zh/", es: "es/" };

// .app-links（詳細ページ・ポップアップの元）の <a> を配列で返す。
function detailLinks(lang, id) {
  const doc = new DOMParser().parseFromString(html(`${prefix[lang]}apps/${id}/index.html`), "text/html");
  return [...doc.querySelectorAll(".app-detail .app-links a")].map((a) => ({
    text: a.textContent,
    href: a.getAttribute("href"),
    target: a.getAttribute("target"),
    cls: a.className,
    blog: a.hasAttribute("data-blog-link"),
  }));
}
const blogs = (lang, id) => detailLinks(lang, id).filter((l) => l.blog).map((l) => [l.text, l.href]);

function cardLinks(lang, id) {
  const doc = new DOMParser().parseFromString(html(`${prefix[lang]}index.html`), "text/html");
  const card = [...doc.querySelectorAll("article.card")].find((c) => c.querySelector(`.card-title-link[href$="/apps/${id}/"]`));
  return [...card.querySelectorAll(".card-links a")].map((a) => ({ text: a.textContent, href: a.getAttribute("href"), target: a.getAttribute("target") }));
}

describe.skipIf(!hasZola)("アプリのリンク行（実ビルド）", () => {
  beforeAll(() => {
    expect(plain.length).toBeGreaterThanOrEqual(7);
    work = mkdtempSync(join(tmpdir(), "llll-blog-links-"));
    for (const d of ["content", "data", "templates"]) cpSync(join(zolaRoot, d), join(work, d), { recursive: true });
    cpSync(join(zolaRoot, "config.toml"), join(work, "config.toml"));
    for (const d of ["static", "themes"]) symlinkSync(join(zolaRoot, d), join(work, d));
    for (const [f, body] of Object.entries(FILES)) writeFileSync(join(work, "content/posts", f), body);
    out = join(work, "public");
    const r = spawnSync("zola", ["build", "-o", out], { cwd: work, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
  }, 120000);

  afterAll(() => {
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it("en だけに記事がある: 全言語に blog（zh/es/ja も en の記事へ fallback）", () => {
    for (const lang of ["en", "ja", "zh", "es"]) expect(blogs(lang, ID_EN), lang).toEqual([["blog", "/posts/zz-en/"]]);
  });

  it("ja だけに記事がある: 全言語に blog（en/zh/es は ja の記事へ fallback）", () => {
    for (const lang of ["en", "ja", "zh", "es"]) expect(blogs(lang, ID_JA), lang).toEqual([["blog", "/ja/posts/zz-ja/"]]);
  });

  it("app が en ファイルだけにあっても、同じ slug の ja にも引き継がれる（表示言語の記事を選ぶ）", () => {
    expect(blogs("en", ID_EN_ONLY_APP)).toEqual([["blog", "/posts/zz-enapp/"]]);
    expect(blogs("ja", ID_EN_ONLY_APP)).toEqual([["blog", "/ja/posts/zz-enapp/"]]);
    expect(blogs("zh", ID_EN_ONLY_APP)).toEqual([["blog", "/posts/zz-enapp/"]]);
    expect(blogs("es", ID_EN_ONLY_APP)).toEqual([["blog", "/posts/zz-enapp/"]]);
  });

  it("app が ja ファイルだけにあっても、同じ slug の en にも引き継がれる", () => {
    expect(blogs("en", ID_JA_ONLY_APP)).toEqual([["blog", "/posts/zz-jaapp/"]]);
    expect(blogs("ja", ID_JA_ONLY_APP)).toEqual([["blog", "/ja/posts/zz-jaapp/"]]);
    expect(blogs("zh", ID_JA_ONLY_APP)).toEqual([["blog", "/posts/zz-jaapp/"]]);
  });

  it("両方に app があっても1記事（blog1/blog2 にならない）", () => {
    for (const lang of ["en", "ja", "zh", "es"]) expect(blogs(lang, ID_BOTH).length, lang).toBe(1);
    expect(blogs("ja", ID_BOTH)).toEqual([["blog", "/ja/posts/zz-both/"]]);
  });

  it("どちらにも app が無い記事はどのアプリにも出ない", () => {
    for (const id of [ID_EN, ID_JA, ID_BOTH, ID_MULTI]) {
      for (const lang of ["en", "ja"]) expect(blogs(lang, id).flat().some((x) => x.includes("zz-none")), id).toBe(false);
    }
    expect(blogs("en", ID_NONE)).toEqual([]);
    expect(blogs("ja", ID_NONE)).toEqual([]);
  });

  it("複数記事: 数えるのは slug（4ファイルでも blog1〜3）。日付の古い順・同日は slug 順。表示言語 → en → ja", () => {
    expect(blogs("en", ID_MULTI)).toEqual([["blog1", "/posts/zz-m1/"], ["blog2", "/ja/posts/zz-m2/"], ["blog3", "/posts/zz-m3/"]]);
    expect(blogs("ja", ID_MULTI)).toEqual([["blog1", "/posts/zz-m1/"], ["blog2", "/ja/posts/zz-m2/"], ["blog3", "/ja/posts/zz-m3/"]]);
    for (const lang of ["zh", "es"]) expect(blogs(lang, ID_MULTI).map((b) => b[1]), lang).toEqual(["/posts/zz-m1/", "/ja/posts/zz-m2/", "/posts/zz-m3/"]);
  });

  it("open は .app-open・外部リンク（open/repo）は別タブ・blog は同じタブ", () => {
    const [open, repo, blog] = detailLinks("en", ID_EN);
    expect(open).toMatchObject({ text: "open", cls: "app-open", target: "_blank" });
    expect(repo).toMatchObject({ text: "repo", cls: "", target: "_blank" });
    expect(blog).toMatchObject({ text: "blog", target: null });
  });

  it("並びは open → repo → blog… → 既存の外部記事（articles）。articles は別タブのまま残る", () => {
    const links = detailLinks("en", withArticles.id);
    const labels = withArticles.articles.map((a) => a.label);
    expect(links.map((l) => l.text)).toEqual([...(withArticles.demoUrl ? ["open"] : []), ...(withArticles.repositoryUrl ? ["repo"] : []), "blog", ...labels]);
    for (const l of links.filter((x) => labels.includes(x.text))) expect(l.target).toBe("_blank");
  });

  it("紐づく記事が無いアプリには blog を出さず、articles はそのまま", () => {
    const other = products.find((p) => !p.draft && p.articles && p.id !== withArticles.id && !realLinked.has(p.id));
    const links = detailLinks("en", other.id);
    expect(links.some((l) => l.blog)).toBe(false);
    expect(links.map((l) => l.text)).toContain(other.articles[0].label);
  });

  it("カード（トップ）にも open / repo / blog。カードは articles を出さない", () => {
    const c = cardLinks("en", ID_EN);
    expect(c.map((l) => l.text)).toEqual(["more", "open", "repo", "blog"]);
    expect(c[3]).toMatchObject({ href: "/posts/zz-en/", target: null });
    expect(cardLinks("ja", ID_EN_ONLY_APP)[3].href).toBe("/ja/posts/zz-enapp/");
    expect(cardLinks("en", withArticles.id).map((l) => l.text)).toEqual(["more", ...(withArticles.demoUrl ? ["open"] : []), ...(withArticles.repositoryUrl ? ["repo"] : []), "blog"]);
  });

  it("記事はブログ一覧・Atom から除外されない", () => {
    expect(html("posts/index.html")).toContain("/posts/zz-en/");
    expect(html("atom.xml")).toContain("/posts/zz-en/");
  });

  it("実記事（hacker-noroshi / machigai-salad / nostalgic）は en の1行だけで全言語に出る", () => {
    for (const id of ["hacker-noroshi", "machigai-salad", "nostalgic"]) {
      expect(blogs("en", id)).toEqual([["blog", `/posts/${id}/`]]);
      expect(blogs("ja", id)).toEqual([["blog", `/ja/posts/${id}/`]]);
      expect(blogs("zh", id)).toEqual([["blog", `/posts/${id}/`]]);
      expect(blogs("es", id)).toEqual([["blog", `/posts/${id}/`]]);
    }
  });
});

describe("open だけがボタン形状（3か所で同じ・#94）", () => {
  const src = (rel) => readFileSync(join(zolaRoot, rel), "utf8");
  const btn = /font-weight: bold;\s*background: var\(--border\);\s*color: var\(--bg\);\s*border: 1px solid var\(--border\);/;
  it("index.html（カード・ポップアップ）と app.html（詳細ページ）の .app-open が塗り＋枠＋太字", () => {
    expect(src("templates/index.html")).toMatch(/\.card-links \.app-open,\s*\.modal-body \.app-detail \.app-links \.app-open \{\s*font-weight: bold;/);
    expect(src("templates/index.html")).toMatch(btn);
    expect(src("templates/app.html")).toMatch(/\.app-detail \.app-links \.app-open \{\s*font-weight: bold;/);
    expect(src("templates/app.html")).toMatch(btn);
  });
  it("ランディング導線は独立した枠・ボタンを持たない素のリンク（.modal-landing の装飾ルールなし・.landing-cta 廃止）", () => {
    const idx = src("templates/index.html");
    expect(idx).not.toMatch(/\.modal-landing \{/);
    expect(idx).toMatch(/\.modal-landing\[hidden\]\s*\{\s*display:\s*none/);
    expect(src("templates/app.html")).not.toContain("landing-cta");
  });
  it("影・グラデーション・下線は足していない（.app-open を含むルール全体＝複数行を見る）", () => {
    for (const f of ["templates/index.html", "templates/app.html"]) {
      // セレクタに .app-open を含む { ... } ブロック全体（改行をまたぐ）を取る。
      const rules = src(f).match(/[^{}]*\.app-open[^{}]*\{[^}]*\}/g) || [];
      expect(rules.length).toBeGreaterThan(0);
      for (const r of rules) expect(r).not.toMatch(/shadow|gradient|underline/);
    }
  });
  it(".card-links は折り返す（狭い幅で open + repo + blog… がはみ出さない）", () => {
    expect(src("templates/index.html")).toMatch(/\.card-links \{[^}]*flex-wrap: wrap;/);
  });
});

describe("ポップアップ内・カード上の blog リンクは素の遷移（履歴を触らない）", () => {
  // 実際の app-popup.js をクリックイベントで動かす（ガード等を足さなくても、blog が /apps/ 形でないため素の遷移になる）。
  // 壊れ方の例: モーダル内リンクの除外やアプリ詳細判定が崩れて preventDefault / pushState が走ると落ちる。
  it("モーダル内・カード上の blog クリックで preventDefault も pushState/replaceState も起きない（外部リンクも同様）", async () => {
    document.body.innerHTML = `
      <div class="modal-overlay"><div class="modal" tabindex="-1">
        <button class="modal-close"></button>
        <div class="modal-body"><div class="app-detail"><div class="app-links">
          <a id="blog" href="/posts/hacker-noroshi/">blog</a>
          <a id="repo" href="https://github.com/kako-jun/x" target="_blank">repo</a>
        </div></div></div>
      </div></div>
      <article class="card"><a class="card-title-link" href="/apps/x/">x</a><div class="card-links"><a id="cardblog" href="/ja/posts/y/">blog</a></div></article>`;
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    vi.resetModules();
    await import("../static/js/app-popup.js");
    const seen = [];
    // app-popup.js の後に登録＝その処理の後の defaultPrevented を見る。jsdom の遷移（未実装）は止める。
    document.addEventListener("click", (e) => { seen.push(e.defaultPrevented); e.preventDefault(); });
    for (const id of ["blog", "repo", "cardblog"]) {
      document.getElementById(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    }
    expect(seen).toEqual([false, false, false]);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("対照: カードのアプリ詳細リンクは同じ仕組みでポップアップの pushState を起こす（検査が実際に効いている証拠）", async () => {
    document.body.innerHTML = `
      <div class="modal-overlay" hidden><div class="modal" tabindex="-1"><button class="modal-close"></button><div class="modal-body"></div></div></div>
      <article class="card"><a id="detail" class="card-title-link" href="/apps/x/">x</a></article>`;
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    const push = vi.spyOn(history, "pushState");
    vi.resetModules();
    await import("../static/js/app-popup.js");
    document.getElementById("detail").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(push).toHaveBeenCalledTimes(1);
  });
});
