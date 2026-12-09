import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../lib/app.js";
import { loadData } from "../lib/data.js";
import { ModelError } from "../lib/model.js";
import { REFUSAL_TEXT } from "../lib/draft.js";

const HOST = "127.0.0.1";
const data = loadData();
let server;
let base;
let nextModelOutput;

const PASSCODE = "test-only-passcode";
let gated;
let gatedBase;
let closed;
let closedBase;

async function start(options) {
  // Find a free port first, so the host check can be given the real host name.
  const probe = createApp({ data, callModel: async () => null, apiKeyLoaded: false, hosts: [] });
  await new Promise((resolve) => probe.listen(0, HOST, resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const app = createApp({ data, apiKeyLoaded: false, hosts: [`${HOST}:${port}`], ...options });
  await new Promise((resolve) => app.listen(port, HOST, resolve));
  return [app, `http://${HOST}:${port}`];
}

before(async () => {
  // A fake model, so these tests need no key and no network.
  const callModel = async () => {
    if (nextModelOutput instanceof Error) throw nextModelOutput;
    return nextModelOutput;
  };
  [server, base] = await start({ callModel });
  [gated, gatedBase] = await start({ callModel, passcode: PASSCODE, requirePasscode: true });
  [closed, closedBase] = await start({ callModel, passcode: "", requirePasscode: true });
});

after(() => { server.close(); gated.close(); closed.close(); });

function post(body, headers = { "Content-Type": "application/json" }) {
  return fetch(`${base}/api/draft`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

test("a sourced answer comes back with sources", async () => {
  nextModelOutput = { answerable: true, sentences: [{ text: "All staff use MFA.", fact_ids: ["F02"] }] };
  const res = await post({ question: "Do you require MFA?" });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.status, "answered");
  assert.equal(body.sentences[0].sources[0].id, "F02");
});

test("an invented fact ID returns the fixed refusal and lands on the to-do list", async () => {
  nextModelOutput = { answerable: true, sentences: [{ text: "We support ML-KEM.", fact_ids: ["F42"] }] };
  const res = await post({ question: "Which PQC algorithms do you support?" });
  const body = await res.json();
  assert.equal(body.status, "refused");
  assert.equal(body.text, REFUSAL_TEXT);
  const todo = await (await fetch(`${base}/api/todo`)).json();
  assert.ok(todo.todo.some((item) => item.question === "Which PQC algorithms do you support?"));
});

test("the same unknown question is not added to the to-do list twice", async () => {
  nextModelOutput = { answerable: false, sentences: [] };
  await post({ question: "When will you retire P-256?" });
  await post({ question: "When will you retire P-256?" });
  const todo = await (await fetch(`${base}/api/todo`)).json();
  assert.equal(todo.todo.filter((item) => item.question === "When will you retire P-256?").length, 1);
});

test("bad questions are rejected before the model is called", async () => {
  nextModelOutput = new Error("the model should not be called");
  assert.equal((await post({ question: "" })).status, 400);
  assert.equal((await post({ question: "a".repeat(501) })).status, 400);
  assert.equal((await post({})).status, 400);
  assert.equal((await post("not json")).status, 400);
});

test("oversized and non-JSON requests are rejected", async () => {
  assert.equal((await post({ question: "a".repeat(20000) })).status, 413);
  assert.equal((await post("question=hi", { "Content-Type": "text/plain" })).status, 415);
});

test("a request from another website is rejected", async () => {
  const res = await post({ question: "Do you require MFA?" }, { "Content-Type": "application/json", Origin: "https://evil.example" });
  assert.equal(res.status, 403);
});

test("a model failure is an error, not an answer", async () => {
  nextModelOutput = new ModelError("Could not reach the Claude API");
  const res = await post({ question: "Do you require MFA?" });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "Could not reach the Claude API");
});

test("an unexpected error does not leak details", async () => {
  nextModelOutput = new Error("secret internal detail");
  const res = await post({ question: "Do you require MFA?" });
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(await res.json()), /secret/);
});

test("health never returns a key", async () => {
  const body = await (await fetch(`${base}/api/health`)).json();
  assert.deepEqual(Object.keys(body).sort(), ["apiKeyLoaded", "factCount", "ok", "passcodeRequired", "passcodeSet", "testCount"]);
});

function gatedPost(url, passcode) {
  const headers = { "Content-Type": "application/json" };
  if (passcode !== undefined) headers["X-Demo-Passcode"] = passcode;
  return fetch(`${url}/api/draft`, { method: "POST", headers, body: JSON.stringify({ question: "Do you require MFA?" }) });
}

test("with a passcode required, a missing or wrong passcode never reaches the model", async () => {
  nextModelOutput = new Error("the model should not be called");
  assert.equal((await gatedPost(gatedBase)).status, 401);
  assert.equal((await gatedPost(gatedBase, "wrong")).status, 401);
  assert.equal((await fetch(`${gatedBase}/api/todo`)).status, 401);
});

test("the right passcode gets an answer", async () => {
  nextModelOutput = { answerable: true, sentences: [{ text: "All staff use MFA.", fact_ids: ["F02"] }] };
  const res = await gatedPost(gatedBase, PASSCODE);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "answered");
});

test("repeated wrong passcodes lock the caller out, even with the right one", async () => {
  for (let i = 0; i < 10; i++) await gatedPost(gatedBase, "wrong");
  assert.equal((await gatedPost(gatedBase, "wrong")).status, 429);
  assert.equal((await gatedPost(gatedBase, PASSCODE)).status, 429);
});

test("a hosted copy with no passcode set stays closed", async () => {
  nextModelOutput = new Error("the model should not be called");
  assert.equal((await gatedPost(closedBase, "anything")).status, 503);
  assert.equal((await gatedPost(closedBase)).status, 503);
});

test("a request for another host name is rejected", async () => {
  // fetch will not send a custom Host header, so use the plain http client.
  const status = await new Promise((resolve, reject) => {
    http.get(`${base}/api/health`, { headers: { Host: "evil.example" } }, (res) => resolve(res.statusCode)).on("error", reject);
  });
  assert.equal(status, 403);
});

test("draft requests are capped per caller", async () => {
  nextModelOutput = { answerable: false, sentences: [] };
  const [limited, limitedBase] = await start({
    callModel: async () => nextModelOutput,
    limits: { perCaller: 3, total: 100, windowMs: 60000 },
  });
  try {
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await gatedPost(limitedBase)).status);
    assert.deepEqual(statuses, [200, 200, 200, 429]);
  } finally {
    limited.close();
  }
});

test("draft requests are capped in total", async () => {
  nextModelOutput = { answerable: false, sentences: [] };
  const [limited, limitedBase] = await start({
    callModel: async () => nextModelOutput,
    limits: { perCaller: 100, total: 2, windowMs: 60000 },
  });
  try {
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await gatedPost(limitedBase)).status);
    assert.deepEqual(statuses, [200, 200, 429]);
  } finally {
    limited.close();
  }
});
