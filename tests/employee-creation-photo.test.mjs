import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceModule } from "./helpers/load-portal-module.mjs";
const { finishEmployeeCreation } = sourceModule("employee-creation-workflow");
const catalog = sourceModule("catalog");
const invitationErrors = sourceModule("invitation-errors");
const id = "10000000-0000-4000-8000-000000000001";
const photo = () => new File(["fixture"], "photo.png", { type: "image/png" });
test("photo is optional and the existing employee is invited once", async () => {
  let calls = 0;
  const r = await finishEmployeeCreation({
    employeeId: id,
    photo: null,
    savePhoto: async () => {
      throw Error("not called");
    },
    sendInvitation: async (target) => {
      assert.equal(target, id);
      calls++;
    },
  });
  assert.equal(calls, 1);
  assert.equal(r.warning, false);
  assert.equal(r.employeeId, id);
});
test("new photo is assigned to the provisioned employee with empty expected key before invite", async () => {
  const calls = [];
  const r = await finishEmployeeCreation({
    employeeId: id,
    photo: photo(),
    savePhoto: async (f) => {
      calls.push("photo");
      assert.equal(f.get("employee_id"), id);
      assert.equal(f.get("expected_key"), "");
      assert.equal(f.get("operation"), "upload");
      assert.equal(f.get("photo").name, "photo.png");
      return { ok: true };
    },
    sendInvitation: async () => {
      calls.push("invite");
    },
  });
  assert.deepEqual(calls, ["photo", "invite"]);
  assert.match(r.message, /Profile photo saved/);
  assert.equal(r.warning, false);
});
for (const throws of [false, true])
  test(`photo failure preserves employee and still sends invitation (throws=${throws})`, async () => {
    let invites = 0;
    const r = await finishEmployeeCreation({
      employeeId: id,
      photo: photo(),
      savePhoto: async () => {
        if (throws) throw Error("private detail");
        return { ok: false };
      },
      sendInvitation: async () => {
        invites++;
      },
    });
    assert.equal(invites, 1);
    assert.equal(r.ok, true);
    assert.equal(r.warning, true);
    assert.equal(r.employeeId, id);
    assert.match(r.message, /photo could not be saved/);
    assert.ok(!r.message.includes("private detail"));
  });
test("invitation failure retains created employee/photo and exposes a recoverable partial result", async () => {
  const r = await finishEmployeeCreation({
    employeeId: id,
    photo: photo(),
    savePhoto: async () => ({ ok: true }),
    sendInvitation: async () => {
      throw Error("Invitation could not be sent.");
    },
  });
  assert.equal(r.ok, true);
  assert.equal(r.warning, true);
  assert.equal(r.employeeId, id);
  assert.match(r.message, /Employee record created/);
  assert.match(r.message, /Invitation could not be sent/);
  assert.match(r.message, /Profile photo saved/);
});
function realAction(roles = ["hr"], provisionError = null) {
  const calls = [];
  const db = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: provisionError ? null : id, error: provisionError };
    },
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      single: async () => ({
        data: {
          id,
          work_email: "staff@example.test",
          auth_user_id: null,
          employment_status: "invited",
        },
        error: null,
      }),
    }),
  };
  const linked = {
    update() {
      return this;
    },
    eq() {
      return this;
    },
    is() {
      return this;
    },
    select: async () => ({ data: [{ id }], error: null }),
  };
  const { mutate } = sourceModule("actions", {
    "next/cache": { revalidatePath: () => {} },
    "@/features/access/employee-access": {
      getEmployeeAccess: async () => ({
        status: "ready",
        employee: { id: "actor", organization_id: "org" },
        roles,
      }),
    },
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/supabase/admin": {
      createAdminClient: () => ({
        auth: {
          admin: {
            inviteUserByEmail: async () => {
              calls.push(["invite"]);
              return { data: { user: { id: "auth-user" } }, error: null };
            },
          },
        },
        from: () => linked,
      }),
    },
    "./catalog": catalog,
    "./invitation-errors": invitationErrors,
    "./employee-creation-workflow": { finishEmployeeCreation },
    "./profile-photo-actions": {
      saveProfilePhoto: async (_, f) => {
        calls.push(["photo", f.get("employee_id"), f.get("photo").name]);
        return { ok: true, message: "Saved" };
      },
    },
  });
  return { mutate, calls };
}
function form() {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    _action: "employee.create",
    first_name: "Alex",
    last_name: "Morgan",
    email: "staff@example.test",
    employee_number: "EMP-REVIEW",
    job_title: "Engineer",
    start_date: "2026-12-15",
  }))
    f.set(k, v);
  f.set("creation_photo", photo());
  return f;
}
test("actual creation action enforces HR role before provision/photo/invitation", async () => {
  const { mutate, calls } = realAction(["employee"]);
  assert.equal((await mutate({}, form())).ok, false);
  assert.equal(calls.length, 0);
});
test("actual creation action binds optional photo to server-provisioned ID", async () => {
  const previous = process.env.APP_URL;
  process.env.APP_URL = "https://portal.example.test";
  try {
    const { mutate, calls } = realAction();
    const r = await mutate({}, form());
    assert.equal(r.employeeId, id);
    assert.equal(r.warning, false);
    assert.deepEqual(
      calls.map((c) => c[0]),
      ["provision_employee", "photo", "invite"],
    );
    assert.deepEqual(calls[1], ["photo", id, "photo.png"]);
    assert.equal(calls[0][1].start_value, "2026-12-15");
  } finally {
    if (previous === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous;
  }
});
test("provision failure does not attempt photo or invitation", async () => {
  const previous = process.env.APP_URL;
  process.env.APP_URL = "https://portal.example.test";
  try {
    const { mutate, calls } = realAction(["hr"], {
      code: "23505",
      message: "duplicate",
    });
    const r = await mutate({}, form());
    assert.equal(r.ok, false);
    assert.equal(r.employeeId, undefined);
    assert.deepEqual(
      calls.map((c) => c[0]),
      ["provision_employee"],
    );
  } finally {
    if (previous === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous;
  }
});

test("invitation errors distinguish delivery, account, rate, credentials and transport without exposing provider messages", () => {
  for (const [error, match] of [
    [
      { code: "email_address_not_authorized", status: 403 },
      /default email service/,
    ],
    [{ code: "email_exists", status: 422 }, /already exists/],
    [{ code: "over_email_send_rate_limit", status: 429 }, /rate limit/],
    [{ code: "not_admin", status: 403 }, /credentials/],
    [{ status: 0 }, /network/],
    [
      {
        code: "unexpected_failure",
        status: 500,
        message: "SMTP error private-credential@example.test",
      },
      /SMTP host/,
    ],
    [
      { status: 500, message: "private-credential@example.test" },
      /Auth error logs/,
    ],
  ]) {
    const message = invitationErrors.invitationFailure(error);
    assert.match(message, match);
    assert.ok(!message.includes("private-credential@example.test"));
    assert.match(message, /Do not create it again/);
  }
});
test("partial creation retains the guarded photo action's actionable error", async () => {
  const result = await finishEmployeeCreation({
    employeeId: id,
    photo: photo(),
    savePhoto: async () => ({
      ok: false,
      message: "This image could not be read. Choose a valid still image.",
    }),
    sendInvitation: async () => {},
  });
  assert.equal(result.employeeId, id);
  assert.match(result.message, /This image could not be read/);
  assert.equal(result.warning, true);
});
