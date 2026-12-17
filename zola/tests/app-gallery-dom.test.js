import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// app-gallery.js の DOM 強化（#96・jsdom）。
// 末尾 IIFE は import 時に init(document) を1回走らせるので、各テストは
// 「DOM を組む → vi.resetModules() → lightbox-core → app-gallery を動的 import」で再配線する。
// jsdom は CSS の [hidden] を評価しないので、可視判定は hidden 属性で行う。

const GALLERY_PATH = "../static/js/app-gallery.js";
const CORE_PATH = "../static/js/lightbox-core.js";

const OVERLAY = `
  <div class="lightbox-overlay" hidden>
    <div class="lightbox" role="dialog" tabindex="-1">
      <button type="button" class="lightbox-close">x</button>
      <img class="lightbox-img" src="" alt="" />
    </div>
  </div>`;

function galleryHtml(srcs) {
  const imgs = srcs
    .map((s, i) => `<img class="gallery-img" src="${s}" alt="App (${i + 1}/${srcs.length})" />`)
    .join("");
  return `<div class="gallery" data-gallery data-enlarge-label="Enlarge">${imgs}</div>`;
}

function videosHtml(urls, extra = "") {
  const links = urls.map((u) => `<a class="gallery-video-link" href="${u}" data-video-url="${u}">${u}</a>`).join("");
  return `<div class="gallery-videos" data-video-title="T" ${extra}>${links}</div>`;
}

async function setup(html, { core = true } = {}) {
  document.body.innerHTML = html;
  vi.resetModules();
  delete window.llllLightbox;
  delete window.llllGallery;
  if (core) await import(CORE_PATH);
  await import(GALLERY_PATH);
}

const mains = () => Array.from(document.querySelectorAll(".gallery-img"));
const thumbs = () => Array.from(document.querySelectorAll(".gallery-thumb"));

let errSpy;
beforeEach(() => {
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(errSpy).not.toHaveBeenCalled();
  errSpy.mockRestore();
  document.body.innerHTML = "";
});

describe("ギャラリー: 画像枚数ごとの描画", () => {
  it("画像が無ければ .gallery 要素は無く、init も例外にならない", async () => {
    await setup(`<div class="app-detail"></div>${OVERLAY}`);
    expect(document.querySelector(".gallery")).toBeNull();
  });

  it("1枚: メインだけ表示しサムネ列は作らない", async () => {
    await setup(galleryHtml(["/images/a/1.webp"]) + OVERLAY);
    expect(mains()).toHaveLength(1);
    expect(mains()[0].hidden).toBe(false);
    expect(document.querySelector(".gallery-thumbs")).toBeNull();
  });

  it("2枚: サムネ2つ、1枚目だけ表示、aria-current は true,false", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY);
    expect(thumbs()).toHaveLength(2);
    expect(mains().map((m) => m.hidden)).toEqual([false, true]);
    expect(thumbs().map((t) => t.getAttribute("aria-current"))).toEqual(["true", "false"]);
  });

  it("4枚: サムネ4つ", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp", "/images/a/3.webp", "/images/a/4.webp"]) + OVERLAY);
    expect(thumbs()).toHaveLength(4);
  });

  it(".gallery-img が0件の .gallery は何もせず ready 印も付けない", async () => {
    await setup(`<div class="gallery" data-gallery></div>${OVERLAY}`);
    expect(document.querySelector(".gallery").hasAttribute("data-gallery-ready")).toBe(false);
  });
});

describe("ギャラリー: サムネ選択の状態遷移", () => {
  const SRCS = ["/images/a/1.webp", "/images/a/2.webp", "/images/a/3.webp"];

  function assertInvariant(selected) {
    expect(mains().filter((m) => !m.hidden)).toHaveLength(1);
    expect(thumbs().filter((t) => t.getAttribute("aria-current") === "true")).toHaveLength(1);
    expect(mains()[selected].hidden).toBe(false);
    expect(thumbs()[selected].getAttribute("aria-current")).toBe("true");
  }

  it("サムネを選ぶとメインと aria-current が入れ替わり、常に1つだけ表示・1つだけ current", async () => {
    await setup(galleryHtml(SRCS) + OVERLAY);
    assertInvariant(0);
    thumbs()[2].click();
    assertInvariant(2);
    thumbs()[1].click();
    assertInvariant(1);
  });

  it("選んだあと1枚目に戻る往復で初期状態に戻る", async () => {
    await setup(galleryHtml(SRCS) + OVERLAY);
    thumbs()[1].click();
    thumbs()[0].click();
    assertInvariant(0);
  });

  it("サムネ img は -thumb.webp を指し、alt は空（ボタンの aria-label が名前になる）", async () => {
    await setup(galleryHtml(SRCS) + OVERLAY);
    const t = thumbs()[0].querySelector("img");
    expect(t.getAttribute("src")).toBe("/images/a/1-thumb.webp");
    expect(t.getAttribute("alt")).toBe("");
    expect(thumbs()[0].getAttribute("aria-label")).toBe("App (1/3)");
  });
});

describe("ギャラリー: サムネ読み込み失敗の代替", () => {
  it("サムネが error になったらメイン画像の src に1回だけ差し替える", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY);
    const t = thumbs()[0].querySelector("img");
    t.dispatchEvent(new Event("error"));
    expect(t.getAttribute("src")).toBe("/images/a/1.webp");
  });

  it("代替（メイン画像）も error になっても再度書き換えず無限ループしない", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY);
    const t = thumbs()[0].querySelector("img");
    t.dispatchEvent(new Event("error"));
    const setter = vi.spyOn(t, "src", "set");
    t.dispatchEvent(new Event("error"));
    t.dispatchEvent(new Event("error"));
    expect(setter).not.toHaveBeenCalled();
  });

  it("外部 URL の画像はサムネ導出されず、error でも src は変わらない", async () => {
    await setup(galleryHtml(["https://example.com/a.webp", "https://example.com/b.webp"]) + OVERLAY);
    const t = thumbs()[0].querySelector("img");
    expect(t.getAttribute("src")).toBe("https://example.com/a.webp");
    t.dispatchEvent(new Event("error"));
    expect(t.getAttribute("src")).toBe("https://example.com/a.webp");
  });
});

describe("ギャラリー: メイン画像とライトボックス", () => {
  it("メイン img は role=button・tabindex=0・aria-label（data-enlarge-label）を持つ", async () => {
    await setup(galleryHtml(["/images/a/1.webp"]) + OVERLAY);
    const m = mains()[0];
    expect(m.getAttribute("role")).toBe("button");
    expect(m.getAttribute("tabindex")).toBe("0");
    expect(m.getAttribute("aria-label")).toBe("Enlarge");
  });

  it("メイン img のクリックで lightbox-img にそのメイン src が入り overlay が開く", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY);
    mains()[0].click();
    expect(document.querySelector(".lightbox-overlay").hidden).toBe(false);
    expect(document.querySelector(".lightbox-img").src.endsWith("/images/a/1.webp")).toBe(true);
  });

  it("window.llllLightbox が無くても init は例外にならず、サムネ選択は動く", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY, { core: false });
    expect(window.llllLightbox).toBeUndefined();
    expect(() => thumbs()[1].click()).not.toThrow();
    expect(mains()[1].hidden).toBe(false);
  });
});

describe("ギャラリー: 再実行と範囲", () => {
  it("同じ root に init を2回呼んでもサムネ列・ready 印は1つ、lightbox の open は1回", async () => {
    await setup(galleryHtml(["/images/a/1.webp", "/images/a/2.webp"]) + OVERLAY);
    window.llllGallery.init(document);
    window.llllGallery.init(document);
    expect(document.querySelectorAll(".gallery-thumbs")).toHaveLength(1);
    expect(document.querySelectorAll("[data-gallery-ready]")).toHaveLength(1);
    const img = document.querySelector(".lightbox-img");
    const srcSet = vi.spyOn(img, "src", "set");
    mains()[0].click();
    expect(srcSet).toHaveBeenCalledTimes(1);
  });

  it("init(root) は root の外の [data-gallery] を処理しない", async () => {
    await setup(`<div id="in"></div>${galleryHtml(["/images/a/1.webp", "/images/a/2.webp"])}${OVERLAY}`);
    // import 時の init(document) で既に処理済みなので、未処理の別ギャラリーを後から足して検証する。
    document.body.insertAdjacentHTML("beforeend", `<div id="out">${galleryHtml(["/images/b/1.webp", "/images/b/2.webp"])}</div>`);
    document.querySelector("#in").innerHTML = galleryHtml(["/images/c/1.webp", "/images/c/2.webp"]);
    window.llllGallery.init(document.querySelector("#in"));
    expect(document.querySelector("#in .gallery-thumbs")).not.toBeNull();
    expect(document.querySelector("#out .gallery-thumbs")).toBeNull();
    expect(document.querySelector("#out [data-gallery-ready]")).toBeNull();
  });
});

describe("動画: 対応形式だけ埋め込みに置き換える", () => {
  it("YouTube は ▶ ボタンだけで、iframe は作らない（クリックまで通信しない）", async () => {
    await setup(videosHtml(["https://youtu.be/bE_fR3AcX78"], 'data-play-label="再生"') + OVERLAY);
    expect(document.querySelector("iframe")).toBeNull();
    const btn = document.querySelector("button.gallery-video-play");
    expect(btn).not.toBeNull();
    expect(btn.getAttribute("aria-label")).toBe("再生");
    expect(document.querySelector("a[data-video-url]")).toBeNull();
  });

  it("▶ クリックで youtube-nocookie の iframe（title・allow・referrerpolicy 付き）になりボタンは消える", async () => {
    await setup(videosHtml(["https://youtu.be/bE_fR3AcX78"]) + OVERLAY);
    document.querySelector("button.gallery-video-play").click();
    const f = document.querySelector("iframe");
    expect(f.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/bE_fR3AcX78?autoplay=1&rel=0");
    expect(f.getAttribute("title")).toBe("T");
    expect(f.allow).toContain("autoplay"); // jsdom は allow を属性反映しないのでプロパティで見る
    expect(f.referrerPolicy).toBe("strict-origin-when-cross-origin");
    expect(document.querySelector("button.gallery-video-play")).toBeNull();
  });

  it("data-play-label が無ければ aria-label は Play", async () => {
    await setup(videosHtml(["https://youtu.be/bE_fR3AcX78"]) + OVERLAY);
    expect(document.querySelector("button.gallery-video-play").getAttribute("aria-label")).toBe("Play");
  });

  it("mp4 は controls・preload=none・playsinline の video で autoplay しない", async () => {
    await setup(videosHtml(["/videos/a.mp4"]) + OVERLAY);
    const v = document.querySelector("video");
    expect(v.controls).toBe(true);
    expect(v.preload).toBe("none");
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(v.autoplay).toBe(false);
    expect(v.getAttribute("src")).toBe("/videos/a.mp4");
  });

  it("非対応 URL（vimeo・javascript:・プロトコル相対）のリンクは削除される", async () => {
    await setup(videosHtml(["https://vimeo.com/1", "javascript:alert(1)", "//evil.com/a.mp4"]) + OVERLAY);
    expect(document.querySelector("a[data-video-url]")).toBeNull();
    expect(document.querySelector("video")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector(".gallery-video-box")).toBeNull();
  });
});

describe("ギャラリー: 専用サムネが無い画像は選ばれるまで読まない（#96）", () => {
  it("先頭は lazy 付きで即読み込み、2枚目以降の gif・外部URL はサムネの src を設定せず番号だけ出す", async () => {
    await setup(
      galleryHtml(["/images/a/1.gif", "/images/a/2.gif", "https://example.com/3.png", "/images/a/4.webp"]) + OVERLAY,
    );
    const ts = thumbs();
    // 先頭（メイン）は従来どおり読む。専用サムネが無いので lazy。
    const first = ts[0].querySelector("img");
    expect(first.getAttribute("src")).toBe("/images/a/1.gif");
    expect(first.getAttribute("loading")).toBe("lazy");
    // 2・3枚目: img が無く、番号のみ。元画像を即時に読まない。
    expect(ts[1].querySelector("img")).toBeNull();
    expect(ts[1].textContent).toBe("2");
    expect(ts[2].querySelector("img")).toBeNull();
    expect(ts[2].textContent).toBe("3");
    // 4枚目は専用サムネ（-thumb.webp）を普通に読む。
    expect(ts[3].querySelector("img").getAttribute("src")).toBe("/images/a/4-thumb.webp");
    // 非選択のメインは hidden（lazy で読まれない）。
    expect(mains().map((m) => m.hidden)).toEqual([false, true, true, true]);
  });

  it("選択した時に初めてサムネ img が作られ、lazy・decoding=async になる", async () => {
    await setup(galleryHtml(["/images/a/1.gif", "/images/a/2.gif"]) + OVERLAY);
    thumbs()[1].click();
    const t = thumbs()[1].querySelector("img");
    expect(t).not.toBeNull();
    expect(t.getAttribute("src")).toBe("/images/a/2.gif");
    expect(t.getAttribute("loading")).toBe("lazy");
    expect(t.decoding).toBe("async");
    expect(thumbs()[1].hasAttribute("data-thumb-pending")).toBe(false);
  });
});

describe("ギャラリー: pending サムネの読み込み失敗（#96）", () => {
  it("選択後に error になったら壊れた img を取り除き、番号表示と aria-label に戻す", async () => {
    await setup(galleryHtml(["/images/a/1.gif", "/images/a/2.gif"]) + OVERLAY);
    thumbs()[1].click();
    const t = thumbs()[1].querySelector("img");
    t.dispatchEvent(new Event("error"));
    expect(thumbs()[1].querySelector("img")).toBeNull();
    expect(thumbs()[1].textContent).toBe("2");
    expect(thumbs()[1].getAttribute("aria-label")).toBe("App (2/2)");
  });
});
