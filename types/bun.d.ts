/**
 * What the tools and the tests use of Bun, of its test runner and of Node's modules, written down by hand: enough for `bun check`,
 * without a package of types. A test that needs one more thing adds a line here. The engine runs in a browser and touches none of it.
 */

declare module "bun:test" {
  type Options = number | { timeout?: number; retry?: number; repeats?: number };
  type Body = () => unknown;
  // `any` for the parameters: it is the only way to say "a function, whatever it takes".
  type AnyFunction = (...args: any[]) => any;

  /** The body must not name more parameters than a row has entries: the next one would be a `done` that Bun waits for. */
  interface Each {
    // `[...Row]` takes away the `readonly` that rows have in a table `as const`.
    <Row extends readonly [unknown, ...unknown[]]>(table: readonly Row[]): (name: string, body: (...row: [...Row]) => unknown, options?: Options) => void;
    <Row extends readonly unknown[]>(table: readonly Row[]): (name: string, body: (...row: [...Row]) => unknown, options?: Options) => void;
    <Row>(table: readonly Row[]): (name: string, body: (row: Row) => unknown, options?: Options) => void;
  }

  interface Test {
    (name: string, body: Body, options?: Options): void;
    readonly only: Test;
    readonly skip: Test;
    readonly concurrent: Test;
    readonly each: Each;
    todo(name: string, body?: Body, options?: Options): void;
    if(condition: unknown): Test;
    skipIf(condition: unknown): Test;
  }

  /** `Result` is `void`, or a promise after `resolves` and `rejects`. */
  interface Matchers<Result = void> {
    readonly not: Matchers<Result>;
    readonly resolves: Matchers<Promise<void>>;
    readonly rejects: Matchers<Promise<void>>;

    toBe(expected: unknown): Result;
    toEqual(expected: unknown): Result;
    toStrictEqual(expected: unknown): Result;
    toMatchObject(expected: object): Result;
    toBeInstanceOf(kind: unknown): Result;
    toBeTypeOf(type: "bigint" | "boolean" | "function" | "number" | "object" | "string" | "symbol" | "undefined"): Result;

    toBeTruthy(): Result;
    toBeFalsy(): Result;
    toBeTrue(): Result;
    toBeFalse(): Result;
    toBeNull(): Result;
    toBeUndefined(): Result;
    toBeDefined(): Result;

    toBeNaN(): Result;
    toBeFinite(): Result;
    toBeInteger(): Result;
    toBeCloseTo(expected: number, digits?: number): Result;
    toBeGreaterThan(expected: number | bigint): Result;
    toBeGreaterThanOrEqual(expected: number | bigint): Result;
    toBeLessThan(expected: number | bigint): Result;
    toBeLessThanOrEqual(expected: number | bigint): Result;
    /** From `start` up to `end`, which itself is too much. */
    toBeWithin(start: number, end: number): Result;

    toBeEmpty(): Result;
    toHaveLength(length: number): Result;
    toHaveProperty(path: string | number | readonly (string | number)[], value?: unknown): Result;
    toContain(item: unknown): Result;
    toContainEqual(item: unknown): Result;
    toMatch(pattern: string | RegExp): Result;
    toStartWith(text: string): Result;
    toEndWith(text: string): Result;

    toThrow(expected?: unknown): Result;
    toHaveBeenCalled(): Result;
    toHaveBeenCalledOnce(): Result;
    toHaveBeenCalledTimes(times: number): Result;
    toHaveBeenCalledWith(...args: unknown[]): Result;
    toHaveBeenLastCalledWith(...args: unknown[]): Result;
  }

  interface Expect {
    (actual: unknown, message?: string): Matchers;
    assertions(count: number): void;

    // Stand-ins inside an expected value. They are `any`, because they take the place of a value of any type.
    any(kind: unknown): any;
    anything(): any;
    arrayContaining(items: readonly unknown[]): any;
    closeTo(value: number, digits?: number): any;
    objectContaining(part: object): any;
    stringContaining(text: string): any;
    stringMatching(pattern: string | RegExp): any;
  }

  interface Mock<T extends AnyFunction> {
    (...args: Parameters<T>): ReturnType<T>;
    readonly mock: {
      readonly calls: Parameters<T>[];
      readonly lastCall?: Parameters<T>;
    };
    mockImplementation(body: T): this;
    mockReturnValue(value: ReturnType<T>): this;
    mockClear(): this;
    mockRestore(): void;
  }

  export const test: Test;
  export const it: Test;
  export const describe: Test;
  export const expect: Expect;
  export function beforeAll(body: Body, options?: Options): void;
  export function afterAll(body: Body, options?: Options): void;
  export function beforeEach(body: Body, options?: Options): void;
  export function afterEach(body: Body, options?: Options): void;
  export const mock: {
    <T extends AnyFunction>(body?: T): Mock<T>;
    module(path: string, exports: () => unknown): void | Promise<void>;
    restore(): void;
  };
  export function spyOn<T extends object, K extends keyof T>(owner: T, method: K): Mock<Extract<T[K], AnyFunction>>;
  export type { Mock };
}

declare module "bun" {
  type Bytes = ArrayBuffer | Uint8Array<ArrayBuffer>;

  interface BunFile extends Blob {
    exists(): Promise<boolean>;
    json(): Promise<any>; // as `Response.json()`
  }

  interface BuildMessage {
    readonly level: "error" | "warn" | "info" | "debug" | "verbose";
    readonly message: string;
    readonly position: { file: string; line: number; column: number; lineText: string } | null;
  }

  interface BuildArtifact extends Blob {
    readonly path: string;
    readonly kind: "entry-point" | "chunk" | "asset" | "sourcemap" | "bytecode" | "declaration" | "aot-source";
  }

  interface BuildOutput {
    readonly success: boolean;
    readonly outputs: BuildArtifact[];
    readonly logs: BuildMessage[];
  }

  interface BuildConfig {
    entrypoints: string[];
    /** Where the files go. Without it they are only handed back. */
    outdir?: string;
    root?: string;
    target?: "browser" | "bun" | "node";
    sourcemap?: "none" | "linked" | "inline" | "external";
    /** What several entry points share goes into files of its own. */
    splitting?: boolean;
    minify?: boolean | { whitespace?: boolean; syntax?: boolean; identifiers?: boolean };
    naming?: string;
    external?: string[];
    banner?: string;
    plugins?: BunPlugin[];
    /** Files that are not on the disk, by their paths. */
    files?: Record<string, string>;
    /** Type declarations beside the output, one for each source file. */
    dts?: boolean;
    /** Whether a failed build throws. True when left out. */
    throw?: boolean;
  }

  interface BunPlugin {
    name: string;
    setup(build: {
      onResolve(
        filter: { filter: RegExp },
        answer: (question: { path: string; importer: string }) => { path: string; external?: boolean } | undefined,
      ): unknown;
      onLoad(filter: { filter: RegExp }, answer: (file: { path: string }) => { contents: string; loader: "ts" } | undefined): unknown;
    }): void;
  }

  interface SpawnOptions {
    cwd?: string;
    env?: Record<string, string | undefined>;
    stdout?: "pipe" | "inherit" | "ignore";
    stderr?: "pipe" | "inherit" | "ignore";
  }

  interface ServerSocket<Data> {
    readonly data: Data;
    subscribe(topic: string): void;
  }

  interface Server<Data = undefined> {
    readonly port: number;
    readonly url: URL;
    upgrade(request: Request, options?: { data?: Data }): boolean;
    publish(topic: string, message: string | Bytes): number;
    stop(closeConnections?: boolean): Promise<void>;
  }

  interface ServeOptions<Data = undefined> {
    port?: number;
    hostname?: string;
    /** Seconds without a word after which a connection is closed. */
    idleTimeout?: number;
    maxRequestBodySize?: number;
    fetch(request: Request, server: Server<Data>): Response | undefined | Promise<Response | undefined>;
    error?(error: Error): Response | Promise<Response>;
    websocket?: { open?(socket: ServerSocket<Data>): void; message(socket: ServerSocket<Data>, message: string | Uint8Array): void };
  }

  export class Glob {
    constructor(pattern: string);
    scanSync(folder?: string): IterableIterator<string>;
  }

  export class Transpiler {
    constructor(options?: { loader?: "js" | "jsx" | "ts" | "tsx" });
    scanImports(code: string): { readonly path: string }[];
  }

  /** A page in a browser that nobody sees. */
  export class WebView {
    constructor(options: { width?: number; height?: number; backend: { type: "chrome"; url: false; argv?: string[] } });
    navigate(url: string): Promise<void>;
    /** Takes one expression and waits for its promise. */
    evaluate<T>(script: string): Promise<T>;
    close(): void;
  }

  export function build(options: BuildConfig): Promise<BuildOutput>;
  export function file(path: string): BunFile;
  export function gzipSync(data: string | Bytes, options?: { level?: number }): Uint8Array<ArrayBuffer>;
  export function hash(data: string | Bytes): bigint;
  export function serve<Data = undefined>(options: ServeOptions<Data>): Server<Data>;
  export function sleep(milliseconds: number): Promise<void>;
  /** The output is only there when its option is "pipe", which is what `stdout` is by itself. */
  export function spawn(
    command: string[],
    options?: SpawnOptions,
  ): { readonly exited: Promise<number>; readonly stdout: { text(): Promise<string> }; readonly stderr: { text(): Promise<string> }; kill(): void };
  export function spawnSync(command: string[], options?: SpawnOptions): { readonly exitCode: number; readonly stdout: Buffer; readonly stderr: Buffer };
  export function write(path: string, data: string | Bytes | Blob): Promise<number>;
  export type { BuildOutput, BunPlugin, ServeOptions, Server };
}

declare const Bun: typeof import("bun");

interface ImportMeta {
  /** The folder of this file. */
  readonly dir: string;
  /** Whether this file is the one that was started. */
  readonly main: boolean;
}

declare const process: {
  readonly argv: string[];
  readonly env: Record<string, string | undefined>;
  readonly execPath: string;
  exit(code?: number): never;
};

interface Buffer extends Uint8Array<ArrayBuffer> {
  toString(encoding?: "utf8" | "hex" | "base64"): string;
}

declare module "node:fs" {
  interface Stats {
    readonly size: number;
    readonly mtimeMs: number;
    isDirectory(): boolean;
  }

  export function cpSync(from: string, to: string, options?: { recursive?: boolean; filter?: (from: string) => boolean }): void;
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined;
  export function mkdtempSync(prefix: string): string;
  export function readFileSync(path: string): Buffer;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readdirSync(path: string, options?: { recursive?: boolean }): string[];
  export function readdirSync(path: string, options: { withFileTypes: true }): { readonly name: string; isDirectory(): boolean }[];
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function statSync(path: string): Stats;
  export function statSync(path: string, options: { throwIfNoEntry: false }): Stats | undefined;
  export function watch(path: string, options: { recursive?: boolean }, listener: (event: string, file: string | null) => void): { close(): void };
  export function writeFileSync(path: string, data: string | ArrayBufferView): void;
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:path" {
  export function basename(path: string, ending?: string): string;
  export function dirname(path: string): string;
  export function extname(path: string): string;
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...parts: string[]): string;
}
