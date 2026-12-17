import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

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
