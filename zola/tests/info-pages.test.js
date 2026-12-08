import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// プライバシーポリシーと運営者・連絡先（#76）。文章・導線・「ポリシーは実装の事実を書く」の追従を守る。

const __dirname = dirname(fileURLToPath(import.meta.url));
const zolaRoot = join(__dirname, "..");

const LANGS = ["en", "ja", "zh", "es"];
const PAGES = ["privacy", "about"];

function read(rel) {
  return readFileSync(join(zolaRoot, rel), "utf8");
}

/** コメントアウトされた include や src を「ある」と数えないために、Tera / HTML コメントを除く。 */
function readTemplate(rel) {
  return read(rel).replace(/\{#[\s\S]*?#\}/g, "").replace(/<!--[\s\S]*?-->/g, "");
}

function contentPath(page, lang) {
  return lang === "en" ? `content/${page}.md` : `content/${page}.${lang}.md`;
}

function listFiles(rel, ext) {
  return readdirSync(join(zolaRoot, rel), { recursive: true })
    .filter((f) => f.endsWith(ext))
    .map((f) => `${rel}/${f}`);
}

/** テンプレがブラウザに自動で取りに行かせる URL（script / img / iframe の src と、link の href）。 */
function templateLoadUrls(html) {
  const srcs = [...html.matchAll(/<(?:script|img|iframe)\b[^>]*?\ssrc=["']([^"']*)/g)].map((m) => m[1]);
  // canonical と alternate は読み込まれない。
  const hrefs = [...html.matchAll(/<link\b[^>]*>/g)]
    .filter(([tag]) => !/\srel=["'](?:canonical|alternate)["']/.test(tag))
    .map(([tag]) => /\shref=["']([^"']*)/.exec(tag)?.[1])
    .filter(Boolean);
  return [...srcs, ...hrefs];
}

/** 記事 md がブラウザに自動で取りに行かせる URL（画像記法と生 HTML）。コード例は読み込まれないので除く。 */
function markdownLoadUrls(md) {
  const body = md
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, "")
    .replace(/`[^`\n]*`/g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const images = [...body.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map((m) => m[1]);
  const raw = [...body.matchAll(/<(?:script|img|iframe|video|audio|source|embed)\b[^>]*?\ssrc=["']?([^"'\s>]+)/g)].map((m) => m[1]);
  return [...images, ...raw, ...templateLoadUrls(body)];
}

const config = read("config.toml");
const allPages = PAGES.flatMap((page) => LANGS.map((lang) => ({ page, lang, file: contentPath(page, lang) })));

/** privacy の4言語のうち、`name`（バッククォート付き）を列挙していないものを返す。 */
function missingInPrivacy(names) {
  return LANGS.flatMap((lang) => {
    const body = read(contentPath("privacy", lang));
    return names.filter((n) => !body.includes(`\`${n}\``)).map((n) => `${lang}: ${n}`);
  });
}

describe("privacy / about の content", () => {
  it.each(allPages)("$file が info.html テンプレと非空の title を持つ", ({ file }) => {
    expect(existsSync(join(zolaRoot, file))).toBe(true);
    const frontmatter = read(file).split("+++")[1] ?? "";
    expect(frontmatter).toMatch(/^template = "info\.html"$/m);
    expect(frontmatter).toMatch(/^title = "[^"]*\S[^"]*"$/m);
  });

  it.each(allPages)("$file の内部リンクは同じ言語の実在ページを指す", ({ lang, file }) => {
    const links = [...read(file).matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    const prefix = lang === "en" ? "" : `/${lang}`;
    for (const link of links) {
      expect(link.startsWith(`${prefix}/`), `${link} の言語接頭辞`).toBe(true);
      const slug = link.slice(prefix.length).replace(/^\/|\/$/g, "");
      expect(slug, `${link} の言語接頭辞`).not.toMatch(/^(ja|zh|es)(\/|$)/);
      expect(existsSync(join(zolaRoot, contentPath(slug, lang))), `${link} のリンク先`).toBe(true);
    }
  });
});

describe("privacy / about への導線", () => {
  it.each(LANGS)("%s の privacy_link / about_link が非空", (lang) => {
    const header = lang === "en" ? "[translations]" : `[languages.${lang}.translations]`;
    const section = config.split(`\n${header}\n`)[1]?.split(/\n\[/)[0] ?? "";
    expect(section).toMatch(/^privacy_link = "[^"]*\S[^"]*"$/m);
    expect(section).toMatch(/^about_link = "[^"]*\S[^"]*"$/m);
  });

  const linkSources = [
    ["_page_links.html", () => readTemplate("templates/_page_links.html")],
    ["index.html の footer", () => readTemplate("templates/index.html").match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? ""],
  ];

  it.each(linkSources)("%s は言語接頭辞付きの /privacy/ と /about/ を指す", (_name, source) => {
    const html = source();
    expect(html).toContain('href="{{ nav_prefix | safe }}/privacy/"');
    expect(html).toContain('href="{{ nav_prefix | safe }}/about/"');
  });

  const subTemplates = ["post", "posts", "archive", "app", "tags/list", "tags/single", "info", "404"];

  it.each(subTemplates)("%s.html は _page_links.html を include する", (name) => {
    expect(readTemplate(`templates/${name}.html`)).toContain('{% include "_page_links.html" %}');
  });

  it.each([...subTemplates, "index"])("%s.html はリンクに使う nav_prefix を言語から組み立てる", (name) => {
    // 404 は既定言語の1枚だけなので、接頭辞は常に空。
    const expected = name === "404" ? '{% set nav_prefix = "" %}' : '{% set nav_prefix = "/" ~ lang %}';
    expect(readTemplate(`templates/${name}.html`)).toContain(expected);
  });

  it("app.html の include はポップアップが取り込む .app-detail の外にある", () => {
    const parts = readTemplate("templates/app.html").split('<main class="app-detail">');
    expect(parts).toHaveLength(2);
    const [inside, after] = parts[1].split("</main>");
    expect(inside).not.toContain("_page_links.html");
    expect(after).toContain('{% include "_page_links.html" %}');
  });
});

describe("連絡先", () => {
  const footer = read("templates/index.html").match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";

  it.each(LANGS)("about（%s）の X と GitHub の URL はトップ footer と一致する", (lang) => {
    const body = read(contentPath("about", lang));
    for (const host of ["x.com", "github.com"]) {
      const url = footer.match(new RegExp(`href="(https://${host.replace(".", "\\.")}/[^"]+)"`))?.[1];
      expect(url, `footer の ${host}`).toBeDefined();
      expect(body).toContain(`](${url})`);
    }
  });

  const privateContactPatterns = {
    mail: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/,
    mailto: /mailto:/i,
    phone: /(?<![\w-])(0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}|0\d{9,10}|\+\d{1,3}[- ]?\d[\d -]{7,}\d)(?![\w-])/,
    postal: /〒|(?<![\w-])\d{3}-\d{4}(?![\w-])/,
  };
  const found = (text) => Object.keys(privateContactPatterns).filter((k) => privateContactPatterns[k].test(text));

  it("個人連絡先の検出パターンは実例を拾い、日付を拾わない", () => {
    expect(found("a.b@example.co.jp")).toEqual(["mail"]);
    expect(found("[x](mailto:a)")).toEqual(["mailto"]);
    expect(found("090-1234-5678")).toEqual(["phone"]);
    expect(found("+81 90 1234 5678")).toEqual(["phone"]);
    expect(found("〒920-0000")).toEqual(["postal"]);
    expect(found("最終更新: 2026-12-08 [@kako_jun_42]")).toEqual([]);
  });

  it.each(allPages)("$file にメール・電話番号・郵便番号の形がない", ({ file }) => {
    expect(found(read(file))).toEqual([]);
  });
});

describe("privacy の記述は実装の事実に追従する", () => {
  it.each(LANGS)("%s は広告の Cookie と無効化の導線を説明する", (lang) => {
    const body = read(contentPath("privacy", lang));
    expect(body).toMatch(/cookie/i);
    expect(body).toContain("](https://adssettings.google.com/");
    expect(body).toContain("](https://www.aboutads.info/");
    expect(body).toContain("](https://policies.google.com/technologies/partner-sites");
  });

  it("4言語の最終更新日が同じ", () => {
    const dates = LANGS.map((lang) => read(contentPath("privacy", lang)).trim().split("\n").at(-1).match(/\d{4}-\d{2}-\d{2}$/)?.[0]);
    expect(dates[0]).toBeDefined();
    expect(dates).toEqual(LANGS.map(() => dates[0]));
  });

  it("static/js と templates が使う localStorage キーを4言語とも列挙する", () => {
    const keys = new Set();
    for (const file of [...listFiles("static/js", ".js"), ...listFiles("templates", ".html")]) {
      const src = read(file);
      for (const [, arg] of src.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g)) {
        // 引数は文字列リテラルか、同じファイルで定義した定数名。
        const literal = /^["'](.+)["']$/.exec(arg.trim())
          ?? new RegExp(`(?:var|let|const)\\s+${arg.trim()}\\s*=\\s*["']([^"']+)["']`).exec(src);
        expect(literal, `${file} の localStorage キー ${arg} を解決できない`).not.toBeNull();
        keys.add(literal[1]);
      }
    }
    expect([...keys]).toEqual(expect.arrayContaining(["llll-theme", "llll-lang"]));
    expect(missingInPrivacy([...keys])).toEqual([]);
  });

  it("config.toml の Nostr リレーの全ホストを4言語とも列挙する", () => {
    const list = config.match(/^mypace_relays\s*=\s*\[([^\]]*)\]/m)?.[1] ?? "";
    const hosts = [...list.matchAll(/"wss:\/\/([^"/]+)/g)].map((m) => m[1]);
    expect(hosts.length).toBeGreaterThan(0);
    expect(missingInPrivacy(hosts)).toEqual([]);
  });

  it("読み込み URL の抽出は画像・iframe・link を拾い、ただのリンクとコード例を拾わない", () => {
    const md = [
      "![a](https://img.example/a.png)",
      '<iframe\n  src="https://frame.example/x"></iframe>',
      "[link](https://a.example/)",
      "`![c](https://inline.example/c.png)`",
      '```\n<img src="https://fence.example/f.png">\n```',
    ].join("\n");
    expect([...new Set(markdownLoadUrls(md))]).toEqual(["https://img.example/a.png", "https://frame.example/x"]);
    const html = [
      '<link rel="stylesheet" href="https://css.example/s.css" />',
      '<link rel="canonical" href="https://canonical.example/" />',
      '<link rel="alternate" hreflang="en" href="https://alt.example/" />',
      '<a href="https://a.example/">a</a>',
    ].join("\n");
    expect(templateLoadUrls(html)).toEqual(["https://css.example/s.css"]);
  });

  it("自動で読み込む外部ホストを4言語とも列挙する", () => {
    const hosts = new Set();
    const add = (url) => {
      const m = /^(?:https?:)?\/\/([^/?#"']+)/.exec(url ?? "");
      if (m) hosts.add(m[1]);
    };

    // ただのリンク（a href）は対象外。ブラウザが自動で取りに行くものだけを見る。
    for (const file of listFiles("templates", ".html")) templateLoadUrls(readTemplate(file)).forEach(add);
    for (const file of listFiles("content", ".md")) markdownLoadUrls(read(file)).forEach(add);
    add(read("static/js/visits-counter.js").match(/VISITS_API_BASE\s*=\s*"([^"]+)"/)?.[1]);
    for (const product of JSON.parse(read("data/products.json"))) {
      [product.icon, ...(product.images ?? [])].forEach(add);
    }
    // 抽出が空振りして素通りしないための代表値。
    expect([...hosts]).toEqual(expect.arrayContaining([
      "nostalgic.llll-ll.com",
      "api.nostalgic.llll-ll.com",
      "www.youtube-nocookie.com",
      "raw.githubusercontent.com",
      "storage.googleapis.com",
    ]));

    // リポ内の src に現れない読み込み（掲示板コンポーネントのフォント・配信時に差し込まれる計測）。
    hosts.add("fonts.googleapis.com");
    hosts.add("static.cloudflareinsights.com");
    expect(missingInPrivacy([...hosts])).toEqual([]);
  });
});
