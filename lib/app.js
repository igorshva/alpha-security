import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { draftAnswer, QuestionError } from "./draft.js";
import { ModelError } from "./model.js";

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const MAX_BODY_BYTES = 10 * 1024;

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

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJsonBody(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) {
    throw new RequestError(415, "Send JSON");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new RequestError(413, "Request is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Request body is not valid JSON");
  }
}

// data, callModel and apiKeyLoaded are passed in so tests can run without a network or a key.
export function createApp({ data, callModel, apiKeyLoaded, host, port }) {
  const allowedHosts = new Set([`${host}:${port}`, `localhost:${port}`]);
  const allowedOrigins = new Set([`http://${host}:${port}`, `http://localhost:${port}`]);
  const todo = [];

  return http.createServer(async (req, res) => {
    try {
      // Reject requests aimed at another host name, and writes that come from another website.
      if (!allowedHosts.has(req.headers.host)) throw new RequestError(403, "Forbidden");
      if (req.method !== "GET" && req.headers.origin && !allowedOrigins.has(req.headers.origin)) {
        throw new RequestError(403, "Forbidden");
      }

      const { pathname } = new URL(req.url, `http://${host}:${port}`);

      if (req.method === "GET" && pathname === "/api/health") {
        // Reports whether a key is set. Never returns the key itself.
        return sendJson(res, 200, {
          ok: true,
          apiKeyLoaded,
          factCount: data.facts.length,
          testCount: data.tests.length,
        });
      }

      if (req.method === "POST" && pathname === "/api/draft") {
        const body = await readJsonBody(req);
        let result;
        try {
          result = await draftAnswer(body?.question, data.facts, callModel);
        } catch (err) {
          if (err instanceof QuestionError) throw new RequestError(400, err.message);
          if (err instanceof ModelError) throw new RequestError(502, err.message);
          throw err;
        }
        if (result.status === "refused" && !todo.some((item) => item.question === result.question)) {
          todo.push({ question: result.question, owner: null });
        }
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && pathname === "/api/todo") {
        return sendJson(res, 200, { todo });
      }

      const entry = STATIC_FILES[pathname];
      if (req.method === "GET" && entry) {
        const file = await readFile(path.join(PUBLIC_DIR, entry.file));
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": entry.type });
        return res.end(file);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof RequestError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong on the server" });
    }
  });
}
