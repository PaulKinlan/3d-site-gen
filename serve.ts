// Local static server for functional browser testing and development.
const rootPath = new URL("./public/", import.meta.url).pathname;
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const port = Number(Deno.env.get("PORT") || "8000");
Deno.serve({ port, hostname: "127.0.0.1" }, async (request) => {
  const url = new URL(request.url);
  const decoded = decodeURIComponent(url.pathname);
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const file = new URL(relative, `file://${rootPath}`);
  if (!file.pathname.startsWith(rootPath)) {
    return new Response("not found", { status: 404 });
  }
  try {
    const bytes = await Deno.readFile(file);
    const extension = file.pathname.slice(file.pathname.lastIndexOf("."));
    return new Response(bytes, {
      headers: {
        "content-type": mime[extension] ?? "application/octet-stream",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) {
      return new Response("not found", { status: 404 });
    }
    throw error;
  }
});
