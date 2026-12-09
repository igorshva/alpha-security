import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { draftAnswer, QuestionError } from "./draft.js";
import { ModelError } from "./model.js";
import { ApprovalError } from "./approval.js";
import { runTests } from "./run-tests.js";

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const MAX_BODY_BYTES = 10 * 1024;
const MAX_EXPORT_BODY_BYTES = 200 * 1024;
const MAX_FAILED_PASSCODES = 10;
const LOCKOUT_MS = 5 * 60 * 1000;
// Caps on draft requests, so an open demo cannot run up a large bill.
const DEFAULT_LIMITS = { perCaller: 60, total: 300, windowMs: 10 * 60 * 1000 };

// Only these files are ever served. No path from the request touches the disk.
const STATIC_FILES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/demo": { file: "demo.html", type: "text/html; charset=utf-8" },
  "/demo.html": { file: "demo.html", type: "text/html; charset=utf-8" },
  "/landing.css": { file: "landing.css", type: "text/css; charset=utf-8" },
  "/landing.js": { file: "landing.js", type: "text/javascript; charset=utf-8" },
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

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) {
    throw new RequestError(415, "Send JSON");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new RequestError(413, "Request is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Request body is not valid JSON");
  }
}

// Compares hashes in constant time so the check does not leak how close a guess was.
function samePasscode(given, expected) {
  const a = createHash("sha256").update(String(given)).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function clientAddress(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

// Everything is passed in so tests can run without a network, a key or real hosts.
// hosts is the list of host names this app answers to, such as "127.0.0.1:3000".
// requirePasscode with an empty passcode means the gated routes are closed to everyone.
export function createApp({ data, callModel, apiKeyLoaded, hosts, passcode = "", requirePasscode = false, limits = DEFAULT_LIMITS, approvals, logApproval = () => {} }) {
  const allowedHosts = new Set(hosts);
  const allowedOrigins = new Set(hosts.flatMap((h) => [`http://${h}`, `https://${h}`]));
  const todo = [];
  const failures = new Map();

  let recentDrafts = [];

  // Counts every model call that gets this far, whether or not it succeeds.
  // A test run costs one call per test question.
  function checkRateLimit(req, cost = 1) {
    const now = Date.now();
    const address = clientAddress(req);
    recentDrafts = recentDrafts.filter((entry) => now - entry.time < limits.windowMs);
    if (recentDrafts.length + cost > limits.total) {
      throw new RequestError(429, "The demo is busy. Try again in a few minutes");
    }
    if (recentDrafts.filter((entry) => entry.address === address).length + cost > limits.perCaller) {
      throw new RequestError(429, "Too many questions. Try again in a few minutes");
    }
    for (let i = 0; i < cost; i++) recentDrafts.push({ address, time: now });
  }

  function checkPasscode(req) {
    if (!requirePasscode) return;
    if (!passcode) throw new RequestError(503, "The passcode is not set up on the server yet");
    const address = clientAddress(req);
    const record = failures.get(address);
    if (record && record.count >= MAX_FAILED_PASSCODES && Date.now() - record.last < LOCKOUT_MS) {
      throw new RequestError(429, "Too many wrong passcodes. Wait a few minutes");
    }
    const given = req.headers["x-demo-passcode"];
    if (typeof given !== "string" || !samePasscode(given, passcode)) {
      const count = record && Date.now() - record.last < LOCKOUT_MS ? record.count + 1 : 1;
      failures.set(address, { count, last: Date.now() });
      throw new RequestError(401, "Wrong passcode");
    }
    failures.delete(address);
  }

  return http.createServer(async (req, res) => {
    try {
      // Reject requests aimed at another host name, and writes that come from another website.
      if (!allowedHosts.has(req.headers.host)) throw new RequestError(403, "Forbidden");
      if (req.method !== "GET" && req.headers.origin && !allowedOrigins.has(req.headers.origin)) {
        throw new RequestError(403, "Forbidden");
      }

      const { pathname } = new URL(req.url, "http://placeholder");

      if (req.method === "GET" && pathname === "/api/health") {
        // Reports whether a key and passcode are set. Never returns either.
        return sendJson(res, 200, {
          ok: true,
          apiKeyLoaded,
          passcodeRequired: requirePasscode,
          passcodeSet: Boolean(passcode),
          factCount: data.facts.length,
          testCount: data.tests.length,
        });
      }

      if (req.method === "POST" && pathname === "/api/draft") {
        checkPasscode(req);
        checkRateLimit(req);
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
        // Only an answer that passed the fact check gets a token that can later be approved.
        const draftToken = result.status === "answered" ? approvals.issueDraftToken(result) : null;
        return sendJson(res, 200, { ...result, draftToken, todo });
      }

      if (req.method === "POST" && pathname === "/api/tests/run") {
        checkPasscode(req);
        checkRateLimit(req, data.tests.length);
        // Test questions do not go on the to-do list.
        return sendJson(res, 200, await runTests(data.tests, data.facts, callModel));
      }

      if (req.method === "POST" && pathname === "/api/approve") {
        checkPasscode(req);
        const body = await readJsonBody(req);
        const { record, approvalToken } = approvals.approve(body?.draftToken, body?.approver);
        await logApproval(record);
        return sendJson(res, 200, { record, approvalToken });
      }

      if (req.method === "POST" && pathname === "/api/export") {
        checkPasscode(req);
        const body = await readJsonBody(req, MAX_EXPORT_BODY_BYTES);
        return sendJson(res, 200, approvals.exportApproved(body?.tokens));
      }

      if (req.method === "GET" && pathname === "/api/todo") {
        checkPasscode(req);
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
      if (err instanceof RequestError || err instanceof ApprovalError) {
        return sendJson(res, err.status, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong on the server" });
    }
  });
}
