// Rebuild the static deploy artifact (docs/) from the tested public app and
// fixtures. docs/ is served by GitHub Pages and by Cloudflare Workers Static
// Assets (see wrangler.jsonc).
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const docs = path.join(root, "docs");

await rm(docs, { recursive: true, force: true });
await copyDirectory(path.join(root, "public"), docs);
await copyDirectory(
  path.join(root, "scenes"),
  path.join(docs, "scenes"),
  (name) => name.endsWith(".json") || name.endsWith(".md"),
);
console.log("Built docs/ for GitHub Pages and Cloudflare Workers.");

async function copyDirectory(
  source: string,
  destination: string,
  include = (_name: string) => true,
): Promise<void> {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (!include(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to, include);
    else if (entry.isFile()) await copyFile(from, to);
  }
}
