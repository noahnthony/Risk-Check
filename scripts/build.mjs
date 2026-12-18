// Build the static site into dist/: copy web/ and bundle the JSON templates from data/.
// Run with `npm run build` (Vercel runs it on every deploy). No dependencies needed.

import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { DOMAINS } from "../web/js/logic.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");
const errors = [];

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf-8"));
  } catch (error) {
    errors.push(`${path}: ${error.message}`);
    return null;
  }
}

function check(condition, message) {
  if (!condition) errors.push(message);
}

// Domain checklist templates: one file per entry in DOMAINS.
const domains = {};
for (const file of new Set(Object.values(DOMAINS))) {
  const template = await readJson(join(root, "data", "domains", file));
  if (!template) continue;
  check(Array.isArray(template.categories), `data/domains/${file}: missing "categories"`);
  for (const category of template.categories ?? []) {
    for (const item of category.items ?? []) {
      for (const field of ["id", "control", "risk", "priority", "type", "frequency", "owner", "test"]) {
        check(typeof item[field] === "string", `data/domains/${file}: ${item.id ?? "item"} has no "${field}"`);
      }
      check(Array.isArray(item.evidence), `data/domains/${file}: ${item.id} has no "evidence" list`);
      check(item.refs && typeof item.refs === "object", `data/domains/${file}: ${item.id} has no "refs"`);
      check(["High", "Medium", "Low"].includes(item.priority), `data/domains/${file}: ${item.id} has an unknown priority`);
    }
  }
  domains[file] = template;
}

// Template builder templates: every JSON file directly in data/, sorted by file name.
const templates = [];
const names = new Set();
const files = (await readdir(join(root, "data"))).filter((f) => f.endsWith(".json")).sort();
for (const file of files) {
  const template = await readJson(join(root, "data", file));
  if (!template) continue;
  check(typeof template.name === "string", `data/${file}: missing "name"`);
  check(!names.has(template.name), `data/${file}: duplicate template name "${template.name}"`);
  check(Array.isArray(template.sections), `data/${file}: missing "sections"`);
  for (const section of template.sections ?? []) {
    for (const item of section.items ?? []) {
      check(["High", "Medium", "Low"].includes(item.severity), `data/${file}: ${item.id} has an unknown severity`);
      check(["Small", "Medium", "Large"].includes(item.min_size ?? "Small"), `data/${file}: ${item.id} has an unknown min_size`);
    }
  }
  names.add(template.name);
  templates.push(template);
}

if (errors.length) {
  console.error(`Build failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

await rm(out, { recursive: true, force: true });
await mkdir(join(out, "data"), { recursive: true });
await cp(join(root, "web"), out, { recursive: true });
await writeFile(join(out, "data", "templates.json"), JSON.stringify({ domains, templates }));

const controls = Object.values(domains).reduce(
  (n, t) => n + t.categories.reduce((m, c) => m + c.items.length, 0), 0,
);
console.log(
  `Built dist/: ${Object.keys(domains).length} domain templates (${controls} controls), ` +
  `${templates.length} builder templates.`,
);
