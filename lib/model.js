import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";

// The key is read on the server only. Either variable name works.
export function getApiKey() {
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_KEY || "";
}

export class ModelError extends Error {}

// Returns the parsed JSON draft, or null if the model gave nothing usable.
// A null draft becomes the fixed refusal in checkDraft.
export function createModelCaller() {
  const apiKey = getApiKey();
  if (!apiKey) {
    return async () => {
      throw new ModelError("No API key is set on the server");
    };
  }
  const client = new Anthropic({ apiKey });

  return async function callModel({ system, user, schema }) {
    let response;
    try {
      response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort: "low", format: { type: "json_schema", schema } },
        // If a safety classifier declines the request, the API retries on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new ModelError("The API key was rejected");
      if (err instanceof Anthropic.RateLimitError) throw new ModelError("Rate limited. Try again in a moment");
      if (err instanceof Anthropic.APIConnectionError) throw new ModelError("Could not reach the Claude API");
      if (err instanceof Anthropic.APIError) throw new ModelError(`The Claude API returned an error (${err.status})`);
      throw err;
    }

    if (response.stop_reason !== "end_turn") return null;
    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock) return null;
    try {
      return JSON.parse(textBlock.text);
    } catch {
      return null;
    }
  };
}
