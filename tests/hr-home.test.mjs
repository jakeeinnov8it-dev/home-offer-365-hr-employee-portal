import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const { companyCalendar, loadHrHome } = sourceModule("hr-home-data");
const org = "10000000-0000-4000-8000-000000000001";
const actor = "20000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-01T02:00:00Z");

function database(failures = []) {
  const requests = [];
  const db = createClient("https://dashboard.example.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const table = url.pathname.split("/").pop();
        requests.push({ url, method: init.method, table });
        if (failures.includes(table))
          return new Response(JSON.stringify({ message: "Unavailable" }), {
            status: 503,
          });
        if (init.method === "HEAD")
          return new Response(null, { headers: { "content-range": "*/7" } });
        const rows =
          table === "employees"
            ? [
                {
                  id: "new-1",
                  first_name: "Test",
                  last_name: "Starter",
                  job_title: "Support",
                  start_date: "2026-12-02",
                },
                {
                  id: "new-2",
                  first_name: "Another",
                  last_name: "Starter",
                  job_title: "Design",
                  start_date: "2026-12-03",
                },
                {
                  id: "new-3",
                  first_name: "Third",
                  last_name: "Starter",
                  job_title: "Sales",
                  start_date: "2026-12-04",
                },
              ]
            : [
                { id: "task-1", title: "Read handbook", due_on: "2026-11-30" },
                {
                  id: "task-2",
                  title: "Welcome meeting",
                  due_on: "2026-12-01",
                },
                {
                  id: "task-3",
                  title: "Complete orientation",
                  due_on: "2026-12-03",
                },
              ];
        return new Response(JSON.stringify(rows), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  });
  return { db, requests };
}

test("month and upcoming window use the organization calendar, not the server UTC date", () => {
  const calendar = companyCalendar(now, "America/New_York");
  assert.equal(calendar.today, "2026-11-30");
  assert.equal(calendar.monthStart, "2026-11-01");
  assert.equal(calendar.through, "2026-12-14");
  assert.equal(calendar.fallback, false);
  assert.equal(
    companyCalendar(new Date("2026-12-30T12:00:00Z"), "UTC").through,
    "2027-01-13",
  );
});

test("invalid organization timezones use an explicit UTC fallback", () => {
  const calendar = companyCalendar(now, "Invalid/Zone");
  assert.equal(calendar.timezone, "UTC");
  assert.equal(calendar.fallback, true);
  assert.equal(calendar.today, "2026-12-01");
});

test("all HR dashboard requests are scoped to the current organization", async () => {
  const { db, requests } = database();
  const result = await loadHrHome(db, org, actor, "America/New_York", now);
  assert.equal(result.error, false);
  assert.equal(result.metrics.length, 4);
  assert.equal(result.focus.length, 4);
  assert.ok(result.metrics.every((metric) => metric.value === 7));
  assert.equal(requests.length, 10);
  for (const request of requests)
    assert.equal(request.url.searchParams.get("organization_id"), `eq.${org}`);
});

test("metrics distinguish active employees, actual starts and accepting jobs", async () => {
  const { db, requests } = database();
  await loadHrHome(db, org, actor, "America/New_York", now);
  const employees = requests.filter(
    (request) => request.table === "employees" && request.method === "HEAD",
  );
  assert.equal(
    employees[0].url.searchParams.get("employment_status"),
    "eq.active",
  );
  assert.deepEqual(employees[1].url.searchParams.getAll("start_date"), [
    "gte.2026-11-01",
    "lte.2026-11-30",
  ]);
  const jobs = requests.find(
    (request) => request.table === "internal_job_postings",
  ).url.searchParams;
  assert.equal(jobs.get("status"), "eq.published");
  assert.equal(
    jobs.get("or"),
    `(closes_at.is.null,closes_at.gt.${now.toISOString()})`,
  );
});

test("review counts exclude the signed-in HR employee and onboarding counts only overdue pending tasks", async () => {
  const { db, requests } = database();
  await loadHrHome(db, org, actor, "America/New_York", now);
  for (const table of [
    "time_off_requests",
    "attendance_correction_requests",
    "benefit_change_requests",
  ]) {
    const params = requests.find((request) => request.table === table).url
      .searchParams;
    assert.equal(params.get("employee_id"), `neq.${actor}`);
    assert.equal(params.get("status"), "eq.pending");
  }
  const tasks = requests.find(
    (request) =>
      request.table === "employee_onboarding_tasks" &&
      request.method === "HEAD",
  ).url.searchParams;
  assert.equal(tasks.get("due_on"), "lt.2026-11-30");
});

test("coming up merges actual starter/task dates in order and bounds the list", async () => {
  const { db } = database();
  const result = await loadHrHome(db, org, actor, "America/New_York", now);
  assert.equal(result.upcoming.length, 5);
  assert.equal(result.upcoming[0].title, "Read handbook");
  assert.equal(result.upcoming[2].title, "Test Starter");
  assert.ok(
    result.upcoming.every(
      (item, index, all) => index === 0 || all[index - 1].date <= item.date,
    ),
  );
});

test("failed dashboard queries display unavailable counts instead of invented zeros", async () => {
  const { db } = database(["employees", "employee_onboarding_tasks"]);
  const result = await loadHrHome(db, org, actor, "UTC", now);
  assert.equal(result.error, true);
  assert.equal(result.metrics[0].value, null);
  assert.equal(result.focus[1].count, null);
  assert.equal(result.upcomingError, true);
  assert.deepEqual(result.upcoming, []);
});
