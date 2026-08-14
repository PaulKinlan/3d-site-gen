// Rebuild the GitHub Pages artifact from the tested public app and fixtures.
const root = new URL("./", import.meta.url);
const docs = new URL("./docs/", root);

try {
  await Deno.remove(docs, { recursive: true });
} catch (error) {
  if (!(error instanceof Deno.errors.NotFound)) throw error;
}
await copyDirectory(new URL("./public/", root), docs);
await copyDirectory(
  new URL("./scenes/", root),
  new URL("./scenes/", docs),
  (name) => name.endsWith(".json") || name.endsWith(".md"),
);
console.log("Built docs/ for GitHub Pages.");

async function copyDirectory(
  source: URL,
  destination: URL,
  include = (_name: string) => true,
): Promise<void> {
  await Deno.mkdir(destination, { recursive: true });
  for await (const entry of Deno.readDir(source)) {
    if (!include(entry.name)) continue;
    const from = new URL(entry.name + (entry.isDirectory ? "/" : ""), source);
    const to = new URL(
      entry.name + (entry.isDirectory ? "/" : ""),
      destination,
    );
    if (entry.isDirectory) await copyDirectory(from, to, include);
    else if (entry.isFile) await Deno.copyFile(from, to);
  }
}
