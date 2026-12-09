import { test } from "node:test";
import assert from "node:assert/strict";
import { runTests } from "../lib/run-tests.js";

const facts = [
  { id: "F01", text: "MFA is required.", owner: "Priya Nair" },
  { id: "F02", text: "TLS 1.3 is used.", owner: "Sam Okafor" },
];
const tests = [
  { id: "T1", question: "MFA?", expected: "answer", expected_facts: ["F01"] },
  { id: "T2", question: "PQC?", expected: "refuse", expected_facts: [] },
];
const answerWith = (id) => ({ answerable: true, sentences: [{ text: "Yes.", fact_ids: [id] }] });
const refuse = { answerable: false, sentences: [] };

test("all pass when outcomes match", async () => {
  const report = await runTests(tests, facts, async ({ user }) => (user.includes("MFA?") ? answerWith("F01") : refuse));
  assert.equal(report.allPassed, true);
  assert.equal(report.passed, 2);
});

test("answering a question that should be refused fails", async () => {
  const report = await runTests(tests, facts, async () => answerWith("F01"));
  assert.equal(report.rows[1].pass, false);
  assert.equal(report.allPassed, false);
});

test("refusing a question that should be answered fails", async () => {
  const report = await runTests(tests, facts, async () => refuse);
  assert.equal(report.rows[0].pass, false);
  assert.match(report.rows[0].note, /should have answered/);
});

test("an answer from the wrong fact fails", async () => {
  const report = await runTests(tests, facts, async ({ user }) => (user.includes("MFA?") ? answerWith("F02") : refuse));
  assert.equal(report.rows[0].pass, false);
  assert.match(report.rows[0].note, /F01/);
});

test("removing the fact a test depends on makes that test fail", async () => {
  // The model can only cite facts it was given, so with F01 gone it must refuse.
  const without = facts.filter((f) => f.id !== "F01");
  const report = await runTests(tests, without, async ({ user }) => (user.includes("MFA?") ? answerWith("F01") : refuse));
  assert.equal(report.rows[0].pass, false);
});

test("a model failure is a failed row, not a crash", async () => {
  const report = await runTests(tests, facts, async () => { throw new Error("down"); });
  assert.equal(report.passed, 0);
  assert.equal(report.rows[0].actual, "error");
});
