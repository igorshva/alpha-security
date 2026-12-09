import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData, validateFacts, validateTests } from "../lib/data.js";

const good = { id: "F01", text: "MFA is on.", owner: "Dana Ruiz, CTO" };

test("the real data files pass", () => {
  const { facts, tests } = loadData();
  assert.equal(facts.length, 12);
  assert.equal(tests.filter((t) => t.expected === "answer").length, 4);
  assert.equal(tests.filter((t) => t.expected === "refuse").length, 3);
});

test("a good fact has no errors", () => {
  assert.deepEqual(validateFacts([good]), []);
});

test("duplicate fact IDs are caught", () => {
  assert.match(validateFacts([good, good]).join(), /more than once/);
});

test("a fact with no owner is caught", () => {
  assert.match(validateFacts([{ ...good, owner: " " }]).join(), /no owner/);
});

test("a fact with no text is caught", () => {
  assert.match(validateFacts([{ ...good, text: "" }]).join(), /no text/);
});

test("a badly shaped fact ID is caught", () => {
  assert.match(validateFacts([{ ...good, id: "fact-1" }]).join(), /ID like F01/);
});

test("an empty facts list is caught", () => {
  assert.equal(validateFacts([]).length, 1);
});

test("a test pointing to a missing fact is caught", () => {
  const errors = validateTests([{ id: "T1", question: "Q?", expected: "answer", expected_facts: ["F99"] }], new Set(["F01"]));
  assert.match(errors.join(), /F99/);
});

test("a test with an unknown expected value is caught", () => {
  const errors = validateTests([{ id: "T1", question: "Q?", expected: "maybe", expected_facts: [] }], new Set());
  assert.match(errors.join(), /answer.*refuse/);
});
