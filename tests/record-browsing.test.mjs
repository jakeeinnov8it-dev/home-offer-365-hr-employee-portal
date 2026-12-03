import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const query = sourceModule("record-query");
const { loadRecordPage } = sourceModule("record-loader", {
  "./record-query": query,
});
const { modules } = sourceModule("catalog");

function database(rows, options = {}) {
  const requests = [];
  const client = createClient(
    "https://records.example.test",
    "test-publishable-key",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          const url = new URL(input);
          requests.push({
            url,
            method: init.method,
            headers: new Headers(init.headers),
          });
          if (options.failure)
            return new Response(
              JSON.stringify({ code: "42501", message: "Denied" }),
              { status: 403 },
            );
          const relation = url.pathname.split("/").pop();
          let matched = [
            ...(options.tables?.[relation] ||
              (relation === "employee_directory"
                ? options.tables?.employees
                : undefined) ||
              rows),
          ];
          const selectedIds = url.searchParams.get("id");
          if (selectedIds?.startsWith("in.(")) {
            const ids = selectedIds.slice(4, -1).split(",");
            matched = matched.filter((row) => ids.includes(row.id));
          }
          // A test REST substitute for simple test phrases; PostgREST's actual
          // grammar/SQL and hosted RLS are covered separately by acceptance tests.
          for (const or of url.searchParams.getAll("or")) {
            const terms = [
              ...or.matchAll(/([a-z_]+)\.ilike\.("(?:[^"\\]|\\.)*")/g),
            ];
            if (terms.length)
              matched = matched.filter((row) =>
                terms.some(([, field, value]) =>
                  String(row[field] || "")
                    .toLowerCase()
                    .includes(JSON.parse(value).slice(1, -1).toLowerCase()),
                ),
              );
          }
          const offset = Number(url.searchParams.get("offset") || 0);
          const limit = Number(url.searchParams.get("limit") || 1000);
          if (init.method === "HEAD")
            return new Response(null, {
              headers: { "content-range": `*/${matched.length}` },
            });
          if (offset >= matched.length && offset > 0)
            return new Response(
              JSON.stringify({ code: "PGRST103", message: "Out of range" }),
              {
                status: 416,
                headers: { "content-range": `*/${matched.length}` },
              },
            );
          const page = matched.slice(offset, offset + limit);
          return new Response(JSON.stringify(page), {
            headers: {
              "content-type": "application/json",
              "content-range": `${offset}-${offset + page.length - 1}/${matched.length}`,
            },
          });
        },
      },
    },
  );
  return { client, requests };
}
const people = Array.from({ length: 160 }, (_, i) => ({
  id: String(i + 1),
  first_name: i === 149 ? "Taylor" : "Person",
  last_name: i === 149 ? "Rivera" : String(i + 1),
}));

test("record URLs tolerate repeated, malformed and excessively large parameters", () => {
  for (const value of [
    undefined,
    ["2", "3"],
    "-1",
    "0",
    "1.5",
    "Infinity",
    "1e5",
    "99999999",
  ])
    assert.equal(query.recordPage(value), 1);
  assert.equal(query.recordPage("9999999"), 1000000);
  assert.equal(query.recordPage("7"), 7);
  assert.equal(query.searchValue(["one", "two"]), "");
  assert.equal(query.searchValue(`  ${"a".repeat(120)}  `).length, 100);
});

test("pagination preserves other table pages and safely encodes search text", () => {
  const href = query.paginationHref(
    "time-off",
    {
      q: "A&B #1",
      page_time_off_requests: "3",
      page_leave_types: "2",
      redirect: "https://outside.test",
    },
    "time_off_requests",
    1,
  );
  const url = new URL(href, "https://portal.example.test");
  assert.equal(url.pathname, "/portal/time-off");
  assert.equal(url.searchParams.get("q"), "A&B #1");
  assert.equal(url.searchParams.get("page_leave_types"), "2");
  assert.equal(url.searchParams.has("page_time_off_requests"), false);
  assert.equal(url.searchParams.has("redirect"), false);
  assert.equal(url.hash, "#records-time_off_requests");
});

test("search quotes filter grammar and does not search numeric, boolean or Auth identifiers as text", () => {
  const filters = query.recordFilters(
    "id,title,available_days,is_active,auth_user_id",
    'x\",status.eq.approved)',
  );
  assert.equal(filters.length, 1);
  assert.equal(filters[0], 'title.ilike."%x\\\",status.eq.approved)%"');
  assert.equal(
    query.recordFilters("available_days,is_active", "active").length,
    0,
  );
  const pattern = query
    .recordFilters("title", "50%_done\\path")[0]
    .slice("title.ilike.".length);
  assert.equal(JSON.parse(pattern), "%50\\%\\_done\\\\path%");
});

test("exact dates validate the calendar and UUID search is typed", () => {
  assert.deepEqual(
    query.recordFilters("employee_id,work_date,worked_minutes", "2026-12-01"),
    ["work_date.eq.2026-12-01"],
  );
  assert.deepEqual(
    query.recordFilters("employee_id,work_date,worked_minutes", "2026-02-30"),
    [],
  );
  const id = "10000000-0000-4000-8000-000000000001";
  assert.deepEqual(
    query.recordFilters("employee_id,work_date,worked_minutes", id),
    [`employee_id.eq.${id}`],
  );
});

test("all tables without an id have explicit composite pagination identity", () => {
  const withoutId = new Set(
    Object.values(modules)
      .flatMap((m) => m.tables)
      .filter((t) => !t.columns.split(",").includes("id"))
      .map((t) => t.key),
  );
  // Some projections omit an existing base-table ID; views/composite-key tables
  // must never request a nonexistent id column.
  for (const key of [
    "employee_roles",
    "employee_time_off_balances",
    "employee_timesheets",
    "employee_turnover_monthly",
    "learning_lesson_progress",
  ]) {
    assert.ok(withoutId.has(key));
    assert.equal(query.recordIdentity(key).includes("id"), false);
  }
});

test("employees beyond the old 100-row cap are reachable with stable ordering", async () => {
  const db = database(people);
  const result = await loadRecordPage(
    db.client,
    "employees",
    "id,first_name,last_name",
    6,
    "",
  );
  assert.equal(result.error, false);
  assert.equal(result.count, 160);
  assert.equal(result.rows.length, 25);
  assert.equal(result.rows[24].first_name, "Taylor");
  assert.equal(db.requests[0].url.searchParams.get("order"), "id.asc");
  assert.equal(db.requests[0].url.searchParams.get("offset"), "125");
  assert.equal(db.requests[0].headers.get("prefer"), "count=exact");
});

test("database search finds a full name beyond the first 100 records before applying a range", async () => {
  const db = database(people);
  const result = await loadRecordPage(
    db.client,
    "employees",
    "id,first_name,last_name",
    1,
    "Taylor Rivera",
  );
  assert.equal(result.error, false);
  assert.equal(result.count, 1, String(db.requests[0].url));
  assert.equal(result.rows[0].id, "150");
  assert.equal(db.requests[0].url.searchParams.getAll("or").length, 2);
});

test("stale pages recover to the last available page after a REST 416", async () => {
  const db = database(people);
  const result = await loadRecordPage(
    db.client,
    "employees",
    "id,first_name",
    999,
    "",
  );
  assert.equal(result.error, false);
  assert.equal(result.page, 7);
  assert.equal(result.rows.length, 10);
  assert.equal(db.requests[1].method, "HEAD");
});

test("an empty dataset recovers to page one and genuine permission failures remain errors", async () => {
  const empty = database([]);
  const result = await loadRecordPage(
    empty.client,
    "employees",
    "id,first_name",
    5,
    "",
  );
  assert.equal(result.page, 1);
  assert.equal(result.count, 0);
  assert.equal(result.error, false);
  const denied = database(people, { failure: true });
  const failure = await loadRecordPage(
    denied.client,
    "employees",
    "id,first_name",
    1,
    "",
  );
  assert.equal(failure.error, true);
  assert.equal(failure.count, null);
  assert.deepEqual(failure.rows, []);
});

test("unsupported searches do not send ilike requests against numeric/date-only tables", async () => {
  const db = database([]);
  const result = await loadRecordPage(
    db.client,
    "employee_timesheets",
    "employee_id,work_date,worked_minutes",
    1,
    "active",
  );
  assert.equal(result.searchUnsupported, true);
  assert.equal(db.requests.length, 0);
});

function moduleLoader(client) {
  return sourceModule("data", {
    "server-only": {},
    "@/lib/supabase/server": { createClient: async () => client },
    "./record-loader": { loadRecordPage },
    "./record-query": query,
    "./manager-choices": sourceModule("manager-choices"),
  }).loadModule;
}

test("benefit review labels requests and includes only eligible pending requests", () => {
  const { optionsForAction } = sourceModule("data", {
    "server-only": {},
    "@/lib/supabase/server": {},
    "./record-loader": { loadRecordPage },
    "./record-query": query,
    "./manager-choices": {},
  });
  const rows = [
    {
      id: "one",
      employee_id: "employee-1",
      benefit_plan_id: "health",
      status: "pending",
    },
    {
      id: "two",
      employee_id: "employee-2",
      benefit_plan_id: "health",
      status: "pending",
    },
    {
      id: "self",
      employee_id: "admin",
      benefit_plan_id: "health",
      status: "pending",
    },
    {
      id: "reviewed",
      employee_id: "employee-1",
      benefit_plan_id: "health",
      status: "approved",
    },
  ];
  const base = {
    employees: [
      { id: "employee-1", label: "First Employee" },
      { id: "employee-2", label: "Second Employee" },
    ],
    benefit_plans: [{ id: "health", label: "Health Plan" }],
  };
  assert.deepEqual(
    optionsForAction(
      { benefit_change_requests: { rows } },
      base,
      "benefit.review",
      "admin",
    ).benefit_change_requests,
    [
      { id: "one", label: "First Employee • Health Plan • pending" },
      { id: "two", label: "Second Employee • Health Plan • pending" },
    ],
  );
});

test("time-off requests offer active leave types while retaining historical labels", () => {
  const { optionsForAction } = sourceModule("data", {
    "server-only": {},
    "@/lib/supabase/server": {},
    "./record-loader": { loadRecordPage },
    "./record-query": query,
    "./manager-choices": {},
  });
  const datasets = {
    leave_types: {
      rows: [
        { id: "active", name: "Annual leave", is_active: true },
        { id: "inactive", name: "Previous leave", is_active: false },
      ],
    },
  };
  const base = {
    leave_types: [
      { id: "active", label: "Annual leave" },
      { id: "inactive", label: "Previous leave" },
    ],
  };
  assert.deepEqual(
    optionsForAction(datasets, base, "leave.request", "actor").leave_types,
    [base.leave_types[0]],
  );
  assert.deepEqual(
    optionsForAction(datasets, base, "leave.grant", "actor").leave_types,
    base.leave_types,
  );
  assert.deepEqual(
    optionsForAction(
      { leave_types: { rows: [] } },
      {},
      "leave.request",
      "actor",
    ).leave_types,
    [],
  );
});

test("manual onboarding choices exclude another owner's work, finished tasks and Academy-linked tasks", () => {
  const { optionsForAction } = sourceModule("data", {
    "server-only": {},
    "@/lib/supabase/server": {},
    "./record-loader": { loadRecordPage },
    "./record-query": query,
    "./manager-choices": {},
  });
  const rows = [
    {
      id: "own",
      employee_id: "actor",
      owner_role: "employee",
      status: "pending",
    },
    {
      id: "other",
      employee_id: "other",
      owner_role: "employee",
      status: "pending",
    },
    {
      id: "manager",
      employee_id: "other",
      owner_role: "manager",
      status: "pending",
    },
    {
      id: "self-manager",
      employee_id: "actor",
      owner_role: "manager",
      status: "pending",
    },
    { id: "hr", employee_id: "other", owner_role: "hr", status: "pending" },
    {
      id: "lesson",
      employee_id: "actor",
      owner_role: "employee",
      status: "pending",
      learning_lesson_id: "lesson",
    },
    {
      id: "done",
      employee_id: "actor",
      owner_role: "employee",
      status: "completed",
    },
  ];
  for (const role of ["employee", "manager", "recruiter", "hr", "admin"]) {
    const choices = optionsForAction(
      { employee_onboarding_tasks: { rows } },
      {},
      "task.complete",
      "actor",
      [role],
    );
    assert.deepEqual(
      choices.employee_onboarding_tasks.map((r) => r.id),
      ["hr", "admin"].includes(role)
        ? ["own", "manager", "hr"]
        : role === "manager"
          ? ["own", "manager"]
          : ["own"],
    );
  }
});

test("search and page changes do not remove unrelated action choices", async () => {
  const db = database([], { tables: { employees: people } });
  const result = await moduleLoader(db.client)(
    {
      tables: [{ key: "employees", columns: "id,first_name,last_name" }],
      forms: [{ fields: [{ source: "employees" }] }],
    },
    {},
    "Taylor Rivera",
  );
  assert.equal(result.datasets.employees.rows.length, 1);
  assert.equal(result.options.employees.length, 160);
  assert.equal(result.optionsError, false);
});

test("older records are actionable and missing employee labels are fetched for the visible page", async () => {
  const employees = Array.from({ length: 1200 }, (_, i) => ({
    id: String(i + 1),
    first_name: "Person",
    last_name: String(i + 1),
  }));
  const db = database([], {
    tables: {
      employees,
      time_off_requests: [
        { id: "request-1", employee_id: "1200", status: "pending" },
      ],
    },
  });
  const result = await moduleLoader(db.client)({
    tables: [{ key: "time_off_requests", columns: "id,employee_id,status" }],
    forms: [],
  });
  assert.equal(
    result.options.employees.find((p) => p.id === "1200").label,
    "Person 1200",
  );
  assert.equal(result.optionsLimited, false);
  const employeeLookup = db.requests.find(({ url }) =>
    url.pathname.endsWith("/employee_directory"),
  );
  assert.equal(employeeLookup.url.searchParams.get("id"), "in.(1200)");
  assert.equal(employeeLookup.url.searchParams.has("limit"), false);
  assert.equal(result.optionsError, false);
  const page = await moduleLoader(db.client)(
    {
      tables: [{ key: "employees", columns: "id,first_name,last_name" }],
      forms: [],
    },
    { page_employees: "41" },
  );
  assert.ok(page.optionDatasets.employees.rows.find((p) => p.id === "1001"));
  assert.equal(page.datasets.employees.rows.length, 25);
});

test("modules omit unused department/location lists but retain requested choices and labels", async () => {
  const db = database([], {
    tables: {
      employees: people.map((person) => ({
        ...person,
        department_id: "department",
      })),
      departments: [{ id: "department", name: "Operations" }],
      work_locations: [{ id: "location", name: "Office" }],
    },
  });
  await moduleLoader(db.client)({
    tables: [{ key: "time_off_requests", columns: "id,employee_id,status" }],
    forms: [],
  });
  const tables = () =>
    db.requests.map(({ url }) => url.pathname.split("/").at(-1));
  assert.ok(!tables().includes("employees"));
  assert.ok(!tables().includes("departments"));
  assert.ok(!tables().includes("work_locations"));
  const result = await moduleLoader(db.client)({
    tables: [{ key: "employees", columns: "id,first_name,department_id" }],
    forms: [{ fields: [{ source: "work_locations" }] }],
  });
  assert.equal(result.options.departments[0].label, "Operations");
  assert.equal(result.options.work_locations[0].label, "Office");
});

test("directory navigation fetches one page and only referenced label records", async () => {
  const db = database([], {
    tables: {
      employees: people.map((person) => ({
        ...person,
        department_id: "ops",
        location_id: null,
        manager_id: null,
      })),
      departments: [{ id: "ops", name: "Operations" }],
    },
  });
  const result = await moduleLoader(db.client)(modules.people);
  assert.ok(db.requests[0].url.pathname.endsWith("/employee_directory"));
  assert.equal(result.datasets.employees.rows.length, 25);
  assert.equal(
    db.requests.length,
    2,
    "One page query plus one batched department lookup",
  );
  assert.ok(
    db.requests.every(
      ({ url }) =>
        !url.searchParams.has("limit") ||
        url.searchParams.get("limit") === "25",
    ),
  );
  assert.equal(result.options.departments[0].label, "Operations");
});

test("large action-choice lists resolve labels in bounded batches without dropping choices", async () => {
  const employees = Array.from({ length: 251 }, (_, index) => ({
    id: String(index + 1),
    first_name: "Person",
    last_name: String(index + 1),
  }));
  const requests = employees.map((employee) => ({
    id: `request-${employee.id}`,
    employee_id: employee.id,
    status: "pending",
  }));
  const db = database([], {
    tables: { employees, time_off_requests: requests },
  });
  const result = await moduleLoader(db.client)({
    tables: [{ key: "time_off_requests", columns: "id,employee_id,status" }],
    forms: [{ fields: [{ source: "time_off_requests" }] }],
  });
  assert.equal(result.options.time_off_requests.length, 251);
  assert.equal(result.options.employees.length, 251);
  const labelRequests = db.requests.filter(({ url }) =>
    url.pathname.endsWith("/employee_directory"),
  );
  assert.equal(labelRequests.length, 3);
  assert.ok(
    labelRequests.every(
      ({ url }) =>
        url.searchParams.get("id").slice(4, -1).split(",").length <= 100,
    ),
  );
});

for (const role of ["employee", "manager", "recruiter", "hr", "admin"]) {
  const { hasAccess } = sourceModule("catalog");
  test(`${role}: every permitted module loads only explicit form choices and visible references`, async () => {
    for (const [section, spec] of Object.entries(modules)) {
      if (!hasAccess([role], spec.access) || section === "settings") continue;
      const visible = {
        ...spec,
        tables: spec.tables.filter((table) => hasAccess([role], table.access)),
        forms: spec.forms.filter((form) => hasAccess([role], form.access)),
      };
      const db = database([]);
      const result = await moduleLoader(db.client)(visible, {}, "", "org");
      assert.equal(
        Object.values(result.datasets).some((dataset) => dataset.error),
        false,
        section,
      );
      assert.equal(result.optionsError, false, section);
      const choiceSources = new Set(
        visible.forms.flatMap((form) =>
          form.fields.flatMap((field) => (field.source ? [field.source] : [])),
        ),
      );
      for (const { url } of db.requests) {
        if (url.searchParams.get("limit") === "1000") {
          const key = url.pathname.split("/").at(-1);
          assert.ok(
            choiceSources.has(key) ||
              (key === "employees" && choiceSources.has("managers")) ||
              (key === "recruiting_interviewer_choices" &&
                choiceSources.has("recruiting_interviewers")),
            `${section} fetched unnecessary ${key} list`,
          );
        }
      }
    }
  });
}
