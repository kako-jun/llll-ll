import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Issue #84: アプリのリンク行（open / repo / blog… / articles）。
// 記事の front matter `[extra] app = "<id>"` で自動収集し、表記（blog / blogN）・言語 fallback・並び・target を検証する。
// テンプレは zola でしかレンダリングできないので、実ビルド出力を検査する（zola が無い環境では skip）。
// 固定のフィクスチャ記事は一時コピーにだけ足す（リポの content は汚さない）:
//   zz-a    … en のみ・2026-05-01・app=nostalgic / app=diffx
//   zz-b    … ja のみ・2026-07-01・app=nostalgic
//   nostalgic(実記事) … en+ja・2026-06-13
const zolaRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const hasZola = spawnSync("zola", ["--version"]).status === 0 && existsSync(join(zolaRoot, "themes/avel/theme.toml"));

const post = (title, date, app) => `+++\ntitle = "${title}"\ndate = ${date}\n\n[extra]\napp = "${app}"\n+++\n\n${title}\n`;

let work;
let out;
const html = (rel) => readFileSync(join(out, rel), "utf8");

// .app-links（詳細ページ・ポップアップの元）の <a> を {text, href, target, cls} の配列で返す。
function detailLinks(rel) {
  const doc = new DOMParser().parseFromString(html(rel), "text/html");
  return [...doc.querySelectorAll(".app-detail .app-links a")].map((a) => ({
    text: a.textContent,
    href: a.getAttribute("href"),
    target: a.getAttribute("target"),
    cls: a.className,
    blog: a.hasAttribute("data-blog-link"),
  }));
}

function cardLinks(rel, id) {
  const doc = new DOMParser().parseFromString(html(rel), "text/html");
  const card = [...doc.querySelectorAll("article.card")].find((c) => c.querySelector(`.card-title-link[href$="/apps/${id}/"]`));
  return [...card.querySelectorAll(".card-links a")].map((a) => ({ text: a.textContent, href: a.getAttribute("href"), target: a.getAttribute("target") }));
}

describe.skipIf(!hasZola)("アプリのリンク行（実ビルド）", () => {
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), "llll-blog-links-"));
    for (const d of ["content", "data", "templates"]) cpSync(join(zolaRoot, d), join(work, d), { recursive: true });
    cpSync(join(zolaRoot, "config.toml"), join(work, "config.toml"));
    for (const d of ["static", "themes"]) symlinkSync(join(zolaRoot, d), join(work, d));
    writeFileSync(join(work, "content/posts/zz-a.md"), post("A (en only)", "2026-05-01", "nostalgic"));
    writeFileSync(join(work, "content/posts/zz-b.ja.md"), post("B (ja only)", "2026-07-01", "nostalgic"));
    writeFileSync(join(work, "content/posts/zz-c.md"), post("C (diffx)", "2026-05-02", "diffx"));
    out = join(work, "public");
    const r = spawnSync("zola", ["build", "-o", out], { cwd: work, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
  }, 120000);

  afterAll(() => {
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it("1記事: blog（番号なし）で、同じタブ（target なし）・表示言語の記事", () => {
    const en = detailLinks("apps/hacker-noroshi/index.html");
    expect(en.map((l) => l.text)).toEqual(["open", "repo", "blog"]);
    expect(en[2]).toMatchObject({ href: "/posts/hacker-noroshi/", target: null, blog: true });
    const ja = detailLinks("ja/apps/hacker-noroshi/index.html");
    expect(ja[2]).toMatchObject({ text: "blog", href: "/ja/posts/hacker-noroshi/", target: null });
  });

  it("表示言語の記事が無ければ en の記事へ fallback（zh/es）", () => {
    for (const lang of ["zh", "es"]) {
      const links = detailLinks(`${lang}/apps/hacker-noroshi/index.html`);
      expect(links[2]).toMatchObject({ text: "blog", href: "/posts/hacker-noroshi/", target: null });
    }
  });

  it("open は .app-open・外部リンクは別タブのまま", () => {
    const [open, repo] = detailLinks("apps/hacker-noroshi/index.html");
    expect(open).toMatchObject({ text: "open", cls: "app-open", target: "_blank" });
    expect(repo).toMatchObject({ text: "repo", cls: "", target: "_blank" });
  });

  it("2記事以上: 日付の古い順に blog1, blog2, blog3。言語違いは1リンクにまとめ、無い言語は en → ja で fallback", () => {
    const blogs = (rel) => detailLinks(rel).filter((l) => l.blog);
    // en: zz-a(en) / nostalgic(en) / zz-b(ja のみ → ja へ fallback)
    expect(blogs("apps/nostalgic/index.html").map((l) => [l.text, l.href])).toEqual([
      ["blog1", "/posts/zz-a/"],
      ["blog2", "/posts/nostalgic/"],
      ["blog3", "/ja/posts/zz-b/"],
    ]);
    // ja: zz-a は ja が無いので en へ、他は ja
    expect(blogs("ja/apps/nostalgic/index.html").map((l) => [l.text, l.href])).toEqual([
      ["blog1", "/posts/zz-a/"],
      ["blog2", "/ja/posts/nostalgic/"],
      ["blog3", "/ja/posts/zz-b/"],
    ]);
    // zh: 同じ（zh 記事なし → en → ja）
    expect(blogs("zh/apps/nostalgic/index.html").map((l) => l.href)).toEqual(["/posts/zz-a/", "/posts/nostalgic/", "/ja/posts/zz-b/"]);
  });

  it("並びは open → repo → blog… → 既存の外部記事（articles）。articles は別タブのまま残る", () => {
    const links = detailLinks("apps/diffx/index.html");
    expect(links.map((l) => l.text)).toEqual(["repo", "blog", "Dev.to", "Zenn"]);
    expect(links[1]).toMatchObject({ href: "/posts/zz-c/", target: null });
    expect(links[2].target).toBe("_blank");
    expect(links[3].target).toBe("_blank");
  });

  it("紐づく記事が無いアプリには blog を出さず、articles はそのまま", () => {
    const links = detailLinks("apps/sync-stone/index.html");
    expect(links.some((l) => l.blog)).toBe(false);
    expect(links.map((l) => l.text)).toContain("Zenn");
  });

  it("カード（トップ）にも open / repo / blog。カードは articles を出さない", () => {
    const hn = cardLinks("index.html", "hacker-noroshi");
    expect(hn.map((l) => l.text)).toEqual(["open", "repo", "blog"]);
    expect(hn[2]).toMatchObject({ href: "/posts/hacker-noroshi/", target: null });
    expect(cardLinks("ja/index.html", "hacker-noroshi")[2].href).toBe("/ja/posts/hacker-noroshi/");
    expect(cardLinks("index.html", "diffx").map((l) => l.text)).toEqual(["repo", "blog"]);
  });

  it("記事はブログ一覧・Atom から除外されない", () => {
    expect(html("posts/index.html")).toContain("/posts/hacker-noroshi/");
    expect(html("atom.xml")).toContain("/posts/hacker-noroshi/");
  });
});

describe("open の強調は太字だけ（3か所で同じ）", () => {
  const src = (rel) => readFileSync(join(zolaRoot, rel), "utf8");
  it("index.html（カード・ポップアップ）と app.html（詳細ページ）に .app-open { font-weight: bold } がある", () => {
    expect(src("templates/index.html")).toMatch(/\.card-links \.app-open,\s*\.modal-body \.app-detail \.app-links \.app-open \{ font-weight: bold; \}/);
    expect(src("templates/app.html")).toMatch(/\.app-detail \.app-links \.app-open \{ font-weight: bold; \}/);
  });
  it("下線・背景・枠・色は足していない", () => {
    for (const f of ["templates/index.html", "templates/app.html"]) {
      const rules = src(f).match(/[^{}\n]*\.app-open[^{]*\{[^}]*\}/g) || [];
      expect(rules.length).toBeGreaterThan(0);
      for (const r of rules) expect(r).not.toMatch(/underline|background|border|color|outline|text-shadow/);
    }
  });
});

describe("ポップアップ内の blog リンクは素の遷移（履歴を触らない）", () => {
  it("data-blog-link のクリックは preventDefault されず、pushState/replaceState も呼ばれない", async () => {
    document.body.innerHTML = `
      <div class="modal-overlay" hidden><div class="modal" tabindex="-1">
        <button class="modal-close"></button>
        <div class="modal-body"><div class="app-detail"><div class="app-links">
          <a id="blog" data-blog-link href="/posts/hacker-noroshi/">blog</a>
        </div></div></div>
      </div></div>
      <article class="card"><a class="card-title-link" href="/apps/x/">x</a><div class="card-links"><a id="cardblog" data-blog-link href="/posts/y/">blog</a></div></article>`;
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    vi.resetModules();
    await import("../static/js/app-popup.js");
    const seen = [];
    // app-popup.js の後に登録＝その処理が済んだ後の defaultPrevented を見る。jsdom の遷移（未実装）は止める。
    document.addEventListener("click", (e) => { seen.push(e.defaultPrevented); e.preventDefault(); });
    for (const id of ["blog", "cardblog"]) {
      document.getElementById(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    }
    expect(seen).toEqual([false, false]);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
