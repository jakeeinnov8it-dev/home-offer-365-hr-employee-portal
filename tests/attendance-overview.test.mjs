import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const state = sourceModule("attendance-state");
const calendar = sourceModule("hr-home-data");
const { loadAttendance } = sourceModule("attendance-data", {
  "./attendance-state": state,
  "./hr-home-data": calendar,
});
const org = "10000000-0000-4000-8000-000000000001";
const employee = "20000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-01T02:00:00Z");
function database({ event = "clock_in", empty = false, failure = "" } = {}) {
  const requests = [];
  const db = createClient("https://attendance.example.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input);
        const table = url.pathname.split("/").pop();
        requests.push({ url, table, method: init.method });
        if (table === failure)
          return new Response(JSON.stringify({ message: "Unavailable" }), {
            status: 403,
          });
        if (init.method === "HEAD")
          return new Response(null, { headers: { "content-range": "*/2" } });
        const rows = empty
          ? []
          : table === "attendance_events"
            ? [
                {
                  id: "event-1",
                  event_type: event,
                  occurred_at: "2026-11-29T23:00:00Z",
                  source: "portal",
                },
              ]
            : [
                {
                  work_date: "2026-11-30",
                  first_clock_in: "2026-11-30T14:00:00Z",
                  last_clock_out: "2026-11-30T22:00:00Z",
                  worked_minutes: "450.50",
                  corrected: true,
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

test("clock states offer valid next transitions, including break and first clock-in", () => {
  assert.equal(state.clockState(undefined), "idle");
  assert.equal(state.clockState("clock_in"), "working");
  assert.equal(state.clockState("break_start"), "break");
  assert.equal(state.clockState("break_end"), "working");
  assert.equal(state.clockState("clock_out"), "out");
  assert.deepEqual(
    state.clockActions.break.map((action) => action.value),
    ["break_end"],
  );
  assert.deepEqual(
    state.clockActions.working.map((action) => action.value),
    ["break_start", "clock_out"],
  );
  assert.deepEqual(
    state.clockActions.idle.map((action) => action.value),
    ["clock_in"],
  );
  assert.equal(state.clockState("unexpected"), "unavailable");
  assert.deepEqual(state.clockActions.unavailable, []);
});

test("worked-time formatting preserves zero and does not invent values for invalid totals", () => {
  assert.equal(state.workedTime(0), "00h 00m");
  assert.equal(state.workedTime(450.5), "07h 30m");
  for (const value of [null, NaN, -1])
    assert.equal(state.workedTime(value), "—");
});

test("personal attendance queries scope both organization and employee, even for an HR viewer", async () => {
  const { db, requests } = database();
  const result = await loadAttendance(
    db,
    org,
    employee,
    "America/New_York",
    now,
  );
  assert.equal(result.error, false);
  for (const request of requests) {
    assert.equal(request.url.searchParams.get("organization_id"), `eq.${org}`);
    assert.equal(request.url.searchParams.get("employee_id"), `eq.${employee}`);
  }
  assert.equal(result.pendingCorrections, 2);
});

test("calendar week is Monday through company-local today and approved totals come from the timesheet view", async () => {
  const { db, requests } = database();
  const result = await loadAttendance(
    db,
    org,
    employee,
    "America/New_York",
    now,
  );
  assert.equal(result.calendar.today, "2026-11-30");
  assert.equal(result.weekStart, "2026-11-30");
  assert.equal(result.todayMinutes, 450.5);
  assert.equal(result.weekMinutes, 450.5);
  assert.equal(result.today.corrected, true);
  const request = requests.find(
    (entry) => entry.table === "employee_timesheets",
  );
  assert.deepEqual(request.url.searchParams.getAll("work_date"), [
    "gte.2026-11-30",
    "lte.2026-11-30",
  ]);
});

test("an unfinished previous-day shift stays working and is not reset at midnight", async () => {
  const { db, requests } = database();
  const result = await loadAttendance(
    db,
    org,
    employee,
    "America/New_York",
    now,
  );
  assert.equal(result.state, "working");
  const events = requests.find((entry) => entry.table === "attendance_events")
    .url.searchParams;
  assert.equal(events.has("occurred_at"), false);
  assert.equal(events.get("limit"), "6");
});

test("first-time users see empty history, zero worked time and the clock-in action", async () => {
  const { db } = database({ empty: true });
  const result = await loadAttendance(db, org, employee, "UTC", now);
  assert.equal(result.state, "idle");
  assert.equal(result.todayMinutes, 0);
  assert.equal(result.weekMinutes, 0);
  assert.equal(result.recordedDays, 0);
  assert.deepEqual(result.history, []);
});

test("clock-state failures disable punches while a timesheet failure keeps known clock state usable", async () => {
  const events = database({ failure: "attendance_events" });
  const unknown = await loadAttendance(events.db, org, employee, "UTC", now);
  assert.equal(unknown.state, "unavailable");
  assert.equal(unknown.error, true);
  const sheets = database({ failure: "employee_timesheets" });
  const partial = await loadAttendance(sheets.db, org, employee, "UTC", now);
  assert.equal(partial.state, "working");
  assert.equal(partial.todayMinutes, null);
  assert.equal(partial.weekMinutes, null);
  assert.equal(partial.recordedDays, null);
});
