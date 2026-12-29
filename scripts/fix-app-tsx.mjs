const fs = require("fs");
const p = "src/App.tsx";
let s = fs.readFileSync(p, "utf8");

function decodeMojibake(str) {
  let cur = str;
  for (let i = 0; i < 4; i++) {
    const bytes = Buffer.from(cur, "latin1");
    const next = bytes.toString("utf8");
    if (next === cur || next.includes("\ufffd")) break;
    cur = next;
  }
  return cur;
}

const map = [
  ["\u00c3\u02dc\u00c2\u00a7\u00c3\u2122\u00e2\u20ac\u0161\u00c3\u2122\u00c6\u2019\u00c3\u02dc\u00c2\u00ac\u00c3\u02dc\u00c2\u00b1", "\u0627\u0644\u0641\u062c\u0631"],
  ["\u00c3\u02dc\u00c2\u00a7\u00c3\u2122\u00e2\u20ac\u0161\u00c3\u02dc\u00c2\u00b8\u00c3\u2122\u00e2\u20ac\u00a0\u00c3\u02dc\u00c2\u00b1", "\u0627\u0644\u0638\u0647\u0631"],
  ["\u00c3\u02dc\u00c2\u00a7\u00c3\u2122\u00e2\u20ac\u0161\u00c3\u02dc\u00c2\u00b9\u00c3\u02dc\u00c2\u00b5\u00c3\u02dc\u00c2\u00b1", "\u0627\u0644\u0639\u0635\u0631"],
  ["\u00c3\u02dc\u00c2\u00a7\u00c3\u2122\u00e2\u20ac\u0161\u00c3\u2122\u00c2\u00a3\u00c3\u02dc\u00c2\u00ba\u00c3\u02dc\u00c2\u00b1\u00c3\u02dc\u00c2\u00a8", "\u0627\u0644\u0645\u063a\u0631\u0628"],
  ["\u00c3\u02dc\u00c2\u00a7\u00c3\u2122\u00e2\u20ac\u0161\u00c3\u02dc\u00c2\u00b9\u00c3\u00c2\u00b4\u00c3\u02dc\u00c2\u00a7\u00c3\u02dc\u00c2\u00a1", "\u0627\u0644\u0639\u0634\u0627\u0621"],
  ["\u00c3\u0192\u00e2\u20ac\u201c\u00c3\u201e\u0152\u00b8len", "\u00d6\u011flen"],
  ["\u00c3\u201e\u00c2\u00b0kindi", "\u0130kindi"],
  ["Ak\u00c3\u00a5\u0152\u00a1am", "Ak\u015fam"],
  ["Yats\u00c3\u201e\u00c2\u00b1", "Yats\u0131"],
  ["T\u00c3\u0192\u00c2\u00bc\u0072\u00c3\u00c2\u00a7e", "T\u00fcrk\u00e7e"],
  ["\u00c3\u201a\u00c2\u00b7", "\u00b7"],
  ["\u00c3\u201a\u00c2\u00b0", "\u00b0"],
  ["\u00c3\u00a2\u00e2\u201a\u00ac\u00c2\u00a4", "\u2264"],
  ["\u00c3\u00a2\u00e2\u201a\u00ac\u0020\u00e2\u2020\u2019", "\u2192"],
  ["\u00c3\u00a2\u00e2\u201a\u00ac\u0020\u00e2\u2020\u0090", "\u2190"],
  ["\u00c3\u00a2\u00c5\u201c\u00c3\u201a\u00c2\u009c", "\u2713"],
  ["\u00c3\u00a2\u00e2\u20ac\u201d\u00c5\u00a0", "\u25cb"],
  ["\u00c3\u0192\u00e2\u20ac\u201d", "\u00d7"]
];

for (const [bad, good] of map) {
  s = s.split(bad).join(good);
}

// Generic pass for single-layer Latin-1 mojibake sequences
s = s.replace(/[\u00c0-\u00ff][\u0080-\u00bf]+/g, (m) => {
  const fixed = decodeMojibake(m);
  return fixed !== m ? fixed : m;
});

// Explicit fallbacks for the exact lines from git grep
s = s
  .replace(/arabic:\s*'[^']*fajr[^']*'/i, "arabic: '\u0627\u0644\u0641\u062c\u0631'")
  .replace(/(\{\s*key:\s*'fajr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0641\u062c\u0631'")
  .replace(/(\{\s*key:\s*'dhuhr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0638\u0647\u0631'")
  .replace(/(\{\s*key:\s*'asr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0639\u0635\u0631'")
  .replace(/(\{\s*key:\s*'maghrib',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0645\u063a\u0631\u0628'")
  .replace(/(\{\s*key:\s*'isha',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0639\u0634\u0627\u0621'")
  .replace(/dhuhr:\s*'[^']*'/, "dhuhr: '\u00d6\u011flen'")
  .replace(/asr:\s*'[^']*'/, "asr: '\u0130kindi'")
  .replace(/maghrib:\s*'[^']*'/, "maghrib: 'Ak\u015fam'")
  .replace(/isha:\s*'[^']*'/, "isha: 'Yats\u0131'");

fs.writeFileSync(p, s, "utf8");
