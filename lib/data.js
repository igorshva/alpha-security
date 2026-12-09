import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");

const FACT_ID = /^F\d{2}$/;
const TEST_ID = /^T\d+$/;

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// Returns a list of problems. An empty list means the facts are good.
export function validateFacts(facts) {
  const errors = [];
  if (!Array.isArray(facts) || facts.length === 0) return ["Facts must be a list with at least one fact"];
  const seen = new Set();
  facts.forEach((fact, i) => {
    const label = isText(fact?.id) ? fact.id : `fact at position ${i + 1}`;
    if (!isText(fact?.id) || !FACT_ID.test(fact.id)) errors.push(`${label} needs an ID like F01`);
    else if (seen.has(fact.id)) errors.push(`${label} is used more than once`);
    else seen.add(fact.id);
    if (!isText(fact?.text)) errors.push(`${label} has no text`);
    if (!isText(fact?.owner)) errors.push(`${label} has no owner`);
  });
  return errors;
}

export function validateTests(tests, factIds) {
  const errors = [];
  if (!Array.isArray(tests) || tests.length === 0) return ["Tests must be a list with at least one test"];
  const seen = new Set();
  tests.forEach((test, i) => {
    const label = isText(test?.id) ? test.id : `test at position ${i + 1}`;
    if (!isText(test?.id) || !TEST_ID.test(test.id)) errors.push(`${label} needs an ID like T1`);
    else if (seen.has(test.id)) errors.push(`${label} is used more than once`);
    else seen.add(test.id);
    if (!isText(test?.question)) errors.push(`${label} has no question`);
    if (test?.expected !== "answer" && test?.expected !== "refuse") errors.push(`${label} must expect "answer" or "refuse"`);
    const expectedFacts = Array.isArray(test?.expected_facts) ? test.expected_facts : [];
    for (const id of expectedFacts) {
      if (!factIds.has(id)) errors.push(`${label} points to ${id}, which is not in the facts file`);
    }
    if (test?.expected === "refuse" && expectedFacts.length > 0) errors.push(`${label} expects a refusal but lists facts`);
  });
  return errors;
}

function readJson(file) {
  return JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));
}

// Loads both files and throws if anything is wrong, so the server never starts on bad data.
export function loadData() {
  const { company, facts } = readJson("facts.json");
  const { tests } = readJson("tests.json");
  const factErrors = validateFacts(facts);
  const factIds = new Set(Array.isArray(facts) ? facts.map((f) => f?.id) : []);
  const errors = [...factErrors, ...validateTests(tests, factIds)];
  if (errors.length > 0) {
    throw new Error(`Data check failed\n- ${errors.join("\n- ")}`);
  }
  return { company, facts, tests, factIds };
}
