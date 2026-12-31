/** The reader of source text, which the proof of zero dependencies and the build rest on. */
import { expect, test } from "bun:test";
import { addresses, bare, reaches, tokens } from "../tools/scan.ts";

const kinds = (source: string) => tokens(source).map((t) => `${t.kind} ${t.text}`);

test("text, comments, words and marks are told apart", () => {
  expect(kinds(`const a = "x // y"; // z`)).toEqual(["word const", "word a", "mark =", "text x // y", "mark ;", "comment // z"]);
  expect(kinds(`'it\\'s' /* a\nb */ 1.5 a.b #c`)).toEqual(["text it\\'s", "comment /* a\nb */", "word 1.5", "word a", "mark .", "word b", "word #c"]);
  expect(kinds("#!/usr/bin/env bun\nrun")).toEqual(["comment #!/usr/bin/env bun", "word run"]);
});

test("text between backticks may hold code, which may hold text between backticks", () => {
  expect(kinds("`a ${ { b: `c ${d} e` } } $ f`")).toEqual(["block a ", "mark {", "word b", "mark :", "block c ", "word d", "block  e", "mark }", "block  $ f"]);
});

test.each([
  ["a / b / c", 0],
  ["(a + b) / 2 / c", 0],
  ["list[i]! / 2 / c", 0],
  ["a.of / 2 / c", 0],
  ["return /a/g", 1],
  ["x = /[/]/", 1],
  ["!/a/.test(b)", 1],
  ["f(/\\//, /b/)", 2],
])("a slash divides or begins a pattern: %s", (source, count) => {
  expect(tokens(source).filter((t) => t.kind === "pattern")).toHaveLength(count);
});

test("comments go, and everything else stays where it is", () => {
  const source = 'a(); // one\n/* two\nthree */ b("// four");\nconst shader = `\n  // five\n  x /* six */ y\n  "//seven" x://eight`;';
  const plain = bare("a.ts", source);
  expect(plain).toHaveLength(source.length);
  expect(plain).not.toMatch(/one|two|three|five|six/);
  for (const word of ["b(", "// four", "x ", " y\n", '"//seven"', "://eight"]) expect(plain.indexOf(word)).toBe(source.indexOf(word));
  expect(bare("a.css", "a /* b */ c")).toBe("a         c");
  expect(bare("a.html", "<p>// a</p><!-- b --><script>c // d\n</script>")).toBe("<p>// a</p>          <script>c     \n</script>");
});

test("what a file reaches for is found with its line", () => {
  const script =
    'import a from "./a.ts";\n\nexport * from "./b.ts";\nconst c = await import(name);\nfetch("d.json");\nrequest.open("GET", "e.json");\nnew Worker("./f.ts");';
  expect(reaches("x.ts", script)).toEqual([
    { kind: "module", to: "./a.ts", line: 1 },
    { kind: "module", to: "./b.ts", line: 3 },
    { kind: "module", to: null, line: 4 },
    { kind: "address", to: "d.json", line: 5 },
    { kind: "address", to: "e.json", line: 6 },
    { kind: "module", to: "./f.ts", line: 7 },
  ]);
  expect(reaches("x.html", '<img src="a.png">\n<script>\nimport "./b.js";\n</script>\n<style>\nc { background: url(d.png) }\n</style>')).toEqual([
    { kind: "address", to: "d.png", line: 6 },
    { kind: "address", to: "a.png", line: 1 },
    { kind: "module", to: "./b.js", line: 3 },
  ]);
  expect(reaches("x.ts", 'list.from("a"); thing.import("b"); const from = "c"; type T = { import: "d" };')).toEqual([]);
});

test("addresses on the internet and places on a disk are found, a server on this computer is not", () => {
  const far = ["https:", "", "example.com", "a"].join("/");
  expect(addresses("x.ts", `one("${far}");\n// ${far}\ntwo("http://localhost:4300/a", "ws://127.0.0.1/a");`)).toEqual([{ to: far, line: 1 }]);
  expect(addresses("x.ts", `three("${far.slice(6)}")`)).toEqual([{ to: far.slice(6), line: 1 }]);
  const disk = ["C:", "models", "a.glb"];
  const code = `\nfour("${disk.join("/")}", '${disk.join("\\\\")}', "a:b", ${String.raw`'x:\n'`});`;
  expect(addresses("x.ts", code)).toEqual([
    { to: disk.join("/"), line: 2 },
    { to: disk.join("\\\\"), line: 2 },
  ]);
});
