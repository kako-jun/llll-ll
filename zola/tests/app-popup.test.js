import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { appHrefFromPath, createFragmentFetcher } from "../static/js/app-popup.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// appHrefFromPath は popstate ハンドラが「現在 URL がアプリ詳細か」を判定する純粋関数（DOM 非依存）。
// /apps/{id}/ 形式だけを対象にし、正規化した href（先頭/末尾スラッシュ付き）を返す。

describe("appHrefFromPath", () => {
  describe("matches app detail paths", () => {
    it("returns the normalized href for /apps/{id}/", () => {
      expect(appHrefFromPath("/apps/sasso/")).toBe("/apps/sasso/");
    });

    it("normalizes a missing trailing slash", () => {
      expect(appHrefFromPath("/apps/sasso")).toBe("/apps/sasso/");
    });

    it("preserves a dot in the id (chillout.nvim)", () => {
      expect(appHrefFromPath("/apps/chillout.nvim/")).toBe("/apps/chillout.nvim/");
    });

    it("preserves a leading digit in the id (3min)", () => {
      expect(appHrefFromPath("/apps/3min/")).toBe("/apps/3min/");
    });

    it("preserves a hyphen in the id (noun-gender)", () => {
      expect(appHrefFromPath("/apps/noun-gender/")).toBe("/apps/noun-gender/");
    });
  });

  // i18n（#5）: 詳細ページは4言語に出る。en は接頭辞なし、ja/zh/es は /{lang}/apps/{id}/。
  // 接頭辞ごと正規化して返すこと（ポップアップが「今いる言語」のページを fetch/pushState するため）。
  describe("language-prefixed app detail paths", () => {
    it("returns the ja-prefixed href for /ja/apps/{id}/", () => {
      expect(appHrefFromPath("/ja/apps/sasso/")).toBe("/ja/apps/sasso/");
    });

    it("returns the zh-prefixed href for /zh/apps/{id}/", () => {
      expect(appHrefFromPath("/zh/apps/sasso/")).toBe("/zh/apps/sasso/");
    });

    it("returns the es-prefixed href for /es/apps/{id}/", () => {
      expect(appHrefFromPath("/es/apps/sasso/")).toBe("/es/apps/sasso/");
    });

    it("normalizes a missing trailing slash with a language prefix", () => {
      expect(appHrefFromPath("/ja/apps/sasso")).toBe("/ja/apps/sasso/");
    });

    it("preserves a dotted id under a language prefix (chillout.nvim)", () => {
      expect(appHrefFromPath("/zh/apps/chillout.nvim/")).toBe("/zh/apps/chillout.nvim/");
    });

    it("preserves a leading-digit id under a language prefix (3min)", () => {
      expect(appHrefFromPath("/es/apps/3min/")).toBe("/es/apps/3min/");
    });

    it("preserves a hyphen in the id under a language prefix (noun-gender)", () => {
      expect(appHrefFromPath("/ja/apps/noun-gender/")).toBe("/ja/apps/noun-gender/");
    });

    it("rejects an uppercase language prefix (lang must be lowercase 2 letters)", () => {
      // 正規表現は [a-z]{2} なので大文字 lang は言語接頭辞として認めない。
      expect(appHrefFromPath("/JA/apps/sasso/")).toBeNull();
    });

    it("rejects a three-letter language prefix (lang must be exactly 2 letters)", () => {
      expect(appHrefFromPath("/jpn/apps/sasso/")).toBeNull();
    });

    it("rejects a one-letter language prefix (lang must be exactly 2 letters)", () => {
      expect(appHrefFromPath("/j/apps/sasso/")).toBeNull();
    });

    it("rejects an unknown language prefix (treats it as a non-app path)", () => {
      // "fr" は対応言語でないので、/fr/apps/... はアプリ詳細として扱わない。
      expect(appHrefFromPath("/fr/apps/sasso/")).toBeNull();
    });

    it("rejects a language-prefixed bare /apps section (no id)", () => {
      expect(appHrefFromPath("/ja/apps/")).toBeNull();
      expect(appHrefFromPath("/ja/apps")).toBeNull();
    });

    it("rejects a nested path below a language-prefixed app id", () => {
      expect(appHrefFromPath("/ja/apps/sasso/extra/")).toBeNull();
    });

    it("rejects a language home (not an app detail)", () => {
      expect(appHrefFromPath("/ja/")).toBeNull();
    });
  });

  describe("rejects non-app-detail paths", () => {
    it("rejects the portal root", () => {
      expect(appHrefFromPath("/")).toBeNull();
    });

    it("rejects the bare /apps section (no id)", () => {
      expect(appHrefFromPath("/apps/")).toBeNull();
      expect(appHrefFromPath("/apps")).toBeNull();
    });

    it("rejects a nested path below an app id", () => {
      expect(appHrefFromPath("/apps/sasso/extra/")).toBeNull();
    });

    it("rejects an unrelated path", () => {
      expect(appHrefFromPath("/blog/")).toBeNull();
    });
  });

  describe("input contract", () => {
    it("returns null for non-string input", () => {
      expect(appHrefFromPath(null)).toBeNull();
      expect(appHrefFromPath(undefined)).toBeNull();
      expect(appHrefFromPath(123)).toBeNull();
    });
  });
});

// createFragmentFetcher は href 単位でフラグメント HTML（Promise）をメモ化する純粋ファクトリ（DOM 非依存・#53）。
// hover/press の先読みと実クリックが同じ href の取得結果を共有して初回も即時にし、
// 失敗エントリは Map から evict して再試行（実クリック時のフォールバック）を生かす。
// fetchImpl をモックして「fetchImpl が何回呼ばれたか」「Map に何が残るか」を実観測する。

describe("createFragmentFetcher", () => {
  // 成功レスポンスのスタブ。res.ok=true で res.text() が指定 HTML を解決する最小形。
  function okResponse(html) {
    return { ok: true, text: () => Promise.resolve(html) };
  }

  // 観点1: createFragmentFetcher が関数として export され import できることを保証する。
  it("is exported as a function", () => {
    expect(typeof createFragmentFetcher).toBe("function");
  });

  // 観点2: 戻り値は { fetchFragment, cache } で、cache は空の Map であることを保証する。
  it("returns a fetchFragment function and an empty Map cache", () => {
    const fetcher = createFragmentFetcher(() => Promise.resolve(okResponse("<div></div>")));
    expect(typeof fetcher.fetchFragment).toBe("function");
    expect(fetcher.cache).toBeInstanceOf(Map);
    expect(fetcher.cache.size).toBe(0);
  });

  // 観点3: 成功時は res.text() の文字列をそのまま解決することを保証する。
  it("resolves with the HTML string from res.text() on success", async () => {
    const html = "<div class=app-detail>X</div>";
    const fetcher = createFragmentFetcher(() => Promise.resolve(okResponse(html)));
    await expect(fetcher.fetchFragment("/apps/sasso/")).resolves.toBe(html);
  });

  // 観点4: 同一 href の多重呼び出しは fetchImpl を1回しか呼ばず、同一 Promise（===）を返し cache は1件であることを保証する（冪等メモ化）。
  it("memoizes per href: calls fetchImpl once and returns the same Promise", async () => {
    let calls = 0;
    const html = "<div class=app-detail>same</div>";
    const fetcher = createFragmentFetcher((href) => {
      calls += 1;
      return Promise.resolve(okResponse(html));
    });

    const p1 = fetcher.fetchFragment("/apps/sasso/");
    const p2 = fetcher.fetchFragment("/apps/sasso/");
    expect(p1).toBe(p2); // 2回目は再 fetch せず同じ Promise を返す。

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(html);
    expect(r2).toBe(html);
    expect(calls).toBe(1); // fetchImpl は1回だけ。
    expect(fetcher.cache.size).toBe(1);
  });

  // 観点5: fetchImpl が pending 中に同一 href を再呼び出ししても fetchImpl は1回（先読みとクリックの衝突回避）であることを保証する。
  it("shares an in-flight request: re-entrant calls during pending do not re-invoke fetchImpl", async () => {
    let calls = 0;
    // 外から解決できる deferred で「取得中（pending）」の状態を作り、その間に再呼び出しする。
    let resolveResponse;
    const responsePromise = new Promise((resolve) => {
      resolveResponse = resolve;
    });
    const fetcher = createFragmentFetcher((href) => {
      calls += 1;
      return responsePromise; // まだ解決しない＝pending のまま。
    });

    const p1 = fetcher.fetchFragment("/apps/sasso/"); // 取得開始。
    // fetchImpl は Promise.resolve().then(...) 内で呼ばれるためマイクロタスク遅延する。
    // 1ティック待って「fetchImpl が走り pending に入った」確定状態を作ってから再呼び出しする（決定論化）。
    await Promise.resolve();
    expect(calls).toBe(1); // ここで fetchImpl は1回走り、responsePromise 待ち（pending）。

    const p2 = fetcher.fetchFragment("/apps/sasso/"); // pending 中の再呼び出し。
    expect(p2).toBe(p1); // 取得中でも同じ Promise を共有する（Map ヒット）。
    expect(calls).toBe(1); // pending でも fetchImpl は増えない。

    resolveResponse(okResponse("<div class=app-detail>inflight</div>")); // ここで初めて解決。
    await expect(p1).resolves.toBe("<div class=app-detail>inflight</div>");
    expect(calls).toBe(1);
    expect(fetcher.cache.size).toBe(1);
  });

  // 観点6: res.ok=false は "HTTP {status}" で reject し、evict 後はもう一度呼ぶと fetchImpl が再度呼ばれる（再試行可能）ことを保証する。
  it("rejects with HTTP {status} when res.ok is false, evicts, and allows retry", async () => {
    let calls = 0;
    const fetcher = createFragmentFetcher((href) => {
      calls += 1;
      return Promise.resolve({ ok: false, status: 404 });
    });

    // reject を await してから cache を見る（catch eviction はマイクロタスクなので順序を確定させる）。
    await expect(fetcher.fetchFragment("/apps/missing/")).rejects.toThrow("HTTP 404");
    expect(fetcher.cache.size).toBe(0); // 失敗エントリは evict 済み。
    expect(calls).toBe(1);

    // evict 済みなので再呼び出しは fetchImpl を再度呼ぶ（実クリック時の再試行）。
    await expect(fetcher.fetchFragment("/apps/missing/")).rejects.toThrow("HTTP 404");
    expect(calls).toBe(2);
  });

  // 観点7: fetchImpl が非同期 reject（ネットワーク失敗）したとき reject し、evict されることを保証する。
  it("rejects and evicts when fetchImpl rejects asynchronously (network failure)", async () => {
    const fetcher = createFragmentFetcher(() => Promise.reject(new Error("network")));

    await expect(fetcher.fetchFragment("/apps/sasso/")).rejects.toThrow("network");
    expect(fetcher.cache.size).toBe(0); // evict 済み。
  });

  // 観点8: fetchImpl が同期 throw しても fetchFragment は throw せず reject Promise に正規化し、evict されることを保証する。
  it("normalizes a synchronous throw from fetchImpl into a rejected Promise and evicts", async () => {
    const fetcher = createFragmentFetcher(() => {
      throw new Error("sync boom");
    });

    // fetchFragment 呼び出し自体は throw しない（Promise.resolve().then で包まれているため）。
    const p = fetcher.fetchFragment("/apps/sasso/");
    expect(p).toBeInstanceOf(Promise);
    await expect(p).rejects.toThrow("sync boom");
    expect(fetcher.cache.size).toBe(0); // evict 済み。
  });

  // 観点9: 成功エントリは保持され、再呼び出ししても fetchImpl は呼ばれず cache は1件のままであることを保証する。
  it("retains successful entries: re-fetching does not re-invoke fetchImpl", async () => {
    let calls = 0;
    const html = "<div class=app-detail>keep</div>";
    const fetcher = createFragmentFetcher(() => {
      calls += 1;
      return Promise.resolve(okResponse(html));
    });

    await expect(fetcher.fetchFragment("/apps/sasso/")).resolves.toBe(html);
    expect(fetcher.cache.size).toBe(1);
    expect(calls).toBe(1);

    // 成功はキャッシュに残るので2回目は fetchImpl を呼ばない。
    await expect(fetcher.fetchFragment("/apps/sasso/")).resolves.toBe(html);
    expect(calls).toBe(1);
    expect(fetcher.cache.size).toBe(1);
  });

  // 観点10: 異なる href はそれぞれ fetchImpl を呼び、別エントリとして cache が2件になることを保証する。
  it("keeps separate cache entries for distinct hrefs", async () => {
    const seen = [];
    const fetcher = createFragmentFetcher((href) => {
      seen.push(href);
      return Promise.resolve(okResponse("<div class=app-detail>" + href + "</div>"));
    });

    await expect(fetcher.fetchFragment("/apps/sasso/")).resolves.toBe("<div class=app-detail>/apps/sasso/</div>");
    await expect(fetcher.fetchFragment("/apps/3min/")).resolves.toBe("<div class=app-detail>/apps/3min/</div>");

    expect(seen).toEqual(["/apps/sasso/", "/apps/3min/"]); // それぞれ1回ずつ呼ばれた。
    expect(fetcher.cache.size).toBe(2);
  });
});

// ── ランディング導線ボタン（#78）の島の振る舞い（jsdom）──
//
// app-popup.js の末尾 IIFE は document 委譲でクリックを受けるため、同一ファイル内で
// import し直すと旧 IIFE の委譲ハンドラが残り、新 IIFE の処理を defaultPrevented で塞ぐ。
// よってこの describe では visits-counter-inject.test.js の作法
// （DOM を組む → vi.resetModules() → グローバル fetch を差し替え → 動的 import → flush）を
// beforeAll で1回だけ行い、IIFE は1インスタンスだけ生かす。
// テスト間の状態リセットは「URL を / に戻して popstate を発火＝hideOverlay」に寄せ、
// fetch は IIFE が呼び出し時にグローバル参照するのでテストごとに差し替える。
// 取得キャッシュ（href 単位）は IIFE 内に残るため、fetch 回数を見るテストは専用の href を使う。
//
// markup は zola/templates/index.html のモーダルの最小再現:
//   .modal-overlay > .modal > (.modal-close, .modal-body, a.modal-landing[hidden])
// と、クリック対象のカードタイトルリンク（overlay の外）。
// 取得フィクスチャは .app-detail を含む HTML 文字列で、ランディング有りの場合は
// .app-landing を .app-detail の**外**に置く（実テンプレ app.html と同じ構造）。

describe("app-popup landing button (jsdom)", () => {
  const MODULE_PATH = "../static/js/app-popup.js";

  // href → 取得 HTML の対応表で使うフィクスチャ。
  const detailHtml = (marker) =>
    `<main class="app-detail"><h1>${marker}</h1></main>`;
  const landingHtml = (marker) =>
    `<main class="app-detail"><h1>${marker}</h1></main>` +
    `<section class="panel app-landing"><h2>landing ${marker}</h2></section>`;
  // ランディング共通化（#78）のフィクスチャ: 自前 landing は無く、.app-detail の外に
  // 統合先への .app-landing-ref ポインタ節（実テンプレ app.html と同じ構造）を持つページ。
  const refHtml = (marker, targetHref) =>
    `<main class="app-detail"><h1>${marker}</h1></main>` +
    `<section class="panel app-landing-ref"><p><a href="${targetHref}">landing target</a></p></section>`;
  // 統合先がスタンドアロン・テンプレの場合のフィクスチャ: 参照アンカーに
  // data-standalone-target が付く（実テンプレ app.html と同じ構造）。
  const refStandaloneHtml = (marker, targetHref) =>
    `<main class="app-detail"><h1>${marker}</h1></main>` +
    `<section class="panel app-landing-ref"><p><a href="${targetHref}" data-standalone-target="1">landing target</a></p></section>`;
  // 自前 landing と ref の両方を持つページ（優先順位の検証用）。
  const bothHtml = (marker, targetHref) =>
    landingHtml(marker) +
    `<section class="panel app-landing-ref"><p><a href="${targetHref}">landing target</a></p></section>`;
  // スタンドアロン・ランディング（#78 サンプル）のフィクスチャ: .app-landing は無く、
  // head に meta[name="x-standalone-landing"] を持つ独立ページ（.app-detail は内包する）。
  const standaloneHtml = (marker) =>
    `<!DOCTYPE html><html><head><meta name="x-standalone-landing" content="1"></head>` +
    `<body><main class="app-detail"><h1>${marker}</h1></main></body></html>`;

  // [href, ランディング有無]。カードリンクとして DOM に並べる。
  const CARDS = [
    ["/ja/apps/agasteer/", true],
    ["/ja/apps/mypace/", true],
    ["/ja/apps/lawkit/", true],
    ["/ja/apps/sasso/", true],
    ["/ja/apps/orber/", false],
    ["/ja/apps/hanoba/", true],
    ["/ja/apps/3min/", true],
    ["/ja/apps/chillout.nvim/", true],
    ["/ja/apps/machigai-salad/", false],
    ["/ja/apps/diffx/", false],
    ["/ja/apps/chunkundo/", false],
    ["/zh/apps/chunkundo/", false],
    ["/apps/sasso/", true],
    ["/apps/mypace/", false],
    ["/apps/agasteer/", true],
    ["/zh/apps/agasteer/", true],
    ["/es/apps/agasteer/", true],
    ["/es/apps/mypace/", false],
    ["/ja/apps/refsa/", false],
    ["/ja/apps/refplain/", false],
  ];
  const FIXTURES = Object.fromEntries(
    CARDS.map(([href, hasLanding]) => [
      href,
      hasLanding ? landingHtml(href) : detailHtml(href),
    ])
  );
  // chunkundo のカードは ref フィクスチャで上書きする（href は suite 内で一意に保つ）。
  FIXTURES["/ja/apps/chunkundo/"] = refHtml(
    "/ja/apps/chunkundo/",
    "/ja/apps/chillout.nvim/"
  );
  FIXTURES["/zh/apps/chunkundo/"] = bothHtml(
    "/zh/apps/chunkundo/",
    "/zh/apps/chillout.nvim/"
  );
  // スタンドアロン2件はマーカー付きフィクスチャで上書きする。
  FIXTURES["/ja/apps/machigai-salad/"] = standaloneHtml("/ja/apps/machigai-salad/");
  FIXTURES["/ja/apps/diffx/"] = standaloneHtml("/ja/apps/diffx/");
  // 参照系の追加フィクスチャ: 統合先がスタンドアロン（印あり）と通常ページ（印なし）。
  FIXTURES["/ja/apps/refsa/"] = refStandaloneHtml(
    "/ja/apps/refsa/",
    "/ja/apps/chillout.nvim/"
  );
  FIXTURES["/ja/apps/refplain/"] = refHtml(
    "/ja/apps/refplain/",
    "/ja/apps/chillout.nvim/"
  );

  function okResponse(html) {
    return { ok: true, text: () => Promise.resolve(html) };
  }

  // href 対応表で応答する fetch スタブ。表に無い href は 404。
  function fetchRouter(map = FIXTURES) {
    return vi.fn((href) =>
      map[href] === undefined
        ? Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve("") })
        : Promise.resolve(okResponse(map[href]))
    );
  }

  function popupMarkup() {
    const cards = CARDS.map(
      ([href]) =>
        `<article class="card"><a class="card-title-link" href="${href}">title ${href}</a></article>`
    ).join("");
    return `
      <div class="modal-overlay" hidden>
        <div class="modal" role="dialog" aria-modal="true" tabindex="-1">
          <button type="button" class="modal-close">×</button>
          <div class="modal-body"></div>
          <a class="modal-landing" hidden>more</a>
        </div>
      </div>
      ${cards}
      <article class="card"><a class="card-title-link" href="/ja/apps/hanoba/">hanoba</a><a class="card-more" href="/ja/apps/hanoba/" target="_blank" rel="noopener noreferrer">more</a></article>`;
  }

  const overlay = () => document.querySelector(".modal-overlay");
  const modalBody = () => document.querySelector(".modal-body");
  const landingBtn = () => document.querySelector(".modal-landing");
  const cardLink = (href) =>
    document.querySelector(`a.card-title-link[href="${href}"]`);

  function clickCard(href) {
    cardLink(href).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
    );
  }

  // fetch チェーン（fetch → res.text → 注入）の settle を確実に待つ。
  async function flush() {
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  beforeAll(async () => {
    document.body.innerHTML = popupMarkup();
    vi.stubGlobal("fetch", fetchRouter());
    vi.resetModules();
    await import(MODULE_PATH);
    await flush();
  });

  beforeEach(async () => {
    // 前テストの開状態を hideOverlay で畳む（URL を非アプリパスに戻してから popstate）。
    history.pushState({}, "", "/");
    window.dispatchEvent(new Event("popstate"));
    await flush();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("B1: ランディング有りのアプリを開くとボタンが出て、href は正規化した詳細 href（demoUrl ではない）", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/agasteer/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/agasteer/");
  });

  it("B2: 注入されるのは .app-detail だけで、.app-landing は modal-body に混ざらない", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/agasteer/");
    await flush();
    expect(modalBody().querySelector(".app-detail")).not.toBeNull();
    expect(modalBody().querySelector(".app-landing")).toBeNull();
  });

  it("B3: ランディング無しのアプリを開くとボタンは hidden のまま href 属性も無い", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/orber/");
    await flush();
    const btn = landingBtn();
    expect(modalBody().querySelector(".app-detail")).not.toBeNull();
    expect(btn.hidden).toBe(true);
    expect(btn.getAttribute("href")).toBeNull();
  });

  it("B4: ランディング有り → 閉じずに無しへ切り替えるとボタンが隠れて href が外れる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/sasso/");
    await flush();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/ja/apps/sasso/");

    clickCard("/ja/apps/orber/");
    await flush();
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
  });

  it("B5: ランディング無し → 有りへ切り替えるとボタンが出て、href は2つ目のアプリのもの", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/orber/");
    await flush();
    expect(landingBtn().hidden).toBe(true);

    clickCard("/ja/apps/hanoba/");
    await flush();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/ja/apps/hanoba/");
  });

  it("B6: popstate で非アプリパスへ戻る（hideOverlay）とボタンが隠れ href が外れ modal-body が空になる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/3min/");
    await flush();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/ja/apps/3min/");

    history.pushState({}, "", "/");
    window.dispatchEvent(new Event("popstate"));
    await flush();
    expect(overlay().hidden).toBe(true);
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
    expect(modalBody().innerHTML).toBe("");
  });

  it("B7: 取得待ちの間に別アプリへ切り替えると、遅れて届いたランディング有りの結果ではボタンを出さない", async () => {
    let resolveLandingFetch;
    const pendingLanding = new Promise((resolve) => {
      resolveLandingFetch = () => resolve(okResponse(landingHtml("/apps/sasso/")));
    });
    const fetchMock = vi.fn((href) =>
      href === "/apps/sasso/"
        ? pendingLanding
        : Promise.resolve(okResponse(detailHtml(href)))
    );
    vi.stubGlobal("fetch", fetchMock);

    clickCard("/apps/sasso/"); // ランディング有り・取得は未解決のまま
    await flush();
    clickCard("/apps/mypace/"); // ランディング無しへ切替（こちらは即解決）
    await flush();
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();

    resolveLandingFetch(); // 遅れてランディング有りの HTML が届く
    await flush();
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
    expect(modalBody().textContent).toContain("/apps/mypace/");
  });

  it("B8: .app-landing はあるが .app-detail が無い HTML ではフォールバックし、ボタンは出ない", async () => {
    vi.stubGlobal(
      "fetch",
      fetchRouter({
        "/apps/agasteer/":
          `<section class="panel app-landing"><h2>landing only</h2></section>`,
      })
    );
    clickCard("/apps/agasteer/");
    await flush();
    expect(overlay().hidden).toBe(true); // 注入できず overlay は出ない
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
  });

  it("B10: pointerover の先読みでは fetch 1回・overlay もボタンも出ず、続くクリックでも fetch は増えない", async () => {
    const fetchMock = fetchRouter();
    vi.stubGlobal("fetch", fetchMock);
    cardLink("/zh/apps/agasteer/").dispatchEvent(
      new MouseEvent("pointerover", { bubbles: true, cancelable: true })
    );
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(overlay().hidden).toBe(true);
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();

    clickCard("/zh/apps/agasteer/");
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1); // 先読みキャッシュを共有
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/zh/apps/agasteer/");
  });

  it("B23: カードの more（.card-more）クリックはポップアップを開かず preventDefault もしない（素の遷移・#147）", async () => {
    const fetchMock = fetchRouter();
    vi.stubGlobal("fetch", fetchMock);
    const more = document.querySelector("a.card-more");
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    more.dispatchEvent(ev);
    await flush();
    expect(ev.defaultPrevented).toBe(false);
    expect(overlay().hidden).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("B24: カードの more への pointerover・pointerdown では先読みもしない（#147）", async () => {
    const fetchMock = fetchRouter();
    vi.stubGlobal("fetch", fetchMock);
    const more = document.querySelector("a.card-more");
    for (const type of ["pointerover", "pointerdown", "focusin"]) {
      more.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
    }
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("B25: 同じカードのタイトルクリックは従来どおりポップアップを開く（#147）", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    cardLink("/ja/apps/hanoba/").dispatchEvent(ev);
    await flush();
    expect(ev.defaultPrevented).toBe(true);
    expect(overlay().hidden).toBe(false);
  });

  it("B11: 開くときは pushState 1回だけ・切替は replaceState・開いているアプリの再クリックは no-op", async () => {
    const fetchMock = fetchRouter();
    vi.stubGlobal("fetch", fetchMock);
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");

    clickCard("/es/apps/agasteer/");
    await flush();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][2]).toBe("/es/apps/agasteer/");
    expect(replace).not.toHaveBeenCalled();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/es/apps/agasteer/");

    clickCard("/es/apps/mypace/"); // 切替は replaceState（履歴を積まない）
    await flush();
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace.mock.calls[0][2]).toBe("/es/apps/mypace/");
    expect(landingBtn().hidden).toBe(true);

    const fetchCount = fetchMock.mock.calls.length;
    clickCard("/es/apps/mypace/"); // 開いているアプリの再クリックは no-op
    await flush();
    expect(fetchMock.mock.calls.length).toBe(fetchCount);
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
  });

  it("B12: ドット入り id のランディング有りアプリ（chillout.nvim）でもボタンが出て、href は正規化した詳細 href", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/chillout.nvim/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
  });

  it("B13: ref のみのアプリ（chunkundo）を開くとボタンの href は統合先ページで、自ページ href ではなく、ref 節は modal-body に混ざらない", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/chunkundo/");
    await flush();
    const btn = landingBtn();
    expect(modalBody().querySelector(".app-detail")).not.toBeNull();
    expect(modalBody().querySelector(".app-landing-ref")).toBeNull();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
    expect(btn.getAttribute("href")).not.toBe("/ja/apps/chunkundo/");
  });

  it("B14: .app-landing と .app-landing-ref の両方があるページでは自前 landing が優先され、href は自ページになる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/zh/apps/chunkundo/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/zh/apps/chunkundo/");
  });

  it("B15: ref アプリ → ランディング無しアプリへ切り替えるとボタンが隠れて href が外れる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/chunkundo/");
    await flush();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/ja/apps/chillout.nvim/");

    clickCard("/ja/apps/orber/");
    await flush();
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();
  });

  it("B16: ランディング無しアプリ → ref アプリへ切り替えるとボタンが出て、href は統合先になる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/orber/");
    await flush();
    expect(landingBtn().hidden).toBe(true);
    expect(landingBtn().getAttribute("href")).toBeNull();

    clickCard("/ja/apps/chunkundo/");
    await flush();
    expect(landingBtn().hidden).toBe(false);
    expect(landingBtn().getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
  });

  it("B17: demoUrl の無い CLI アプリ（lawkit）でもランディングがあればボタンが出て、href は正規化した詳細 href", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/lawkit/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/lawkit/");
  });

  it("B18: スタンドアロン・ランディングのアプリを開くとボタンが出て、href は自ページで target=_blank / rel=noopener が付く", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/machigai-salad/");
    await flush();
    const btn = landingBtn();
    expect(modalBody().querySelector(".app-detail")).not.toBeNull();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/machigai-salad/");
    expect(btn.getAttribute("target")).toBe("_blank");
    expect(btn.getAttribute("rel")).toContain("noopener");
  });

  it("B19: スタンドアロン → 通常ランディングへ切り替えると target / rel が外れる（別タブ指定を持ち越さない）", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/diffx/");
    await flush();
    expect(landingBtn().getAttribute("target")).toBe("_blank");

    clickCard("/ja/apps/agasteer/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/agasteer/");
    expect(btn.getAttribute("target")).toBeNull();
    expect(btn.getAttribute("rel")).toBeNull();
  });

  it("B20: スタンドアロン → ランディング無しへ切り替えるとボタンが隠れ、href / target が外れる", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/machigai-salad/");
    await flush();
    expect(landingBtn().getAttribute("target")).toBe("_blank");

    clickCard("/ja/apps/orber/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(true);
    expect(btn.getAttribute("href")).toBeNull();
    expect(btn.getAttribute("target")).toBeNull();
  });

  it("B21: 統合先がスタンドアロンの参照（data-standalone-target）ではボタンが別タブで開く", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/refsa/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
    expect(btn.getAttribute("target")).toBe("_blank");
    expect(btn.getAttribute("rel")).toBe("noopener");
  });

  it("B22: スタンドアロン参照 → 通常参照へ切り替えると target / rel が外れる（持ち越さない）", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    clickCard("/ja/apps/refsa/");
    await flush();
    expect(landingBtn().getAttribute("target")).toBe("_blank");

    clickCard("/ja/apps/refplain/");
    await flush();
    const btn = landingBtn();
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute("href")).toBe("/ja/apps/chillout.nvim/");
    expect(btn.getAttribute("target")).toBeNull();
    expect(btn.getAttribute("rel")).toBeNull();
  });

  // #94: ランディング導線は開いたとき .app-links 行（open の次）へ入り、閉じる／切替で器（.modal 直下）へ戻る。
  describe("導線リンクの行内配置（#94）", () => {
    const withLinks = (marker, links, landing) =>
      `<main class="app-detail"><h1>${marker}</h1><div class="app-links">${links}</div></main>` +
      (landing ? `<section class="panel app-landing"><h2>l</h2></section>` : "");
    const OPEN = '<a class="app-open" href="https://x/">open</a>';
    const REPO = '<a href="https://r/">repo</a>';
    const map = () => ({
      ...FIXTURES,
      "/ja/apps/lk-open/": withLinks("a", OPEN + REPO, true),
      "/ja/apps/lk-noopen/": withLinks("s", REPO, true),
      "/ja/apps/lk-none/": withLinks("o", OPEN + REPO, false),
    });
    // フラグメントは href 単位でメモ化されるため、専用の href とカードを足す。
    beforeAll(() => {
      for (const h of ["lk-open", "lk-noopen", "lk-none"]) {
        document.body.insertAdjacentHTML("beforeend", `<article class="card"><a class="card-title-link" href="/ja/apps/${h}/">t</a></article>`);
      }
    });
    const row = () => modalBody().querySelector(".app-links");
    const modalEl = () => document.querySelector(".modal");

    it("L1: ランディング有りは .app-links の open の次に入る・open 無しなら先頭", async () => {
      vi.stubGlobal("fetch", fetchRouter(map()));
      clickCard("/ja/apps/lk-open/");
      await flush();
      expect(landingBtn().parentNode).toBe(row());
      expect([...row().children].map((e) => e.className || e.textContent)).toEqual(["app-open", "modal-landing", "repo"]);
      expect(landingBtn().hidden).toBe(false);
      clickCard("/ja/apps/lk-noopen/");
      await flush();
      expect(landingBtn().parentNode).toBe(row());
      expect(row().firstElementChild).toBe(landingBtn());
    });

    it("L2: 閉じると器（.modal 直下）へ戻り hidden・href なし", async () => {
      vi.stubGlobal("fetch", fetchRouter(map()));
      clickCard("/ja/apps/lk-open/");
      await flush();
      history.pushState({}, "", "/");
      window.dispatchEvent(new Event("popstate"));
      await flush();
      expect(landingBtn()).not.toBeNull();
      expect(landingBtn().parentNode).toBe(modalEl());
      expect(landingBtn().hidden).toBe(true);
      expect(landingBtn().getAttribute("href")).toBeNull();
    });

    it("L3: ランディング無しへ切り替えると行内に残らず hidden（器へ戻る）", async () => {
      vi.stubGlobal("fetch", fetchRouter(map()));
      clickCard("/ja/apps/lk-open/");
      await flush();
      clickCard("/ja/apps/lk-none/");
      await flush();
      expect(row().contains(landingBtn())).toBe(false);
      expect(landingBtn().parentNode).toBe(modalEl());
      expect(landingBtn().hidden).toBe(true);
    });
  });

  // B9 は .modal-landing を DOM から外すため、この describe の最後に置く
  // （IIFE が掴んだ要素参照は外れたノードを指すが、操作は例外にならない）。
  it("B9: .modal-landing アンカーが無いハーネスでも開閉は従来どおり動き、例外にならない", async () => {
    vi.stubGlobal("fetch", fetchRouter());
    landingBtn().remove();
    expect(document.querySelector(".modal-landing")).toBeNull();

    clickCard("/ja/apps/agasteer/");
    await flush();
    expect(overlay().hidden).toBe(false);
    expect(modalBody().querySelector(".app-detail")).not.toBeNull();

    clickCard("/ja/apps/orber/");
    await flush();
    expect(overlay().hidden).toBe(false);
    expect(modalBody().textContent).toContain("/ja/apps/orber/");
  });
});

// ギャラリー連携（#96・ソース検査）。app-popup.js 本体は IIFE で jsdom 実行が重いので、
// 配線の順序・ガードだけをソースで固定する。
describe("app-popup.js のギャラリー連携（#96・ソース）", () => {
  const code = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "static/js/app-popup.js"),
    "utf8",
  );

  it("拡大表示の開閉は capture フェーズで先に記録し、keydown ハンドラはそれを見て early return する（登録順に依存しない）", () => {
    const rec = code.indexOf('lightboxOpenAtKeydown = !!document.querySelector(".lightbox-overlay:not([hidden])")');
    const guard = code.indexOf("if (lightboxOpenAtKeydown) return;");
    const escape = code.indexOf('e.key === "Escape"');
    expect(rec).toBeGreaterThan(-1);
    expect(guard).toBeGreaterThan(rec);
    expect(escape).toBeGreaterThan(guard);
    // 記録用リスナーは capture（第3引数 true）。
    expect(code).toMatch(/lightboxOpenAtKeydown = [^;]+;\s*\},\s*true\s*\)/);
  });

  it("断片の注入後に window.llllGallery.init(modalBody) を呼び、未定義ガードがある", () => {
    const inject = code.indexOf("modalBody.appendChild(document.importNode(detail, true));");
    const call = code.indexOf("window.llllGallery.init(modalBody)");
    expect(inject).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(inject);
    expect(code).toMatch(/if \(window\.llllGallery\) window\.llllGallery\.init\(modalBody\)/);
  });
});
