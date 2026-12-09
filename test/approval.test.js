import { test } from "node:test";
import assert from "node:assert/strict";
import { createApprovals } from "../lib/approval.js";

const approvals = createApprovals("secret-one");
const result = {
  question: "Do you require MFA?",
  text: "All staff use MFA.",
  sentences: [{ text: "All staff use MFA.", sources: [{ id: "F02" }, { id: "F01" }] }, { text: "x", sources: [{ id: "F02" }] }],
};

function tamper(token, change) {
  const [body, signature] = token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  change(payload);
  return `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${signature}`;
}

test("a draft can be approved and then exported", () => {
  const { record, approvalToken } = approvals.approve(approvals.issueDraftToken(result), "  Dana Ruiz  ");
  assert.equal(record.approver, "Dana Ruiz");
  assert.deepEqual(record.sources, ["F02", "F01"]);
  assert.equal(approvals.exportApproved([approvalToken]).count, 1);
});

test("a draft token cannot be used as an approval", () => {
  assert.throws(() => approvals.exportApproved([approvals.issueDraftToken(result)]), /not approved/);
});

test("an approval token cannot be approved again as a draft", () => {
  const { approvalToken } = approvals.approve(approvals.issueDraftToken(result), "Dana Ruiz");
  assert.throws(() => approvals.approve(approvalToken, "Sam Okafor"), /cannot be approved/);
});

test("editing the answer text after the check breaks the token", () => {
  const edited = tamper(approvals.issueDraftToken(result), (p) => { p.text = "We are quantum safe."; });
  assert.throws(() => approvals.approve(edited, "Dana Ruiz"), /cannot be approved/);
});

test("changing the approver after approval breaks the token", () => {
  const { approvalToken } = approvals.approve(approvals.issueDraftToken(result), "Dana Ruiz");
  const edited = tamper(approvalToken, (p) => { p.approver = "Someone Else"; });
  assert.throws(() => approvals.exportApproved([edited]), /not approved/);
});

test("a token signed with another secret is rejected", () => {
  const other = createApprovals("secret-two");
  assert.throws(() => approvals.approve(other.issueDraftToken(result), "Dana Ruiz"), /cannot be approved/);
});

test("malformed tokens are rejected", () => {
  for (const junk of [undefined, null, 42, "", "abc", "a.b.c", ".", "a."]) {
    assert.throws(() => approvals.approve(junk, "Dana Ruiz"), /cannot be approved/);
  }
});
