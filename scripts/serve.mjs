// Serve dist/ locally with the same routes as vercel.json. Usage: npm start
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const port = Number(process.env.PORT) || 3000;
const ROUTES = new Set(["/", "/domain-checklist", "/template-builder"]);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const path = ROUTES.has(pathname) ? "/index.html" : decodeURIComponent(pathname);
  const file = join(dist, normalize(path).replace(/^(\.\.[/\\])+/, ""));
  try {
    if (!file.startsWith(dist) || !(await stat(file)).isFile()) throw new Error("not found");
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  }
}).listen(port, () => console.log(`Serving dist/ at http://localhost:${port}`));
