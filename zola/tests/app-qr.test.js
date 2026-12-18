// @vitest-environment node
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { scanImageData } from "@undecaf/zbar-wasm";
import { isQrTarget, qrPath } from "../scripts/gen-app-qr.mjs";

// アプリの QR（#102）。規則・画像・テンプレの include 漏れ・QR の中身（デコードして demoUrl と一致）を固定する。
// 実ブラウザでの見た目（緑・mask・スマホ幅）は手動検証（PR に記録）。

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const products = JSON.parse(readFileSync(join(root, "data/products.json"), "utf8"));
const tpl = (f) => readFileSync(join(root, "templates", f), "utf8");
const targets = products.filter(isQrTarget);
const norm = (u) => u.replace(/\/$/, "");

describe("QR の対象規則", () => {
  it("demoUrl のホストが *.llll-ll.com のアプリだけが対象（ライブラリ・CLI・外部ホストは対象外）", () => {
    for (const p of products) {
      const host = typeof p.demoUrl === "string" ? p.demoUrl.split("/")[2] || "" : "";
      const expected = !!p.demoUrl && p.demoUrl.startsWith("https://") && host.endsWith(".llll-ll.com");
      expect(isQrTarget(p), p.id).toBe(expected);
    }
    expect(targets.length).toBeGreaterThan(0);
    expect(isQrTarget(products.find((p) => p.id === "jiwa"))).toBe(false); // crates.io
    expect(isQrTarget(products.find((p) => p.id === "gitpp"))).toBe(false); // demoUrl なし
  });

  it("テンプレの判定は同じ規則（https:// ＋ ホストが .llll-ll.com で終わる）", () => {
    const t = tpl("_app_qr.html");
    expect(t).toContain('starting_with(pat="https://")');
    expect(t).toContain('ending_with(pat=".llll-ll.com")');
    expect(t).toContain("nth(n=2)");
  });
});

describe("QR 画像", () => {
  it("対象全件に zola/static/images/qr/<id>.png があり、対象外には無い", () => {
    for (const p of products) expect(existsSync(qrPath(p.id)), p.id).toBe(isQrTarget(p));
    const dir = join(root, "static/images/qr");
    const ids = new Set(targets.map((p) => p.id));
    for (const f of readdirSync(dir)) expect(ids.has(f.replace(/\.png$/, "")), f).toBe(true);
  });

  it("黒 on 透明（mask 用）で、デコードすると demoUrl と一致する", async () => {
    for (const p of targets) {
      const meta = await sharp(qrPath(p.id)).metadata();
      expect(meta.format, p.id).toBe("png");
      expect(meta.hasAlpha, p.id).toBe(true);
      // 透明部分と不透明部分の両方があり、不透明部分は黒（mask にして背景色で塗るため）
      const { data, info } = await sharp(qrPath(p.id)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let opaque = 0, transparent = 0, lightOpaque = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 200) { opaque++; if (data[i] > 60) lightOpaque++; }
        else if (data[i + 3] < 50) transparent++;
      }
      expect(opaque, p.id).toBeGreaterThan(0);
      expect(transparent, p.id).toBeGreaterThan(0);
      expect(lightOpaque / opaque, p.id).toBeLessThan(0.01);
      // 白地に敷いて静かな余白を足し、jsQR で読む
      const flat = await sharp(qrPath(p.id)).flatten({ background: "#ffffff" }).extend({ top: 40, bottom: 40, left: 40, right: 40, background: "#ffffff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      // jsQR は丸ドット・丸 finder を読めない（実機の zbar 系は読める）ので、zbar の wasm 版で読む
      const found = await scanImageData({ data: new Uint8ClampedArray(flat.data), width: flat.info.width, height: flat.info.height, colorSpace: "srgb" });
      expect(found.map((s) => norm(s.decode())), p.id).toEqual([norm(p.demoUrl)]);
    }
  });
});

describe("テンプレの include と見た目の契約", () => {
  const landings = readdirSync(join(root, "templates")).filter((f) => /^landing-.+\.html$/.test(f));

  it("app.html と全ランディングが _app_qr.html を include する（漏れ検出）", () => {
    expect(landings.length).toBeGreaterThan(0);
    expect(tpl("app.html")).toContain('{% include "_app_qr.html" %}');
    expect(tpl("_landing_summary.html")).toContain('{% include "_app_qr.html" %}');
    for (const f of landings) expect(tpl(f), f).toContain('{% include "_landing_summary.html" %}');
  });

  it("QR は .app-detail の右下の角に絶対配置（#116）: 72px・行を作らない・重なり避けの padding-right・全ページ同じ部品", () => {
    const css = tpl("_app_qr.html");
    expect(css).toMatch(/\n  \.app-detail \{ position: relative; \}/); // 位置の基準は :has() に依存させない
    expect(css).toMatch(/position: absolute; right: 0; bottom: 0;/);
    expect(css).toMatch(/width: 72px; height: 72px;/);
    expect(css).toMatch(/> :is\(\.app-tags, \.app-links, \.app-meta, \.app-effort\) \{ padding-right: 84px; \}/);
    expect(css).not.toContain("112px");
    expect(css).not.toMatch(/margin:[^;]*auto/);
    expect(css).not.toMatch(/float:/);
    expect(css).not.toContain("align-self");
  });

  it("LP 末尾は QR を panel の内側へ寄せ（右端にくっつけない）、タグ・日付は断片でなく head 側 CSS で隠す", () => {
    const summary = tpl("_landing_summary_css.html");
    expect(summary).toContain("right:24px; bottom:36px;");
    expect(summary).toMatch(/:has\(> \.app-qr\) > \.app-links \{ min-height:72px;/);
    expect(summary).toMatch(/\.app-tags, [^{]*\.app-meta, [^{]*\.app-effort, [^{]*\.app-effort-corner \{ display:none; \}/);
    // 断片（_landing_summary.html）自体にはタグ・日付・QR を残す＝ポップアップは #142 前と同じ内容
    const frag = tpl("_landing_summary.html");
    for (const c of ["app-tags", "app-meta", '{% include "_app_qr.html" %}']) expect(frag).toContain(c);
    expect(frag).not.toContain("<style");
  });

  it("LP 経由のポップアップの再構築コスト（#145）: QR の真上・右寄せの同じ列。リンク行は変えず、カードと同じバッジ部品を使う", () => {
    const corner = tpl("_app_effort_corner.html");
    expect(corner).toContain('{% include "_app_effort_badge.html" %}');
    expect(corner).toMatch(/\.app-detail > \.app-effort-corner \{ position: absolute; right: 0; bottom: 0; max-width: 84px;/);
    expect(corner).toMatch(/:has\(> \.app-qr\) > \.app-effort-corner \{ bottom: 76px; \}/);
    expect(corner).toMatch(/:has\(> \.app-effort-corner\) > :is\(\.app-desc, \.app-tags, \.app-links, \.app-meta\) \{ padding-right: 84px; \}/);
    // リンク行（_app_links.html）には触れない: バッジはリンク行の中に入らない
    expect(tpl("_landing_summary.html")).toMatch(/\{% include "_app_effort_corner\.html" %\}\s*\n\s*\{% include "_app_qr\.html" %\}/);
    expect(tpl("_app_links.html")).not.toContain("effort");
    // 一覧カードも同じバッジ部品。app.html の既存 .app-effort は別物で変えない
    expect(tpl("index.html")).toContain('{% include "_app_effort_badge.html" %}');
    expect(tpl("index.html")).not.toContain('<span class="card-effort"');
    expect(tpl("app.html")).toContain('class="app-effort"');
    expect(tpl("_landing_summary.html")).not.toContain("<style");
    // LP 本体では corner 由来の padding-right を打ち消し、QR がある時の分だけ残す（head 側 CSS・断片外）
    const head = tpl("_landing_summary_css.html");
    expect(head).toMatch(/:has\(> \.app-effort-corner\) > :is\(\.app-desc, \.app-tags, \.app-links, \.app-meta\) \{ padding-right:0; \}/);
    expect(head).toMatch(/:has\(> \.app-effort-corner\):has\(> \.app-qr\) > :is\(\.app-tags, \.app-links, \.app-meta\) \{ padding-right:84px; \}/);
  });

  it("ポップアップ・app.html は緑、LP の QR は共通 summary CSS の llll-ll 色を使う", () => {
    expect(tpl("index.html")).toMatch(/\.modal-body \.app-detail \.app-qr \{ --app-qr-color: var\(--border\); \}/);
    expect(tpl("app.html")).toMatch(/\.app-detail \.app-qr \{ --app-qr-color: var\(--border\); \}/);
    expect(tpl("_landing_summary_css.html")).toMatch(/\.app-detail\.landing-summary \.app-qr \{ --app-qr-color:\{\{ config\.extra\.border \}\};/);
    for (const f of landings) expect(tpl(f), f).toContain('{% include "_landing_summary_css.html" %}');
  });

  it("部品は mask 方式・role=img・aria-label（URL入り）で、スマホ幅でも隠さずはみ出さない", () => {
    const t = tpl("_app_qr.html");
    expect(t).toContain("mask: var(--app-qr-img)");
    expect(t).toContain('role="img"');
    expect(t).toMatch(/aria-label="[^"]*\{\{ app\.demoUrl \}\}"/);
    expect(t).toContain("max-width: 100%");
    expect(t).not.toMatch(/display:\s*none/);
    expect(t).not.toMatch(/@media/);
  });

  it("QR のキャプション翻訳キー qr_aria が全言語にある", () => {
    const cfg = readFileSync(join(root, "config.toml"), "utf8");
    expect((cfg.match(/^qr_aria = /gm) || []).length).toBe(4);
  });
});
