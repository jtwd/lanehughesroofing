// Copies the public site into _site/ for deployment, leaving out scripts, node_modules and repo files.
import { cp, rm, mkdir } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "_site");
const PUBLIC = ["index.html", "404.html", "privacy", "css", "fonts", "img", "js", "favicon.ico", "robots.txt", "sitemap.xml"];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
for (const p of PUBLIC) await cp(path.join(ROOT, p), path.join(OUT, p), { recursive: true });
console.log(`Built _site/ (${PUBLIC.join(", ")})`);
