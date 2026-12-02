import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL("../src/features/live-portal/workspace.tsx", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2017,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

for (const scenario of [
  {
    section: "benefits",
    roles: ["employee"],
    expected: ["module", "summary"],
  },
  {
    section: "settings",
    roles: ["employee"],
    expected: ["preferences"],
  },
  { section: "home", roles: ["hr"], expected: ["hr-home"] },
  { section: "home", roles: ["admin"], expected: ["hr-home"] },
  { section: "home", roles: ["manager"], expected: ["role-home"] },
  { section: "home", roles: ["recruiter"], expected: ["role-home"] },
  { section: "home", roles: ["employee"], expected: ["role-home"] },
  {
    section: "reports",
    roles: ["hr"],
    expected: ["module", "summary"],
  },
  {
    section: "reports",
    roles: ["admin"],
    expected: ["module", "summary"],
  },
  { section: "reports", roles: ["employee"], expected: [] },
]) {
  test(`${scenario.section}: start independent reads without waiting for another result`, async () => {
    const started = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const read = async (name, value) => {
      started.push(name);
      await gate;
      return value;
    };
    const employee = {
      id: "actor",
      organization_id: "org",
      first_name: "Test",
      last_name: "User",
    };
    const data = { datasets: {}, options: {}, optionDatasets: {} };
    const query = {
      select() {
        return this;
      },
      eq() {
        return this;
      },
      is() {
        return this;
      },
      then(resolve, reject) {
        return read("unread", { count: 0, error: null }).then(resolve, reject);
      },
    };
    const spec = { title: "Test", tables: [], forms: [] };
    const dependencies = {
      "./workspace-access": {
        getWorkspaceAccess: async () => ({
          status: "ready",
          employee,
          roles: scenario.roles,
          organizationName: "Test org",
          organizationTimezone: "UTC",
        }),
      },
      "@/lib/supabase/server": {
        createClient: async () => ({ from: () => query }),
      },
      "./catalog": {
        modules: {
          benefits: spec,
          settings: spec,
          reports: { ...spec, access: "hr" },
        },
        hasAccess: (roles, access) =>
          !access || roles.includes("hr") || roles.includes("admin"),
      },
      "./data": { loadModule: () => read("module", data) },
      "./module-presentation": {
        modulePresentations: { benefits: {}, reports: {} },
        orderedTables: (tables) => tables,
      },
      "./module-highlights": {
        loadModuleHighlights: () =>
          read("summary", {
            metrics: [],
            balances: [],
            progress: null,
            error: false,
          }),
      },
      "./settings-data": {
        loadAccountPreferences: () =>
          read("preferences", { emailUpdates: true, error: false }),
      },
      "./hr-home-data": { loadHrHome: () => read("hr-home", {}) },
      "./role-home-data": { loadRoleHome: () => read("role-home", {}) },
    };
    const compiledModule = { exports: {} };
    new Function("require", "module", "exports", compiled)(
      (id) =>
        dependencies[id] ||
        (id === "react/jsx-runtime"
          ? require(id)
          : new Proxy({}, { get: () => () => null })),
      compiledModule,
      compiledModule.exports,
    );
    const rendering = compiledModule.exports.LiveWorkspace({
      section: scenario.section,
    });
    try {
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual([...started].sort(), [...scenario.expected].sort());
      if (scenario.section === "home") {
        const renderedBeforeHomeData = await Promise.race([
          rendering.then(() => true),
          new Promise((resolve) => setImmediate(() => resolve(false))),
        ]);
        assert.equal(renderedBeforeHomeData, true);
      }
    } finally {
      release();
    }
    await rendering;
  });
}
