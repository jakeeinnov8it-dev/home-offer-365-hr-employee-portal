import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const sessionCode = ts.transpileModule(
  readFileSync(
    new URL("../src/features/access/verified-session.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2017,
    },
  },
).outputText;
const sessionModule = { exports: {} };
new Function("module", "exports", sessionCode)(
  sessionModule,
  sessionModule.exports,
);

for (const scenario of [
  {
    name: "missing photo column preserves admin access",
    failure: "photo",
    ready: true,
  },
  {
    name: "photo service error preserves admin access",
    failure: "photo-network",
    ready: true,
  },
  {
    name: "role lookup failure still blocks access",
    failure: "roles",
    ready: false,
  },
  {
    name: "core employee lookup failure still blocks access",
    failure: "identity",
    ready: false,
  },
  {
    name: "temporary auth service failure keeps the user in the workspace",
    failure: "auth-retry",
    ready: false,
  },
])
  test(scenario.name, async () => {
    const calls = [];
    const db = {
      auth: {
        getClaims: async () =>
          scenario.failure === "auth-retry"
            ? {
                data: { claims: null },
                error: {
                  __isAuthError: true,
                  name: "AuthRetryableFetchError",
                  status: 503,
                },
              }
            : {
                data: { claims: { sub: "auth-user" } },
                error: null,
              },
      },
      from(table) {
        let selected;
        const builder = {
          select(columns) {
            selected = columns;
            return this;
          },
          eq() {
            return this;
          },
          in() {
            return this;
          },
          single() {
            return this;
          },
          maybeSingle() {
            return this;
          },
          then(resolve, reject) {
            calls.push({ table, selected });
            let data,
              error = null;
            if (table === "employees" && selected === "profile_photo_key") {
              data = null;
              if (scenario.failure.startsWith("photo"))
                error = {
                  code: scenario.failure === "photo" ? "42703" : "503",
                  message: "Photo unavailable",
                };
            } else if (table === "employees") {
              data = {
                id: "employee",
                organization_id: "org",
                first_name: "Admin",
                last_name: "Test",
              };
              if (scenario.failure === "identity")
                error = { message: "Denied" };
            } else if (table === "employee_roles") {
              data = [{ role: "admin" }];
              if (scenario.failure === "roles") error = { message: "Denied" };
            } else data = { name: "Test org", timezone: "UTC" };
            return Promise.resolve({ data, error }).then(resolve, reject);
          },
        };
        return builder;
      },
    };
    const code = ts.transpileModule(
      readFileSync(
        new URL("../src/features/access/employee-access.ts", import.meta.url),
        "utf8",
      ),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2017,
        },
      },
    ).outputText;
    const output = { exports: {} };
    new Function("require", "module", "exports", code)(
      (id) =>
        id === "server-only"
          ? {}
          : id === "next/navigation"
            ? {
                redirect() {
                  throw Error("Unexpected redirect");
                },
              }
            : id === "./verified-session"
              ? sessionModule.exports
              : { createClient: async () => db },
      output,
      output.exports,
    );
    const result = await output.exports.getEmployeeAccess();
    assert.equal(result.status, scenario.ready ? "ready" : "unavailable");
    if (scenario.ready) {
      assert.deepEqual(result.roles, ["admin"]);
      assert.equal(result.employee.profile_photo_key, null);
      assert.equal(result.photoAvailable, false);
    }
    if (scenario.failure === "auth-retry") {
      assert.equal(calls.length, 0);
    } else {
      assert.equal(
        calls
          .find((call) => call.table === "employees")
          .selected.includes("profile_photo_key"),
        false,
      );
    }
  });

test("a missing or invalid session still redirects to sign in", async () => {
  const code = ts.transpileModule(
    readFileSync(
      new URL("../src/features/access/employee-access.ts", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2017,
      },
    },
  ).outputText;
  const output = { exports: {} };
  new Function("require", "module", "exports", code)(
    (id) =>
      id === "server-only"
        ? {}
        : id === "next/navigation"
          ? {
              redirect(path) {
                const error = new Error(`redirect:${path}`);
                error.destination = path;
                throw error;
              },
            }
          : id === "./verified-session"
            ? sessionModule.exports
            : {
                createClient: async () => ({
                  auth: {
                    getClaims: async () => ({
                      data: { claims: null },
                      error: {
                        __isAuthError: true,
                        name: "AuthSessionMissingError",
                        status: 400,
                      },
                    }),
                  },
                }),
              },
    output,
    output.exports,
  );
  await assert.rejects(
    output.exports.getEmployeeAccess(),
    (error) => error.destination === "/sign-in",
  );
});

test("directory retries only a missing optional photo column, keeping RLS failures closed", async () => {
  const { loadRecordPage } = sourceModule("record-loader", {
    "./record-query": sourceModule("record-query"),
  });
  for (const denied of [false, true]) {
    const calls = [];
    const db = createClient("https://optional-photo.example.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input) => {
          const url = new URL(input);
          calls.push(url);
          if (
            denied ||
            url.searchParams.get("select").includes("profile_photo_key")
          )
            return new Response(
              JSON.stringify({
                code: denied ? "42501" : "42703",
                message: denied
                  ? "Permission denied"
                  : "column employees.profile_photo_key does not exist",
              }),
              { status: 400 },
            );
          return new Response(
            JSON.stringify([{ id: "employee", first_name: "Test" }]),
            {
              headers: {
                "Content-Type": "application/json",
                "content-range": "0-0/1",
              },
            },
          );
        },
      },
    });
    const result = await loadRecordPage(
      db,
      "employees",
      "id,first_name,profile_photo_key",
      1,
      "",
    );
    assert.equal(result.error, denied);
    assert.equal(calls.length, denied ? 1 : 2);
    if (!denied) assert.equal(result.rows[0].first_name, "Test");
  }
});
