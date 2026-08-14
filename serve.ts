// Static server for the public/ demo.
const root = new URL("./public/", import.meta.url);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
Deno.serve({ port: 8000, hostname: "127.0.0.1" }, async (req) => {
  const u = new URL(req.url);
  let rel = u.pathname === "/" ? "index.html" : u.pathname.replace(/^\//, "");
  if (rel.endsWith("/")) rel += "index.html";
  const file = new URL(rel, root);
  try {
    const bytes = await Deno.readFile(file);
    const ext = file.pathname.slice(file.pathname.lastIndexOf("."));
    return new Response(bytes, { headers: { "content-type": mime[ext] ?? "application/octet-stream" } });
  } catch { return new Response("not found", { status: 404 }); }
});
