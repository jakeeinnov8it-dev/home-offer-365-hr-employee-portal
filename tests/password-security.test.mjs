import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
function load(file, deps = {}) {
  const code = ts.transpileModule(
    readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2017,
      },
    },
  ).outputText;
  const out = { exports: {} };
  new Function("require", "module", "exports", code)(
    (id) => {
      if (!(id in deps)) throw Error(`Unexpected import ${id}`);
      return deps[id];
    },
    out,
    out.exports,
  );
  return out.exports;
}
const policy = load("src/features/access/password-policy.ts");
const form = (password, confirm = password) => {
  const f = new FormData();
  f.set("password", password);
  f.set("confirm", confirm);
  return f;
};
function action(client) {
  return load("src/features/access/password-actions.ts", {
    "./password-policy": policy,
    "@/lib/supabase/server": { createClient: async () => client },
    "next/navigation": {
      redirect: (url) => {
        throw Error(`REDIRECT:${url}`);
      },
    },
  });
}
test("new password policy checks boundaries, unicode, passphrases and predictable values", () => {
  assert.ok(policy.passwordProblem("short"));
  assert.ok(policy.passwordProblem("x".repeat(15)));
  assert.ok(policy.passwordProblem("password123456789"));
  assert.ok(policy.passwordProblem("x".repeat(129)));
  assert.ok(policy.passwordProblem("??".repeat(8)));
  assert.equal(policy.passwordProblem("Four unique words together!"), null);
  assert.equal(policy.passwordProblem("  Four unique words together!  "), null);
});
test("server rejects invalid or mismatched passwords before contacting Auth", async () => {
  const { updatePassword } = action(null);
  assert.match((await updatePassword({}, form("short"))).message, /15-128/);
  assert.match(
    (await updatePassword({}, form("Four unique words together!", "different")))
      .message,
    /do not match/,
  );
});
test("expired session cannot change password", async () => {
  let writes = 0;
  const { updatePassword } = action({
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      updateUser: async () => {
        writes++;
      },
    },
  });
  assert.match(
    (await updatePassword({}, form("Four unique words together!"))).message,
    /session expired/,
  );
  assert.equal(writes, 0);
});
test("provider rejection does not activate employee or disclose provider details", async () => {
  let calls = 0;
  const { updatePassword } = action({
    auth: {
      getUser: async () => ({ data: { user: { id: "user" } }, error: null }),
      updateUser: async () => ({
        error: { message: "private provider detail" },
      }),
    },
    rpc: async () => {
      calls++;
    },
  });
  const result = await updatePassword({}, form("Four unique words together!"));
  assert.match(result.message, /could not be updated/);
  assert.ok(!result.message.includes("private provider detail"));
  assert.equal(calls, 0);
});
test("successful change preserves password exactly, activates and redirects", async () => {
  let actual;
  const password = "  Four unique words together!  ";
  const { updatePassword } = action({
    auth: {
      getUser: async () => ({ data: { user: { id: "user" } }, error: null }),
      updateUser: async (input) => {
        actual = input.password;
        return { error: null };
      },
    },
    rpc: async (name) => {
      assert.equal(name, "activate_my_employee_account");
      return { error: null };
    },
  });
  await assert.rejects(updatePassword({}, form(password)), /REDIRECT:\/portal/);
  assert.equal(actual, password);
});
test("login retains existing shorter passwords and generic error/rate-limit feedback", async () => {
  let error = { status: 400 },
    actual;
  const { signInWithPassword } = load("src/features/access/auth-actions.ts", {
    "next/navigation": { redirect: () => {} },
    "@/lib/supabase/server": {
      createClient: async () => ({
        auth: {
          signInWithPassword: async (input) => {
            actual = input.password;
            return { error };
          },
        },
      }),
    },
  });
  const f = form("old-password");
  f.set("email", "staff@example.test");
  assert.match((await signInWithPassword({}, f)).error, /Unable to sign in/);
  assert.equal(actual, "old-password");
  error = { status: 429 };
  assert.match((await signInWithPassword({}, f)).error, /Too many/);
});
test("reset feedback does not reveal whether an account exists", async () => {
  const saved = process.env.APP_URL;
  process.env.APP_URL = "https://portal.example.test";
  try {
    const one = action({
      auth: { resetPasswordForEmail: async () => ({ error: null }) },
    });
    const two = action({
      auth: {
        resetPasswordForEmail: async () => ({
          error: { message: "unknown email" },
        }),
      },
    });
    const f = new FormData();
    f.set("email", "staff@example.test");
    assert.deepEqual(
      await one.requestPasswordReset({}, f),
      await two.requestPasswordReset({}, f),
    );
  } finally {
    if (saved === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = saved;
  }
});
test("browser hardening is present without a script policy that breaks Next hydration", async () => {
  const config = load("next.config.ts").default;
  const rules = await config.headers();
  const headers = Object.fromEntries(
    rules[0].headers.map(({ key, value }) => [key, value]),
  );
  assert.equal(config.poweredByHeader, false);
  assert.equal(headers["X-Frame-Options"], "DENY");
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "no-referrer");
  assert.match(headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(headers["Content-Security-Policy"], /form-action 'self'/);
});
