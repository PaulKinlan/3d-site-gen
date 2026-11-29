// CLI pipeline: sitemap, link-list or markdown source → Scene JSON.
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { normalizeSource } from "./public/scene-generator.js";

const [kind, source, ...rest] = process.argv.slice(2);
if (!kind || !source) {
  console.error(
    "usage: generate.ts <sitemap|links|markdown> <file-or-url> [--out file]",
  );
  process.exit(1);
}
const outFlag = rest.indexOf("--out");
const outPath = outFlag >= 0 ? rest[outFlag + 1] : null;

async function readText(pathOrUrl: string): Promise<string> {
  if (/^https?:/i.test(pathOrUrl)) {
    const response = await fetch(pathOrUrl);
    if (!response.ok) {
      throw new Error(`${pathOrUrl} returned ${response.status}`);
    }
    return response.text();
  }
  return readFile(pathOrUrl, "utf8");
}

const input = await readText(source);
const json = JSON.stringify(normalizeSource(kind, input), null, 2);
if (outPath) {
  await writeFile(outPath, json);
  console.error(`wrote ${outPath}`);
} else {
  console.log(json);
}
