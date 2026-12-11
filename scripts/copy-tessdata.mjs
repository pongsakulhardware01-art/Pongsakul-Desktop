// Puts the Thai + English OCR language files into resources/tessdata
// (shipped inside the installer, so offline reading needs no internet).
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("resources/tessdata");
fs.mkdirSync(out, { recursive: true });

for (const lang of ["tha", "eng"]) {
  const target = path.join(out, `${lang}.traineddata.gz`);
  if (fs.existsSync(target) && fs.statSync(target).size > 100000) continue;
  const pkg = path.resolve("node_modules", "@tesseract.js-data", lang);
  const candidates = ["4.0.0_best_int", "4.0.0"].map((d) => path.join(pkg, d, `${lang}.traineddata.gz`));
  const found = candidates.find((f) => fs.existsSync(f));
  if (found) {
    fs.copyFileSync(found, target);
    console.log(`[tessdata] ${lang} ← ${path.relative(process.cwd(), found)}`);
    continue;
  }
  // Fallback: download from the official CDN
  const url = `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}@1.0.0/4.0.0_best_int/${lang}.traineddata.gz`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
    console.log(`[tessdata] ${lang} ← ${url}`);
  } catch (e) {
    console.warn(`[tessdata] could not get ${lang}: ${e.message} — offline OCR will not work until this file exists: ${target}`);
  }
}
