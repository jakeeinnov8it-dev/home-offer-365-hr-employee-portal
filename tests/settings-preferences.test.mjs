import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";

const { loadAccountPreferences } = sourceModule("settings-data");
for (const scenario of [
  {
    name: "saved disabled preference",
    rows: [{ email_updates: false }],
    expected: false,
  },
  {
    name: "missing preference uses the schema default",
    rows: [],
    expected: true,
  },
  {
    name: "failed preference stays unavailable",
    rows: [],
    expected: null,
    failed: true,
  },
]) {
  test(scenario.name, async () => {
    let request;
    const db = createClient("https://settings.example.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input) => {
          request = new URL(input);
          return new Response(
            JSON.stringify(
              scenario.failed ? { message: "Unavailable" } : scenario.rows,
            ),
            {
              status: scenario.failed ? 503 : 200,
              headers: { "Content-Type": "application/json" },
            },
          );
        },
      },
    });
    const result = await loadAccountPreferences(db, "current-employee");
    assert.equal(request.pathname, "/rest/v1/employee_preferences");
    assert.equal(
      request.searchParams.get("employee_id"),
      "eq.current-employee",
    );
    assert.equal(result.emailUpdates, scenario.expected);
    assert.equal(result.error, Boolean(scenario.failed));
  });
}
