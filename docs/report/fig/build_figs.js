// Builds the TikZ figures (fig/*.tex) into ../img/*.png (300 dpi).
// Needs: XeLaTeX (MiKTeX / TeX Live) and pdftoppm (poppler) on PATH, font "TH SarabunPSK" installed.
// Usage:  node build_figs.js            (all figures)
//         node build_figs.js states     (only some)
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const here = __dirname;
const build = path.join(here, "build");          // scratch folder (git-ignored)
const out = path.join(here, "..", "img");
fs.mkdirSync(build, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const all = fs.readdirSync(here).filter((f) => f.endsWith(".tex") && f !== "preamble.tex").map((f) => f.slice(0, -4));
const names = process.argv.length > 2 ? process.argv.slice(2) : all;

for (const n of names) {
  for (const f of fs.readdirSync(here).filter((f) => f.endsWith(".tex"))) fs.copyFileSync(path.join(here, f), path.join(build, f));
  try {
    execFileSync("xelatex", ["-interaction=nonstopmode", "-halt-on-error", n + ".tex"], { cwd: build, stdio: "pipe" });
  } catch (e) {
    const log = fs.existsSync(path.join(build, n + ".log")) ? fs.readFileSync(path.join(build, n + ".log"), "utf8") : String(e);
    console.error(`FAIL ${n}\n` + (log.split("\n").filter((l) => l.startsWith("!")).slice(0, 3).join("\n") || log.slice(-500)));
    process.exitCode = 1;
    continue;
  }
  execFileSync("pdftoppm", ["-png", "-r", "300", "-singlefile", n + ".pdf", path.join(out, n)], { cwd: build });
  console.log("ok", n);
}
