+++
title = "プライバシーポリシー"
description = "llll-ll.com が外部サービスへ送る情報と、ブラウザに保存する情報について。"
template = "info.html"
+++

llll-ll.com（以下「このサイト」）は kako-jun が運営しています。このページでは、このサイトを使うときに外部サービスへ送られる情報と、ブラウザに保存される情報を説明します。対象は llll-ll.com です。ここからリンクしているアプリや外部サイトには、それぞれの定めが適用されます。

## 配信とアクセス計測（Cloudflare）

このサイトは Cloudflare Pages で配信しています。ページを開くと、IP アドレスやブラウザの情報（User-Agent）などが Cloudflare に送られます。配信されるページでは、Cloudflare Web Analytics の計測スクリプト（`static.cloudflareinsights.com`）も読み込まれます。詳しくは [Cloudflare のプライバシーポリシー](https://www.cloudflare.com/privacypolicy/) をご覧ください。

## 訪問カウンターと掲示板（Nostalgic）

訪問カウンターと掲示板には、同じく kako-jun が運営する [Nostalgic](https://nostalgic.llll-ll.com/)（`nostalgic.llll-ll.com` と `api.nostalgic.llll-ll.com`）を使っています。

- **訪問カウンター**（トップページ）: ページを開くと、訪問を数えるための通信をします。同じ人を重ねて数えないように、IP アドレス・User-Agent・日付から作ったハッシュ値を保存します。また、過剰なアクセスを制限するために IP アドレスを一時的に使います。
- **掲示板**（トップページ）: 投稿すると、入力した名前・本文・選択した項目が保存され、公開されます。編集・削除のときの本人確認と連続投稿の制限のため、IP アドレス・User-Agent・日付から作ったハッシュ値も投稿と一緒に保存します。投稿には個人情報を書かないでください。
- **記事のコメント欄**: コメント欄のある記事ページでは、掲示板を画像として Nostalgic から読み込みます。投稿は Nostalgic のサイトで行います。

自分の投稿を編集・削除できるのは、投稿と同じ日（UTC）に、同じ IP アドレスとブラウザから操作する場合だけです。それ以外は [連絡先](/ja/about/) からご依頼ください。

## そのほかの外部サービス

- **Google Fonts**: トップページの掲示板が、Google（`fonts.googleapis.com` など）からフォントを読み込みます。[Google のプライバシーポリシー](https://policies.google.com/privacy) をご覧ください。
- **Nostr リレー**: mypace の最新のつぶやきを表示するため、トップページはお使いのブラウザから `relay.damus.io`・`nos.lol`・`relay.primal.net` に接続します。これらのリレーの運営者には、IP アドレスなどの接続情報が伝わります。
- **YouTube**: 一部の記事は `www.youtube-nocookie.com` の動画を埋め込んでいます。読み込みや再生をすると、Google に情報が送られます。
- **アプリの画像**: 一部のアプリ詳細ページと、トップページから開くアプリのポップアップは、`raw.githubusercontent.com`（GitHub）と `storage.googleapis.com`（Google）から画像を読み込みます。読み込むと、IP アドレスなどの接続情報がこれらのサービスに伝わります。

## ブラウザに保存する情報

このサイトは、次の設定をブラウザの `localStorage` に保存します。このサイトのプログラムは、保存した値をサーバーへ送りません。ブラウザのサイトデータを削除すれば消えます。

- `llll-theme`: 選んだ配色（ライト / ダーク）。
- `llll-lang`: 表示言語。言語を選んだときに保存します。また、英語版のトップページを初めて開いたときは、ブラウザの言語設定から自動で保存します。

このサイトのプログラムは Cookie を書き込みません。外部サービスでの情報の扱いは、各事業者の定めによります。

## 広告について

現在、このサイトに広告は掲載していません。広告を掲載する場合は、次のとおりです。

- Google を含む第三者配信事業者は Cookie を使い、このサイトやほかのウェブサイトへの過去のアクセス情報に基づいて広告を配信します。
- Google が広告 Cookie を使うことにより、Google やそのパートナーは、このサイトやインターネット上のほかのサイトへのアクセス情報に基づいて広告を表示できます。
- パーソナライズ広告は、[Google の広告設定](https://adssettings.google.com/) で無効にできます。第三者配信事業者の一部がパーソナライズ広告に使う Cookie は、[aboutads.info](https://www.aboutads.info/choices/) でも無効にできます。
- [Google のサービスを使用するサイトやアプリから収集した情報の Google による使用](https://policies.google.com/technologies/partner-sites) もご覧ください。

## 改定と問い合わせ

サイトの変更に合わせて、このポリシーを更新することがあります。お問い合わせは [運営者・連絡先](/ja/about/) をご覧ください。

最終更新: 2026-12-08
