"use strict";
/* Run ONCE while you have internet:  node get-libs.js
   Downloads the PDF and page-flip libraries into public/libs so the app works with no internet at all. */
const https = require("https"), fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "public", "libs"); fs.mkdirSync(dir, { recursive: true });
const FILES = {
  "pdf.min.js": "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "pdf.worker.min.js": "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "page-flip.browser.js": "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.js"
};
function get(url, name, hops = 0) {
  https.get(url, r => {
    if ([301, 302, 307, 308].includes(r.statusCode) && hops < 5) return get(new URL(r.headers.location, url).href, name, hops + 1);
    if (r.statusCode !== 200) { console.log("FAILED", name, "HTTP", r.statusCode); process.exitCode = 1; return r.resume(); }
    r.pipe(fs.createWriteStream(path.join(dir, name))).on("finish", () => console.log("saved", name));
  }).on("error", e => { console.log("FAILED", name, e.message); process.exitCode = 1; });
}
for (const [name, url] of Object.entries(FILES)) get(url, name);
