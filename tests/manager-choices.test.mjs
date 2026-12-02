import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";
const { managerChoices } = sourceModule("manager-choices");

test("manager picker scopes role, organization, employment, linked login and self exclusion", async () => {
  let request;
  const db = createClient("https://managers.example.test", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url) => {
        request = new URL(url);
        return new Response("[]", {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  });
  const result = await managerChoices(db, "org", "self");
  assert.equal(result.error, null);
  assert.equal(request.searchParams.get("manager_role.role"), "eq.manager");
  assert.equal(request.searchParams.get("organization_id"), "eq.org");
  assert.equal(
    request.searchParams.get("employment_status"),
    "in.(active,leave)",
  );
  assert.equal(request.searchParams.get("auth_user_id"), "not.is.null");
  assert.equal(request.searchParams.get("id"), "neq.self");
  assert.match(
    request.searchParams.get("select"),
    /employee_roles_organization_id_employee_id_fkey!inner/,
  );
});
