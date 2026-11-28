// Syncs the testimonials section with a Google Sheet published as CSV.
//
// Usage: SHEET_CSV_URL="https://docs.google.com/spreadsheets/d/e/<id>/pub?output=csv" node scripts/sync-testimonials.mjs
//
// Sheet columns (matched by header name, any order, case-insensitive, notes in brackets ignored):
//   Name         who said it (required)
//   Testimonial  the text; line breaks become separate paragraphs (required)
//   Headline     the large pull quote, used for the hero testimonial
//   Show         tick to publish
//   Hero         tick on one row to make it the featured testimonial
//
// Rows appear in sheet order. If several rows are ticked as Hero the first wins; if none are, the first
// shown row is the hero. A hero without a Headline uses its first sentence.
//
// Safety: if the sheet can't be read or nothing is ticked to show, index.html is left untouched and the
// script exits non-zero. If SHEET_CSV_URL isn't set the sync is skipped.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const INDEX = path.resolve(import.meta.dirname, "../index.html");
const START = "<!-- testimonials:start -->";
const END = "<!-- testimonials:end -->";

// RFC 4180 CSV: quoted fields may contain commas, quotes ("") and line breaks.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const ticked = (v) => /^(true|yes|y|x|1|✓|✔|☑)$/i.test(String(v ?? "").trim());
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (text) => text.split(/\r?\n/).map((p) => p.trim()).filter(Boolean);

export function readTestimonials(csvText) {
  const [header, ...rows] = parseCsv(csvText);
  if (!header) throw new Error("Sheet is empty");
  // Ignore notes in brackets, so "Hero (1 only)" still counts as the Hero column.
  const key = (h) => h.replace(/\(.*?\)/g, "").trim().toLowerCase();
  const col = Object.fromEntries(header.map((h, i) => [key(h), i]));
  for (const required of ["name", "testimonial", "show"]) {
    if (!(required in col)) throw new Error(`Sheet is missing a "${required}" column (found: ${header.join(", ")})`);
  }
  const get = (r, key) => (key in col ? (r[col[key]] ?? "").trim() : "");
  return rows
    .filter((r) => ticked(get(r, "show")) && get(r, "name") && get(r, "testimonial"))
    .map((r) => ({
      name: get(r, "name"),
      paras: paragraphs(get(r, "testimonial")),
      headline: get(r, "headline"),
      hero: ticked(get(r, "hero")),
    }));
}

function quoteHtml(t, indent) {
  const ps = t.paras.map((p) => `${indent}    <p>${esc(p)}</p>`).join("\n");
  return `${indent}<figure class="quote">\n${indent}  <blockquote>\n${ps}\n${indent}  </blockquote>\n${indent}  <figcaption>${esc(t.name)}</figcaption>\n${indent}</figure>`;
}

export function testimonialsHtml(items) {
  const heroIndex = Math.max(0, items.findIndex((t) => t.hero));
  const hero = { ...items[heroIndex] };
  const rest = items.filter((_, i) => i !== heroIndex);

  if (!hero.headline) {
    // No headline given: lift the first sentence out as the pull quote.
    const first = hero.paras[0];
    const m = /^(.+?[.!?…])(\s+|$)/.exec(first);
    hero.headline = m ? m[1] : first;
    const remainder = first.slice(hero.headline.length).trim();
    hero.paras = remainder ? [remainder, ...hero.paras.slice(1)] : hero.paras.slice(1);
  }
  const headline = hero.headline.replace(/^["“]|["”]$/g, "");
  const i = "      ";
  const heroParas = hero.paras.map((p) => `${i}    <p>${esc(p)}</p>`).join("\n");
  const lead =
    `${i}<figure class="quote quote--lead">\n${i}  <blockquote>\n` +
    `${i}    <p class="quote__pull">“${esc(headline)}”</p>\n` +
    (heroParas ? heroParas + "\n" : "") +
    `${i}  </blockquote>\n${i}  <figcaption>${esc(hero.name)}</figcaption>\n${i}</figure>`;
  const others = rest.length
    ? `\n\n${i}<div class="quotes">\n${rest.map((t) => quoteHtml(t, i + "  ")).join("\n")}\n${i}</div>`
    : "";
  return `${START}\n${lead}${others}\n${i}${END}`;
}

async function main() {
  const url = process.env.SHEET_CSV_URL;
  if (!url) {
    console.log("SHEET_CSV_URL not set; skipping testimonials sync.");
    return;
  }
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Couldn't read the sheet: ${res.status} ${res.statusText}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/csv|text\/plain/i.test(type)) throw new Error(`Expected CSV but got "${type}". Is the sheet published to the web as CSV?`);

  const items = readTestimonials(await res.text());
  if (items.length === 0) throw new Error("No testimonials are ticked to show; leaving the site as it is.");

  const html = await readFile(INDEX, "utf8");
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < 0) throw new Error(`index.html is missing the ${START} / ${END} markers`);
  await writeFile(INDEX, html.slice(0, a) + testimonialsHtml(items) + html.slice(b + END.length));

  const hero = items.find((t) => t.hero) ?? items[0];
  console.log(`Testimonials: ${items.length} shown, hero: ${hero.name}.`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  main().catch((err) => {
    console.error(`Testimonials sync failed: ${err.message}`);
    process.exit(1);
  });
}
