#!/usr/bin/env node
// Validate JSON-LD in HTML files or URLs against the schema.org vocabulary (types exist, properties exist and belong to the type or an ancestor)
// and against the Kiorly "no fabricated claims" rules (no review, rating, offer, price, contact data unless --allow says so).
//   node scripts/seo/validate-jsonld.mjs [--vocab path.jsonld] [--allow aggregateRating,...] <file-or-url>...
// The vocabulary is downloaded once from https://schema.org/version/latest/schemaorg-current-https.jsonld (cached in the OS temp dir); --vocab uses a local copy (offline).
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const vocabPath = opt("--vocab") ?? join(tmpdir(), "schemaorg-current-https.jsonld");
const allow = new Set((opt("--allow") ?? "").split(",").filter(Boolean));
const FORBIDDEN = ["review", "aggregateRating", "ratingValue", "reviewCount", "offers", "price", "priceRange", "priceCurrency", "telephone", "email", "streetAddress", "geo", "openingHours", "openingHoursSpecification", "sameAs"];
if (!existsSync(vocabPath)) { const r = await fetch("https://schema.org/version/latest/schemaorg-current-https.jsonld"); if (!r.ok) throw new Error("cannot download the vocabulary: " + r.status); writeFileSync(vocabPath, Buffer.from(await r.arrayBuffer())); }
const graph = JSON.parse(readFileSync(vocabPath, "utf8"))["@graph"];
const short = (id) => String(id).replace(/^schema:/, "").replace(/^https?:\/\/schema.org\//, "");
const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const classes = new Map(), props = new Map();
for (const n of graph) {
  const t = arr(n["@type"]).map(short);
  if (t.includes("rdfs:Class") || t.includes("Class") || t.some((x) => x === "rdfs:Class")) classes.set(short(n["@id"]), { parents: arr(n["rdfs:subClassOf"]).map((p) => short(p["@id"])) });
  if (t.includes("rdf:Property")) props.set(short(n["@id"]), { domains: arr(n["schema:domainIncludes"]).map((d) => short(d["@id"])) });
}
const ancestors = (c, seen = new Set()) => { if (seen.has(c)) return seen; seen.add(c); for (const p of classes.get(c)?.parents ?? []) ancestors(p, seen); return seen; };
const issues = [];
function node(n, where) {
  if (Array.isArray(n)) return n.forEach((x, i) => node(x, where));
  if (!n || typeof n !== "object") return;
  const types = arr(n["@type"]);
  for (const t of types) if (!classes.has(t)) issues.push(`${where}: unknown type ${t}`);
  const valid = new Set(types.flatMap((t) => [...ancestors(t)]));
  for (const [k, v] of Object.entries(n)) {
    if (k.startsWith("@")) { if (k === "@graph") node(v, where); continue; }
    if (FORBIDDEN.includes(k) && !allow.has(k)) issues.push(`${where}: forbidden property ${k} (${types.join(",")})`);
    const p = props.get(k);
    if (!p) issues.push(`${where}: unknown property ${k} on ${types.join(",")}`);
    else if (types.length && !p.domains.some((d) => valid.has(d))) issues.push(`${where}: property ${k} is not defined for ${types.join(",")}`);
    node(v, `${where}.${k}`);
  }
}
let blocks = 0;
for (const src of args) {
  const html = /^https?:/.test(src) ? await (await fetch(src)).text() : readFileSync(src, "utf8");
  const found = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  if (!found.length) issues.push(`${src}: no JSON-LD`);
  found.forEach((m, i) => { blocks++; try { node(JSON.parse(m[1]), `${src}#${i}`); } catch (e) { issues.push(`${src}#${i}: invalid JSON (${e.message})`); } });
}
console.log(`${args.length} page(s), ${blocks} JSON-LD block(s), ${issues.length} issue(s)`);
for (const i of issues) console.log("  " + i);
process.exit(issues.length ? 1 : 0);
