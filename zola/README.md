# llll-ll — Zola migration (btop panel portal)

React19+Vite SPA から **Zola + 自作テーマ avel** への載せ替え試作。
リポジトリ root の React 版は移行完了まで並走させる（Phase 4 で退役）。正本トラッキングは Issue #2（Epic）。

## スタック

- [Zola](https://www.getzola.org/) 0.23+
- テーマ: `themes/avel`（git submodule・`github.com/kako-jun/avel`）
- ポータル top（`templates/index.html`）は avel の base を継承せず自前の **btop 風パネルレイアウト**で完全上書きする試作本体。固まったら avel#18 で panel モードへ昇格する。

## 開発

```bash
# submodule を含めて clone した前提（未取得なら）
git submodule update --init --recursive

cd zola
zola serve            # http://127.0.0.1:1111
zola build            # public/ に出力（git 管理外）

# per-app ページ（content/apps/*.md）は products.json から生成する。
# 1アプリにつき4言語分（en=無印 / ja・zh・es は .{lang}.md）を冪等に生成する。
# products.json を変えたら再生成して content/apps を更新・コミットする。
node scripts/gen-app-pages.mjs
```

## i18n（4言語・#5）

Zola 標準の多言語構成。**既定言語 en をルート直下**に置き、他言語は接頭辞を付ける（`default_language = "en"`）。

- URL: `/`（en・canonical）/ `/ja/` / `/zh/` / `/es/`。per-app は `/apps/{id}/`（en）と `/{lang}/apps/{id}/`。
- UI 文言は `config.toml` の `[translations]`（en 既定）＋ `[languages.{ja,zh,es}.translations]`。テンプレは `trans(key=..., lang=lang)` で引く。
- アプリの `title` / `description` は `products.json` の言語キー（`p.title[lang]`・欠けたら ja にフォールバック）から表示言語で出す。公開エントリの `title.ja` / `description.ja` は `tests/products-data.test.js` が保証する。
- 言語切替は**ナビの実リンク**（静的 per-language ビルド）。localStorage 即時切替はしない（リロードを挟む）。
- ロケール別フォントは `html[lang]` で**システム CJK スタック**を切替（自前 webfont は読み込みブロッキング回避のため不採用）。
- `gen-app-pages.mjs` は id に `.` を含む `chillout.nvim` を、Zola が `.{lang}` を言語コードと誤認しないよう**ファイル名は `chillout-nvim` に sanitize しつつ公開 URL の `path` は `.nvim` を維持**する。

## 構成

```
zola/
├── config.toml            # base_url / palette([extra]) / theme="avel" / default_language=en + [languages.*] translations
├── content/
│   ├── _index.md          # ホーム en（template = index.html）。_index.{ja,zh,es}.md が各言語ホーム
│   ├── apps/              # gen-app-pages.mjs が products.json から生成（{id}.md=en + {id}.{lang}.md）
│   ├── privacy*.md        # プライバシー記事（4言語・template = post.html・path = posts/privacy・#76）
│   └── posts/             # ブログ記事（#10）。_index.* がセクション、{slug}[.{lang}].md が記事
├── data/
│   ├── products.json      # 公開アプリ25件 + draft（title/description は ja マスター、多言語キー任意。専用ランディングはテンプレのファイルの有無で決まる＝下記「ランディング」）
│   └── nostalgic_bbs.toml # 記事URLごとの Nostalgic BBS 公開ID（コメント欄用）
├── templates/
│   ├── index.html         # btop パネルのポータル（自己完結・html[lang]・trans()）
│   ├── app.html           # per-app 詳細 /[{lang}/]apps/{id}/（ポップアップが fetch する .app-detail フラグメント）
│   ├── post.html          # 記事1本 /[{lang}/]posts/{slug}/（btop 自己完結・本文は普通スクロール）
│   ├── posts.html         # ブログ一覧 /[{lang}/]posts/（日付＋タイトル＋タグ）
│   ├── archive.html       # 年別アーカイブ /[{lang}/]archive/
│   ├── tags/              # タグ一覧 /[{lang}/]tags/ とタグ別 /[{lang}/]tags/{name}/
│   └── 404.html           # avel base 非継承の自前 404
├── static/js/             # vanilla JS の島（defer・PE）: prefs / theme-toggle / tetris / apps-filter / app-popup / app-gallery / daily-art / visits-counter / mypace-feed
└── themes/avel            # submodule
```

## アプリ詳細のランディング（#78）

各アプリの ja 詳細ページは、そのアプリ自身の世界観で作る**スタンドアロン・ランディング**（ティザー／セールスページ）になっている。llll-ll の共通様式（ナビ・パネル）は出さず、大きなビジュアルと太いタイポグラフィで「30秒眺めれば、何のアプリか・魅力・はじめかたが分かる」軽さに保つ（節は少なく、コピーは短く、仕様の網羅や長い FAQ は載せない）。ゲームはネタバレなし。

- **仕組み（ファイルの有無で動的判定・#100）**: `templates/landing-<id>.<lang>.html` が存在する言語だけ、`gen-app-pages.mjs`（`resolveTemplate`）がその言語のページのテンプレをそれに差し替える。無い言語は従来どおり `app.html`。言語の固定（`lang === "ja"` 等）は無く、`products.json` に項目も持たない。`<id>` は products.json の生 id（"." もそのまま。例: `landing-chillout.nvim.ja.html`。content の md ファイル名の slug 化とは別）、`<lang>` は `config.toml` の言語コード（en/ja/zh/es）。テンプレは完全に自己完結（自前 CSS・アプリ名の直書き判定なし）で、ポップアップ互換のため `_landing_summary.html` による `.app-detail` 断片（アイコン／画像／タイトル／説明／タグ／リンク／日付／QR）を内包する。タグと日付は LP 本体の末尾でだけ非表示（CSS）。`<meta name="x-standalone-landing" content="1">` が印で、`static/js/app-popup.js` はこのマーカーを見てトップのモーダルの導線ボタンを**別タブ**（`target="_blank" rel="noopener"`）で開く。
- **現状（ロールアウト完了）**: 公開済み25件すべてが `landing-<id>.ja.html` を持つ。ヒーロー画像が要るアプリは `static/images/<id>/` に生成画像を置く（hanoba / anomaly2-corona-road / orber / tail-match / machigai-salad）。翻訳版（en/zh/es）は後続。`landing-<id>.<lang>.html` を置くだけで、その言語に出る（コード変更は不要・ja のランディングへ飛ばす特殊処理も無い）。
- **ランディングの共通化**: `chunkundo` は自前テンプレを持たず、汎用フィールド `landingWith: "chillout.nvim"` で chillout.nvim のスタンドアロンページを共有する（ページ内で chunkundo にも独立した見せ場がある）。`app.html` は統合先が表示言語の専用テンプレ `landing-<id>.<lang>.html`（または表示言語の `landing`）を持つ場合だけポインタ節（`.app-landing-ref`）を出し、統合先がスタンドアロンのときは参照アンカーに `data-standalone-target="1"` を付ける。ポップアップはこの印を見て導線ボタンを別タブで開く（印が無い参照は通常遷移）。
- **ポップアップの導線リンク**（#94）: `templates/index.html` のモーダルに `.modal-landing` リンク（文言は全言語で `more` 固定（翻訳キーなし・#97）・既定は `hidden`）がある。`app-popup.js` は fetch した詳細ページに (1) スタンドアロンのマーカー、(2) 均一節 `.app-landing`、(3) `.app-landing-ref` のリンク、の順で導線を探し、あればリンクを表示して `.app-links` 行の open の次（open が無ければ先頭）へ移す。モーダルを閉じる／別アプリへ切り替えるときは再び隠し、`href` / `target` / `rel` を外して器（`.modal` 直下）へ戻す（状態を持ち越さない）。独立ランディングテンプレ（`landing-*.<lang>.html`）の詳細ページの open は #94 の対象外（アプリ固有デザインを持つため）。
- **データ駆動の均一節（旧仕組み・現在は未使用）**: `app.html` には `landing: { ja: { start, features, faq } }` データから はじめかた／デモ／特徴／FAQを描く節が汎用機構として残っているが、全面ティザー化で `landing` データを持つアプリは無くなったため、現在はどのページにも描画されない。UI 文言は `config.toml` の `landing_start` / `landing_demo` / `landing_features` / `landing_faq`（4言語）。
- **別のアプリ・別の言語に足すとき**: `templates/landing-<id>.<lang>.html` を新規作成するだけ（既存のスタンドアロン・テンプレを雛形に、アプリ自身のデザインで。翻訳版は既存の `.ja.html` を複製して訳す）。そのあと `node scripts/gen-app-pages.mjs` を再実行し、生成された `content/apps/<id>.<lang>.md`（`template` が変わる）を一緒にコミットする。`products.json` の編集は不要。
- **規約の注意**: 0 バイトの `landing-<id>.<lang>.html` は「無し」扱い（gen の判定と `app.html` の `load_data(required=false)` を揃えるため）。`zola serve` 中にテンプレを**新規追加・削除**すると、追加直後の再ビルドで `Template ... not found` になる・描画が古いままになることがある（`templates/landing-*` の追加削除は serve が確実には追従しない。2026-12-17 実測）。**追加・削除したら `zola serve` を再起動**する（既存テンプレの中身の編集は追従する）。
- テスト: `tests/landing.test.js`（全25件のマーカー・自前デザイン・chrome 非混入・chunkundo のポインタ節・別タブ印）＋ `products-data` / `config-translations` / `app-popup` / `gen-app-pages` の各テストの landing 検証。

## アプリ紹介の画像・動画（#96）

`data/products.json` の `images` / `videos` は、ポップアップと詳細ページ（`/apps/{id}/`・ja の `landing-*.html` も同じ部品）に出る。描画は `templates/_app_gallery.html`（見た目は `_gallery_css.html`）、挙動は `static/js/app-gallery.js`。

- **見た目**: アイコンはアプリ名（h1）の左に固定（一覧カードの `.card-thumb` と同じ 48px・cover。`_app_icon.html`＋`.app-head`）で、ギャラリー・動画は名前の下。画像が1枚以上あれば「大きな1枚（メイン）＋サムネ列」（1枚だけならサムネ列なし）。メインのクリックで共有ライトボックス（`lightbox-core.js`）に拡大し、閉じるとポップアップに戻る。JS が無くても画像は縦に並んで見える。ja の landing 単体ページも `_gallery_js.html`（拡大の器＋`lightbox-core.js`→`app-gallery.js`）を `</body>` 前で include するので、サムネ・拡大・動画ファサードが効く（拡大の CSS は `_lightbox_css.html`）。画像0枚・動画なしのアプリは従来と同じ表示。
- **`images`**: 先頭が og:image を兼ねる（Web は PC 版トップ、CLI はメイン画面）。枚数の目安は Web 4・CLI 3。2枚目以降は lazy 読み込み。
- **サムネ規約**: ローカル `/images/<id>/foo.webp` のサムネは `/images/<id>/foo-thumb.webp`（`thumbUrl`）。外部 URL はサムネ無しでメイン画像で代替する。**ローカル画像は必ず `-thumb.webp` を用意する**（`products-data` のテストで必須）。無い場合も描画エラーにはならずメインで代替するが、サムネ列でフル解像度を読んでしまう。専用サムネが無い2枚目以降の画像（外部 URL・GIF/PNG/JPG）は、サムネ列に画像を出さず番号ボタンだけ出し、選んだときに初めて読み込む。1枚目は専用サムネが無くても lazy で読む。
- **画像の予算**（小さい容量ですぐ表示するため）: メイン webp は幅1200px以内・目標100KB以下、サムネは幅320px以内・目標15KB以下、1アプリの静止画合計は約500KB以内。画像は `static/images/<id>/` に webp で置く。生成例: `magick in.png -resize 1200x -quality 80 foo.webp && magick in.png -resize 320x -quality 75 foo-thumb.webp`（cwebp でも可）。
- **アニメ画像**: 紹介動画でない「画面の動き」は、アニメ画像を売りの画面の枠の中身として `images` に入れる（枠は増やさない）。推奨はアニメ WebP、目標は幅640px以内・5秒以内・約10fps・300KB以下。GIF も使えるが予算のため WebP を優先。サムネは静止画の `-thumb.webp`（アニメにしない）。変換例: `ffmpeg -i in.mp4 -vf "fps=10,scale=640:-1" -loop 0 -quality 70 foo.webp`。
- **`videos`**（最大2件）: YouTube（`youtu.be/…` / `youtube.com/watch?v=…`）は枠だけ出し、押すと youtube-nocookie の iframe に差し替える（押すまで外部通信なし）。`.mp4` / `.webm` は `<video controls preload="none">`。動画 URL は `https://` かサイト内の `/…` パスだけ（`http://` と `//host` は無視）。それ以外の URL は無視する。メイン下に別枠で並べる方式（サムネ列に混ぜないほうが、静止画と動画の操作が混ざらず単純）。
- 拡大表示中は Esc / 背景クリックで拡大だけが閉じる（ポップアップは残る）。

## アプリの QR コード（#102）

アプリ紹介のポップアップとランディングに、そのアプリを開く URL（`demoUrl`）の QR を出す。共通部品は `templates/_app_qr.html`。`app.html` と、25件の ja LP が使う `_landing_summary.html` から include する。ポップアップは `.app-detail` を取り込むので自動で出る。

- **位置（#110→#116）**: `.app-detail` の右下の角に固定（絶対配置）。include 位置は `.app-detail` の中ならどこでもよい。メタ・再構築コストが無くても右下に収まる。LP 末尾だけは panel の padding の内側へ寄せる（右端にくっつけない・#143）。

- **出す規則（データ駆動）**: `demoUrl` が `https://` で、ホストが `*.llll-ll.com` のアプリだけ。`demoUrl` が無い（CLI・ライブラリ）や外部ホスト（jiwa=crates.io 等）には何も出ない。products.json にフラグは持たない。生成スクリプトとテンプレは同じ規則（`isQrTarget`）。
- **画像**: `static/images/qr/<id>.png`（黒 on 透明の PNG）。フッターの `.share-qr`（#36）と同じく CSS `mask` にして背景色で塗る。同名で上書きすれば差し替わる（自作のアイコン入り QR ができたら、黒 on 透明に直して同名で置く）。
- **色**: 部品は `var(--app-qr-color, currentColor)` で塗る。ポップアップ（`index.html`）と `app.html` は `var(--border)`（ダーク明緑／ライト濃緑）。LP は `_landing_summary_css.html` の共通 llll-ll 色を使う。
- **スマホ幅でも隠さない**（別の人のスマホで読み取るため）。サイズは 72px 固定（フッター `.share-qr` と同じ）・`max-width: 100%`。位置は `.app-detail` の右下の角に絶対配置（#116。`.app-detail` を `position: relative`（`:has()` に依存しない）にし、QR は `right:0; bottom:0`。QR だけの行は作らず `.app-detail` の高さも増やさない。重なり避けの `padding-right` は `:has()`（Chrome 105+・Safari 15.4+・Firefox 121+）が前提で、未対応ブラウザでは位置は右下のままで重なりが残りうる。重なり避けに、QR がある時だけタグ・リンク・メタの行へ `padding-right: 84px`）。LP 末尾（`.landing-summary`）は QR を `right:24px; bottom:36px`（スマホ幅 16px/32px）へ寄せ、QR がある時は `.app-links` に `min-height:72px` を持たせて他の行と重ならないようにする。`:has()` 非対応ブラウザでは LP の `min-height` も効かず、QR がリンク行に重なりうる。再構築コストは、QR の真上・真横に金額だけを置くと利用価格に見えるため置かない（#149）。日付・メタ行の下・QR の手前に、非 LP の `app.html` と LP 断片が同じ部品 `_app_effort_row.html`（CSS 込み）で出す行（1行目=ゲージ＋「再構築コスト: $…」＋SLOC | person-months、2行目=「算出方法 ▶」、3行目=説明文 `effort_help`。「算出方法 ▶」の手前に幅100%・高さ0の区切り `.app-effort-br` を置き、幅に依存せず必ず改行する・#155）を置く。この行は流れの中にあり、QR がある時は区切り線ごと `margin-right: 84px` で縮めて線を QR の列の手前で止める（線が QR の上下を通ると QR が行の区画に見えるため・#155）。LP 本体の末尾では head 側 `_landing_summary_css.html` が隠す（ポップアップには運ばれない）。一覧カードは `_app_effort_badge.html`（ゲージ＋金額）のままで、ホバー（`title`）にラベルと説明を出す。ポップアップのスクロールでは内容と一緒に動く。注: 反転 QR（明 on 暗）は zbar 系で読めない端末がある（フッター QR と同じ制約。ダークは新しめ端末向け、ライトは全端末可）。
- **a11y**: mask は画像でないので `role="img"` ＋ `aria-label`（`config.toml` の `qr_aria` ＋ URL）。

25件の ja LP は `_landing_summary.html` に `.app-detail` 断片（タイトル、画像、説明、タグ、リンク、日付、QR）を集約する。断片はポップアップへ運ばれるため全要素を持ち、**LP 本体ページの末尾でだけ**、head 側の `_landing_summary_css.html` がタグ・日付を隠す（ポップアップは従来どおりタグ・日付を出す）。各LP固有の締め文は置かず、共通案内を最終表示にする。トップ一覧カードの `more` は `_app_links.html`（`card_more_href` を渡した時だけ）が open の次に、repo と同じ素の文字リンクで出す（モーダルの並び open → more → repo と同じ・ラベルは `index.html` の `more_label` 1か所）。カードの more は open・repo と同じく**ポップアップを開かず**、`target="_blank" rel="noopener noreferrer"` で新しいタブへ直接遷移する（`app-popup.js` が `.card-more` を click 捕捉と先読みから外す・#147。タイトル・サムネ・空白クリックでポップアップが開く挙動、ポップアップ内の more は不変）。

### 作る・差し替える

`node scripts/gen-app-qr.mjs`（`zola/` で。依存は devDependencies の `qrcode`・`sharp`）:

| 操作 | コマンド |
|---|---|
| 対象一覧と画像の有無 | `--list` |
| 画像が無い対象を生成 | （引数なし） |
| 指定アプリを生成（上書き） | `<id> ...` |
| 既存 QR（黒 on 白・白 on 透明）を mask 用に変換して置く | `convert <id> <src>` |

生成は 3min の QR 機能（react-qrcode-logo）に合わせた見た目: ecLevel H・丸ドット・丸角の finder・中央にアプリのアイコン（`icon` を単色化。写真風で単色化できないアイコンはロゴ無し）。既存の QR がある（アプリ側のリポで作った中央アイコン入り）アプリは、生成せず `convert` で流用する。どれを流用・生成したかは Issue #102 の結果コメントを参照。テスト（`tests/app-qr.test.js`）が全対象の画像の実在と、画像をデコードして `demoUrl` と一致することを固定する。

## Privacy と About（#76）

- **Privacy** は記事（`post.html`）。`content/privacy[.{lang}].md` に置き、front matter の `path`（en は `posts/privacy`、ほかは `{lang}/posts/privacy`。`path` は言語接頭辞が付かないので各言語で書く）で URL を `/[{lang}/]posts/privacy/` にしている。`content/posts/` の外（ルート直下）に置くので、`posts` セクションの一覧（トップのブログパネル・archive・`/posts/`）・Atom フィード・前後ナビ・タグには出ない。コメント欄（Nostalgic）は `sync-nostalgic-bbs.mjs` が `content/posts/` だけを見るため付かない。sitemap には出る。日付・タグは付けない。
- **About** は新規ページを持たず、入口記事 `content/posts/start-here*.md` の末尾「Contact」節が担う。連絡手段は X と GitHub だけ。メールアドレス・本名・住所・電話番号は載せない。
- footer は SNS 行 `.social` の末尾に `Privacy`（`/posts/privacy/`）と `About`（`/posts/start-here/`）を、他のリンクと同じ `<a>` で並べる（`target=_blank` なし）。表記は全言語で英語固定で、翻訳キーは持たない。
- 本文は短く保つ（3見出し: 保存するもの / 読み込む外部サービス（1項目1行・ドメインは書かない）/ 広告）。
- **ポリシーは実装の事実だけを書く。** 次を足す・変えるときは4言語の本文と最終更新日を直す。
  - 外部への通信: Cloudflare（配信と Web Analytics。Analytics はリポ内に無く、本番の配信時に差し込まれる）/ Nostalgic（訪問カウンタ・掲示板・記事コメント画像）/ Google Fonts（Nostalgic の掲示板コンポーネントが読み込む）/ Nostr relay（`mypace_relays`）/ YouTube（`youtube` ショートコード、およびアプリ紹介の動画 `videos`。後者は再生ボタンを押すまで通信しない。埋め込みは youtube-nocookie）/ アプリ画像（GitHub と Google。`data/products.json` の `images`）
  - ブラウザ保存: `localStorage` の `llll-ll` 1 つだけ（JSON `{theme, lang}`・読み書きは `static/js/prefs.js`。旧キーの移行はしない・#82）
- 広告は未掲載。本文には Cookie の開示とオプトアウトの案内だけを置く。広告やアフィリエイトリンクを入れるときは表示を見直す。

## AdSense のサイト確認（#76）

- AdSense の「サイト」に `llll-ll.com` を登録する。[サイト確認の公式手順](https://support.google.com/adsense/answer/12169212?hl=ja)
- 実際のパブリッシャー ID が分かったら、AdSense の画面で案内される [ads.txt スニペット](https://support.google.com/adsense/answer/12171612?hl=ja) を `static/ads.txt` に保存する。これが公開 ID の正本で、通常の Zola ビルドで `/ads.txt` に配信される。
- `templates/index.html` はこのファイル内の Google の直接販売者レコードから ID を取得し、4言語のホームページの `<head>` に所有権確認用 `google-adsense-account` メタタグを出す。実際のレコードが用意されるまではファイル・タグともに配信されない。
- 本番反映後に `https://llll-ll.com/ads.txt` とホームページの HTML を確認し、AdSense のサイト審査の状況を確認する。
- 広告掲載を始める段階で、掲載ページと広告配置を決めて広告コードを追加し、[Google の同意管理要件](https://support.google.com/adsense/answer/13554116?hl=ja)への対応を確認する。
- `*.llll-ll.com` の個々のアプリ（現在 `products.json` に掲載している17サブドメイン）は別リポジトリ・別デプロイである。AdSense のサイト管理上は `llll-ll.com` でまとめて管理し、実際の広告コード・各アプリの開示は掲載対象のサービス側で整備する。[サブドメインの管理について](https://support.google.com/adsense/answer/12170421?hl=ja)

## visits 訪問カウンタ（#8）

visits バー（Total / Today / Yesterday / Week / Month）は **Nostalgic visit カウンタ**から実数を入れる。位置は**3パネル（header/mypace/art of today）の直下**（最上段は言語切替バー＝langbar）。

- カウンタ ID は `config.toml` の `[extra] nostalgic_visit_id`（React 版と同じ `llll-ll-f843ad67`）。テンプレが `data-visit-id` で出す。
- `static/js/visits-counter.js` がロード時に `GET https://api.nostalgic.llll-ll.com/visit?action=increment&id=<id>` を1回叩き（訪問を数えるので `increment`・サーバ側で重複排除）、返った `data.{total,today,yesterday,week,month}` を `[data-visit-stat]` の各スロットへ注入する。
- **PE**: fetch 失敗 / JS 無効なら各スロットは `---` のまま（壊れない）。数値は固定 `,` 3桁区切り（ロケール非依存）。
- 幅狭（`max-width:560px`）では**四角は横並びのまま**、各カウンタの中身（ラベルと数字）を**一斉に2段**（ラベル↑／数字↓）にする。media query なので全カウンタが同時に切替＝「1つでも改行されたら全部」(all-or-nothing)。箱は縦に積まない。
- 右上に「これはなに？」リンク（#47）。mypace の「つぶやき一覧 →」と同じ `.panel-cta` 右上形式で、このカウンタを提供する **Nostalgic のトップ**（`[extra] nostalgic_url` = `https://nostalgic.llll-ll.com/`）へ飛ぶ。文言は4言語の `visits_help`（en: What's this? / ja: これはなに？ / zh: 这是什么？ / es: ¿Qué es esto?）。外部リンクなので `target=_blank rel=noopener noreferrer`。

## サポート BBS（#8）

bbs パネルは **Nostalgic BBS の Web コンポーネント**を埋め込む（案W）。

- `<nostalgic-bbs id="{{ config.extra.nostalgic_bbs_id }}" theme="retro" lang="{{ lang }}" width="100%">`。ID は `[extra] nostalgic_bbs_id`（`llll-ll-f843ad67`・visit と同値）。
- スクリプト `https://nostalgic.llll-ll.com/components/bbs.js`（async）が custom element を定義する。
- **テーマ `retro`**（#0d1117 背景＋#00ff41 緑のターミナル調＝btop と同系。コンポーネントは Shadow DOM なので内部色は外から上書き不可・retro 固定）。
- `lang` で UI/エラー文言をローカライズ（ただし**コンポーネント側の翻訳は現状 ja/en のみ**＝`lang=zh|es` でも BBS 内 UI は英語表示。ホスト側テンプレの文言は4言語）。
- **PE**: JS 無効時は `<noscript>` の `bbs_placeholder`（i18n・「掲示板の表示には JavaScript が必要」）が残る。

## mypace 最新つぶやき（#8）

mypace パネルは **Nostr から最新ノートを取得して btop 黒×緑で自前描画**する（案C。公式 `mypace-card` は iframe で `theme=light` 既定＝世界観を壊すため不採用）。

- `static/js/mypace-feed.js` が `.mypace-feed` の `data-*`（`config.toml [extra]` 由来）を読み、`mypace_relays` の各 relay に WebSocket 接続 → `["REQ",sub,{authors:[mypace_pubkey_hex],kinds:[1],limit}]` → 最新 `mypace_note_limit` 件を描画。
- **pubkey は hex 固定値**（npub をデコード済み・島では bech32 不要）。relays は `nostr-keep-relay.kako-jun.workers.dev`/`nostr.mom`/`relay.nostr.wirednet.jp`/`yabu.me`（2026-12-17 に本人の kind:1 実在を実測した4つ。damus/nos.lol/primal は0件）。relay が REQ フィルタを無視した場合に備え、**採用は `kind:1` かつ本人 `pubkey` のイベントだけ**にガードする。
- **各つぶやきはクリックでその投稿へ**（案2）= `https://mypace.llll-ll.com/post/<event.id(hex)>`（`mypace_post_url_base`）。id が 64桁hex のときだけ `<a>` 化。「続きを見る」リンクは置かない。
- **本文は textContent**（innerHTML 禁止＝XSS/世界観防止）、CSS line-clamp で数行 truncate。**相対時刻（"1d" 等）は本文の右に横並び**（改行せず1行分節約）。
- **取得できなかったとき（#68）**: 全 relay 失敗・タイムアウト・0件・WebSocket 非対応では、読み込みスピナー（`.mypace-load`）を外し、静的な「取得できませんでした」表示（`.mypace-empty`）に切り替える。文言は `config.toml` の `mypace_empty`（4言語）を `data-mypace-empty` 経由で受け取る。JS 無効時は島が動かないため従来どおりスピナーのまま（PE）。
- **遅着ノート**: 6秒のタイムアウトのあとに届いたノートは表示しない（そのときは空表示のまま）。タイムアウト後に再描画する仕組みは持たない。
- **PE / 例外安全**: JS 無効なら既存プレースホルダ維持。描画は `done`/`rendered` で1回のみ（複数 relay の EOSE・タイムアウト 6s のレースに冪等）。`console` を汚さない。
- 純粋関数 `pickLatestNotes`/`relativeTime`/`parseRelayMessage` を export してテスト（jsdom で WebSocket mock の描画・PE・二重描画も検証）。

## ブログ（#10）

`content/posts/` の Markdown を、ポータルと同じ **btop 黒×緑の枠**で出す（avel base は継承せず `app.html` と同流儀で自己完結。固まったら avel#18 へ btop variant として昇格）。

- **セクション**: `content/posts/_index.*`（`sort_by = "date"` / `template = "posts.html"` / `page_template = "post.html"`）。
- **記事**: `{slug}.md`（en）＋任意で `{slug}.{lang}.md`。frontmatter は `title` / `date` 必須、タグは `[taxonomies] tags = [...]` を正本にする。既存テンプレート互換のため `[extra] tags` も併記する。
- **記事ページ** `post.html`: 外枠＋nav はポータルと同じ btop 枠だが、**本文は普通のページスクロール**（top の `100vh` 内部スクロールとは別扱い）。Markdown 本文（見出し/コード/引用/箇条/表/画像）を btop 調にスタイルし、タグリンク・シェアリンク・Nostalgic コメント欄・前後ナビ・関連記事を出す。
- **一覧** `posts.html`（`/posts/`）: 新しい順に 日付＋タイトル＋タグ。タグ一覧 `/tags/`、年別アーカイブ `/archive/`、Atom への導線を上部に置く。ポータルの blog パネルからは `all posts →` で飛ぶ。
- **タグ**: Zola taxonomy は `tags` のみ。カテゴリは作らない。タグ一覧は `/tags/`、タグ別は `/tags/{name}/`（日本語は `/ja/tags/{name}/`）。Zola が URL を小文字化するため `FF14` は `/ja/tags/ff14/`。
- **年別アーカイブ**: `/archive/` は `posts` セクションを年ごとにまとめるだけの時系列ナビ。カテゴリ分類ではない。
- **関連記事**: 同じタグを持つ記事から最大5件を表示する。タグなし・重複なしなら出さない。
- **シェア**: 記事末尾に X / Hatena / LINE / Threads / Bluesky のテキストリンクを出す。外部スクリプトは使わない。
- **コメント**: avel と同じ Nostalgic BBS 画像コメント欄。`scripts/sync-nostalgic-bbs.mjs` が記事の最終URLごとに BBS を lookup/create し、公開IDを `data/nostalgic_bbs.toml` に保存する。記事ページには token を出さず、画像クリックで Nostalgic の投稿ページへ移動する。
- **記事とアプリの紐づけ（#84・この項が正本）**: 記事の front matter に `[extra] app = "<products.json の id>"` を1行書くと、そのアプリのリンク行（詳細ページ・ポップアップ・トップのカード）に自動で `blog` が出る（products.json の編集は不要）。**言語に依存しない**: `app` は `{slug}.md` か `{slug}.{lang}.md` の**どれか1ファイルに書けば全言語の画面に効く**（同じ slug の翻訳は同じ記事とみなし、書いていない言語のファイルにも引き継がれる）。部品は `templates/_app_links.html`（`app.html` とカードが include。Tera 2 に import が無いため include）。
  - **表記**: 紐づく記事が1つなら `blog`、2つ以上なら日付の古い順に `blog1`, `blog2`…。数えるのは記事（slug）の数で、言語ファイルの数ではない（言語違いを重複して出さない）。同日付は slug の順（決定的）。
  - **言語 fallback**: その slug について、表示言語の記事 → 無ければ en → ja → zh → es の順で選ぶ（zh/es は記事が無いので en、en が無ければ ja）。
  - **並び**: `open` → `repo` → `blog…` → 既存の外部記事 `articles`（自前記事に置き換えたら products.json から消す。カードは `articles` を出さない）。
  - **遷移**: `blog…` は同じタブ（target なし・`data-blog-link`）。ポップアップ内でも素の遷移（`app-popup.js` は pushState しない）。open / repo / articles は従来どおり別タブ。
  - **見た目**: `open` だけボタン形状（`.app-open` = `var(--border)` 塗り＋枠・文字 `var(--bg)`・太字。カード/ポップアップ/詳細ページで同じ。影・グラデは足さない・#94）。ランディング導線は枠・ボタンを持たず repo / blog と同じ文字リンクで、ポップアップの `.app-links` 行の open の次に入る。
  - 記事はブログ一覧・Atom・タグから除外しない。テスト: `tests/app-blog-links.test.js`（zola の実ビルドを検査。zola が無い環境では skip）。
- **blog パネル**（`index.html` 中段）: 表示言語の `get_section`（`posts/_index[.{lang}].md`）から**最新5件**を列挙。記事ゼロの言語は `blog_empty`。
- **言語ポリシー（緩さ優先）**: 記事は**日本語で書き、気が向いたものだけ翻訳**する。**4言語そろえる義務は作らない**（apps の products.json と違い完備を強制しない）。日本語だけの記事（`{slug}.ja.md` のみ・`{slug}.md` 無し）は **Zola 標準どおり `/ja/` にだけ出る**（英語ルート `/` には出ない）。統合フォールバックは自作しない＝フレームワークの素の per-language 挙動に乗る。`tests/posts-content.test.js` は**翻訳完備を検証せず**、存在する各記事に `title`/`date` があることだけ守る。

コメント同期:

```bash
cd zola
# 既存IDだけ使う通常ビルド（tokenなしでも壊れない）
node scripts/sync-nostalgic-bbs.mjs && zola build

# 新記事追加後にコメント欄IDを作る
NOSTALGIC_TOKEN=<kako-jun token> node scripts/sync-nostalgic-bbs.mjs
```

大量記事で Nostalgic 側の rate limit に当たらないよう、同期スクリプトは `batchLookup` を小分けし、BBS 作成時は待機＋リトライを行う。429/503 **およびネットワーク例外**を待って再試行し（バックオフは create 後の待機 `NOSTALGIC_CREATE_DELAY_MS` とは独立した線形バックオフ）、`data/nostalgic_bbs.toml` を**各 create 直後・チャンク末にアトミック（tmp→rename）書き込み**する。途中で中断しても作成済みの id は残るので、再実行で無駄な lookup を繰り返さない。

調整用 env:

- `NOSTALGIC_LOOKUP_LIMIT` — `batchLookup` 1 回あたりの URL 数（＝チャンクサイズ）。既定 `50`。
- `NOSTALGIC_CREATE_DELAY_MS` — 各 BBS 作成成功後の待機 ms。既定 `1200`。`0` で無効。
- `NOSTALGIC_RETRY_BASE_MS` — リトライ時のバックオフ基準 ms（n 回目のリトライで `base × n` 待つ線形バックオフ）。既定 `2000`、最小 `500`。
- `NOSTALGIC_MAX_RETRIES` — retryable な失敗の最大リトライ回数。既定 `5`。

### Lodestone / FF14 過去記事移植（#33）

`freeza/input/lodestone_complete_export.zip` は `scripts/import-lodestone.mjs` で Zola 記事へ変換する。

```bash
cd zola
node scripts/import-lodestone.mjs
```

- 記事ファイル: `content/posts/lodestone-ayumi-{n}.ja.md`（日本語記事として `/ja/posts/.../` に出す）
- 画像ファイル: `static/images/ff14/`
- 本文の画像 URL: `/images/ff14/{filename}`
- tag: 全記事 `FF14`
- Lodestone export 末尾の `## Comments` 以降は移植しない

画像置き場は移植元名ではなくカテゴリ名で揃える。FF14 系の過去記事画像は今後も `images/ff14` に集約する。

## テーマトグル（#9）

ライト/ダークの手動切替。**既定はダーク固定**で OS の `prefers-color-scheme` には追従しない（#60）。パレットは DESIGN.md の light 値（bg #fff・text #000・緑 #218838・link #007bff 等）。

- **仕組み**: 全自己完結テンプレ（index/post/posts/app/404）の `<head>` で共通パーツ `templates/_theme.html` を include。`:root` はダーク既定、`:root[data-theme="light"]` のときだけライト上書き（OS 追従の `@media (prefers-color-scheme: light)` は #60 で撤去）。パレットは config.extra の `*_light` 7色から注入。
- **白フラッシュ防止**: `_theme.html` のインライン script が paint 前に `localStorage('llll-ll')` の JSON `theme` 項目を `<html data-theme>` へ反映。保存が 'light' のときだけライト、無ければ既定ダーク（CSS の `:root`・OS 追従しない・#60）。
- **トグル UI**: index の langbar **左端**（`margin-right:auto` で言語は右のまま）。`static/js/theme-toggle.js` が `data-theme` 反転＋localStorage 保存＋アイコン（☀/☾）/aria 更新。
- **BBS 連動**（kako-jun）: ライト時 `<nostalgic-bbs theme="light">`／ダーク時 `theme="retro"`。島が現テーマに合わせて属性を切替。
- **フッタ背景**: 金沢駅オーバーレイをテーマ追従（ダーク=暗幕 `rgba(18,18,18,.74-.82)`／ライト=白幕 `rgba(255,255,255,.66-.80)`）で、どちらでも文字が読めるように。
- 純粋ロジック（`resolveTheme`/`nextTheme`/`bbsThemeFor`）を export し `tests/theme-toggle.test.js` で検証。
- **PE**: JS 無効でも四角ボタンが無反応で残るだけ。配色は CSS（既定ダーク・OS 追従しない・#60）で効く。
- follow-up: トグル本体は index langbar のみ（テーマは localStorage で全ページ追従）。post 等への設置は別途。

## ヘッダ Tetris（#7）

header パネルの背面で遊べる Tetris（React 版 `src/lib/tetris.ts` ＋ `useTetrisGame` を素 JS へ移植）。

- `static/js/tetris.js` がプレイフィールド `.panel-header .tetris-bg`（inset:0 で panel 全面）を実描画化。ブロックは panel 背面（z-index 0・`--border` 緑・opacity 0.45）に下から積み、ロゴ/タグライン/本文は前面（z-index 1）で読めるまま。
- **操作**: panel クリックでその列に投下 → 落下して最下段の積み帯に着地 / ブロッククリックで消滅（`tetrisShrink` 0.4s）＋上のブロックは落下（カスケード）。一定間隔で自動スポーン。**列が `MAX_STACK`(3) を超えるとグリッド全体をリセット**（行揃いは grid 幅が広く実際には起きないので、これが実質の片付け）。
- **積み帯の直上から落とす**: React 版はヘッダ高＝積み帯高だったが、こちらは panel が高い（~215px）。パネル全高を漂わせると本文上を 7s 横切り間延びするので、`spawnGridY()` で最下段 `GRID_HEIGHT` 行の1段上から短く（~2s）落とす。panel 高さは mypace/daily の非同期ロードで揺れるため、各 tick で `getBoundingClientRect().height` を読み直して下端追従する。
- **PE**: JS 無効/失敗なら `.tetris-bg` は破線帯＋"tetris" ラベルのまま（壊れない）。JS 起動時に `.tetris-live` を付けてプレースホルダ表示を消し、実描画へ切替。
- **性能/堅牢性**: `tick()` は落下中ブロックが無ければ即 return（固定ブロックは静止＝毎フレーム描き直さない・常時アイドルの reflow/DOM 再生成を回避）。高さ変化（mypace/daily の非同期ロードで panel 高が変わる）への追従は `ResizeObserver` で field サイズ変化時だけ再描画。クリック消去は pixel 逆算でなく固定ブロックの `data-col/data-row` を読む（高さ変化で誤判定しない）。
- **a11y**: 装飾なので `.tetris-bg` は `aria-hidden`。`prefers-reduced-motion` 時は自動スポーンを止める（クリック投下は残す）。
- 純粋ロジック（`createEmptyGrid`/`placeBlock`/`findCompletedRows`/`clearRowsAndCollectFalling`/`removeBlockAndCascade` 等）を `module.exports` で export し `tests/tetris.test.js` で検証（移行元 `src/lib/tetris.test.ts` と同観点）。

## SEO / OGP / フィード（#11）

- **共通 include `templates/_seo.html`**: 各テンプレが `og_title`/`og_desc`/`og_url`（任意で `og_type`/`og_image`）を set して include。canonical＋完全 OG（type/title/description/url/site_name/locale/image）＋Twitter Card（summary_large_image）を出す。`og:image` 既定＝金沢駅 `footer-bg.webp`（絶対URL）、`og:locale` は lang→`xx_XX` 簡易マップ。
- **per-page**: index（website）/ posts（website）/ post（article＋`article:published_time`）/ app（per-app・スクショ画像）/ 404（`robots: noindex`）。
- **JSON-LD**: index=WebSite＋Person(kako-jun)、post=BlogPosting（headline/datePublished/author/publisher/image/inLanguage）、app=SoftwareApplication。すべて妥当な JSON（ビルド生成物を parse 確認）。
- **hreflang**: home に en/ja/zh/es＋x-default の alternate。
- **sitemap.xml**: Zola 既定で全言語/全ページ（104 loc）。
- **Atom フィード**: `config.generate_feeds=true` + `feed_filenames=["atom.xml"]`、posts `_index*.md` に `generate_feeds=true` → 言語別 `/[{lang}/]posts/atom.xml`。head に autodiscovery link。
- **robots.txt**: `static/robots.txt`（Allow: / ＋ Sitemap 参照）。
- 旧 `/ogp.png` フォールバック（実体なし＝404）は `footer-bg.webp` に是正。

## デザイン（黒×緑・btop）

- 一番外枠＝緑ボーダー（`#34d058`）の btop ウィンドウ。デスクトップは `100vh` 固定、apps パネルだけ内部スクロール（緑スクロールバー）、footer 固定。
- palette: bg `#121212` / panel `#1e1e1e` / 枠・アクセント `#34d058` / 文字 `#fff` / muted `#b0b0b0` / link `#60a5fa` / border `#404040`。monospace ベース（DESIGN.md 準拠）。
- スマホ（≤600px）は `100vh` 固定を解除し全パネル縦積み＋普通スクロール。

## フェーズ（Issue #2）

- **Phase 0（#3・このコミット）**: 緑パネルの骨組み＋全20件グリッド・静的・ja のみ。フィルタ/Tetris/カウンタ/日替わり絵は**ガワ・プレースホルダのみ**。
- Phase 1: フィルタ＆検索（#4）・i18n 4言語（#5）・詳細ポップアップ+per-app URL（#13）
- Phase 2: 日替わり絵（#6）・Tetris（#7）・カウンタ/BBS/mypace（#8）・テーマトグル（#9）
- Phase 3: ブログ統合（#10・**第一弾済み**: posts セクション＋記事/一覧テンプレ＋blog パネル＋サンプル3本。タグ別/年別/関連は follow-up）・SEO/OGP（#11）
- Phase 4: デプロイ切替 CF Pages（#12）・avel panel 昇格（avel#18）
