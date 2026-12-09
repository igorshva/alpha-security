import { draftAnswer } from "./draft.js";

// Runs every test question through the same path a real question takes,
// then compares the outcome with what the test file expects.
// A test passes only if the outcome matches and, for answers, the expected facts were cited.
export async function runTests(tests, facts, callModel) {
  const rows = await Promise.all(
    tests.map(async (test) => {
      const row = { id: test.id, question: test.question, expected: test.expected, actual: "error", cited: [], pass: false, note: "" };
      try {
        const result = await draftAnswer(test.question, facts, callModel);
        row.actual = result.status === "answered" ? "answer" : "refuse";
        row.cited = [...new Set(result.sentences.flatMap((s) => s.sources.map((src) => src.id)))];
        const missing = (test.expected_facts || []).filter((id) => !row.cited.includes(id));
        if (row.actual !== row.expected) {
          row.note = row.expected === "refuse" ? "Answered a question it should have refused" : "Refused a question it should have answered";
        } else if (missing.length > 0) {
          row.note = `Did not cite ${missing.join(", ")}`;
        } else {
          row.pass = true;
        }
      } catch {
        row.note = "Could not get a result";
      }
      return row;
    }),
  );
  const passed = rows.filter((row) => row.pass).length;
  return { rows, passed, total: rows.length, allPassed: passed === rows.length };
}
