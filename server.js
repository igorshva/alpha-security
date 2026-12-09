import { loadData } from "./lib/data.js";
import { createApp } from "./lib/app.js";
import { createModelCaller, getApiKey } from "./lib/model.js";

// Local only. Never bind to 0.0.0.0, so nobody else on the network can reach this.
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 3000;

// Check the facts and test files before anything else. Bad data stops the server.
let data;
try {
  data = loadData();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const apiKeyLoaded = Boolean(getApiKey());
const app = createApp({ data, callModel: createModelCaller(), apiKeyLoaded, host: HOST, port: PORT });

app.listen(PORT, HOST, () => {
  console.log(`Answer Desk running at http://${HOST}:${PORT}`);
  console.log(`Loaded ${data.facts.length} facts and ${data.tests.length} test questions.`);
  if (!apiKeyLoaded) {
    console.log("No API key set. Copy .env.example to .env and add your key.");
  }
});
