import { loadData } from "./lib/data.js";
import { createApp } from "./lib/app.js";
import { createModelCaller, getApiKey } from "./lib/model.js";

const ON_VERCEL = Boolean(process.env.VERCEL);
const PORT = Number(process.env.PORT) || 3000;
// On a laptop, listen on 127.0.0.1 only so nobody else on the network can reach this.
const HOST = "127.0.0.1";

// Check the facts and test files before anything else. Bad data stops the server.
let data;
try {
  data = loadData();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// The host names this app answers to. Vercel supplies its own.
const hosts = ON_VERCEL
  ? [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean)
  : [`${HOST}:${PORT}`, `localhost:${PORT}`];

const passcode = process.env.DEMO_PASSCODE || "";
const apiKeyLoaded = Boolean(getApiKey());

const app = createApp({
  data,
  callModel: createModelCaller(),
  apiKeyLoaded,
  hosts,
  passcode,
  // The passcode gate is on whenever DEMO_PASSCODE is set. For the demo it is left unset,
  // so the hosted copy is open and the request cap in lib/app.js limits the cost.
  requirePasscode: Boolean(passcode),
});

const onListening = () => {
  console.log(`Answer Desk running on port ${PORT}`);
  console.log(`Loaded ${data.facts.length} facts and ${data.tests.length} test questions.`);
  if (!apiKeyLoaded) console.log("No API key set.");
  if (ON_VERCEL && !passcode) console.log("No DEMO_PASSCODE set. The hosted copy is open to anyone with the link.");
};

if (ON_VERCEL) app.listen(PORT, onListening);
else app.listen(PORT, HOST, onListening);
