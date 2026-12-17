// app-gallery.js — アプリ紹介（.app-detail）のスクリーンショット・動画の島（#96・vanilla JS・defer・依存なし）。
//
// 設計:
//   - 描画の土台は templates/_app_gallery.html（サーバ側）。JS 無しでも画像は縦に並んで見える（PE）。
//     この島は (1) 画像を「大きな1枚＋サムネ列」に強化し、(2) メインのクリックで共有ライトボックス
//     （lightbox-core.js）で拡大し、(3) 動画リンクを対応形式だけ埋め込みに置き換える。
//   - ポップアップは注入した断片に対して window.llllGallery.init(root) を呼ぶ（app-popup.js）。
//   - 軽さ: 初期表示で読む画像はメイン1枚＋小さいサムネだけ。YouTube はクリックするまで外部へ一切通信しない（ファサード）。
//     mp4/webm は preload="none"。アニメ WebP / GIF は images の要素としてそのまま img で動く（サムネだけ静止画）。

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * サムネ URL の導出（純粋関数）。ローカルの `/images/<id>/foo.webp` → `/images/<id>/foo-thumb.webp`。
 * 外部URL・webp 以外・既に -thumb のものは元の URL を返す（サムネ無しはメイン画像で代替）。
 * @param {string} src
 * @returns {string}
 */
function thumbUrl(src) {
  if (typeof src !== "string") return "";
  if (src.charAt(0) !== "/" || src.charAt(1) === "/") return src;
  const m = src.match(/^([^?#]*?)\.webp([?#].*)?$/i);
  if (!m || /-thumb$/i.test(m[1])) return src;
  return m[1] + "-thumb.webp" + (m[2] || "");
}

/**
 * YouTube の埋め込み URL（youtube-nocookie）を作る（純粋関数）。id が不正なら null。
 * @param {string} id
 * @returns {string|null}
 */
function youtubeEmbedUrl(id) {
  if (typeof id !== "string" || !YT_ID.test(id)) return null;
  return "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
}

/**
 * 動画 URL の種別判定（純粋関数）。
 * @param {string} url
 * @returns {{kind:"youtube", id:string, embedUrl:string}|{kind:"file", src:string, mime:string}|null}
 *          対応外（YouTube 以外の外部サイト・不正 URL・https 以外）は null。
 */
function parseVideo(url) {
  if (typeof url !== "string" || !url) return null;
  // プロトコル相対（//host/…）は https として解釈されてしまうので受理しない。
  if (url.startsWith("//")) return null;
  let u;
  try {
    u = new URL(url, "https://example.invalid");
  } catch (e) {
    return null;
  }
  // https のみ（http は https ページで mixed content になる）。相対パスは https 基準で解決されるので通る。
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
  let id = null;
  if (host === "youtu.be") {
    id = u.pathname.split("/")[1] || null;
  } else if (host === "youtube.com" && u.pathname === "/watch") {
    id = u.searchParams.get("v");
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    return null;
  }
  if (id !== null) {
    const embedUrl = youtubeEmbedUrl(id);
    return embedUrl ? { kind: "youtube", id, embedUrl } : null;
  }
  if (/\.mp4$/i.test(u.pathname)) return { kind: "file", src: url, mime: "video/mp4" };
  if (/\.webm$/i.test(u.pathname)) return { kind: "file", src: url, mime: "video/webm" };
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { thumbUrl, youtubeEmbedUrl, parseVideo };
}

(function () {
  if (typeof document === "undefined") return;

  function bindLightbox(img, label) {
    if (!window.llllLightbox) return;
    window.llllLightbox.bindImageTrigger({
      trigger: img,
      overlay: document.querySelector(".lightbox-overlay"),
      label: label || img.alt,
      getSrc: () => img.currentSrc || img.src,
      getAlt: () => img.alt || "",
    });
  }

  function initGallery(gallery) {
    if (gallery.getAttribute("data-gallery-ready")) return;
    const imgs = Array.from(gallery.querySelectorAll(".gallery-img"));
    if (imgs.length === 0) return;
    gallery.setAttribute("data-gallery-ready", "1");
    gallery.classList.add("is-enhanced");
    const label = gallery.getAttribute("data-enlarge-label") || "";

    imgs.forEach((img, i) => {
      img.hidden = i !== 0;
      bindLightbox(img, label);
    });
    if (imgs.length < 2) return;

    const list = document.createElement("ul");
    list.className = "gallery-thumbs";
    const buttons = imgs.map((img, i) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gallery-thumb";
      btn.setAttribute("aria-label", img.alt);
      btn.setAttribute("aria-current", i === 0 ? "true" : "false");
      const full = img.getAttribute("src");
      // 専用サムネが無い（外部URL・gif/png/jpg 等で thumbUrl が元と同じ）2枚目以降は、サムネ用に元画像を読むことになる。
      // 重い画像を開いた瞬間に全部読まないよう、選ばれるまで src を設定せず番号だけ出す（#96）。
      if (i > 0 && thumbUrl(full) === full) {
        btn.textContent = String(i + 1);
        btn.setAttribute("data-thumb-pending", full);
      } else {
        btn.appendChild(makeThumb(full, i));
      }
      btn.addEventListener("click", () => select(i));
      li.appendChild(btn);
      list.appendChild(li);
      return btn;
    });
    function makeThumb(full, index) {
      const t = document.createElement("img");
      t.alt = "";
      t.decoding = "async";
      // サムネが無い（404）ときはメイン画像で代替する（描画エラーにしない）。
      t.addEventListener("error", () => {
        if (t.getAttribute("src") !== full) {
          t.setAttribute("loading", "lazy");
          t.src = full;
        } else {
          // 元画像自体が読めないとき: 壊れた画像枠を残さず、番号ボタンの表示に戻す（aria-label は維持）。
          const b = t.parentNode;
          t.remove();
          if (b) b.textContent = String(index + 1);
        }
      });
      if (thumbUrl(full) === full) t.setAttribute("loading", "lazy");
      t.src = thumbUrl(full);
      return t;
    }
    function select(n) {
      const pending = buttons[n].getAttribute("data-thumb-pending");
      if (pending) {
        buttons[n].removeAttribute("data-thumb-pending");
        buttons[n].textContent = "";
        buttons[n].appendChild(makeThumb(pending, n));
      }
      imgs.forEach((img, i) => {
        img.hidden = i !== n;
        buttons[i].setAttribute("aria-current", i === n ? "true" : "false");
      });
    }
    imgs[imgs.length - 1].insertAdjacentElement("afterend", list);
  }

  function initVideos(box) {
    const playLabel = box.getAttribute("data-play-label") || "Play";
    const title = box.getAttribute("data-video-title") || "";
    Array.from(box.querySelectorAll("a[data-video-url]")).forEach((a) => {
      const info = parseVideo(a.getAttribute("data-video-url"));
      if (!info) {
        a.remove();
        return;
      }
      const wrap = document.createElement("div");
      wrap.className = "gallery-video-box";
      if (info.kind === "file") {
        const v = document.createElement("video");
        v.controls = true;
        v.preload = "none";
        v.setAttribute("playsinline", "");
        v.src = info.src;
        wrap.appendChild(v);
      } else {
        // ファサード: クリックするまで iframe も外部リクエストも作らない。
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gallery-video-play";
        btn.setAttribute("aria-label", playLabel);
        btn.textContent = "▶";
        btn.addEventListener("click", () => {
          const f = document.createElement("iframe");
          f.src = info.embedUrl;
          f.title = title;
          f.loading = "lazy";
          f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
          f.allowFullscreen = true;
          f.referrerPolicy = "strict-origin-when-cross-origin";
          wrap.replaceChild(f, btn);
          f.focus();
        });
        wrap.appendChild(btn);
      }
      a.replaceWith(wrap);
    });
  }

  function init(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-gallery]").forEach(initGallery);
    scope.querySelectorAll(".gallery-videos").forEach(initVideos);
  }

  window.llllGallery = { init };
  init(document);
})();
