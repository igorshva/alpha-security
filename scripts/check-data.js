import { loadData } from "../lib/data.js";

try {
  const { facts, tests } = loadData();
  const owners = new Set(facts.map((f) => f.owner));
  console.log(`Data check passed. ${facts.length} facts, ${owners.size} owners, ${tests.length} test questions.`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
