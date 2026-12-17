// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { thumbUrl, youtubeEmbedUrl, parseVideo } from "../static/js/app-gallery.js";

// app-gallery.js の純粋関数（#96）。DOM は app-gallery-dom.test.js 側。

describe("thumbUrl: サムネ URL の導出", () => {
  it("ローカルの .webp は -thumb.webp にする", () => {
    expect(thumbUrl("/images/x/a.webp")).toBe("/images/x/a-thumb.webp");
  });
  it("既に -thumb.webp のものは変えない", () => {
    expect(thumbUrl("/images/x/a-thumb.webp")).toBe("/images/x/a-thumb.webp");
  });
  it.each(["/images/x/a.png", "/images/x/a.gif", "/images/x/a.jpg"])("webp 以外 (%s) は変えない", (s) => {
    expect(thumbUrl(s)).toBe(s);
  });
  it("外部 https の画像は変えない", () => {
    expect(thumbUrl("https://example.com/a.webp")).toBe("https://example.com/a.webp");
  });
  it("プロトコル相対 //cdn/a.webp は変えない", () => {
    expect(thumbUrl("//cdn.example.com/a.webp")).toBe("//cdn.example.com/a.webp");
  });
  it("クエリ・ハッシュは保持して拡張子側だけ直す", () => {
    expect(thumbUrl("/images/x/a.webp?v=1")).toBe("/images/x/a-thumb.webp?v=1");
    expect(thumbUrl("/images/x/a.webp#h")).toBe("/images/x/a-thumb.webp#h");
  });
  it("大文字の .WEBP も webp として扱い、出力は小文字 -thumb.webp になる（現行仕様の固定）", () => {
    expect(thumbUrl("/images/x/a.WEBP")).toBe("/images/x/a-thumb.webp");
  });
  it("文字列以外・空文字は空文字を返す", () => {
    for (const v of ["", null, undefined, 123, {}]) expect(thumbUrl(v)).toBe("");
  });
  it("a.webp.webp は末尾の拡張子だけを置き換える", () => {
    expect(thumbUrl("/images/x/a.webp.webp")).toBe("/images/x/a.webp-thumb.webp");
  });
});

describe("youtubeEmbedUrl", () => {
  it("11桁の ID（- と _ を含む）は youtube-nocookie の embed URL になる", () => {
    expect(youtubeEmbedUrl("a-b_cDe1234")).toBe("https://www.youtube-nocookie.com/embed/a-b_cDe1234?autoplay=1&rel=0");
  });
  it.each(["abcdefghij", "abcdefghijkl", "abc def ghi", "abcde!ghijk", "", null, undefined, 12345678901])(
    "不正な ID (%s) は null",
    (id) => {
      expect(youtubeEmbedUrl(id)).toBeNull();
    },
  );
});

describe("parseVideo: 動画 URL の種別判定", () => {
  const ID = "bE_fR3AcX78";
  it("youtu.be/<11桁> は youtube", () => {
    expect(parseVideo(`https://youtu.be/${ID}`)).toEqual({ kind: "youtube", id: ID, embedUrl: youtubeEmbedUrl(ID) });
  });
  it.each([
    `https://youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?feature=x&v=${ID}&t=10`,
  ])("watch?v= 形式 (%s) は youtube", (u) => {
    expect(parseVideo(u)).toMatchObject({ kind: "youtube", id: ID });
  });
  it("ID が10桁・12桁・記号入りなら null", () => {
    expect(parseVideo("https://youtu.be/abcdefghij")).toBeNull();
    expect(parseVideo("https://youtu.be/abcdefghijkl")).toBeNull();
    expect(parseVideo("https://youtu.be/abcde!ghijk")).toBeNull();
  });
  it("watch に v が無ければ null", () => {
    expect(parseVideo("https://www.youtube.com/watch")).toBeNull();
  });
  it.each([
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
  ])("shorts / embed / nocookie (%s) は対象外で null", (u) => {
    expect(parseVideo(u)).toBeNull();
  });
  it.each([
    ["https://example.com/a.mp4", "video/mp4"],
    ["https://example.com/a.webm", "video/webm"],
    ["https://example.com/A.MP4", "video/mp4"],
    ["https://example.com/a.webm?x=1", "video/webm"],
    ["/videos/a.mp4", "video/mp4"],
  ])("ファイル動画 %s は file(%s)", (u, mime) => {
    expect(parseVideo(u)).toEqual({ kind: "file", src: u, mime });
  });
  it.each(["https://vimeo.com/12345", "https://example.com/a.mov", "https://example.com/video"])(
    "対応外の形式 (%s) は null",
    (u) => {
      expect(parseVideo(u)).toBeNull();
    },
  );
  it.each(["javascript:alert(1)", "data:video/mp4;base64,AAAA", "ftp://example.com/a.mp4"])(
    "http(s) 以外のスキーム (%s) は null",
    (u) => {
      expect(parseVideo(u)).toBeNull();
    },
  );
  it("プロトコル相対 //evil.com/a.mp4 は null（外部ホストを暗黙に受理しない）", () => {
    expect(parseVideo("//evil.com/a.mp4")).toBeNull();
  });
  it.each(["", null, undefined, 123, "not a url"])("不正な入力 (%s) は null", (v) => {
    expect(parseVideo(v)).toBeNull();
  });
});

describe("#96 レビュー指摘: thumbUrl の後読み非依存・parseVideo は https のみ", () => {
  it("thumbUrl: 既に -thumb のものは変えず、通常の webp は -thumb にする（後読みを使わない）", () => {
    expect(thumbUrl("/images/a/x-thumb.webp")).toBe("/images/a/x-thumb.webp");
    expect(thumbUrl("/images/a/x.webp?v=1")).toBe("/images/a/x-thumb.webp?v=1");
    expect(thumbUrl("/images/a/x-thumb.webp#h")).toBe("/images/a/x-thumb.webp#h");
    expect(readFileSync(join(process.cwd(), "zola/static/js/app-gallery.js"), "utf8")).not.toContain("(?<");
  });
  it("parseVideo: http の mp4・YouTube は null、https と相対パスは通る", () => {
    expect(parseVideo("http://example.com/a.mp4")).toBeNull();
    expect(parseVideo("http://youtu.be/dQw4w9WgXcQ")).toBeNull();
    expect(parseVideo("https://example.com/a.mp4")).toEqual({ kind: "file", src: "https://example.com/a.mp4", mime: "video/mp4" });
    expect(parseVideo("/images/a/clip.webm").kind).toBe("file");
    expect(parseVideo("//evil.example/a.mp4")).toBeNull();
  });
});
