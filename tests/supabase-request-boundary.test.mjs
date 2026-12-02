import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function serverModule(dependencies, nodeEnv = process.env.NODE_ENV) {
  const source = readFileSync(
    new URL("../src/lib/supabase/server.ts", import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2017,
    },
  }).outputText;
  const output = { exports: {} };
  new Function("require", "module", "exports", "process", compiled)(
    (id) => {
      if (id === "react") return { cache: (fn) => fn };
      if (id === "./timed-fetch")
        return { createTimedFetch: (fetcher) => fetcher };
      if (!(id in dependencies)) throw Error(`Unexpected dependency: ${id}`);
      return dependencies[id];
    },
    output,
    output.exports,
    { env: { NODE_ENV: nodeEnv } },
  );
  return output.exports;
}

test("auth clock reads and cookie access wait until a real request is available", async () => {
  let acceptRequest;
  const request = new Promise((resolve) => {
    acceptRequest = resolve;
  });
  const events = [];
  const client = { auth: {} };
  const { createClient } = serverModule({
    "server-only": {},
    "next/server": {
      connection: () => {
        events.push("wait-for-request");
        return request;
      },
    },
    "next/headers": {
      cookies: async () => {
        events.push("cookies");
        return { getAll: () => [], set: () => {} };
      },
    },
    "./config": {
      getSupabaseConfig: () => ({
        url: "https://auth.example.test",
        publishableKey: "test-key",
      }),
    },
    "@supabase/ssr": {
      createServerClient: () => {
        events.push("auth-clock-read");
        Date.now();
        return client;
      },
    },
  });
  const pending = createClient();
  await Promise.resolve();
  assert.deepEqual(events, ["wait-for-request"]);
  acceptRequest();
  assert.equal(await pending, client);
  assert.deepEqual(events, ["wait-for-request", "cookies", "auth-clock-read"]);
});

test("request-bound client keeps cookie reads/writes and read-only component handling", async () => {
  const writes = [];
  let adapter;
  let readOnly = false;
  const cookie = {
    name: "test-session",
    value: "fixture",
    options: { httpOnly: true },
  };
  const { createClient } = serverModule({
    "server-only": {},
    "next/server": { connection: async () => {} },
    "next/headers": {
      cookies: async () => ({
        getAll: () => [cookie],
        set: (...args) => {
          if (readOnly) throw Error("Server Component cookie store");
          writes.push(args);
        },
      }),
    },
    "./config": {
      getSupabaseConfig: () => ({
        url: "https://auth.example.test",
        publishableKey: "test-key",
      }),
    },
    "@supabase/ssr": {
      createServerClient: (_url, _key, options) => {
        adapter = options.cookies;
        return {};
      },
    },
  });
  await createClient();
  assert.deepEqual(adapter.getAll(), [cookie]);
  adapter.setAll([cookie]);
  assert.deepEqual(writes, [[cookie.name, cookie.value, cookie.options]]);
  readOnly = true;
  assert.doesNotThrow(() => adapter.setAll([cookie]));
});

test("production client leaves Supabase's default fetch implementation unchanged", async () => {
  let clientOptions;
  const { createClient } = serverModule(
    {
      "server-only": {},
      "next/server": { connection: async () => {} },
      "next/headers": {
        cookies: async () => ({ getAll: () => [], set: () => {} }),
      },
      "./config": {
        getSupabaseConfig: () => ({
          url: "https://auth.example.test",
          publishableKey: "test-key",
        }),
      },
      "@supabase/ssr": {
        createServerClient: (_url, _key, options) => {
          clientOptions = options;
          return {};
        },
      },
    },
    "production",
  );

  await createClient();
  assert.equal("global" in clientOptions, false);
});
