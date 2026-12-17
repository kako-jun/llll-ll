import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// lightbox-core.js の close()（#96）。ポップアップ（.modal-overlay）の上に拡大表示を重ねたとき、
// 拡大表示を閉じても下のポップアップの背景スクロール抑止（body.modal-open）を落とさない。
// jsdom は CSS の [hidden] を評価しないので、開閉は hidden 属性で判定する。

const CORE_PATH = "../static/js/lightbox-core.js";

function markup(modalHtml) {
  return `
    ${modalHtml}
    <img id="trigger" src="/images/a/1.webp" alt="a" />
    <div class="lightbox-overlay" hidden>
      <div class="lightbox" role="dialog" tabindex="-1">
        <button type="button" class="lightbox-close">x</button>
        <img class="lightbox-img" src="" alt="" />
      </div>
    </div>`;
}

async function setup(modalHtml) {
  document.body.className = "";
  document.body.innerHTML = markup(modalHtml);
  vi.resetModules();
  delete window.llllLightbox;
  await import(CORE_PATH);
  const trigger = document.getElementById("trigger");
  const overlay = document.querySelector(".lightbox-overlay");
  window.llllLightbox.bindImageTrigger({ trigger, overlay });
  return { trigger, overlay };
}

afterEach(() => {
  document.body.className = "";
  document.body.innerHTML = "";
});

describe("lightbox-core close(): body.modal-open の扱い", () => {
  it("下に開いたポップアップ（.modal-overlay）があれば、拡大を閉じても modal-open を残す", async () => {
    const { trigger, overlay } = await setup(`<div class="modal-overlay"></div>`);
    trigger.click();
    expect(document.body.classList.contains("modal-open")).toBe(true);
    document.querySelector(".lightbox-close").click();
    expect(overlay.hidden).toBe(true);
    expect(document.body.classList.contains("modal-open")).toBe(true);
  });

  it("ポップアップが無ければ、拡大を閉じると modal-open が消える", async () => {
    const { trigger } = await setup("");
    trigger.click();
    document.querySelector(".lightbox-close").click();
    expect(document.body.classList.contains("modal-open")).toBe(false);
  });

  it("ポップアップが hidden（閉じている）なら、拡大を閉じると modal-open が消える", async () => {
    const { trigger } = await setup(`<div class="modal-overlay" hidden></div>`);
    trigger.click();
    document.querySelector(".lightbox-close").click();
    expect(document.body.classList.contains("modal-open")).toBe(false);
  });
});

describe("lightbox-core close(): フォーカス", () => {
  it("閉じたあと、フォーカスは開いたトリガに戻る", async () => {
    const { trigger } = await setup("");
    trigger.focus();
    trigger.click();
    expect(document.activeElement).not.toBe(trigger);
    document.querySelector(".lightbox-close").click();
    expect(document.activeElement).toBe(trigger);
  });

  it("Escape でも閉じてフォーカスがトリガに戻る", async () => {
    const { trigger, overlay } = await setup("");
    trigger.focus();
    trigger.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(overlay.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });
});

// app-popup.js と lightbox-core.js を両方読み、拡大表示中の Esc 1回で拡大だけ閉じてポップアップは残る（#96）。
// リスナー登録順が逆でも成立すること。
describe("ポップアップ上の拡大表示で Esc", () => {
  const FRAGMENT = `<main class="app-detail"><div class="gallery" data-gallery><img class="gallery-img" src="/images/a/1.webp" alt="a (1/2)" /><img class="gallery-img" src="/images/a/2.webp" alt="a (2/2)" /><noscript><style>.app-detail .gallery .gallery-img{display:block!important}</style></noscript></div></main>`;

  // 各テストで読み直すたびに document へ積まれるリスナーが残ると、前のモジュールインスタンスが干渉する。記録して外す。
  const added = [];
  const origAdd = document.addEventListener.bind(document);
  beforeEach(() => {
    document.addEventListener = (type, fn, opts) => {
      added.push([type, fn, opts]);
      return origAdd(type, fn, opts);
    };
  });
  afterEach(() => {
    document.addEventListener = origAdd;
    for (const [t, f, o] of added.splice(0)) document.removeEventListener(t, f, o);
  });

  async function run(order) {
    document.body.className = "";
    document.body.innerHTML = `
      <a class="card-title-link" href="/apps/a/">a</a>
      <div class="modal-overlay" hidden><div class="modal" tabindex="-1"><button class="modal-close">x</button><div class="modal-body"></div><a class="modal-landing" hidden></a></div></div>
      <div class="lightbox-overlay" hidden><div class="lightbox" tabindex="-1"><button class="lightbox-close">x</button><img class="lightbox-img" src="" alt="" /></div></div>`;
    window.fetch = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(FRAGMENT) }));
    vi.resetModules();
    delete window.llllLightbox;
    delete window.llllGallery;
    const loadPopup = () => import("../static/js/app-popup.js");
    const loadCore = () => import("../static/js/lightbox-core.js");
    const loadGal = () => import("../static/js/app-gallery.js");
    if (order === "popup-first") {
      await loadPopup();
      await loadCore();
    } else {
      await loadCore();
      // lightbox-core のリスナーは最初の open() で登録されるので、先に1度開閉してから app-popup を読む。
      window.llllLightbox.bindImageTrigger({ trigger: document.createElement("img"), overlay: document.querySelector(".lightbox-overlay") });
      await loadPopup();
    }
    await loadGal();
    document.querySelector(".card-title-link").click();
    await new Promise((r) => setTimeout(r, 20));
  }

  for (const order of ["popup-first", "core-first"]) {
    it(`${order}: 注入後も全画像は表示されず（先頭以外 hidden）、Esc でライトボックスだけ閉じる`, async () => {
      await run(order);
      const imgs = Array.from(document.querySelectorAll(".modal-body .gallery-img"));
      expect(imgs.map((i) => i.hidden)).toEqual([false, true]);
      // 注入断片に noscript の <style> があっても強制表示規則が生きていないこと（本テンプレは持たない）。
      imgs[0].click();
      const lb = document.querySelector(".lightbox-overlay");
      const modal = document.querySelector(".modal-overlay");
      expect(lb.hidden).toBe(false);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(lb.hidden).toBe(true);
      expect(modal.hidden).toBe(false);
    });
  }

  it("拡大表示中の Tab は背面へ抜けず、× とダイアログ本体の間を行き来する", async () => {
    await run("popup-first");
    document.querySelector(".modal-body .gallery-img").click();
    const close = document.querySelector(".lightbox-close");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(close);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(document.querySelector(".lightbox"));
  });
});

describe("popstate でポップアップが閉じても拡大表示が開いていれば modal-open を残す（#96）", () => {
  it("hideOverlay は .lightbox-overlay が開いている間は modal-open を外さない", () => {
    const code = readFileSync(join(process.cwd(), "zola/static/js/app-popup.js"), "utf8");
    const i = code.indexOf("function hideOverlay()");
    const body = code.slice(i, code.indexOf("restoreFocus();", i));
    expect(body).toMatch(/if \(!document\.querySelector\("\.lightbox-overlay:not\(\[hidden\]\)"\)\) document\.body\.classList\.remove\("modal-open"\)/);
  });

  it("実動作: 拡大表示を開いたまま popstate で /（一覧）へ戻すと、ポップアップは閉じるが modal-open は残る", async () => {
    const FRAGMENT = `<main class="app-detail"><div class="gallery" data-gallery><img class="gallery-img" src="/images/a/1.webp" alt="a (1/1)" /></div></main>`;
    document.body.className = "";
    document.body.innerHTML = `
      <a class="card-title-link" href="/apps/a/">a</a>
      <div class="modal-overlay" hidden><div class="modal" tabindex="-1"><button class="modal-close">x</button><div class="modal-body"></div><a class="modal-landing" hidden></a></div></div>
      <div class="lightbox-overlay" hidden><div class="lightbox" tabindex="-1"><button class="lightbox-close">x</button><img class="lightbox-img" src="" alt="" /></div></div>`;
    window.fetch = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(FRAGMENT) }));
    vi.resetModules();
    delete window.llllLightbox;
    delete window.llllGallery;
    await import("../static/js/app-popup.js");
    await import("../static/js/lightbox-core.js");
    await import("../static/js/app-gallery.js");
    document.querySelector(".card-title-link").click();
    await new Promise((r) => setTimeout(r, 20));
    document.querySelector(".modal-body .gallery-img").click();
    expect(document.querySelector(".lightbox-overlay").hidden).toBe(false);
    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(document.querySelector(".modal-overlay").hidden).toBe(true);
    expect(document.querySelector(".lightbox-overlay").hidden).toBe(false);
    expect(document.body.classList.contains("modal-open")).toBe(true);
  });
});
