import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadData } from "./lib/data.js";

// Check the facts and test files before anything else. Bad data stops the server.
let data;
try {
  data = loadData();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// Local only. Never bind to 0.0.0.0, so nobody else on the network can reach this.
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 3000;

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

// Only these files are ever served. No path from the request touches the disk.
const STATIC_FILES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" },
  "/style.css": { file: "style.css", type: "text/css; charset=utf-8" },
};

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

function sendJson(res, status, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${HOST}:${PORT}`);

  if (req.method === "GET" && pathname === "/api/health") {
    // Reports whether a key is set. Never returns the key itself.
    return sendJson(res, 200, {
      ok: true,
      apiKeyLoaded: Boolean(process.env.ANTHROPIC_API_KEY),
      factCount: data.facts.length,
      testCount: data.tests.length,
    });
  }

  const entry = STATIC_FILES[pathname];
  if (req.method === "GET" && entry) {
    try {
      const body = await readFile(path.join(PUBLIC_DIR, entry.file));
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": entry.type });
      return res.end(body);
    } catch {
      return sendJson(res, 500, { error: "Could not read file" });
    }
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log(`Answer Desk running at http://${HOST}:${PORT}`);
  console.log(`Loaded ${data.facts.length} facts and ${data.tests.length} test questions.`);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log("No ANTHROPIC_API_KEY set. Copy .env.example to .env and add your key.");
  }
});
