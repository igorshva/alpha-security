// Everything from the server is written with textContent, never as HTML.

const statusEl = document.getElementById("status");
const passcodeSection = document.getElementById("passcode-section");
const passcodeEl = document.getElementById("passcode");
const questionEl = document.getElementById("question");
const askButton = document.getElementById("ask");
const errorEl = document.getElementById("error");
const resultSection = document.getElementById("result");
const resultPill = document.getElementById("result-pill");
const resultQuestion = document.getElementById("result-question");
const resultBody = document.getElementById("result-body");
const todoSection = document.getElementById("todo-section");
const todoList = document.getElementById("todo-list");

const approveArea = document.getElementById("approve-area");
const approverEl = document.getElementById("approver");
const approveButton = document.getElementById("approve");
const exportOneButton = document.getElementById("export-one");
const approveMessage = document.getElementById("approve-message");
const logSection = document.getElementById("log-section");
const logBody = document.getElementById("log-body");
const exportAllButton = document.getElementById("export-all");
const exportLabel = document.getElementById("export-label");
const exportOutput = document.getElementById("export-output");

let passcodeRequired = false;
// The answer on screen. Its token is a draft token until approved, then an approval token.
let current = null;
// Approved answers for this browser tab. The server signed each one, so the page cannot forge them.
const approvals = [];

function apiPost(path, body) {
  const headers = { "Content-Type": "application/json" };
  if (passcodeRequired) headers["X-Demo-Passcode"] = passcodeEl.value;
  return fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
}

function setApproveMessage(text, ok) {
  approveMessage.textContent = text;
  approveMessage.className = ok ? "ok-message" : "error";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function checkHealth() {
  try {
    const data = await (await fetch("/api/health")).json();
    passcodeRequired = data.passcodeRequired;
    passcodeSection.hidden = !passcodeRequired;
    const problems = [];
    if (!data.apiKeyLoaded) problems.push("No API key on the server.");
    if (data.passcodeRequired && !data.passcodeSet) problems.push("No passcode set on the server.");
    statusEl.textContent = `Server is up. ${data.factCount} facts loaded. ${problems.join(" ")}`.trim();
    statusEl.className = problems.length ? "status warn" : "status ok";
  } catch {
    statusEl.textContent = "Server is not responding.";
    statusEl.className = "status warn";
  }
}

function renderResult(result) {
  resultSection.hidden = false;
  resultQuestion.textContent = result.question;
  resultBody.replaceChildren();

  setApproveMessage("", false);
  approveArea.hidden = result.status !== "answered";
  approveButton.disabled = false;
  current = result.status === "answered" ? { token: result.draftToken, approved: false } : null;

  if (result.status === "answered") {
    resultPill.textContent = "Pending approval";
    resultPill.className = "pill pending";
    for (const sentence of result.sentences) {
      const block = el("div", "sentence");
      const line = el("p", "sentence-text", sentence.text + " ");
      for (const source of sentence.sources) line.append(el("span", "chip", source.id));
      block.append(line);
      for (const source of sentence.sources) {
        block.append(el("p", "fact", `${source.id}. ${source.text} Owner is ${source.owner}.`));
      }
      resultBody.append(block);
    }
  } else {
    resultPill.textContent = "Refused";
    resultPill.className = "pill refused";
    resultBody.append(el("p", "refusal", result.text));
    if (result.reason) resultBody.append(el("p", "muted", result.reason + "."));
  }
}

function renderTodo(todo) {
  todoSection.hidden = todo.length === 0;
  todoList.replaceChildren(...todo.map((item) => el("li", null, item.question)));
}

async function ask() {
  errorEl.textContent = "";
  const question = questionEl.value.trim();
  if (!question) {
    errorEl.textContent = "Enter a question first";
    return;
  }
  if (passcodeRequired && !passcodeEl.value) {
    errorEl.textContent = "Enter the passcode first";
    return;
  }

  askButton.disabled = true;
  askButton.textContent = "Drafting…";
  try {
    const res = await apiPost("/api/draft", { question });
    const data = await res.json();
    if (!res.ok) {
      errorEl.textContent = data.error || "Something went wrong";
      return;
    }
    renderResult(data);
    renderTodo(data.todo || []);
  } catch {
    errorEl.textContent = "Could not reach the server";
  } finally {
    askButton.disabled = false;
    askButton.textContent = "Draft answer";
  }
}

function renderLog() {
  logSection.hidden = approvals.length === 0;
  logBody.replaceChildren(
    ...approvals.map(({ record }) => {
      const row = el("tr");
      row.append(el("td", null, record.approver), el("td", null, new Date(record.approvedAt).toLocaleString()), el("td", null, record.question));
      return row;
    }),
  );
}

async function approve() {
  if (!current || current.approved) return;
  setApproveMessage("", false);
  if (approverEl.value.trim().length < 2) {
    setApproveMessage("Enter the approver's name", false);
    return;
  }
  approveButton.disabled = true;
  try {
    const res = await apiPost("/api/approve", { draftToken: current.token, approver: approverEl.value });
    const data = await res.json();
    if (!res.ok) {
      setApproveMessage(data.error || "Something went wrong", false);
      approveButton.disabled = false;
      return;
    }
    current = { token: data.approvalToken, approved: true };
    approvals.push({ record: data.record, token: data.approvalToken });
    resultPill.textContent = "Approved";
    resultPill.className = "pill approved";
    setApproveMessage(`Approved by ${data.record.approver}. Export is unlocked.`, true);
    renderLog();
  } catch {
    setApproveMessage("Could not reach the server", false);
    approveButton.disabled = false;
  }
}

// The server decides whether an export is allowed. The page only shows the result.
async function exportTokens(tokens, showError) {
  try {
    const res = await apiPost("/api/export", { tokens });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || "Something went wrong");
      return;
    }
    logSection.hidden = false;
    exportLabel.hidden = false;
    exportOutput.hidden = false;
    exportOutput.value = data.text;
    exportOutput.scrollIntoView({ block: "nearest" });
  } catch {
    showError("Could not reach the server");
  }
}

const runTestsButton = document.getElementById("run-tests");
const testsSummary = document.getElementById("tests-summary");
const testsTable = document.getElementById("tests-table");
const testsBody = document.getElementById("tests-body");

const OUTCOME_LABEL = { answer: "Answer", refuse: "Refuse", error: "Error" };

// The server runs the tests and decides pass or fail. The page only draws the table.
async function runSafeguardTests() {
  runTestsButton.disabled = true;
  runTestsButton.textContent = "Running…";
  testsSummary.textContent = "";
  testsSummary.className = "tests-summary";
  try {
    const res = await apiPost("/api/tests/run", {});
    const data = await res.json();
    if (!res.ok) {
      testsSummary.textContent = data.error || "Something went wrong";
      testsSummary.className = "tests-summary fail";
      return;
    }
    testsBody.replaceChildren(
      ...data.rows.map((row) => {
        const tr = el("tr");
        const got = el("td", null, OUTCOME_LABEL[row.actual] || row.actual);
        if (row.cited.length > 0) got.append(el("span", "note", row.cited.join(", ")));
        const result = el("td", row.pass ? "result-pass" : "result-fail", row.pass ? "Pass" : "Fail");
        if (row.note) result.append(el("span", "note", row.note));
        tr.append(el("td", null, row.question), el("td", null, OUTCOME_LABEL[row.expected] || row.expected), got, result);
        return tr;
      }),
    );
    testsTable.hidden = false;
    testsSummary.textContent = `${data.passed} of ${data.total} passed`;
    testsSummary.className = data.allPassed ? "tests-summary pass" : "tests-summary fail";
  } catch {
    testsSummary.textContent = "Could not reach the server";
    testsSummary.className = "tests-summary fail";
  } finally {
    runTestsButton.disabled = false;
    runTestsButton.textContent = "Run tests";
  }
}

runTestsButton.addEventListener("click", runSafeguardTests);
askButton.addEventListener("click", ask);
approveButton.addEventListener("click", approve);
approverEl.addEventListener("input", () => setApproveMessage("", false));
exportOneButton.addEventListener("click", () => {
  if (current) exportTokens([current.token], (message) => setApproveMessage(message, false));
});
exportAllButton.addEventListener("click", () => {
  exportTokens(approvals.map((a) => a.token), (message) => setApproveMessage(message, false));
});
questionEl.addEventListener("input", () => { errorEl.textContent = ""; });
passcodeEl.addEventListener("input", () => { errorEl.textContent = ""; });

checkHealth();
