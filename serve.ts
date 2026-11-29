// Local static server for functional browser testing and development.
import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const publicRoot = fileURLToPath(new URL("./public/", import.meta.url));
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

/**
 * Map a request path to a file inside `rootPath`, or `null` when the path is
 * malformed or would escape the root (path traversal).
 */
export function resolveRequestPath(
  rootPath: string,
  requestUrl: string,
): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(new URL(requestUrl, "http://localhost").pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const rootDirectory = path.resolve(rootPath);
  const file = path.resolve(rootDirectory, relative);
  if (!file.startsWith(rootDirectory + path.sep)) return null;
  return file;
}

function send(
  response: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: string | Uint8Array,
): void {
  response.writeHead(status, headers);
  response.end(body);
}

function notFound(response: ServerResponse): void {
  send(response, 404, { "content-type": "text/plain; charset=utf-8" }, "not found");
}

/** Create (but do not start) a static file server rooted at `rootPath`. */
export function createStaticServer(rootPath: string = publicRoot): Server {
  return createServer(
    async (request: IncomingMessage, response: ServerResponse) => {
      const file = resolveRequestPath(rootPath, request.url ?? "/");
      if (!file) return notFound(response);
      try {
        const bytes = await readFile(file);
        send(response, 200, {
          "content-type": mime[path.extname(file)] ?? "application/octet-stream",
          "cache-control": "no-store",
        }, bytes);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") {
          return notFound(response);
        }
        console.error(error);
        send(
          response,
          500,
          { "content-type": "text/plain; charset=utf-8" },
          "internal server error",
        );
      }
    },
  );
}

const invokedDirectly = process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const port = Number(process.env.PORT || "8000");
  const hostname = "127.0.0.1";
  createStaticServer().listen(port, hostname, () => {
    console.log(`Listening on http://${hostname}:${port}/`);
  });
}
