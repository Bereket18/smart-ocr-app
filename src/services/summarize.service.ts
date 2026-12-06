import { proxyPost } from "./apiProxy";

/**
 * Summarization goes through the API proxy, which holds the Groq key. The
 * Worker builds the model prompt from `{ text }` and forwards Groq's response.
 */
export async function summarizeText(text: string): Promise<string> {
  const response = await proxyPost("/summarize", { text });

  if (!response.ok) {
    throw new Error(`GROQ_ERROR: ${response.status}`);
  }

  const data = await response.json();
  const summary = data.choices?.[0]?.message?.content;

  if (!summary) throw new Error("NO_SUMMARY_RETURNED");

  return summary;
}
