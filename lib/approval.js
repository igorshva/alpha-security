import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

// The server keeps no database. Instead it signs what it hands out.
// A draft token proves the answer passed the fact check on this server.
// An approval token proves a named person approved that exact answer.
// Export accepts approval tokens only, so the lock holds even if the page is bypassed.

const MAX_APPROVER_LENGTH = 80;

export class ApprovalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Uses SIGNING_SECRET if set. Otherwise derives a separate secret from the API key, so every
// server instance agrees. With neither, a random secret lasts until the server restarts.
export function getSigningSecret() {
  if (process.env.SIGNING_SECRET) return process.env.SIGNING_SECRET;
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_KEY;
  if (apiKey) return createHmac("sha256", apiKey).update("answer-desk-signing-v1").digest("hex");
  return randomBytes(32).toString("hex");
}

export function createApprovals(secret) {
  function sign(kind, body) {
    return createHmac("sha256", secret).update(`${kind}.${body}`).digest("base64url");
  }

  function makeToken(kind, payload) {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${body}.${sign(kind, body)}`;
  }

  // Returns the payload, or null if the token is missing, altered or of the wrong kind.
  function readToken(kind, token) {
    if (typeof token !== "string") return null;
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra !== undefined) return null;
    const expected = Buffer.from(sign(kind, body));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      return null;
    }
  }

  function cleanApprover(input) {
    if (typeof input !== "string") throw new ApprovalError(400, "Enter the approver's name");
    const name = input.trim();
    if (name.length < 2) throw new ApprovalError(400, "Enter the approver's name");
    if (name.length > MAX_APPROVER_LENGTH) throw new ApprovalError(400, "The approver's name is too long");
    if (/[\u0000-\u001f\u007f]/.test(name)) throw new ApprovalError(400, "The approver's name has characters that are not allowed");
    return name;
  }

  return {
    // Called only for answers that passed the fact check.
    issueDraftToken(result) {
      return makeToken("draft", {
        id: randomUUID(),
        question: result.question,
        text: result.text,
        sources: [...new Set(result.sentences.flatMap((s) => s.sources.map((src) => src.id)))],
      });
    },

    approve(draftToken, approverInput) {
      const draft = readToken("draft", draftToken);
      if (!draft) throw new ApprovalError(403, "This answer did not come from the fact check, so it cannot be approved");
      const record = { ...draft, approver: cleanApprover(approverInput), approvedAt: new Date().toISOString() };
      return { record, approvalToken: makeToken("approval", record) };
    },

    // Every token must be a valid approval. One bad token blocks the whole export.
    exportApproved(tokens) {
      if (!Array.isArray(tokens) || tokens.length === 0) throw new ApprovalError(400, "Nothing to export");
      if (tokens.length > 50) throw new ApprovalError(400, "Too many answers in one export");
      const records = tokens.map((token) => readToken("approval", token));
      const blocked = records.filter((record) => record === null).length;
      if (blocked > 0) {
        throw new ApprovalError(403, blocked === 1 ? "Export blocked. This answer is not approved" : `Export blocked. ${blocked} answers are not approved`);
      }
      const text = records
        .map((r) => `Question\n${r.question}\n\nAnswer\n${r.text}\n\nSources ${r.sources.join(", ")}\nApproved by ${r.approver} at ${r.approvedAt}`)
        .join("\n\n----------\n\n");
      return { count: records.length, text };
    },
  };
}
