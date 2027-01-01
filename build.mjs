// Decode binary assets stored as base64 text (assets-src/**/*.b64)
// into public/, so the whole site can live in Git as text.
// Cloudflare Pages build command: node build.mjs ; output dir: public
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";

const srcRoot = "assets-src";
let count = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!name.endsWith(".b64")) continue;
    const rel = relative(srcRoot, path).slice(0, -4);
    const out = join("public", rel);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(readFileSync(path, "utf8"), "base64"));
    count++;
    console.log("decoded", out);
  }
}
walk(srcRoot);
console.log(`build: ${count} binary assets decoded into public/`);
