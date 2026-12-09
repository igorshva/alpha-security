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

let passcodeRequired = false;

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
    const headers = { "Content-Type": "application/json" };
    if (passcodeRequired) headers["X-Demo-Passcode"] = passcodeEl.value;
    const res = await fetch("/api/draft", { method: "POST", headers, body: JSON.stringify({ question }) });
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

askButton.addEventListener("click", ask);
questionEl.addEventListener("input", () => { errorEl.textContent = ""; });
passcodeEl.addEventListener("input", () => { errorEl.textContent = ""; });

checkHealth();
