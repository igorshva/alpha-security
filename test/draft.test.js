import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDraft, cleanQuestion, buildUserMessage, draftAnswer, REFUSAL_TEXT, MAX_QUESTION_LENGTH } from "../lib/draft.js";

const facts = [
  { id: "F01", text: "MFA is required for every staff account.", owner: "Priya Nair" },
  { id: "F02", text: "Customer traffic uses TLS 1.3.", owner: "Sam Okafor" },
];

const goodDraft = { answerable: true, sentences: [{ text: "All staff use MFA.", fact_ids: ["F01"] }] };

function assertRefused(result) {
  assert.equal(result.status, "refused");
  assert.equal(result.text, REFUSAL_TEXT);
  assert.deepEqual(result.sentences, []);
}

test("a sourced draft is answered, with fact text and owner taken from the file", () => {
  const result = checkDraft(goodDraft, facts);
  assert.equal(result.status, "answered");
  assert.deepEqual(result.sentences[0].sources, [{ id: "F01", text: facts[0].text, owner: "Priya Nair" }]);
});

test("a draft the model marks unanswerable is refused", () => {
  assertRefused(checkDraft({ answerable: false, sentences: [] }, facts));
});

test("a made-up fact ID is refused", () => {
  const result = checkDraft({ answerable: true, sentences: [{ text: "We support ML-KEM.", fact_ids: ["F99"] }] }, facts);
  assertRefused(result);
  assert.match(result.reason, /F99/);
});

test("one bad sentence refuses the whole answer", () => {
  const draft = { answerable: true, sentences: [goodDraft.sentences[0], { text: "We are quantum safe.", fact_ids: ["F77"] }] };
  assertRefused(checkDraft(draft, facts));
});

test("a sentence with no source is refused", () => {
  assertRefused(checkDraft({ answerable: true, sentences: [{ text: "We are quantum safe.", fact_ids: [] }] }, facts));
});

test("answerable with no sentences is refused", () => {
  assertRefused(checkDraft({ answerable: true, sentences: [] }, facts));
});

test("an empty sentence is refused", () => {
  assertRefused(checkDraft({ answerable: true, sentences: [{ text: "  ", fact_ids: ["F01"] }] }, facts));
});

test("the model cannot write its own refusal text", () => {
  const result = checkDraft({ answerable: false, sentences: [{ text: "We are probably fine.", fact_ids: ["F01"] }] }, facts);
  assertRefused(result);
});

test("garbage model output is refused", () => {
  for (const junk of [null, undefined, "yes", 42, [], { sentences: "x" }, { answerable: "true", sentences: goodDraft.sentences }]) {
    assertRefused(checkDraft(junk, facts));
  }
});

test("non-string fact IDs are refused", () => {
  assertRefused(checkDraft({ answerable: true, sentences: [{ text: "Hi.", fact_ids: [1] }] }, facts));
});

test("question is trimmed and length capped", () => {
  assert.equal(cleanQuestion("  Do you use MFA?  "), "Do you use MFA?");
  assert.throws(() => cleanQuestion(""), /Enter a question/);
  assert.throws(() => cleanQuestion("   "), /Enter a question/);
  assert.throws(() => cleanQuestion(42), /must be text/);
  assert.throws(() => cleanQuestion("a".repeat(MAX_QUESTION_LENGTH + 1)), /too long/);
});

test("owners are not sent to the model", () => {
  const message = buildUserMessage("Do you use MFA?", facts);
  assert.match(message, /F01/);
  assert.doesNotMatch(message, /Priya|Sam/);
});

test("draftAnswer runs the model output through the check", async () => {
  const answered = await draftAnswer("Do you use MFA?", facts, async () => goodDraft);
  assert.equal(answered.status, "answered");
  const refused = await draftAnswer("Are you quantum safe?", facts, async () => null);
  assertRefused(refused);
});
