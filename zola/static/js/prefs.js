// prefs.js — ブラウザ保存の共通の読み書き（#82）。localStorage のキーは 'llll-ll' の 1 つだけ。
// 値は JSON {"theme":"light|dark","lang":"en|ja|zh|es"}。一方を書いても他方を消さない（read-modify-write）。
// 失敗（localStorage 不可・JSON 破損・未知の値・型違い）は「未設定」として扱い、例外を外へ出さない。
// 旧キー（llll-theme / llll-lang）は読まない・消さない（移行コードなし）。
//
// 注意: paint 前・解析前に走る inline script（templates/_theme.html の theme 読み出し、
// templates/index.html の言語自動転送）は外部 JS を読めないので、同じ手順を最小限で重複して書いている。
// ここの検証手順を変えたら両方の inline も合わせること。

var PREFS_KEY = "llll-ll";
var PREFS_VALUES = { theme: ["light", "dark"], lang: ["en", "ja", "zh", "es"] };

/** 保存済みの設定を { theme?, lang? } で返す。不正な項目は含めない。例外は投げない。 */
function readPrefs(storage) {
  var out = {};
  try {
    var o = JSON.parse(storage.getItem(PREFS_KEY));
    if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    for (var k in PREFS_VALUES) {
      if (PREFS_VALUES[k].indexOf(o[k]) !== -1) out[k] = o[k];
    }
  } catch (e) {}
  return out;
}

/** 1 項目だけ書く。他方の項目は保つ。未知の項目名・値は書かない。例外は投げない。 */
function writePref(storage, field, value) {
  if (!PREFS_VALUES[field] || PREFS_VALUES[field].indexOf(value) === -1) return;
  try {
    var p = readPrefs(storage);
    p[field] = value;
    storage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch (e) {}
}

if (typeof window !== "undefined") window.llllPrefs = { readPrefs: readPrefs, writePref: writePref, KEY: PREFS_KEY };
if (typeof module !== "undefined" && module.exports) {
  module.exports = { readPrefs, writePref, PREFS_KEY };
}
