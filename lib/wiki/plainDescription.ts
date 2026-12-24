/**
 * A short description with plain spaces. The server saves it from Wikipedia's API, and the topic page compares that with
 * the one in the article. The two don't space it alike: the article has line breaks, and either can have a no-break
 * space where the other has a plain one. A difference that stays would be looked up each time the topic is opened.
 */
export function plainDescription(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}
