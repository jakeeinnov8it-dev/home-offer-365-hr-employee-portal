import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/lib/supabase/timed-fetch.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2017,
  },
}).outputText;
const timedFetchModule = { exports: {} };
new Function("module", "exports", compiled)(
  timedFetchModule,
  timedFetchModule.exports,
);
const { createTimedFetch } = timedFetchModule.exports;

test("timed fetch logs only safe endpoint metadata and preserves the response", async () => {
  const entries = [];
  const expectedResponse = new Response(null, { status: 503 });
  const fetcher = async () => expectedResponse;
  const timedFetch = createTimedFetch(fetcher, (entry) => entries.push(entry));
  const response = await timedFetch(
    "https://db.example.test/rest/v1/employees?select=work_email&token=private",
    { method: "HEAD" },
  );

  assert.equal(response, expectedResponse);
  assert.equal(entries.length, 1);
  assert.match(entries[0], /"method":"HEAD"/);
  assert.match(entries[0], /"endpoint":"rest\/employees"/);
  assert.match(entries[0], /"status":503/);
  assert.doesNotMatch(entries[0], /db\.example\.test|work_email|private|\?/);
});

test("timed fetch logs network failures and preserves the rejection", async () => {
  const entries = [];
  const failure = new Error("sensitive request detail");
  const timedFetch = createTimedFetch(
    async () => {
      throw failure;
    },
    (entry) => entries.push(entry),
  );

  await assert.rejects(
    timedFetch("https://db.example.test/auth/v1/user"),
    (error) => error === failure,
  );
  assert.equal(entries.length, 1);
  assert.match(entries[0], /"endpoint":"auth\/user"/);
  assert.match(entries[0], /"status":"network-error"/);
  assert.doesNotMatch(entries[0], /sensitive request detail|db\.example\.test/);
});

test("timed fetch distinguishes aborted requests without swallowing the error", async () => {
  const entries = [];
  const failure = new DOMException("private abort detail", "AbortError");
  const timedFetch = createTimedFetch(
    async () => {
      throw failure;
    },
    (entry) => entries.push(entry),
  );

  await assert.rejects(
    timedFetch("https://db.example.test/rest/v1/employees"),
    {
      name: "AbortError",
    },
  );
  assert.equal(entries.length, 1);
  assert.match(entries[0], /"status":"aborted"/);
  assert.doesNotMatch(entries[0], /private abort detail|db\.example\.test/);
});
