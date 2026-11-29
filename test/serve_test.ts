import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createStaticServer, resolveRequestPath } from "../serve.ts";

const publicRoot = fileURLToPath(new URL("../public/", import.meta.url));
let server: Server;
let port = 0;

before(async () => {
  server = createStaticServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
});

interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** Issue a GET with the path sent verbatim (no client-side normalisation). */
function get(rawPath: string): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      { host: "127.0.0.1", port, path: rawPath, method: "GET", agent: false },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          })
        );
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

test("static server serves public/index.html at / without caching", async () => {
  const response = await get("/");
  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.headers["content-type"], "text/html; charset=utf-8");
  assert.strictEqual(response.headers["cache-control"], "no-store");
  assert.strictEqual(
    response.body,
    await readFile(path.join(publicRoot, "index.html"), "utf8"),
  );
});

test("static server sets content types by extension and 404s missing files", async () => {
  const script = await get("/scene-generator.js");
  assert.strictEqual(script.status, 200);
  assert.strictEqual(
    script.headers["content-type"],
    "text/javascript; charset=utf-8",
  );
  const styles = await get("/styles.css?cache=bust");
  assert.strictEqual(styles.status, 200);
  assert.strictEqual(styles.headers["content-type"], "text/css; charset=utf-8");

  for (const missing of ["/missing.html", "/vendor", "/vendor/", "/index.html/x"]) {
    const response = await get(missing);
    assert.strictEqual(response.status, 404, `${missing} is not found`);
    assert.strictEqual(response.body, "not found");
  }
});

test("static server refuses path traversal and malformed paths", async () => {
  const escapes = [
    "/..%2fpackage.json",
    "/..%2f..%2fpackage.json",
    "/%2e%2e%2fpackage.json",
    "/vendor/..%2f..%2fpackage.json",
    "/..%5cpackage.json",
    "/%00",
    "/%E0%A4%A",
  ];
  for (const rawPath of escapes) {
    const response = await get(rawPath);
    assert.strictEqual(response.status, 404, `${rawPath} is refused`);
    assert.ok(
      !response.body.includes('"name"'),
      `${rawPath} does not leak files outside public/`,
    );
  }

  assert.strictEqual(resolveRequestPath(publicRoot, "/..%2fpackage.json"), null);
  assert.strictEqual(resolveRequestPath(publicRoot, "/%E0%A4%A"), null);
  assert.strictEqual(
    resolveRequestPath(publicRoot, "/vendor/..%2fapp.js"),
    path.join(publicRoot, "app.js"),
  );
  assert.strictEqual(
    resolveRequestPath(publicRoot, "/"),
    path.join(publicRoot, "index.html"),
  );
});
