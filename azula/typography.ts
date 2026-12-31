/** What is typed with a straight apostrophe is shown with a proper one. */
export const proper = (text: string): string => text.replaceAll("'", "’");

/** A clause as it stands in running text: on one line, and the sign it ends with by itself, because that one has a colour of its own. */
export function running(clause: string): { words: string; end: string } {
  const text = proper(clause).replaceAll("\n", " ").replaceAll("*", "");
  const end = /[.,?!]$/.test(text) ? text.slice(-1) : "";
  return { words: end ? text.slice(0, -1) : text, end };
}
