import { randomBytes } from "crypto";
import { ENV } from "./env.js";
import { PROBLEM_TESTS } from "./problems.js";

export const SUPPORTED_LANGUAGES = ["javascript", "python", "java"];
export const MAX_CODE_LENGTH = 20000;

const FILE_EXTENSION = { javascript: "js", python: "py", java: "java" };
const MAX_USER_OUTPUT = 4000;
const MAX_FIELD = 300;

export class ExecutionServiceError extends Error {}

// ---------------------------------------------------------------------------
// harness builders: user code + a generated runner that calls the user's function on every test
// and prints one tagged JSON line per test. The tag is random per run.
// ---------------------------------------------------------------------------

function buildJavaScript(userCode, problem, tag) {
  const inputs = JSON.stringify(problem.cases.map((c) => c.input));
  return `${userCode}

;(() => {
  const __tests = ${inputs};
  for (let __i = 0; __i < __tests.length; __i++) {
    try {
      const __args = __tests[__i];
      let __out = ${problem.fn}(...__args);
      ${problem.mutates ? "__out = __args[0];" : ""}
      console.log(${JSON.stringify(tag)} + " " + __i + " " + JSON.stringify({ ok: true, actual: __out === undefined ? null : __out }));
    } catch (__e) {
      console.log(${JSON.stringify(tag)} + " " + __i + " " + JSON.stringify({ ok: false, error: String((__e && __e.message) || __e) }));
    }
  }
})();
`;
}

function buildPython(userCode, problem, tag) {
  const inputs = JSON.stringify(JSON.stringify(problem.cases.map((c) => c.input)));
  return `${userCode}

import json as __json
__tests = __json.loads(${inputs})
for __i, __args in enumerate(__tests):
    try:
        __out = ${problem.fn}(*__args)
        ${problem.mutates ? "__out = __args[0]" : ""}
        print(${JSON.stringify(tag)} + " " + str(__i) + " " + __json.dumps({"ok": True, "actual": __out}))
    except BaseException as __e:
        print(${JSON.stringify(tag)} + " " + str(__i) + " " + __json.dumps({"ok": False, "error": repr(__e)}))
`;
}

const JAVA_IMPORT = /^[ \t]*import\s+(?:static\s+)?[\w.]+(?:\.\*)?\s*;[ \t]*\r?$/gm;

function buildJava(userCode, problem, tag) {
  // `java File.java` runs the FIRST top-level class of the file, so the runner class goes first
  // and every import (the user's included) is hoisted above it.
  const imports = new Set(["import java.util.*;"]);
  const body = userCode.replace(JAVA_IMPORT, (line) => {
    imports.add(line.trim());
    return "";
  });

  const calls = problem.cases
    .map((c, i) => `    t(${i}, () -> { ${problem.java(c.input)} });`)
    .join("\n");

  return `${[...imports].join("\n")}

class Main {
  interface Case { String run() throws Throwable; }
  static final String TAG = ${JSON.stringify(tag)};

  static String quote(String s) {
    StringBuilder b = new StringBuilder("\\"");
    for (char c : s.toCharArray()) {
      if (c == '"') b.append("\\\\\\"");
      else if (c == '\\\\') b.append("\\\\\\\\");
      else if (c == '\\n') b.append("\\\\n");
      else if (c == '\\r') b.append("\\\\r");
      else if (c == '\\t') b.append("\\\\t");
      else if (c < 32) b.append(String.format("\\\\u%04x", (int) c));
      else b.append(c);
    }
    return b.append("\\"").toString();
  }

  static int[] ints(String json) {
    String t = json.trim();
    t = t.substring(1, t.length() - 1).trim();
    if (t.isEmpty()) return new int[0];
    String[] p = t.split(",");
    int[] r = new int[p.length];
    for (int i = 0; i < p.length; i++) r[i] = Integer.parseInt(p[i].trim());
    return r;
  }

  static char[] chars(String json) {
    java.util.List<Character> out = new java.util.ArrayList<>();
    for (int i = 0; i < json.length(); i++) {
      if (json.charAt(i) == '"') {
        int j = i + 1;
        char c = json.charAt(j);
        if (c == '\\\\') { j++; c = json.charAt(j); }
        out.add(c);
        i = j + 1;
      }
    }
    char[] r = new char[out.size()];
    for (int i = 0; i < r.length; i++) r[i] = out.get(i);
    return r;
  }

  static String j(int[] a) { return java.util.Arrays.toString(a).replace(" ", ""); }
  static String j(int v) { return String.valueOf(v); }
  static String j(boolean v) { return String.valueOf(v); }
  static String j(char[] a) {
    StringBuilder b = new StringBuilder("[");
    for (int i = 0; i < a.length; i++) {
      if (i > 0) b.append(",");
      b.append(quote(String.valueOf(a[i])));
    }
    return b.append("]").toString();
  }

  static void t(int i, Case c) {
    try {
      System.out.println(TAG + " " + i + " {\\"ok\\":true,\\"actual\\":" + c.run() + "}");
    } catch (Throwable e) {
      System.out.println(TAG + " " + i + " {\\"ok\\":false,\\"error\\":" + quote(String.valueOf(e)) + "}");
    }
  }

  public static void main(String[] args) {
${calls}
  }
}

${body}
`;
}

const BUILDERS = { javascript: buildJavaScript, python: buildPython, java: buildJava };

// exported for tests
export function buildProgram(problemId, language, userCode, tag) {
  return BUILDERS[language](userCode, PROBLEM_TESTS[problemId], tag);
}

// ---------------------------------------------------------------------------
// Piston client (sandboxed execution lives in the Piston service)
// ---------------------------------------------------------------------------

async function runInPiston(language, source) {
  const headers = { "Content-Type": "application/json" };
  if (ENV.PISTON_API_KEY) headers.Authorization = ENV.PISTON_API_KEY;

  const body = {
    language,
    version: "*",
    files: [{ name: `main.${FILE_EXTENSION[language]}`, content: source }],
  };
  if (ENV.PISTON_RUN_TIMEOUT_MS) body.run_timeout = Number(ENV.PISTON_RUN_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${ENV.PISTON_URL}/execute`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    throw new ExecutionServiceError(`Code execution service is unreachable (${error.name})`);
  }

  if (!response.ok) {
    throw new ExecutionServiceError(`Code execution service returned HTTP ${response.status}`);
  }

  return response.json();
}

// startup check: tells you early if the sandbox is down or a language is missing
export async function checkExecutionService() {
  try {
    const headers = ENV.PISTON_API_KEY ? { Authorization: ENV.PISTON_API_KEY } : {};
    const response = await fetch(`${ENV.PISTON_URL}/runtimes`, { headers, signal: AbortSignal.timeout(5000) });

    if (!response.ok) {
      console.warn(`⚠️  Code execution service answered HTTP ${response.status} (${ENV.PISTON_URL})`);
      return;
    }

    const runtimes = await response.json();
    const available = new Set(runtimes.flatMap((r) => [r.language, ...(r.aliases || [])]));
    const missing = SUPPORTED_LANGUAGES.filter((language) => !available.has(language));

    if (missing.length) {
      console.warn(`⚠️  Sandbox is up but these runtimes are missing: ${missing.join(", ")}. Run: node scripts/install-runtimes.js`);
    } else {
      console.log("Code execution sandbox is ready:", ENV.PISTON_URL);
    }
  } catch (error) {
    console.warn(`⚠️  Code execution sandbox is unreachable at ${ENV.PISTON_URL} (${error.message}). Start it with: docker compose up -d`);
  }
}

// ---------------------------------------------------------------------------
// result evaluation
// ---------------------------------------------------------------------------

const clip = (text, max = MAX_FIELD) => (text.length > max ? `${text.slice(0, max)}…` : text);

function normalize(value, compare) {
  if (compare === "unordered" && Array.isArray(value)) {
    return JSON.stringify([...value].sort((a, b) => a - b));
  }
  return JSON.stringify(value);
}

function parseResults(stdout, tag) {
  const results = new Map();
  const userLines = [];

  for (const line of stdout.split("\n")) {
    if (line.startsWith(`${tag} `)) {
      const rest = line.slice(tag.length + 1);
      const space = rest.indexOf(" ");
      try {
        results.set(Number(rest.slice(0, space)), JSON.parse(rest.slice(space + 1)));
      } catch {
        // ignore malformed lines
      }
    } else {
      userLines.push(line);
    }
  }

  return { results, userOutput: userLines.join("\n").trim() };
}

export async function runProblemTests({ problemId, language, code }) {
  const problem = PROBLEM_TESTS[problemId];
  const tag = `__TIQ_${randomBytes(12).toString("hex")}__`;

  const data = await runInPiston(language, buildProgram(problemId, language, code, tag));

  const compileStage = data.compile || {};
  const run = data.run || {};
  const stdout = run.stdout ?? run.output ?? "";
  const stderr = (compileStage.stderr || "") + (run.stderr || "");

  const { results, userOutput } = parseResults(stdout, tag);

  // nothing came back: compile error, syntax error, crash or time limit
  if (results.size === 0) {
    const timedOut = run.signal === "SIGKILL";
    return {
      status: "error",
      success: false,
      passed: 0,
      total: problem.cases.length,
      tests: [],
      output: clip(userOutput, MAX_USER_OUTPUT),
      error: timedOut
        ? "Time limit exceeded (or the program was killed)."
        : clip(stderr.trim() || "The program produced no test results.", MAX_USER_OUTPUT),
    };
  }

  let passed = 0;
  const tests = problem.cases.map((c, index) => {
    const got = results.get(index);
    let ok = false;
    let actual = "";
    let error = "";

    if (!got) {
      error = "No result for this test (crashed or timed out before reaching it).";
    } else if (!got.ok) {
      error = got.error;
    } else {
      actual = JSON.stringify(got.actual);
      ok = normalize(got.actual, problem.compare) === normalize(c.expected, problem.compare);
    }

    if (ok) passed++;

    // hidden tests reveal nothing but pass/fail
    if (c.hidden) return { index, hidden: true, passed: ok };

    return {
      index,
      hidden: false,
      passed: ok,
      input: clip(c.input.map((arg) => JSON.stringify(arg)).join(", ")),
      expected: clip(JSON.stringify(c.expected)),
      actual: clip(actual),
      error: clip(error),
    };
  });

  const allPassed = passed === problem.cases.length;

  return {
    status: allPassed ? "passed" : "failed",
    success: allPassed,
    passed,
    total: problem.cases.length,
    tests,
    output: clip(userOutput, MAX_USER_OUTPUT),
    error: allPassed ? "" : clip(stderr.trim(), MAX_USER_OUTPUT),
  };
}
