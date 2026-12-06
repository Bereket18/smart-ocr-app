import { proxyPost } from "./apiProxy";

/** Translation goes through the API proxy, which holds the Translate key. */
export async function translateText(
  text: string,
  targetLanguage: string,
): Promise<string> {
  const response = await proxyPost("/translate", {
    q: text,
    target: targetLanguage,
    format: "text",
  });

  if (!response.ok) {
    throw new Error(`TRANSLATE_ERROR: ${response.status}`);
  }

  const data = await response.json();
  const translated = data.data?.translations?.[0]?.translatedText;

  if (!translated) throw new Error("NO_TRANSLATION_RETURNED");

  return translated;
}
