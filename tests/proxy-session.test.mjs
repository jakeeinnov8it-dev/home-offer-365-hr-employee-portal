import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

for (const refresh of [false, true, "auth-outage"]) {
  test(`proxy uses verified claims and preserves cookies/no-store (refresh=${refresh})`, async () => {
    const original = { ...process.env };
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture";
    try {
      const incoming = new Map();
      const request = {
        cookies: {
          getAll: () => [...incoming].map(([name, value]) => ({ name, value })),
          set: (name, value) => incoming.set(name, value),
        },
      };
      let claims = 0;
      let userLookups = 0;
      const cookie = {
        name: "session",
        value: "refreshed",
        options: { httpOnly: true },
      };
      const output = { exports: {} };
      const dependencies = {
        "@supabase/ssr": {
          createServerClient: (_url, _key, { cookies }) => ({
            auth: {
              getClaims: async () => {
                claims++;
                if (refresh) cookies.setAll([cookie]);
                if (refresh === "auth-outage")
                  throw Error("Signing-key service unavailable");
                return { data: { claims: { sub: "actor" } }, error: null };
              },
              getUser: async () => {
                userLookups++;
              },
            },
          }),
        },
        "next/server": {
          NextResponse: {
            next: () => ({
              headers: new Map(),
              cookies: { set: (...args) => outgoing.push(args) },
            }),
          },
        },
      };
      const outgoing = [];
      new Function("require", "module", "exports", compiled)(
        (id) => dependencies[id],
        output,
        output.exports,
      );
      const response = await output.exports.proxy(request);
      assert.equal(claims, 1);
      assert.equal(userLookups, 0);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
      assert.deepEqual(
        outgoing,
        refresh ? [[cookie.name, cookie.value, cookie.options]] : [],
      );
      assert.equal(incoming.get("session"), refresh ? cookie.value : undefined);
    } finally {
      for (const name of [
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      ]) {
        if (original[name] === undefined) delete process.env[name];
        else process.env[name] = original[name];
      }
    }
  });
}
