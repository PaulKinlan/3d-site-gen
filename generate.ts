// CLI pipeline: sitemap, link-list or markdown source → Scene JSON.
import { normalizeSource } from "./public/scene-generator.js";

const [kind, source, ...rest] = Deno.args;
if (!kind || !source) {
  console.error(
    "usage: generate.ts <sitemap|links|markdown> <file-or-url> [--out file]",
  );
  Deno.exit(1);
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
  return Deno.readTextFile(pathOrUrl);
}

const input = await readText(source);
const json = JSON.stringify(normalizeSource(kind, input), null, 2);
if (outPath) {
  await Deno.writeTextFile(outPath, json);
  console.error(`wrote ${outPath}`);
} else {
  console.log(json);
}
