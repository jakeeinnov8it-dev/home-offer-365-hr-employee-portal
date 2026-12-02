import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { sourceModule } from "./helpers/load-portal-module.mjs";
const { loadNotificationPreview, notificationDestination } =
  sourceModule("notification-data");
for (const unread of [false, true])
  test(`notification preview is scoped and bounded (${unread ? "unread" : "recent"})`, async () => {
    const calls = [];
    const db = createClient("https://notifications.example.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          const url = new URL(input);
          calls.push({ url, method: init.method });
          return init.method === "HEAD"
            ? new Response(null, { headers: { "content-range": "*/12" } })
            : new Response(
                JSON.stringify([
                  { id: "notice", title: "Decision", read_at: null },
                ]),
                { headers: { "Content-Type": "application/json" } },
              );
        },
      },
    });
    const result = await loadNotificationPreview(db, "org", "actor", unread);
    assert.equal(result.unreadCount, 12);
    assert.equal(result.items.length, 1);
    for (const { url } of calls) {
      assert.equal(url.searchParams.get("organization_id"), "eq.org");
      assert.equal(url.searchParams.get("employee_id"), "eq.actor");
    }
    const list = calls.find((call) => call.method !== "HEAD").url;
    assert.equal(list.searchParams.get("limit"), "10");
    assert.equal(list.searchParams.get("order"), "created_at.desc,id.desc");
    assert.equal(list.searchParams.get("read_at"), unread ? "is.null" : null);
  });
test("failed notifications remain unavailable rather than false empty success", async () => {
  const db = createClient("https://notifications.example.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async () =>
        new Response(JSON.stringify({ message: "Denied" }), { status: 403 }),
    },
  });
  const result = await loadNotificationPreview(db, "org", "actor");
  assert.equal(result.error, true);
  assert.equal(result.unreadCount, null);
  assert.deepEqual(result.items, []);
});
test("notification destinations use a fixed internal allowlist", () => {
  const id = "20000000-0000-4000-8000-000000000001";
  assert.equal(
    notificationDestination({
      resource_type: "time_off_requests",
      resource_id: id,
    }),
    `/portal/time-off?q=${id}`,
  );
  assert.equal(
    notificationDestination({
      resource_type: "https://example.com",
      resource_id: id,
    }),
    "/portal/updates",
  );
  assert.equal(
    notificationDestination({
      resource_type: "recruiting_offers",
      resource_id: "javascript:bad",
    }),
    "/portal/updates",
  );
});
