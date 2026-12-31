import { NAME } from "./name.ts";

// What add-ons have to say, on the console and in the name of the engine.

/** Gets what would be written on the console, and how bad it is. */
export type ConsoleFunction = (how: "log" | "warn" | "error", ...words: unknown[]) => void;

let listener: ConsoleFunction | null = null;
/** Has something else than the console hear what this file is told, such as a log on the page. `null` gives it back to the console. */
export function setConsoleFunction(hear: ConsoleFunction | null): void {
  listener = hear;
}
export const getConsoleFunction = (): ConsoleFunction | null => listener;

const say = (how: "log" | "warn" | "error", [what, ...more]: unknown[]): void => {
  // An error keeps its trail when it is handed over as it is.
  const words = typeof what === "string" ? [`${NAME}: ${what}`, ...more] : [`${NAME}:`, what, ...more];
  if (listener) listener(how, ...words);
  else console[how](...words);
};
const told = new Set<string>();

export function log(...words: unknown[]): void {
  say("log", words);
}
export function warn(...words: unknown[]): void {
  say("warn", words);
}
export function error(...words: unknown[]): void {
  say("error", words);
}

/** For what is wrong in every picture: the same words come only once. */
export function warnOnce(...words: unknown[]): void {
  const message = words.join(" ");
  if (told.has(message)) return;
  told.add(message);
  warn(...words);
}
