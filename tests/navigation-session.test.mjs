import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const require = createRequire(import.meta.url);
function load(path, dependencies = {}, fallback = false) {
  const code = ts.transpileModule(
    readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2017,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const output = { exports: {} };
  new Function("require", "module", "exports", code)(
    (id) => {
      if (id in dependencies) return dependencies[id];
      if (id === "react/jsx-runtime") return require(id);
      if (fallback) return new Proxy({}, { get: () => () => null });
      throw Error(`Unexpected dependency: ${id}`);
    },
    output,
    output.exports,
  );
  return output.exports;
}
const sessions = load("features/access/verified-session.ts");
const catalog = sourceModule("catalog");
const rejected = (path) => {
  throw Error(`Unexpected redirect: ${path}`);
};
const text = (node) =>
  node == null || typeof node === "boolean"
    ? ""
    : typeof node !== "object"
      ? String(node)
      : Array.isArray(node)
        ? node.map(text).join(" ")
        : text(node.props?.children);

for (const role of ["employee", "manager", "recruiter", "hr", "admin"]) {
  test(`${role}: sidebar preserves the intended role-specific links and Home label`, () => {
    const { SidebarNavigation } = load(
      "features/live-portal/sidebar-navigation.tsx",
      { "./catalog": catalog },
      true,
    );
    const roles = [...new Set(["employee", role])];
    for (const idPrefix of ["sidebar", "mobile-sidebar"]) {
      const tree = SidebarNavigation({ section: "home", roles, idPrefix });
      const links = [];
      function visit(node) {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        if (node.props?.href)
          links.push({ href: node.props.href, label: text(node) });
        visit(node.props?.children);
      }
      visit(tree);
      assert.equal(
        links.find((link) => link.href === "/portal").label.trim(),
        "Home",
      );
      for (const key of ["people", "search", "internal-jobs"])
        assert.equal(
          links.some((link) => link.href === `/portal/${key}`),
          role !== "employee",
          `${idPrefix}/${key}`,
        );
      for (const key of [
        "attendance",
        "time-off",
        "benefits",
        "onboarding",
        "documents",
        "academy",
        "settings",
      ])
        assert.ok(
          links.some((link) => link.href === `/portal/${key}`),
          `${idPrefix}/${key}`,
        );
    }
  });
}

for (const role of ["employee", "manager", "recruiter", "hr", "admin"]) {
  const roles = [...new Set(["employee", role])];
  for (const section of ["home", ...Object.keys(catalog.modules)]) {
    test(`${role}: ${section} stays in the portal and enforces its capability gate`, async () => {
      const calls = [];
      const permitted = catalog.hasAccess(
        roles,
        catalog.modules[section]?.access,
      );
      const employee = {
        id: "actor",
        organization_id: "org",
        first_name: "Test",
        last_name: "User",
      };
      const access = {
        status: "ready",
        employee,
        roles,
        organizationName: "Test organization",
        organizationTimezone: "UTC",
        photoAvailable: false,
      };
      const spec = catalog.modules[section];
      const moduleData = {
        datasets: Object.fromEntries(
          (spec?.tables || []).map((table) => [
            table.key,
            { rows: [], error: false, count: 0, page: 1 },
          ]),
        ),
        options: {},
        optionDatasets: {},
      };
      const { LiveWorkspace } = load(
        "features/live-portal/workspace.tsx",
        {
          "next/navigation": {
            redirect: rejected,
            notFound: () => {
              throw Error("Unexpected missing route");
            },
          },
          "./workspace-access": { getWorkspaceAccess: async () => access },
          "./catalog": catalog,
          "@/lib/supabase/server": { createClient: async () => ({}) },
          "./data": {
            loadModule: async (visible) => {
              calls.push("module");
              assert.ok(
                visible.tables.every((t) => catalog.hasAccess(roles, t.access)),
              );
              assert.ok(
                visible.forms.every((f) => catalog.hasAccess(roles, f.access)),
              );
              if (section === "onboarding") {
                assert.equal(
                  visible.tables.some((t) => t.key === "onboarding_templates"),
                  ["hr", "admin"].includes(role),
                );
                assert.equal(
                  visible.tables.some(
                    (t) => t.key === "onboarding_template_tasks",
                  ),
                  ["hr", "admin"].includes(role),
                );
              }
              return moduleData;
            },
            optionsForAction: () => ({}),
          },
          "./module-presentation": {
            modulePresentations: {},
            orderedTables: (tables) => tables,
          },
          "./settings-data": {
            loadAccountPreferences: async () => {
              calls.push("settings");
              return {};
            },
          },
          "./hr-home-data": {
            loadHrHome: async () => {
              calls.push("hr-home");
              return {};
            },
          },
          "./role-home-data": {
            loadRoleHome: async () => {
              calls.push("role-home");
              return {};
            },
          },
          "./attendance-data": {
            loadAttendance: async () => {
              calls.push("attendance");
              return {};
            },
          },
          "./record-query": sourceModule("record-query"),
        },
        true,
      );
      const tree = await LiveWorkspace({ section });
      assert.equal(text(tree).includes("This page is restricted"), !permitted);
      if (!permitted) assert.deepEqual(calls, []);
      else assert.ok(calls.length > 0, "Allowed route must load its data");
    });
  }
  for (const failure of [
    "network",
    "unknown",
    "rate-limit",
    "signing-keys",
    "throw",
  ]) {
    test(`${role}: ${failure} never redirects or starts employee data queries`, async () => {
      const errors = {
        network: { name: "AuthRetryableFetchError", status: 503 },
        unknown: { name: "AuthUnknownError", status: 500 },
        "rate-limit": {
          name: "AuthApiError",
          status: 429,
          code: "over_request_rate_limit",
        },
        "signing-keys": {
          name: "AuthApiError",
          status: 500,
          code: "unexpected_failure",
        },
      };
      const { getEmployeeAccess } = load("features/access/employee-access.ts", {
        "server-only": {},
        "next/navigation": { redirect: rejected },
        "./verified-session": sessions,
        "@/lib/supabase/server": {
          createClient: async () => ({
            auth: {
              getClaims: async () => {
                if (failure === "throw") throw Error("JWKS unavailable");
                return { data: null, error: errors[failure] };
              },
            },
            from: () => {
              throw Error(
                "Must not query protected data without verified claims",
              );
            },
          }),
        },
      });
      assert.equal((await getEmployeeAccess()).status, "unavailable");
    });
  }
}

for (const code of [
  "bad_jwt",
  "invalid_jwt",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_banned",
]) {
  test(`confirmed invalid session ${code} requires sign in`, async () => {
    const result = await sessions.readVerifiedSession({
      auth: { getClaims: async () => ({ data: null, error: { code } }) },
    });
    assert.equal(result.status, "signed-out");
  });
}

test("verified subject is required and real subject is returned", async () => {
  for (const id of [null, undefined, "", "verified-actor"]) {
    const result = await sessions.readVerifiedSession({
      auth: {
        getClaims: async () => ({ data: { claims: { sub: id } }, error: null }),
      },
    });
    assert.equal(result.status, id ? "ready" : "signed-out");
    if (id) assert.equal(result.id, id);
  }
});

for (const status of ["ready", "unavailable", "signed-out"]) {
  test(`password screen: ${status} uses the same verified session decision`, async () => {
    const destination = [];
    const form = () => null;
    const { default: Page } = load("app/account/password/page.tsx", {
      react: require("react"),
      "next/navigation": {
        redirect: (path) => {
          destination.push(path);
          throw Error("redirect");
        },
      },
      "@/lib/supabase/server": { createClient: async () => ({}) },
      "@/features/access/verified-session": {
        readVerifiedSession: async () => ({ status, id: "actor" }),
      },
      "@/features/access/password-forms": { NewPasswordForm: form },
      "@/features/access/session-retry": { SessionRetry: () => null },
    });
    const content = Page().props.children;
    if (status === "signed-out") {
      await assert.rejects(content.type(), /redirect/);
      assert.deepEqual(destination, ["/sign-in"]);
    } else {
      const tree = await content.type();
      assert.deepEqual(destination, []);
      assert.ok(
        text(tree).includes(
          status === "ready"
            ? "Choose your password"
            : "We could not verify your session",
        ),
      );
    }
  });
}
