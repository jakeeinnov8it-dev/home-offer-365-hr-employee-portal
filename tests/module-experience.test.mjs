import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const { modulePresentations, orderedTables, actionAnchor } = sourceModule(
  "module-presentation",
);
const { modules, hasAccess } = sourceModule("catalog");
const { loadModuleHighlights } = sourceModule("module-highlights", {
  "./hr-home-data": sourceModule("hr-home-data"),
});
const org = "10000000-0000-4000-8000-000000000001";
const actor = "20000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-01T15:00:00Z");
function database(failure = "") {
  const requests = [];
  const db = createClient("https://modules.example.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const table = url.pathname.split("/").pop();
        requests.push({ url, table, method: init.method });
        if (table === failure)
          return new Response(JSON.stringify({ message: "Denied" }), {
            status: 403,
          });
        if (init.method === "HEAD") {
          const status = url.searchParams.get("status");
          const count =
            table === "employee_onboarding_tasks"
              ? status === "eq.completed"
                ? 3
                : status === "eq.waived"
                  ? 2
                  : 4
              : 7;
          return new Response(null, {
            headers: { "content-range": `*/${count}` },
          });
        }
        return new Response(
          JSON.stringify([
            {
              leave_type_id: "30000000-0000-4000-8000-000000000001",
              available_days: "12.50",
            },
          ]),
          { headers: { "content-type": "application/json" } },
        );
      },
    },
  });
  return { db, requests };
}

test("every redesigned module targets a real primary table and an existing authorized action", () => {
  assert.equal(Object.keys(modulePresentations).length, 9);
  for (const [section, config] of Object.entries(modulePresentations)) {
    const moduleSpec = modules[section];
    assert.ok(
      moduleSpec.tables.some((table) => table.key === config.primaryTable),
      section,
    );
    if (config.primary) {
      const form = moduleSpec.forms.find(
        (item) => item.action === config.primary,
      );
      assert.ok(form, section);
      assert.equal(hasAccess(["hr"], form.access), true);
      assert.match(actionAnchor(config.primary), /^action-[a-z-]+$/);
    }
    const sorted = orderedTables(moduleSpec.tables, config.primaryTable);
    assert.equal(sorted[0].key, config.primaryTable);
    assert.equal(sorted.length, moduleSpec.tables.length);
  }
});

test("employee UI actions remain separate from HR and recruiting management", () => {
  for (const section of [
    "time-off",
    "benefits",
    "onboarding",
    "documents",
    "academy",
    "internal-jobs",
  ]) {
    const visible = modules[section].forms.filter((form) =>
      hasAccess(["employee"], form.access),
    );
    assert.ok(
      visible.some(
        (form) => form.action === modulePresentations[section].primary,
      ),
    );
    assert.ok(visible.every((form) => !form.access));
  }
  assert.equal(hasAccess(["employee"], modules.invitations.access), false);
  assert.equal(hasAccess(["recruiter"], modules.reports.access), false);
});

for (const role of ["employee", "manager", "recruiter"]) {
  test(`${role} cannot submit hidden HR/recruiting actions directly`, async () => {
    const unexpected = () => {
      throw Error("Denied action reached a data client");
    };
    const { mutate } = sourceModule("actions", {
      "next/cache": {},
      "@/features/access/employee-access": {
        getEmployeeAccess: async () => ({
          status: "ready",
          roles: ["employee", role],
          employee: { id: actor, organization_id: org },
        }),
      },
      "@/lib/supabase/server": { createClient: unexpected },
      "@/lib/supabase/admin": { createAdminClient: unexpected },
      "./profile-photo-actions": {},
      "./employee-creation-workflow": {},
      "./invitation-errors": {},
      "./catalog": { modules, hasAccess },
    });
    for (const spec of Object.values(modules))
      for (const form of spec.forms) {
        if (hasAccess([role], spec.access) && hasAccess([role], form.access))
          continue;
        const body = new FormData();
        body.set("_action", form.action);
        const result = await mutate({}, body);
        assert.equal(result.ok, false, form.action);
        assert.equal(
          result.message,
          "You do not have permission for this action.",
          form.action,
        );
      }
  });
}

test("all overview queries include an explicit organization filter", async () => {
  for (const section of Object.keys(modulePresentations)) {
    const { db, requests } = database();
    const result = await loadModuleHighlights(db, section, org, actor, now);
    assert.equal(result.error, false, section);
    for (const request of requests)
      assert.equal(
        request.url.searchParams.get("organization_id"),
        `eq.${org}`,
        `${section}/${request.table}`,
      );
  }
});

test("personal balances and workflow counts are scoped to the signed-in employee even for HR", async () => {
  const personal = new Set([
    "employee_time_off_balances",
    "time_off_requests",
    "employee_benefit_enrollments",
    "benefit_change_requests",
    "employee_onboarding_tasks",
    "employee_documents",
    "learning_enrollments",
    "internal_job_applications",
  ]);
  for (const section of [
    "time-off",
    "benefits",
    "onboarding",
    "documents",
    "academy",
    "internal-jobs",
  ]) {
    const { db, requests } = database();
    await loadModuleHighlights(db, section, org, actor, now);
    for (const request of requests.filter((item) => personal.has(item.table)))
      assert.equal(
        request.url.searchParams.get("employee_id"),
        `eq.${actor}`,
        `${section}/${request.table}`,
      );
  }
});

test("onboarding progress resolves completed and waived tasks without inventing progress", async () => {
  const { db } = database();
  const result = await loadModuleHighlights(db, "onboarding", org, actor, now);
  assert.deepEqual(result.progress, { done: 5, total: 9 });
  assert.equal(
    result.metrics.find((metric) => metric.label === "Completed").value,
    3,
  );
  const denied = database("employee_onboarding_tasks");
  const unknown = await loadModuleHighlights(
    denied.db,
    "onboarding",
    org,
    actor,
    now,
  );
  assert.equal(unknown.progress, null);
  assert.ok(unknown.metrics.every((metric) => metric.value === null));
  assert.equal(unknown.error, true);
});

test("time-off uses granted balances and bounds the preview independently of table search", async () => {
  const { db, requests } = database();
  const result = await loadModuleHighlights(db, "time-off", org, actor, now);
  assert.equal(Number(result.balances[0].available_days), 12.5);
  const balances = requests.find(
    (request) => request.table === "employee_time_off_balances",
  ).url.searchParams;
  assert.equal(balances.get("limit"), "6");
  assert.equal(balances.get("order"), "leave_type_id.asc");
});

test("expired jobs are excluded and recruiting summaries use real stage/status filters", async () => {
  const jobs = database();
  await loadModuleHighlights(jobs.db, "internal-jobs", org, actor, now);
  const request = jobs.requests.find(
    (entry) => entry.table === "internal_job_postings",
  ).url.searchParams;
  assert.equal(request.get("status"), "eq.published");
  assert.equal(
    request.get("or"),
    `(closes_at.is.null,closes_at.gt.${now.toISOString()})`,
  );
  const recruiting = database();
  await loadModuleHighlights(recruiting.db, "recruiting", org, actor, now);
  const pipeline = recruiting.requests.find(
    (entry) => entry.table === "recruiting_applications",
  ).url.searchParams;
  assert.equal(pipeline.get("stage"), "in.(applied,screening,interview,offer)");
  const interviews = recruiting.requests.find(
    (entry) => entry.table === "recruiting_interviews",
  ).url.searchParams;
  assert.equal(
    interviews.get("interview_date"),
    `gte.${now.toISOString().slice(0, 10)}`,
  );
});

test("failed document counts remain unavailable and report tiles rely on existing paginated datasets", async () => {
  const denied = database("employee_documents");
  const result = await loadModuleHighlights(
    denied.db,
    "documents",
    org,
    actor,
    now,
  );
  assert.equal(result.metrics[0].value, null);
  assert.equal(result.error, true);
  const reports = database();
  const report = await loadModuleHighlights(
    reports.db,
    "reports",
    org,
    actor,
    now,
  );
  assert.deepEqual(report.metrics, []);
  assert.equal(reports.requests.length, 0);
});
