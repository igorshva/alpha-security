const statusEl = document.getElementById("status");

async function checkHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    if (data.apiKeyLoaded) {
      statusEl.textContent = "Server is up. API key loaded.";
      statusEl.className = "status ok";
    } else {
      statusEl.textContent = "Server is up. No API key yet. Add it to .env and restart.";
      statusEl.className = "status warn";
    }
  } catch {
    statusEl.textContent = "Server is not responding.";
    statusEl.className = "status warn";
  }
}

checkHealth();
