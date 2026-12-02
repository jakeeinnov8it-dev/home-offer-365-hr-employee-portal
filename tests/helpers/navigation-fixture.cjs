// Local browser-test process only. Never load this in a deployed server.
// All Supabase requests terminate here; no hosted account or database is used.
const originalFetch = globalThis.fetch;
const roles = ["employee", "manager", "recruiter", "hr", "admin"];
function sessionFor(role) {
  const id = `00000000-0000-4000-8000-00000000000${roles.indexOf(role) + 1}`;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return {
    access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, exp, aud: "authenticated", role: "authenticated" })}.${Buffer.from("isolated-signature").toString("base64url")}`,
    refresh_token: "isolated-unused-refresh",
    expires_at: exp,
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id,
      aud: "authenticated",
      role: "authenticated",
      email: `${role}@fixture.invalid`,
      app_metadata: {},
      user_metadata: {},
    },
  };
}
globalThis.fetch = async function navigationFixture(input, init) {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (!url.hostname.endsWith(".supabase.co")) return originalFetch(input, init);
  if (url.pathname === "/auth/v1/token" && init?.method === "POST") {
    const body = JSON.parse(init.body);
    const role = body.email?.split("@")[0];
    if (!roles.includes(role) || body.password !== "isolated-fixture-password")
      throw Error("Unexpected fixture credentials");
    return Response.json(sessionFor(role));
  }
  const headers = new Headers(init?.headers || input.headers);
  const token = (headers.get("authorization") || "").replace(/^Bearer /, "");
  let actor;
  try {
    actor = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
  } catch {
    /* Anonymous request. */
  }
  const role = roles[Number(actor?.sub?.slice(-1)) - 1];
  if (!role)
    return Response.json(
      { code: "bad_jwt", message: "Invalid fixture session" },
      { status: 401 },
    );
  if (url.pathname.startsWith("/auth/v1/")) {
    if (url.pathname === "/auth/v1/logout")
      return new Response(null, { status: 204 });
    if (url.pathname !== "/auth/v1/user")
      throw Error(`Unexpected fixture Auth request: ${url.pathname}`);
    if (actor.fixture_failure === "temporary")
      return Response.json(
        { code: "unexpected_failure", message: "Fixture service unavailable" },
        { status: 500 },
      );
    if (actor.fixture_failure === "revoked")
      return Response.json(
        { code: "session_not_found", message: "Fixture session revoked" },
        { status: 401, headers: { "x-supabase-api-version": "2024-01-01" } },
      );
    return Response.json({
      id: actor.sub,
      aud: "authenticated",
      role: "authenticated",
      email: `${role}@fixture.invalid`,
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    });
  }
  if (!url.pathname.startsWith("/rest/v1/"))
    throw Error(`Unexpected fixture request: ${url.pathname}`);
  const table = url.pathname.split("/").at(-1);
  let rows = [];
  if (
    table === "employees" &&
    (url.searchParams.has("auth_user_id") ||
      url.searchParams.get("select") === "profile_photo_key")
  )
    rows = [
      {
        id: actor.sub,
        organization_id: "00000000-0000-4000-8000-000000000010",
        first_name: "Fixture",
        last_name: role,
        preferred_name: null,
        phone: null,
        work_email: `${role}@fixture.invalid`,
        job_title: role,
        employee_number: `FIXTURE-${role}`,
        employment_status: "active",
        profile_photo_key: null,
      },
    ];
  if (table === "employee_roles")
    rows = [...new Set(["employee", role])].map((role) => ({
      role,
      employee_id: actor.sub,
    }));
  if (table === "organizations")
    rows = [
      { name: "Isolated test organization", timezone: "America/New_York" },
    ];
  const responseHeaders = {
    "content-type": "application/json",
    "content-range": rows.length
      ? `0-${rows.length - 1}/${rows.length}`
      : "*/0",
  };
  if (init?.method === "HEAD")
    return new Response(null, { headers: responseHeaders });
  if (headers.get("accept")?.includes("application/vnd.pgrst.object+json"))
    return Response.json(rows[0] || null, { headers: responseHeaders });
  return Response.json(rows, { headers: responseHeaders });
};
