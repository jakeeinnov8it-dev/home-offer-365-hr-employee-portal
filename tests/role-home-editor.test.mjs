import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";
const calendar = sourceModule("hr-home-data");
const { loadRoleHome } = sourceModule("role-home-data", {
  "./hr-home-data": calendar,
});
const { loadEmployeeEditor } = sourceModule("employee-editor-data", {
  "./manager-choices": sourceModule("manager-choices"),
});
const org = "org",
  actor = "actor",
  target = "target";
function database(failure = "") {
  const requests = [];
  const db = createClient("https://role-home.example.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input),
          table = url.pathname.split("/").pop();
        requests.push({ url, table, method: init.method });
        if (table === failure)
          return new Response(JSON.stringify({ message: "Denied" }), {
            status: 403,
          });
        if (init.method === "HEAD")
          return new Response(null, { headers: { "content-range": "*/7" } });
        let rows = [];
        if (table === "employees" && url.searchParams.get("id") === "eq.target")
          rows = [
            {
              id: target,
              first_name: "Test",
              last_name: "Employee",
              work_email: "test@example.test",
              job_title: "Existing",
              start_date: "2026-11-15",
              manager_id: "old-manager",
              department_id: "old-department",
              location_id: "old-location",
              employment_status: "active",
              updated_at: "2026-12-01T14:00:00Z",
            },
          ];
        if (table === "employee_roles")
          rows = [
            { role: "employee" },
            { role: "manager" },
            { role: "recruiter" },
          ];
        if (url.searchParams.get("id") === "eq.old-manager")
          rows = [
            {
              id: "old-manager",
              first_name: "Existing",
              last_name: "Manager",
              work_email: "manager@example.test",
            },
          ];
        if (url.searchParams.get("id") === "eq.old-department")
          rows = [{ id: "old-department", name: "Existing department" }];
        if (url.searchParams.get("id") === "eq.old-location")
          rows = [{ id: "old-location", name: "Existing location" }];
        return new Response(JSON.stringify(rows), {
          headers: {
            "Content-Type": "application/json",
            "content-range": "0-0/1200",
          },
        });
      },
    },
  });
  return { db, requests };
}
test("personal dashboard only queries personal records and no recruiting/team data", async () => {
  const { db, requests } = database();
  const result = await loadRoleHome(db, org, actor, ["employee"], "UTC");
  assert.equal(result.team, null);
  assert.equal(result.recruiting, null);
  for (const { url } of requests) {
    assert.equal(url.searchParams.get("organization_id"), "eq.org");
    assert.equal(url.searchParams.get("employee_id"), "eq.actor");
  }
  const courses = requests.find((r) => r.table === "learning_enrollments");
  assert.equal(courses.url.searchParams.get("completed_at"), "is.null");
  assert.equal(courses.url.searchParams.has("status"), false);
});
test("manager and recruiter capabilities combine with explicit tenant/direct-report filters", async () => {
  const { db, requests } = database();
  const result = await loadRoleHome(
    db,
    org,
    actor,
    ["employee", "manager", "recruiter"],
    "America/New_York",
    new Date("2026-12-01T15:00:00Z"),
  );
  assert.equal(result.team.length, 4);
  assert.equal(result.recruiting.length, 4);
  assert.equal(result.stages.length, 5);
  for (const { url } of requests)
    assert.equal(url.searchParams.get("organization_id"), "eq.org");
  const queues = requests.filter((r) =>
    r.url.searchParams.has("employees.manager_id"),
  );
  assert.equal(queues.length, 3);
  for (const { url, table } of queues) {
    assert.equal(url.searchParams.get("employees.manager_id"), "eq.actor");
    assert.equal(url.searchParams.get("employee_id"), "neq.actor");
    assert.match(
      url.searchParams.get("select"),
      new RegExp(`${table}_organization_id_employee_id_fkey!inner`),
    );
  }
  const interviews = requests.find((r) => r.table === "recruiting_interviews");
  assert.equal(
    interviews.url.searchParams.get("starts_at"),
    "gte.2026-12-01T15:00:00.000Z",
  );
  assert.ok(interviews.url.search.includes("lt.2026-12-15"));
});
test("failed summary counts remain unavailable and invalid timezone is explicit", async () => {
  const { db } = database("time_off_requests");
  const result = await loadRoleHome(db, org, actor, ["employee"], "invalid");
  assert.equal(result.personal[0].value, null);
  assert.equal(result.error, true);
  assert.equal(result.timezoneFallback, true);
});
test("employee editor restores current assignments beyond bounded choices", async () => {
  const { db, requests } = database();
  const result = await loadEmployeeEditor(db, org, target);
  assert.equal(result.error, false);
  assert.equal(result.limited, true);
  assert.deepEqual(result.roles, ["employee", "manager", "recruiter"]);
  assert.equal(result.managers[0].id, "old-manager");
  assert.equal(result.departments[0].id, "old-department");
  assert.equal(result.locations[0].id, "old-location");
  assert.equal(result.employee.start_date, "2026-11-15");
  for (const { url } of requests)
    assert.equal(url.searchParams.get("organization_id"), "eq.org");
});
test("employee editor fails closed when role or assignment data is missing", async () => {
  const { db } = database("employee_roles");
  const result = await loadEmployeeEditor(db, org, target);
  assert.equal(result.error, true);
});
