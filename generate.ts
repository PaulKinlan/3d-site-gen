// generate.ts — the CLI pipeline: source content in → scene JSON out.
//   deno run -A generate.ts sitemap <path.json>
//   deno run -A generate.ts links <url>          (fetches + parses <a> tags)
//   deno run -A generate.ts markdown <path.md>
// Writes scene JSON to stdout (or --out <file>).

import {
  sceneFromSitemap,
  sceneFromLinks,
  sceneFromMarkdown,
  type LinkItem,
  type Scene,
  type SitemapNode,
} from "./src/scene.ts";

const [kind, source, ...rest] = Deno.args;
const outFlag = rest.indexOf("--out");
const outPath = outFlag >= 0 ? rest[outFlag + 1] : null;

async function readText(p: string): Promise<string> {
  if (/^https?:/.test(p)) {
    const res = await fetch(p);
    if (!res.ok) throw new Error(`${p} returned ${res.status}`);
    return res.text();
  }
  return Deno.readTextFile(p);
}

let scene: Scene;
switch (kind) {
  case "sitemap": {
    const data = JSON.parse(await readText(source)) as SitemapNode;
    scene = sceneFromSitemap("Site", data);
    break;
  }
  case "links": {
    const html = await readText(source);
    const links: LinkItem[] = [...html.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(
      (m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, "").trim() || m[1] }),
    ).slice(0, 40);
    scene = sceneFromLinks("Site", links);
    break;
  }
  case "markdown": {
    const md = await readText(source);
    scene = sceneFromMarkdown("Document", md);
    break;
  }
  default:
    console.error("usage: generate.ts <sitemap|links|markdown> <source> [--out file]");
    Deno.exit(1);
}

const json = JSON.stringify(scene, null, 2);
if (outPath) {
  await Deno.writeTextFile(outPath, json);
  console.error(`wrote ${outPath}`);
} else {
  console.log(json);
}
