import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Privacy 記事と footer の導線（#76）。ポリシーは実装の事実を書く。
const zolaRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(zolaRoot, rel), "utf8");
const LANGS = ["en", "ja", "zh", "es"];
const suffix = (lang) => (lang === "en" ? "" : `.${lang}`);

describe("Privacy 記事", () => {
  it.each(LANGS)("%s は post.html・英語 title・posts/privacy で、記事一覧の外にある", (lang) => {
    const file = `content/privacy${suffix(lang)}.md`;
    const fm = read(file).split("+++")[1];
    expect(fm).toMatch(/^template = "post\.html"$/m);
    expect(fm).toMatch(/^title = "Privacy"$/m);
    expect(fm).toMatch(new RegExp(`^path = "${lang === "en" ? "" : lang + "/"}posts/privacy"$`, "m"));
    expect(fm).not.toMatch(/^date =/m);
    expect(fm).not.toMatch(/^\[taxonomies\]/m);
  });

  it.each(LANGS)("%s は localStorage キー・外部サービス・広告のオプトアウトを説明する", (lang) => {
    const body = read(`content/privacy${suffix(lang)}.md`);
    for (const k of ["llll-theme", "llll-lang", "Cloudflare", "Google Fonts", "Nostr", "YouTube", "GitHub", "Nostalgic"]) {
      expect(body, k).toContain(k);
    }
    expect(body).toContain("](https://adssettings.google.com/");
    expect(body).toContain("](https://www.aboutads.info/");
    expect(body).toContain("](https://policies.google.com/technologies/partner-sites");
    expect(body).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}|mailto:/);
  });

  it("使っている localStorage キーが実装に実在する", () => {
    const src = ["static/js/theme-toggle.js", "static/js/lang-pref.js"].filter((f) => existsSync(join(zolaRoot, f))).map(read).join("\n");
    const all = src + read("templates/_theme.html");
    expect(all).toContain("llll-theme");
    expect(all + read("templates/index.html")).toContain("llll-lang");
  });
});

describe("footer の Privacy / About", () => {
  const html = read("templates/index.html").replace(/\{#[\s\S]*?#\}/g, "");
  const social = html.match(/<div class="social">([\s\S]*?)<\/div>/)?.[1] ?? "";

  it("SNS 行の中に、英語表記・内部リンク（target なし）で並ぶ", () => {
    expect(social).toContain('<a href="{{ nav_prefix | safe }}/posts/privacy/">Privacy</a>');
    expect(social).toContain('<a href="{{ nav_prefix | safe }}/posts/start-here/">About</a>');
  });

  it("別枠 .footer-info・翻訳キーを持たない", () => {
    expect(html).not.toContain("footer-info");
    expect(read("config.toml")).not.toMatch(/^(privacy_link|about_link) =/m);
  });

  it.each(LANGS)("start-here（%s）の連絡先 URL は footer の X / GitHub と一致する", (lang) => {
    const body = read(`content/posts/start-here${suffix(lang)}.md`);
    for (const host of ["x.com", "github.com"]) {
      const url = social.match(new RegExp(`href="(https://${host.replace(".", "\\.")}/[^"]+)"`))?.[1];
      expect(url).toBeDefined();
      expect(body).toContain(`](${url})`);
    }
  });
});

describe("記事一覧への混入と旧 URL", () => {
  it("content/posts/ 配下に privacy 記事を置かない（一覧・フィード・コメント同期に混ぜない）", () => {
    expect(readdirSync(join(zolaRoot, "content/posts")).filter((f) => /^privacy/.test(f))).toEqual([]);
  });

  it("_redirects が旧 /privacy/・/about/ を4言語分、新 URL へ 301 で送る", () => {
    const lines = read("static/_redirects").split("\n").filter(Boolean);
    for (const lang of LANGS) {
      const p = lang === "en" ? "" : `/${lang}`;
      expect(lines).toContain(`${p}/privacy/ ${p}/posts/privacy/ 301`);
      expect(lines).toContain(`${p}/about/ ${p}/posts/start-here/ 301`);
    }
  });
});
