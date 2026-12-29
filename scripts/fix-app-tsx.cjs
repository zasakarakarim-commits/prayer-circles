const fs = require("fs");
const p = "src/App.tsx";
let s = fs.readFileSync(p, "utf8");

s = s
  .replace(/(\{\s*key:\s*'fajr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0641\u062c\u0631'")
  .replace(/(\{\s*key:\s*'dhuhr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0638\u0647\u0631'")
  .replace(/(\{\s*key:\s*'asr',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0639\u0635\u0631'")
  .replace(/(\{\s*key:\s*'maghrib',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0645\u063a\u0631\u0628'")
  .replace(/(\{\s*key:\s*'isha',\s*arabic:\s*)'[^']*'/, "$1'\u0627\u0644\u0639\u0634\u0627\u0621'")
  .replace(/dhuhr:\s*'[^']*'/, "dhuhr: '\u00d6\u011flen'")
  .replace(/asr:\s*'[^']*'/, "asr: '\u0130kindi'")
  .replace(/maghrib:\s*'[^']*'/, "maghrib: 'Ak\u015fam'")
  .replace(/isha:\s*'[^']*'/, "isha: 'Yats\u0131'");

s = s.replace(/[\u00c0-\u00ff]+[\u0080-\u00bf\u00c0-\u00ff]*/g, (m) => {
  if (m.includes("\u00c2\u00b7")) return "\u00b7";
  if (m.includes("\u00c2\u00b0")) return "\u00b0";
  if (m.includes("\u00b0\u00a4")) return "\u2264";
  if (m.includes("\u009c")) return "\u2713";
  if (m.includes("\u0095") || m.includes("\u00cb")) return "\u25cb";
  if (m.includes("\u0097")) return "\u00d7";
  if (m.includes("\u0092")) return "\u2192";
  if (m.includes("\u0090")) return "\u2190";
  return m;
});

s = s
  .replace(/Share\s+[^<]+<\//g, "Share \u2192 Add to Home Screen</")
  .replace(/>\s*[^<>\w]*\s*Back/g, ">\u2190 Back")
  .replace(/>\s*[^<>\w]*\s*Settings/g, ">\u2190 Settings")
  .replace(/(<span[^>]*>)[^<]*(<\/span>)/g, (full, open, close) =>
    full.includes("fontSize: '16px'") ? `${open}\u2192${close}` : full
  )
  .replace(/(<span>)T[^<]*rk[^<]*e(<\/span>)/g, "$1T\u00fcrk\u00e7e$2");

fs.writeFileSync(p, s, "utf8");
