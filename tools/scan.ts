/** Reads source text far enough to say what a file reaches for: which modules it imports and which addresses it loads. */

export interface Token {
  /** `text` stands in quotes; `block` is a run of text between backticks, up to the next `${`; `pattern` is a regular expression. */
  kind: "word" | "mark" | "text" | "block" | "comment" | "pattern";
  text: string;
  /** Where `text` begins in the source. */
  at: number;
}

const SPACE = /\s+/y;
const COMMENT = /\/\/[^\n]*|\/\*[^]*?\*\/|(?<![^])#![^\n]*/y;
const WORD = /[\p{L}\p{N}$_#][\p{L}\p{N}\p{M}\p{Pc}$.]*/uy;
const QUOTED = /"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'/y;
const BLOCK = /(?:\\[^]|\$(?!\{)|[^\\`$])*/y;
const PATTERN = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
/** Words that a value follows. After any other word a slash divides. */
const LEADS = new Set("return typeof instanceof in of new delete void throw case do else await yield".split(" "));

/** Whether a slash divides after these tokens: a value ends there, perhaps with the `!` that TypeScript allows behind one. */
function endsInValue(before: Token[]): boolean {
  const said = before.slice(-6).filter((t) => t.kind !== "comment");
  if (said.at(-1)?.text === "!") said.pop();
  const last = said.at(-1);
  if (!last) return false;
  if (last.kind === "word") return !LEADS.has(last.text) || said.at(-2)?.text === ".";
  return last.kind !== "mark" || last.text === ")" || last.text === "]";
}

export function tokens(source: string): Token[] {
  const out: Token[] = [];
  /** How many braces are open inside each `${` around us. */
  const open: number[] = [];
  let at = 0;
  const take = (shape: RegExp): string => {
    shape.lastIndex = at;
    const found = shape.exec(source)?.[0] ?? "";
    at += found.length;
    return found;
  };
  const add = (kind: Token["kind"], text: string, from: number) => out.push({ kind, text, at: from });
  const block = () => {
    const from = at;
    add("block", take(BLOCK), from);
    if (source[at] === "$") open.push(0);
    at += source[at] === "$" ? 2 : 1;
  };
  while (at < source.length) {
    const from = at;
    const c = source[at]!;
    let text: string;
    if (take(SPACE)) continue;
    if ((text = take(COMMENT))) add("comment", text, from);
    else if ((text = take(QUOTED))) add("text", text.slice(1, -1), from + 1);
    else if (c === "`") {
      at++;
      block();
    } else if (c === "}" && open.at(-1) === 0) {
      open.pop();
      at++;
      block();
    } else if (c === "/" && !endsInValue(out) && (text = take(PATTERN))) add("pattern", text, from);
    else if ((text = take(WORD))) {
      // `a.b` is three tokens, `1.5` is one.
      if (!/^\d/.test(text)) text = text.split(".")[0]!;
      at = from + text.length;
      add("word", text, from);
    } else {
      if (c === "{" && open.length) open[open.length - 1]!++;
      if (c === "}" && open.length) open[open.length - 1]!--;
      at++;
      add("mark", c, from);
    }
  }
  return out;
}

const blank = (text: string) => text.replace(/[^\n]/g, " ");
/** Comments of the languages that live between backticks: shaders, styles and pages. The slashes of an address are none. */
const INNER = /\/\*[^]*?\*\/|<!--[^]*?-->|(?<![:"'(=\\])\/\/[^\n]*/g;
export const isScript = (path: string) => /\.[cm]?[jt]s$/.test(path);
const lineAt = (text: string, at: number) => text.slice(0, at).split("\n").length;

/** The same text with a space in place of every character of a comment, so that lines and places stay what they are. */
export function bare(path: string, source: string): string {
  if (path.endsWith(".css")) return source.replace(/\/\*[^]*?\*\//g, blank);
  if (path.endsWith(".html")) {
    const page = source.replace(/<!--[^]*?-->/g, blank);
    return page.replace(/(<(script|style)\b[^>]*>)([^]*?)(<\/\2>)/gi, (_, head: string, kind: string, text: string, tail: string) => {
      return head + bare(kind.toLowerCase() === "script" ? "x.js" : "x.css", text) + tail;
    });
  }
  if (!isScript(path)) return source;
  let out = "";
  let last = 0;
  for (const { kind, text, at } of tokens(source)) {
    if (kind !== "comment" && !(kind === "block" && text.includes("\n"))) continue;
    out += source.slice(last, at) + (kind === "comment" ? blank(text) : text.replace(INNER, blank));
    last = at + text.length;
  }
  return out + source.slice(last);
}

export interface Reach {
  /** A `module` is tied in by the rules of modules; an `address` is loaded by the browser while the page runs. */
  kind: "module" | "address";
  /** What stands in the quotes; null when it is only worked out while the program runs. */
  to: string | null;
  line: number;
}

/** Names that load the address they are given first. */
const LOADERS = new Set(["fetch", "Request", "WebSocket", "EventSource", "importScripts", "addModule", "sendBeacon"]);

function inScript(plain: string): Reach[] {
  const out: Reach[] = [];
  const code = tokens(plain);
  /** The text in quotes at a place, or null when something else stands there. */
  const said = (i: number) => (code[i]?.kind === "text" || code[i]?.kind === "block" ? code[i]!.text : null);
  const stands = (i: number, ...marks: string[]) => marks.every((mark, n) => said(i + n) === null && code[i + n]?.text === mark);
  code.forEach(({ kind, text, at }, i) => {
    if (kind !== "word") return;
    const add = (what: Reach["kind"], to: string | null) => out.push({ kind: what, to, line: lineAt(plain, at) });
    const member = stands(i - 1, ".");
    const given = stands(i + 1, "(") ? said(i + 2) : null;
    if ((text === "from" || text === "import") && !member && said(i + 1) !== null) add("module", said(i + 1));
    else if ((text === "import" || text === "require") && !member && stands(i + 1, "(")) add("module", given);
    else if (text === "resolve" && stands(i + 1, "(") && (stands(i - 4, "import", ".", "meta") || stands(i - 2, "require"))) add("module", given);
    else if (given === null) return;
    else if (text === "Worker" || text === "SharedWorker" || (text === "URL" && stands(i + 3, ",", "import"))) add("module", given);
    else if (LOADERS.has(text)) add("address", given);
    else if (text === "open" && member && said(i + 4) !== null) add("address", said(i + 4));
  });
  return out;
}

/** Everything a file asks for by a fixed name: imports of every kind, workers, `fetch`, `url(…)`, `src` and `href`. */
export function reaches(path: string, source: string): Reach[] {
  const plain = bare(path, source);
  const out: Reach[] = isScript(path) ? inScript(plain) : [];
  const find = (text: string, shape: RegExp, kind: Reach["kind"] = "address") => {
    for (const m of text.matchAll(shape)) out.push({ kind, to: m[2]!, line: lineAt(text, m.index) });
  };
  find(plain, /\burl\(\s*(["']?)([^"')\s$]+)\1\s*\)/g);
  find(plain, /@import\s+(["'])(.+?)\1/g);
  // This one is a comment to everybody but the type checker.
  if (isScript(path)) find(source, /^\/\/\/\s*<reference\s+(?:types|path)\s*=\s*(["'])(.*?)\1/gm, "module");
  if (path.endsWith(".html")) {
    find(plain, /\s(?:src|href|srcset|poster|data|action)\s*=\s*(["'])(.*?)\1/gi);
    for (const m of plain.matchAll(/(?<=<script\b[^>]*>)[^]*?(?=<\/script>)/gi)) {
      for (const r of inScript(m[0])) out.push({ ...r, line: r.line + lineAt(plain, m.index) - 1 });
    }
  }
  return out;
}

/** Fixed names that look like addresses and are never looked up. */
const NAMES = new Set(["http://www.w3.org/2000/svg", "http://www.w3.org/1999/xhtml", "http://www.w3.org/1999/xlink"]);
const THIS_COMPUTER = /^\w+:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?![\w.-])/;
/** An address with its protocol, one without, and a place on a disk. */
const FAR = /\b(?:https?|wss?|ftp|file):\/\/[^\s"'`<>)\\]*|(?<=["'`(=]\s*)\/\/[\w-]+(?:\.[\w-]+)+[^\s"'`<>)]*|(?<=["'`])[a-z]:(?:\/|\\\\)[^"'`]*/gi;

/** What leads out of the project in a file, outside its comments: addresses on the internet and places on the disk of one computer. */
export function addresses(path: string, source: string): { to: string; line: number }[] {
  const plain = bare(path, source);
  return [...plain.matchAll(FAR)].filter(([to]) => !NAMES.has(to) && !THIS_COMPUTER.test(to)).map((m) => ({ to: m[0], line: lineAt(plain, m.index) }));
}
