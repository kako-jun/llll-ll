#!/usr/bin/env node
// gen-app-qr.mjs — アプリの QR（黒 on 透明 PNG）を作る（Issue #102）。
//
// QR は CSS の mask として使い、背景色で塗る（フッターの .share-qr と同じ方式）ので、画像は「黒 on 透明」。
// 置き場は zola/static/images/qr/<id>.png。同名で上書きすれば差し替わる（自作のアイコン入り QR ができたらそれを置く）。
//
// 使い方（zola/ で）:
//   node scripts/gen-app-qr.mjs                生成対象のうち画像がまだ無いものを全部作る
//   node scripts/gen-app-qr.mjs <id> ...       指定アプリを作る（既にあれば上書き）
//   node scripts/gen-app-qr.mjs convert <id> <src>   既存の QR 画像（黒 on 白など）を黒 on 透明に変換して置く
//   node scripts/gen-app-qr.mjs --list         対象一覧を出す
//
// 対象の規則（テンプレ _app_qr.html と同じ・データ駆動）: demoUrl のホストが *.llll-ll.com のアプリ。
// 見た目は 3min の QR 機能（react-qrcode-logo）に合わせる: ecLevel H・丸ドット・丸い finder・中央にアプリのアイコン
// （mask 用に単色化。単色化できない写真風アイコンはロゴ無し）。
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import sharp from "sharp";

const zolaRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(zolaRoot, "static/images/qr");
const products = JSON.parse(readFileSync(join(zolaRoot, "data/products.json"), "utf8"));

/** demoUrl のホストが *.llll-ll.com か（_app_qr.html の規則と同じ）。 */
export function isQrTarget(p) {
  const u = p && p.demoUrl;
  if (typeof u !== "string" || !u.startsWith("https://")) return false;
  const host = u.split("/")[2] || "";
  return host.endsWith(".llll-ll.com");
}
export const qrPath = (id) => join(outDir, `${id}.png`);

const MODULE = 12; // 1モジュールのpx
const MARGIN = 1; // 画像内の余白（モジュール数）。周囲の静かな領域は CSS の padding でも足す
const SEP_MIN = 0.8; // 単色化の分離度（Otsu のクラス間分散比）。これ未満は写真風とみなしロゴ無し
const DOT = 0.42; // ドット半径（モジュール比）

/** アイコンを単色化して { png(base64), ok } を返す。分離が弱い（写真風）なら ok=false。 */
async function monoLogo(iconFile, px) {
  const { data } = await sharp(iconFile)
    .flatten({ background: "#ffffff" })
    .resize(px, px, { fit: "cover" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const hist = new Array(256).fill(0);
  for (const v of data) hist[v]++;
  const total = data.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0, sumB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  let sumSq = 0;
  const mean = sumAll / total;
  for (let i = 0; i < 256; i++) sumSq += hist[i] * (i - mean) ** 2;
  const sep = sumSq ? best / (total * sumSq) : 0; // 0..1
  // 少数側を「インク」にする（ロゴの図柄は背景より面積が小さいことが多い）
  const dark = data.reduce((n, v) => n + (v <= thr ? 1 : 0), 0);
  const inkIsDark = dark <= total - dark;
  const alpha = Buffer.alloc(total);
  for (let i = 0; i < total; i++) alpha[i] = (data[i] <= thr) === inkIsDark ? 255 : 0;
  const png = await sharp({ create: { width: px, height: px, channels: 3, background: "#000000" } })
    .joinChannel(alpha, { raw: { width: px, height: px, channels: 1 } })
    .png()
    .toBuffer();
  const inkRatio = (inkIsDark ? dark : total - dark) / total;
  return { png: png.toString("base64"), sep, inkRatio, ok: sep >= SEP_MIN && inkRatio > 0.04 && inkRatio < 0.6 };
}

/** QR を SVG 文字列で組む。 */
async function buildSvg(url, iconFile) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "H" });
  const n = qr.modules.size;
  const get = (r, c) => qr.modules.get(r, c) === 1;
  const size = (n + MARGIN * 2) * MODULE;
  const logoFrac = 0.25; // 3min と同じ: QR 幅の 25%
  const logoPx = Math.round(n * logoFrac) ;
  // 中央のクリア領域（奇数モジュール幅にして中央揃え）
  const clear = logoPx + 2 - ((logoPx + 2) % 2 === 0 ? 0 : 1);
  const half = clear / 2;
  const mid = n / 2;
  const inLogo = (r, c) => Math.abs(r + 0.5 - mid) < half && Math.abs(c + 0.5 - mid) < half;
  const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const m = (x) => (x + MARGIN) * MODULE;
  let mono = null;
  if (iconFile) {
    mono = await monoLogo(iconFile, 192);
    if (process.env.QR_DEBUG) console.error(url, mono.sep.toFixed(2), mono.inkRatio.toFixed(2), mono.ok);
    if (!mono.ok) mono = null;
  }
  const parts = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!get(r, c) || inFinder(r, c) || (mono && inLogo(r, c))) continue;
      parts.push(`<circle cx="${(m(c) + MODULE / 2).toFixed(2)}" cy="${(m(r) + MODULE / 2).toFixed(2)}" r="${(DOT * MODULE).toFixed(2)}"/>`);
    }
  }
  // finder: 丸角の枠＋丸い芯
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    const x = m(c0), y = m(r0), s = 7 * MODULE;
    parts.push(
      `<path fill-rule="evenodd" d="${rrPath(x, y, s, s, 2.4 * MODULE)} ${rrPath(x + MODULE, y + MODULE, 5 * MODULE, 5 * MODULE, 1.5 * MODULE)}"/>`,
      `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${1.6 * MODULE}"/>`
    );
  }
  let logo = "";
  let logoUsed = false;
  if (mono) {
    const lp = Math.round(logoPx * MODULE);
    const lx = size / 2 - lp / 2;
    logo = `<image x="${lx}" y="${lx}" width="${lp}" height="${lp}" href="data:image/png;base64,${mono.png}"/>`;
    logoUsed = true;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><g fill="#000">${parts.join("")}</g>${logo}</svg>`;
  return { svg, logoUsed, size };
}

function rrPath(x, y, w, h, r) {
  return `M${x + r},${y} h${w - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 ${-r},${r} h${-(w - 2 * r)} a${r},${r} 0 0 1 ${-r},${-r} v${-(h - 2 * r)} a${r},${r} 0 0 1 ${r},${-r} z`;
}

export async function generate(p) {
  const icon = p.icon && p.icon.startsWith("/") ? join(zolaRoot, "static", p.icon) : null;
  const { svg, logoUsed } = await buildSvg(p.demoUrl, icon && existsSync(icon) ? icon : null);
  // 縁を揃えて 288px 四方に（mask は contain なので解像度だけ確保）
  const buf = await sharp(Buffer.from(svg), { density: 96 }).resize(288, 288).png().toBuffer();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(qrPath(p.id), buf);
  return logoUsed;
}

/** 既存の QR 画像（黒 on 白／濃色 on 淡色）→ 黒 on 透明。輝度→アルファ。QR 本体の外接矩形で切る。 */
export async function convert(id, src) {
  const meta = await sharp(src).metadata();
  // 白 on 透明（形がアルファに入っている）画像は、アルファをそのままマスクに使う（orber・theo-hayami の既存 QR）。
  let useAlpha = false;
  if (meta.hasAlpha) {
    const a = await sharp(src).ensureAlpha().extractChannel(3).raw().toBuffer();
    let t = 0;
    for (const v of a) if (v < 128) t++;
    useAlpha = t / a.length > 0.2;
  }
  const { data, info } = useAlpha
    ? await sharp(src).ensureAlpha().extractChannel(3).negate().raw().toBuffer({ resolveWithObject: true })
    : await sharp(src).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const sorted = Uint8Array.from(data).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)], hi = sorted[Math.floor(sorted.length * 0.98)];
  const alpha = Buffer.alloc(W * H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = Math.max(0, Math.min(1, (hi - data[y * W + x]) / (hi - lo || 1)));
    alpha[y * W + x] = Math.round(a * 255);
    if (a > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  const side = Math.max(x1 - x0, y1 - y0) + 1;
  const pad = Math.round(side * 0.03);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, box = side + pad * 2;
  const left = Math.max(0, Math.round(cx - box / 2)), top = Math.max(0, Math.round(cy - box / 2));
  const w = Math.min(box, W - left), h = Math.min(box, H - top);
  const black = await sharp({ create: { width: W, height: H, channels: 3, background: "#000000" } })
    .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } })
    .png().toBuffer();
  mkdirSync(outDir, { recursive: true });
  await sharp(black).extract({ left, top, width: w, height: h }).resize(288, 288, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(qrPath(id));
}

async function main(argv) {
  const targets = products.filter(isQrTarget);
  if (argv[0] === "--list") {
    for (const p of targets) console.log(`${p.id}\t${p.demoUrl}\t${existsSync(qrPath(p.id)) ? "有" : "無"}`);
    return;
  }
  if (argv[0] === "convert") {
    if (!argv[1] || !argv[2]) throw new Error("usage: convert <id> <src>");
    await convert(argv[1], argv[2]);
    console.log(`converted ${argv[1]}`);
    return;
  }
  let ids;
  if (argv.length) ids = argv;
  else ids = targets.filter((p) => !existsSync(qrPath(p.id))).map((p) => p.id);
  for (const id of ids) {
    const p = targets.find((q) => q.id === id);
    if (!p) { console.error(`skip ${id}: 生成対象でない（demoUrl が *.llll-ll.com でない）`); continue; }
    const logo = await generate(p);
    console.log(`generated ${id} (${logo ? "icon" : "no-logo"})`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
}
