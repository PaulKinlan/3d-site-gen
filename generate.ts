// CLI pipeline: sitemap, link-list or markdown source → Scene JSON.
import {
  parseLinkSource,
  parseSitemapSource,
  type Scene,
  sceneFromLinks,
  sceneFromMarkdown,
  sceneFromSitemap,
} from "./src/scene.ts";

const [kind, source, ...rest] = Deno.args;
if (!source || !["sitemap", "links", "markdown"].includes(kind)) {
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
let scene: Scene;
switch (kind) {
  case "sitemap": {
    const root = parseSitemapSource(input);
    scene = sceneFromSitemap(root.title || "Site", root);
    break;
  }
  case "links":
    scene = sceneFromLinks(
      "Link collection",
      parseLinkSource(input).slice(0, 80),
    );
    break;
  case "markdown":
    scene = sceneFromMarkdown("Document", input);
    break;
  default:
    throw new Error(`Unsupported source kind: ${kind}`);
}

const json = JSON.stringify(scene, null, 2);
if (outPath) {
  await Deno.writeTextFile(outPath, json);
  console.error(`wrote ${outPath}`);
} else {
  console.log(json);
}
