import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { sourceModule } from "./helpers/load-portal-module.mjs";

// Actual PostgreSQL engine in memory. Auth identities and Storage catalog are
// test substitutes; this does not verify Supabase email, network or object bytes.
const db = new PGlite();
const org = "10000000-0000-4000-8000-000000000001";
const otherOrg = "10000000-0000-4000-8000-000000000002";
const ids = {
  hr: "20000000-0000-4000-8000-000000000001",
  manager: "20000000-0000-4000-8000-000000000002",
  employee: "20000000-0000-4000-8000-000000000003",
  outsider: "20000000-0000-4000-8000-000000000004",
  unlinked: "20000000-0000-4000-8000-000000000005",
  recruiter: "20000000-0000-4000-8000-000000000006",
};
const type = "30000000-0000-4000-8000-000000000001";

for (const state of ["invited", "terminated", "unlinked"]) {
  test(`reporting assignment rejects a Manager account that is ${state}`, async () => {
    await assert.rejects(
      db.transaction(async (tx) => {
        if (state === "unlinked")
          await tx.query(
            "update public.employees set auth_user_id=null where id=$1",
            [ids.manager],
          );
        else
          await tx.query(
            "update public.employees set employment_status=$1 where id=$2",
            [state, ids.manager],
          );
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          ids.hr,
        ]);
        await tx.query(
          "select public.provision_employee('New','Person','state-check@example.test','state-check','Test','2026-12-01',array['employee'],$1,null,null)",
          [ids.manager],
        );
      }),
      /Manager role/,
    );
  });
}

test("HR with an additional Manager role remains eligible, including on leave", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query(
        "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'manager')",
        [org, ids.hr],
      );
      await tx.query(
        "update public.employees set employment_status='leave' where id=$1",
        [ids.hr],
      );
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.hr,
      ]);
      const result = await tx.query(
        "select public.provision_employee('New','Person','dual-manager@example.test','dual-manager','Test','2026-12-01',array['employee'],$1,null,null) as id",
        [ids.hr],
      );
      assert.ok(result.rows[0].id);
      throw new Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
});

for (const role of ["employee", "hr", "recruiter", "outsider"]) {
  test(`new reporting assignment rejects ${role} without eligible Manager access`, async () => {
    await assert.rejects(
      as("hr", (tx) =>
        tx.query(
          "select public.provision_employee('New','Person',$1,$2,'Test','2026-12-01',array['employee'],$3,null,null)",
          [
            `manager-check-${role}@example.test`,
            `manager-check-${role}`,
            ids[role],
          ],
        ),
      ),
      /Manager role/,
    );
  });
}

test("new reporting assignment accepts an eligible manager", async () => {
  const result = await as("hr", (tx) =>
    tx.query(
      "select public.provision_employee('New','Person','eligible-manager-check@example.test','eligible-manager-check','Test','2026-12-01',array['employee'],$1,null,null) as id",
      [ids.manager],
    ),
  );
  assert.ok(result.rows[0].id);
});

test("reporting assignments reject a circular chain across several managers", async () => {
  const chain = "20000000-0000-4000-8000-000000000077";
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query(
        "insert into auth.users values($1,'chain-manager@example.test',now())",
        [chain],
      );
      await tx.query(
        "insert into public.employees(id,organization_id,auth_user_id,employee_number,work_email,first_name,last_name,job_title,employment_status,start_date,manager_id) values($1,$2,$1,'chain-manager','chain-manager@example.test','Chain','Manager','Manager','active','2026-01-01',$3)",
        [chain, org, ids.manager],
      );
      await tx.query(
        "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'manager'),($1,$3,'manager')",
        [org, chain, ids.employee],
      );
      await tx.query("update public.employees set manager_id=$1 where id=$2", [
        chain,
        ids.employee,
      ]);
      await tx.query("update public.employees set manager_id=$1 where id=$2", [
        ids.employee,
        ids.manager,
      ]);
    }),
    /circular reporting chain/,
  );
});
async function as(role, callback) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      ids[role],
    ]);
    return callback(tx);
  });
}
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to authenticated,anon;
    create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth,storage to authenticated,anon;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated;`);
  for (const file of readdirSync(
    new URL("../supabase/migrations/", import.meta.url),
  )
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    try {
      await db.exec(
        readFileSync(
          new URL(`../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        ),
      );
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
  await db.query(
    "insert into public.organizations(id,name,slug) values($1,'Test organization','test-org'),($2,'Other organization','other-org')",
    [org, otherOrg],
  );
  for (const [name, id] of Object.entries(ids)) {
    await db.query("insert into auth.users values($1,$2,now())", [
      id,
      `${name}@example.test`,
    ]);
    if (name === "unlinked") continue;
    await db.query(
      "insert into public.employees(id,organization_id,auth_user_id,employee_number,work_email,first_name,last_name,job_title,employment_status,start_date,manager_id) values($1,$2,$1,$3,$4,$3,'Test','Test role','active','2026-01-01',$5)",
      [
        id,
        name === "outsider" ? otherOrg : org,
        name,
        `${name}@example.test`,
        name === "employee" ? ids.manager : null,
      ],
    );
    await db.query(
      "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,$3)",
      [
        name === "outsider" ? otherOrg : org,
        id,
        name === "outsider" ? "employee" : name,
      ],
    );
  }
  await db.query(
    "insert into public.leave_types(id,organization_id,name) values($1,$2,'Test leave')",
    [type, org],
  );
});
after(async () => {
  await db.close();
});

test("private employee rows are limited to self, direct manager and HR", async () => {
  const own = await as("employee", (tx) =>
    tx.query(
      "select id,phone,auth_user_id,employee_number from public.employees",
    ),
  );
  assert.deepEqual(
    own.rows.map((r) => r.id),
    [ids.employee],
  );
  const recruiter = await as("recruiter", (tx) =>
    tx.query("select id from public.employees"),
  );
  assert.deepEqual(
    recruiter.rows.map((r) => r.id),
    [ids.recruiter],
  );
  const manager = await as("manager", (tx) =>
    tx.query("select id from public.employees"),
  );
  assert.ok(manager.rows.some((r) => r.id === ids.employee));
  assert.ok(
    !manager.rows.some(
      (r) => r.id === ids.hr || r.id === ids.recruiter || r.id === ids.outsider,
    ),
  );
});

test("removing Manager access immediately removes direct-report private reads without rewriting reporting lines", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query(
        "delete from public.employee_roles where employee_id=$1 and role='manager'",
        [ids.manager],
      );
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.manager,
      ]);
      const result = await tx.query(
        "select public.can_manage_employee($1) as permitted",
        [ids.employee],
      );
      assert.equal(result.rows[0].permitted, false);
      const employee = await tx.query(
        "select id from public.employees where id=$1",
        [ids.employee],
      );
      assert.equal(employee.rows.length, 0);
      const directory = await tx.query(
        "select id from public.employee_directory where id=$1",
        [ids.employee],
      );
      assert.equal(directory.rows.length, 1);
      throw Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
});

test("shared directory exposes work fields only, excludes invited/former staff and isolates tenants", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      for (const state of ["invited", "terminated"])
        await tx.query(
          "insert into public.employees(organization_id,employee_number,work_email,first_name,last_name,job_title,employment_status) values($1,$2,$3,'Hidden','Person','Test',$2)",
          [org, state, `${state}@example.test`],
        );
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.employee,
      ]);
      const directory = await tx.query(
        "select * from public.employee_directory",
      );
      assert.ok(directory.rows.some((r) => r.id === ids.hr));
      assert.ok(
        directory.rows.every(
          (r) => r.organization_id === org && r.last_name !== "Person",
        ),
      );
      for (const row of directory.rows)
        for (const column of [
          "phone",
          "auth_user_id",
          "employee_number",
          "start_date",
          "end_date",
          "employment_status",
        ])
          assert.equal(column in row, false, column);
      const direct = await tx.query(
        "select * from public.read_employee_directory()",
      );
      assert.deepEqual(direct.rows, directory.rows);
      throw Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
  const unlinked = await as("unlinked", (tx) =>
    tx.query("select * from public.employee_directory"),
  );
  assert.equal(unlinked.rows.length, 0);
  const other = await as("outsider", (tx) =>
    tx.query("select * from public.employee_directory"),
  );
  assert.ok(other.rows.length > 0);
  assert.ok(other.rows.every((r) => r.organization_id === otherOrg));
  for (const statement of [
    "select * from public.employee_directory",
    "select * from public.read_employee_directory()",
  ])
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.exec("set local role anon");
        await tx.query(statement);
      }),
      /permission denied/,
    );
});

test("onboarding setup stays with HR and employees see only their own employee-owned instructions", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      const template = (
        await tx.query(
          "insert into public.onboarding_templates(organization_id,name) values($1,'Private HR setup') returning id",
          [org],
        )
      ).rows[0].id;
      await tx.query(
        "insert into public.onboarding_template_tasks(organization_id,template_id,title,owner_role,instructions) values($1,$2,'Private checklist','hr','Internal HR instructions')",
        [org, template],
      );
      const created = await tx.query(
        "insert into public.employee_onboarding_tasks(organization_id,employee_id,title,instructions,owner_role) values($1,$2,'Employee step','Employee instructions','employee'),($1,$2,'Manager step','Manager instructions','manager'),($1,$2,'HR step','HR instructions','hr') returning id,owner_role",
        [org, ids.employee],
      );
      const taskIds = created.rows.map((r) => r.id);
      await tx.exec("set local role authenticated");
      for (const role of ["employee", "manager", "recruiter", "hr"]) {
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          ids[role],
        ]);
        for (const table of [
          "onboarding_templates",
          "onboarding_template_tasks",
        ]) {
          const result = await tx.query(`select * from public.${table}`);
          assert.equal(
            result.rows.length > 0,
            role === "hr",
            `${role}/${table}`,
          );
        }
        const tasks = await tx.query(
          "select owner_role from public.employee_onboarding_tasks where id=any($1)",
          [taskIds],
        );
        assert.deepEqual(
          tasks.rows.map((r) => r.owner_role).sort(),
          role === "hr"
            ? ["employee", "hr", "manager"]
            : role === "manager"
              ? ["employee", "manager"]
              : role === "employee"
                ? ["employee"]
                : [],
        );
      }
      throw Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
});

test("employees see assigned schedules rather than the company setup catalog", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      const schedules = await tx.query(
        "insert into public.work_schedules(organization_id,name,timezone,weekday,starts_at,ends_at,effective_from) values($1,'Assigned','America/New_York',1,'09:00','17:00','2026-01-01'),($1,'Unassigned','America/New_York',1,'10:00','18:00','2026-01-01') returning id,name",
        [org],
      );
      const assigned = schedules.rows.find((r) => r.name === "Assigned").id;
      await tx.query(
        "insert into public.employee_schedule_assignments(organization_id,employee_id,schedule_id,effective_from) values($1,$2,$3,'2026-01-01')",
        [org, ids.employee, assigned],
      );
      await tx.exec("set local role authenticated");
      for (const role of ["employee", "manager", "recruiter", "hr"]) {
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          ids[role],
        ]);
        const result = await tx.query(
          "select name from public.work_schedules where id=any($1)",
          [schedules.rows.map((r) => r.id)],
        );
        assert.deepEqual(
          result.rows.map((r) => r.name).sort(),
          role === "hr"
            ? ["Assigned", "Unassigned"]
            : role === "recruiter"
              ? []
              : ["Assigned"],
        );
      }
      throw Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
});

test("coworker photos remain visible without granting access to private employee rows", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      const photo = `${org}/${ids.hr}/40000000-0000-4000-8000-000000000099.jpg`;
      await tx.query(
        "insert into storage.objects(bucket_id,name) values('employee-photos',$1)",
        [photo],
      );
      await tx.query(
        "update public.employees set profile_photo_key=$1 where id=$2",
        [photo, ids.hr],
      );
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.employee,
      ]);
      const privateRows = await tx.query(
        "select id from public.employees where id=$1",
        [ids.hr],
      );
      assert.equal(privateRows.rows.length, 0);
      const objects = await tx.query(
        "select name from storage.objects where bucket_id='employee-photos' and name=$1",
        [photo],
      );
      assert.equal(objects.rows.length, 1);
      throw Error("rollback-fixture");
    }),
    /rollback-fixture/,
  );
});

test("notification read action updates only the signed-in employee's notification", async () => {
  const notice = (
    await db.query(
      "insert into public.employee_notifications(organization_id,employee_id,title,message,category) values($1,$2,'Read test','Test message','time-off') returning id",
      [org, ids.employee],
    )
  ).rows[0].id;
  await assert.rejects(
    as("recruiter", (tx) =>
      tx.query("select public.mark_notification_read($1)", [notice]),
    ),
    /not found/i,
  );
  const before = await db.query(
    "select read_at from public.employee_notifications where id=$1",
    [notice],
  );
  assert.equal(before.rows[0].read_at, null);
  await as("employee", (tx) =>
    tx.query("select public.mark_notification_read($1)", [notice]),
  );
  const after = await as("employee", (tx) =>
    tx.query("select read_at from public.employee_notifications where id=$1", [
      notice,
    ]),
  );
  assert.ok(after.rows[0].read_at);
});

test("profile photos allow self and HR edits, private member reads, safe replacement and removal", async () => {
  const photo = `${org}/${ids.employee}/40000000-0000-4000-8000-000000000001.jpg`;
  const replacement = `${org}/${ids.employee}/40000000-0000-4000-8000-000000000002.jpg`;
  await as("employee", (tx) =>
    tx.query(
      "insert into storage.objects(bucket_id,name) values('employee-photos',$1)",
      [photo],
    ),
  );
  await as("employee", (tx) =>
    tx.query("select public.set_employee_photo($1,null,$2)", [
      ids.employee,
      photo,
    ]),
  );
  const read = await as("manager", (tx) =>
    tx.query(
      "select name from storage.objects where bucket_id='employee-photos' and name=$1",
      [photo],
    ),
  );
  assert.equal(read.rows.length, 1);
  const outsider = await as("outsider", (tx) =>
    tx.query("select name from storage.objects where name=$1", [photo]),
  );
  assert.equal(outsider.rows.length, 0);
  await assert.rejects(
    as("recruiter", (tx) =>
      tx.query("select public.set_employee_photo($1,$2,null)", [
        ids.employee,
        photo,
      ]),
    ),
    /cannot change/,
  );
  await assert.rejects(
    as("outsider", (tx) =>
      tx.query(
        "insert into storage.objects(bucket_id,name) values('employee-photos',$1)",
        [replacement],
      ),
    ),
    /row-level/,
  );
  await as("hr", (tx) =>
    tx.query(
      "insert into storage.objects(bucket_id,name) values('employee-photos',$1)",
      [replacement],
    ),
  );
  await assert.rejects(
    as("hr", (tx) =>
      tx.query("select public.set_employee_photo($1,null,$2)", [
        ids.employee,
        replacement,
      ]),
    ),
    /changed/,
  );
  await as("hr", (tx) =>
    tx.query("select public.set_employee_photo($1,$2,$3)", [
      ids.employee,
      photo,
      replacement,
    ]),
  );
  const old = await as("hr", (tx) =>
    tx.query("delete from storage.objects where name=$1 returning name", [
      photo,
    ]),
  );
  assert.equal(old.rows.length, 1);
  const referenced = await as("employee", (tx) =>
    tx.query("delete from storage.objects where name=$1 returning name", [
      replacement,
    ]),
  );
  assert.equal(referenced.rows.length, 0);
  await as("employee", (tx) =>
    tx.query("select public.set_employee_photo($1,$2,null)", [
      ids.employee,
      replacement,
    ]),
  );
  const removed = await as("employee", (tx) =>
    tx.query("delete from storage.objects where name=$1 returning name", [
      replacement,
    ]),
  );
  assert.equal(removed.rows.length, 1);
  await assert.rejects(
    as("employee", (tx) =>
      tx.query("select public.set_employee_photo($1,null,$2)", [
        ids.employee,
        photo,
      ]),
    ),
    /valid employee photo/,
  );
  const anonymous = await db.query(
    "select has_function_privilege('anon','public.set_employee_photo(uuid,text,text)','execute') as allowed",
  );
  assert.equal(anonymous.rows[0].allowed, false);
});

test("prefilled employee saves preserve assignments and reject stale, self and reserved access changes", async () => {
  const created = await as("hr", (tx) =>
    tx.query(
      "select public.provision_employee('Editor','Test','editor@example.test','editor-1','Original','2026-12-01',array['manager','recruiter'],$1) as id",
      [ids.manager],
    ),
  );
  const id = created.rows[0].id;
  const snapshot = await db.query(
    "select updated_at from public.employees where id=$1",
    [id],
  );
  const version = snapshot.rows[0].updated_at;
  const args = [
    id,
    version,
    ["employee", "manager", "recruiter"],
    "Updated",
    "2026-12-02",
    ids.manager,
    null,
    null,
    "invited",
    ["employee", "manager", "recruiter"],
  ];
  const sql =
    "select public.manage_employee_if_current($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)";
  await as("hr", (tx) => tx.query(sql, args));
  const saved = await db.query(
    "select job_title,manager_id from public.employees where id=$1",
    [id],
  );
  assert.equal(saved.rows[0].job_title, "Updated");
  assert.equal(saved.rows[0].manager_id, ids.manager);
  await assert.rejects(
    as("hr", (tx) => tx.query(sql, args)),
    /changed after/,
  );
  const fresh = (
    await db.query("select updated_at from public.employees where id=$1", [id])
  ).rows[0].updated_at;
  await assert.rejects(
    as("hr", (tx) =>
      tx.query(sql, [id, fresh, ["employee"], ...args.slice(3)]),
    ),
    /changed after/,
  );
  await assert.rejects(
    as("employee", (tx) => tx.query(sql, [id, fresh, ...args.slice(2)])),
    /HR access/,
  );
  const hrVersion = (
    await db.query("select updated_at from public.employees where id=$1", [
      ids.hr,
    ])
  ).rows[0].updated_at;
  await assert.rejects(
    as("hr", (tx) =>
      tx.query(sql, [
        ids.hr,
        hrVersion,
        ["hr"],
        "Self",
        "2026-01-01",
        null,
        null,
        null,
        "active",
        ["hr"],
      ]),
    ),
    /another HR/,
  );
  await db.query(
    "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'admin')",
    [org, id],
  );
  await assert.rejects(
    as("hr", (tx) =>
      tx.query(sql, [
        id,
        fresh,
        ["admin", "employee", "manager", "recruiter"],
        ...args.slice(3),
      ]),
    ),
    /operator setup/,
  );
  await db.query(
    "delete from public.employee_roles where employee_id=$1 and role='admin'",
    [id],
  );
});

test("accepted recruiting offer notifies HR without provisioning employee access", async () => {
  const job = (
    await db.query(
      "insert into public.internal_job_postings(organization_id,title,description,employment_type,posted_by,status) values($1,'Handoff test','Test','full_time',$2,'published') returning id",
      [org, ids.hr],
    )
  ).rows[0].id;
  const candidate = (
    await as("recruiter", (tx) =>
      tx.query(
        "insert into public.recruiting_candidates(organization_id,first_name,last_name,email,created_by) values($1,'Handoff','Test','handoff@example.test',$2) returning id",
        [org, ids.recruiter],
      ),
    )
  ).rows[0].id;
  const application = (
    await as("recruiter", (tx) =>
      tx.query(
        "insert into public.recruiting_applications(organization_id,candidate_id,posting_id) values($1,$2,$3) returning id",
        [org, candidate, job],
      ),
    )
  ).rows[0].id;
  const offer = (
    await as("recruiter", (tx) =>
      tx.query(
        "insert into public.recruiting_offers(organization_id,application_id,created_by) values($1,$2,$3) returning id",
        [org, application, ids.recruiter],
      ),
    )
  ).rows[0].id;
  await as("recruiter", (tx) =>
    tx.query(
      "update public.recruiting_offers set status='accepted',accepted_at=now() where id=$1",
      [offer],
    ),
  );
  const notices = await as("hr", (tx) =>
    tx.query(
      "select id from public.employee_notifications where resource_id=$1 and employee_id=$2",
      [offer, ids.hr],
    ),
  );
  assert.equal(notices.rows.length, 1);
  const people = await db.query(
    "select id from public.employees where work_email='handoff@example.test'",
  );
  assert.equal(people.rows.length, 0);
  const hidden = await as("employee", (tx) =>
    tx.query("select id from public.recruiting_offers where id=$1", [offer]),
  );
  assert.equal(hidden.rows.length, 0);
});

test("provisioned staff activate, request leave and receive their assigned manager decision", async () => {
  const provisioned = await as("hr", (tx) =>
    tx.query(
      "select public.provision_employee('Flow','Employee','flow@example.test','flow-1','Staff','2026-12-01',array['employee'],$1) as id",
      [ids.manager],
    ),
  );
  const employeeId = provisioned.rows[0].id;
  ids.workflow = "20000000-0000-4000-8000-000000000099";
  await db.query(
    "insert into auth.users values($1,'flow@example.test',now())",
    [ids.workflow],
  );
  // Operator substitute for Auth invitation identity linking, not an email test.
  await db.query("update public.employees set auth_user_id=$1 where id=$2", [
    ids.workflow,
    employeeId,
  ]);
  await as("workflow", (tx) =>
    tx.query("select public.activate_my_employee_account()"),
  );
  await as("hr", (tx) =>
    tx.query(
      "select public.adjust_leave_balance($1,$2,5,'Workflow allocation')",
      [employeeId, type],
    ),
  );
  const requestId = (
    await as("workflow", (tx) =>
      tx.query(
        "select public.submit_time_off($1,'2032-02-02','2032-02-03','Workflow test') as id",
        [type],
      ),
    )
  ).rows[0].id;
  await as("manager", (tx) =>
    tx.query("select public.decide_time_off_request($1,'approved')", [
      requestId,
    ]),
  );
  const result = await as("workflow", (tx) =>
    tx.query("select status from public.time_off_requests where id=$1", [
      requestId,
    ]),
  );
  assert.equal(result.rows[0].status, "approved");
  const balance = await as("workflow", (tx) =>
    tx.query(
      "select available_days from public.employee_time_off_balances where leave_type_id=$1",
      [type],
    ),
  );
  assert.equal(Number(balance.rows[0].available_days), 3);
  const notices = await as("workflow", (tx) =>
    tx.query(
      "select id from public.employee_notifications where resource_id=$1",
      [requestId],
    ),
  );
  assert.equal(notices.rows.length, 1);
  const hidden = await as("recruiter", (tx) =>
    tx.query("select id from public.time_off_requests where id=$1", [
      requestId,
    ]),
  );
  assert.equal(hidden.rows.length, 0);
});

test("module pagination and text-search columns match the actual migrated schema", async () => {
  const { modules } = sourceModule("catalog");
  const { recordIdentity, recordFilters } = sourceModule("record-query");
  const projections = new Map(
    Object.values(modules)
      .flatMap((moduleSpec) => moduleSpec.tables)
      .map((table) => [`${table.key}:${table.columns}`, table]),
  );
  for (const { key, columns, relation = key } of projections.values()) {
    const selected = [
      ...new Set([...columns.split(","), ...recordIdentity(key)]),
    ];
    await as("hr", (tx) =>
      tx.query(
        `select ${selected.join(",")} from public.${relation} order by ${recordIdentity(key).join(",")} limit 0`,
      ),
    );
    const searchable = [
      ...recordFilters(selected.join(","), "search").flatMap((filter) =>
        [...filter.matchAll(/([a-z_]+)\.ilike\./g)].map((match) => match[1]),
      ),
    ];
    if (searchable.length)
      await as("hr", (tx) =>
        tx.query(
          `select 1 from public.${relation} where false and (${searchable.map((column) => `${column} ilike $1`).join(" or ")})`,
          ["%search%"],
        ),
      );
  }
});

test("every application table has RLS and no anonymous employee access", async () => {
  const { rows } = await db.query(
    "select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity",
  );
  assert.equal(rows.length, 0);
  const permissions = await db.query(
    "select has_table_privilege('anon','public.employees','select') as allowed",
  );
  assert.equal(permissions.rows[0].allowed, false);
});
test("HR directory is tenant scoped and employees cannot assign themselves roles", async () => {
  const rows = await as("hr", (tx) =>
    tx.query("select id from public.employees"),
  );
  assert.equal(
    rows.rows.some((r) => r.id === ids.outsider),
    false,
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'hr')",
        [org, ids.employee],
      ),
    ),
    /permission denied/,
  );
});
test("HR provisions multiple roles atomically; employee and reserved-admin escalation fail", async () => {
  const args = [
    "New",
    "Person",
    "new@example.test",
    "new-1",
    "Test",
    "2026-12-01",
    ["manager", "recruiter"],
    ids.manager,
  ];
  const created = await as("hr", (tx) =>
    tx.query(
      "select public.provision_employee($1,$2,$3,$4,$5,$6,$7,$8) as id",
      args,
    ),
  );
  const roles = await db.query(
    "select role from public.employee_roles where employee_id=$1 order by role",
    [created.rows[0].id],
  );
  assert.deepEqual(
    roles.rows.map((r) => r.role),
    ["employee", "manager", "recruiter"],
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "select public.provision_employee($1,$2,$3,$4,$5,$6,$7,$8)",
        args,
      ),
    ),
    /HR access/,
  );
  await assert.rejects(
    as("hr", (tx) =>
      tx.query(
        "select public.provision_employee('Bad','Role','bad@example.test','bad-1','Test','2026-12-01',array['admin'])",
      ),
    ),
    /reserved/,
  );
});
test("first clock-in succeeds, duplicate clock-in fails, and break sequence persists", async () => {
  for (const action of ["clock_in", "break_start", "break_end", "clock_out"]) {
    await as("employee", (tx) =>
      tx.query("select public.record_attendance_event($1)", [action]),
    );
    if (action === "clock_in")
      await assert.rejects(
        as("employee", (tx) =>
          tx.query("select public.record_attendance_event('clock_in')"),
        ),
        /Clock out/,
      );
  }
  const result = await as("employee", (tx) =>
    tx.query(
      "select event_type from public.attendance_events order by occurred_at",
    ),
  );
  assert.equal(result.rows.length, 4);
});
test("punches within one transaction remain ordered, including multiple breaks", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.employee,
      ]);
      for (const action of [
        "clock_in",
        "break_start",
        "break_end",
        "break_start",
        "break_end",
        "clock_out",
      ])
        await tx.query("select public.record_attendance_event($1)", [action]);
      const result = await tx.query(
        "select event_type, occurred_at from public.attendance_events where employee_id=$1 order by occurred_at desc, recorded_at desc, id desc limit 6",
        [ids.employee],
      );
      assert.deepEqual(
        result.rows.map((row) => row.event_type),
        [
          "clock_out",
          "break_end",
          "break_start",
          "break_end",
          "break_start",
          "clock_in",
        ],
      );
      const unique = await tx.query(
        "select count(distinct occurred_at)::int as count from (select occurred_at from public.attendance_events where employee_id=$1 order by occurred_at desc limit 6) recent",
        [ids.employee],
      );
      assert.equal(unique.rows[0].count, 6);
      throw new Error("rollback-attendance-fixture");
    }),
    /rollback-attendance-fixture/,
  );
});
test("invalid attendance transitions are rejected for every role", async () => {
  await db.query(
    "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'admin')",
    [otherOrg, ids.outsider],
  );
  for (const role of ["employee", "manager", "recruiter", "hr", "outsider"]) {
    const initial = await db.query(
      "select id from public.attendance_events where employee_id=$1",
      [ids[role]],
    );
    const existing = initial.rows.map((row) => row.id);
    // Employee has completed a shift in the preceding test; other roles have no punches.
    for (const event of ["break_start", "break_end", "clock_out", "invalid"]) {
      await assert.rejects(
        as(role, (tx) =>
          tx.query("select public.record_attendance_event($1)", [event]),
        ),
        /Clock in|no active break|Invalid attendance action/i,
        `${role}: ${event}`,
      );
    }
    await as(role, (tx) =>
      tx.query("select public.record_attendance_event('clock_in')"),
    );
    await assert.rejects(
      as(role, (tx) =>
        tx.query("select public.record_attendance_event('clock_in')"),
      ),
      /Clock out/,
    );
    await as(role, (tx) =>
      tx.query("select public.record_attendance_event('break_start')"),
    );
    await assert.rejects(
      as(role, (tx) =>
        tx.query("select public.record_attendance_event('clock_out')"),
      ),
      /end any active break/i,
    );
    await assert.rejects(
      as(role, (tx) =>
        tx.query("select public.record_attendance_event('break_start')"),
      ),
      /end any current break/i,
    );
    await as(role, (tx) =>
      tx.query("select public.record_attendance_event('break_end')"),
    );
    await as(role, (tx) =>
      tx.query("select public.record_attendance_event('clock_out')"),
    );
    await db.query(
      "delete from public.attendance_events where employee_id=$1 and not (id = any($2::uuid[]))",
      [ids[role], existing],
    );
  }
  await db.query(
    "delete from public.employee_roles where employee_id=$1 and role='admin'",
    [ids.outsider],
  );
});
let request;
test("leave submission calculates weekdays, rejects overlap, and manager approval debits once", async () => {
  await as("hr", (tx) =>
    tx.query("select public.adjust_leave_balance($1,$2,10,'Test allocation')", [
      ids.employee,
      type,
    ]),
  );
  const result = await as("employee", (tx) =>
    tx.query(
      "select public.submit_time_off($1,'2031-01-06','2031-01-07','Test') as id",
      [type],
    ),
  );
  request = result.rows[0].id;
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "select public.submit_time_off($1,'2031-01-06','2031-01-07','Again')",
        [type],
      ),
    ),
    /overlap/,
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query("select public.decide_time_off_request($1,'approved')", [
        request,
      ]),
    ),
    /cannot review/,
  );
  await as("manager", (tx) =>
    tx.query("select public.decide_time_off_request($1,'approved')", [request]),
  );
  await assert.rejects(
    as("manager", (tx) =>
      tx.query("select public.decide_time_off_request($1,'approved')", [
        request,
      ]),
    ),
    /already been reviewed/,
  );
  const balance = await as("employee", (tx) =>
    tx.query("select available_days from public.employee_time_off_balances"),
  );
  assert.equal(Number(balance.rows[0].available_days), 8);
  const privateRows = await as("outsider", (tx) =>
    tx.query("select id from public.time_off_requests"),
  );
  assert.equal(privateRows.rows.length, 0);
});
test("a reviewer cannot approve their own request and no one can bypass the leave RPC", async () => {
  await as("hr", (tx) =>
    tx.query("select public.adjust_leave_balance($1,$2,10,'Test allocation')", [
      ids.hr,
      type,
    ]),
  );
  const result = await as("hr", (tx) =>
    tx.query(
      "select public.submit_time_off($1,'2031-01-08','2031-01-08') as id",
      [type],
    ),
  );
  await assert.rejects(
    as("hr", (tx) =>
      tx.query("select public.decide_time_off_request($1,'approved')", [
        result.rows[0].id,
      ]),
    ),
    /cannot review/,
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "insert into public.time_off_requests(organization_id,employee_id,leave_type_id,starts_on,ends_on,requested_days) values($1,$2,$3,'2031-02-01','2031-02-01',1)",
        [org, ids.employee, type],
      ),
    ),
    /permission denied/,
  );
});
test("unlinked Auth identities cannot complete onboarding or learning records", async () => {
  await assert.rejects(
    as("unlinked", (tx) =>
      tx.query("select public.complete_onboarding_task($1)", [ids.employee]),
    ),
    /Active employee/,
  );
  await assert.rejects(
    as("unlinked", (tx) =>
      tx.query("select public.complete_learning_lesson($1,$1)", [ids.employee]),
    ),
    /Active employee/,
  );
});
test("published course enrollment and actual lesson completion update course progress", async () => {
  const course = (
    await db.query(
      "insert into public.learning_courses(organization_id,title,is_published) values($1,'Real test course',true) returning id",
      [org],
    )
  ).rows[0].id;
  const lesson = (
    await db.query(
      "insert into public.learning_lessons(organization_id,course_id,title) values($1,$2,'Real test lesson') returning id",
      [org, course],
    )
  ).rows[0].id;
  await as("employee", (tx) =>
    tx.query("select public.enroll_in_course($1)", [course]),
  );
  const enrollment = (
    await db.query(
      "select id from public.learning_enrollments where employee_id=$1 and course_id=$2",
      [ids.employee, course],
    )
  ).rows[0].id;
  await assert.rejects(
    as("unlinked", (tx) =>
      tx.query("select public.complete_learning_lesson($1,$2)", [
        enrollment,
        lesson,
      ]),
    ),
    /Active employee/,
  );
  await as("employee", (tx) =>
    tx.query("select public.complete_learning_lesson($1,$2)", [
      enrollment,
      lesson,
    ]),
  );
  const complete = await db.query(
    "select completed_at from public.learning_enrollments where id=$1",
    [enrollment],
  );
  assert.ok(complete.rows[0].completed_at);
});
test("inactive employee loses current identity and cannot punch", async () => {
  await db.query(
    "update public.employees set employment_status='terminated' where id=$1",
    [ids.outsider],
  );
  await assert.rejects(
    as("outsider", (tx) =>
      tx.query("select public.record_attendance_event('clock_in')"),
    ),
    /Active employee/,
  );
});

test("benefit approval creates coverage while managers cannot read another employee's coverage", async () => {
  const plan = (
    await db.query(
      "insert into public.benefit_plans(organization_id,name,category) values($1,'Test medical','medical') returning id",
      [org],
    )
  ).rows[0].id;
  const req = await as("employee", (tx) =>
    tx.query(
      "insert into public.benefit_change_requests(organization_id,employee_id,benefit_plan_id,requested_tier,reason) values($1,$2,$3,'employee','Test coverage') returning id",
      [org, ids.employee, plan],
    ),
  );
  await assert.rejects(
    as("manager", (tx) =>
      tx.query("select public.review_benefit_change($1,'approved')", [
        req.rows[0].id,
      ]),
    ),
    /cannot review/,
  );
  await as("hr", (tx) =>
    tx.query("select public.review_benefit_change($1,'approved')", [
      req.rows[0].id,
    ]),
  );
  const self = await as("employee", (tx) =>
    tx.query("select coverage_tier from public.employee_benefit_enrollments"),
  );
  assert.equal(self.rows[0].coverage_tier, "employee");
  const manager = await as("manager", (tx) =>
    tx.query("select id from public.employee_benefit_enrollments"),
  );
  assert.equal(manager.rows.length, 0);
});

test("HR cannot review their own benefit request through the RPC", async () => {
  const plan = (
    await db.query(
      "insert into public.benefit_plans(organization_id,name,category) values($1,'Self-review medical','medical') returning id",
      [org],
    )
  ).rows[0].id;
  const request = await as("hr", (tx) =>
    tx.query(
      "insert into public.benefit_change_requests(organization_id,employee_id,benefit_plan_id,requested_tier,reason) values($1,$2,$3,'employee','Self review guard') returning id",
      [org, ids.hr, plan],
    ),
  );
  await assert.rejects(
    as("hr", (tx) =>
      tx.query("select public.review_benefit_change($1,'approved')", [
        request.rows[0].id,
      ]),
    ),
    /own benefit change/,
  );
});

test("approved attendance correction updates worked time without deleting original events", async () => {
  const req = await as("employee", (tx) =>
    tx.query(
      "insert into public.attendance_correction_requests(organization_id,employee_id,work_date,proposed_clock_in,proposed_clock_out,break_minutes,employee_reason) values($1,$2,'2026-11-30','2026-11-30 14:00Z','2026-11-30 22:00Z',30,'Test correction') returning id",
      [org, ids.employee],
    ),
  );
  await as("manager", (tx) =>
    tx.query("select public.review_attendance_correction($1,'approved')", [
      req.rows[0].id,
    ]),
  );
  const timesheet = await as("employee", (tx) =>
    tx.query(
      "select worked_minutes,corrected from public.employee_timesheets where work_date='2026-11-30'",
    ),
  );
  assert.equal(Number(timesheet.rows[0].worked_minutes), 450);
  assert.equal(timesheet.rows[0].corrected, true);
  const events = await db.query(
    "select count(*) as count from public.attendance_events where employee_id=$1",
    [ids.employee],
  );
  assert.equal(Number(events.rows[0].count), 4);
});

test("onboarding template assignment is repeat-safe and employees cannot complete manager-owned tasks", async () => {
  const template = (
    await db.query(
      "insert into public.onboarding_templates(organization_id,name) values($1,'Test template') returning id",
      [org],
    )
  ).rows[0].id;
  await db.query(
    "insert into public.onboarding_template_tasks(organization_id,template_id,title,owner_role) values($1,$2,'Employee task','employee'),($1,$2,'Manager task','manager')",
    [org, template],
  );
  for (let i = 0; i < 2; i++)
    await as("hr", (tx) =>
      tx.query("select public.assign_onboarding_template($1,$2,'2026-12-01')", [
        template,
        ids.employee,
      ]),
    );
  const tasks = await db.query(
    "select id,owner_role from public.employee_onboarding_tasks where employee_id=$1",
    [ids.employee],
  );
  assert.equal(tasks.rows.length, 2);
  const own = tasks.rows.find((t) => t.owner_role === "employee");
  const manager = tasks.rows.find((t) => t.owner_role === "manager");
  await as("employee", (tx) =>
    tx.query("select public.complete_onboarding_task($1)", [own.id]),
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query("select public.complete_onboarding_task($1)", [manager.id]),
    ),
    /cannot complete/,
  );
  await as("manager", (tx) =>
    tx.query("select public.complete_onboarding_task($1)", [manager.id]),
  );
});

test("Academy lessons can only be linked to employee-owned onboarding tasks", async () => {
  const course = (
    await db.query(
      "insert into public.learning_courses(organization_id,title,created_by) values($1,'Ownership course',$2) returning id",
      [org, ids.hr],
    )
  ).rows[0].id;
  const lesson = (
    await db.query(
      "insert into public.learning_lessons(organization_id,course_id,title) values($1,$2,'Ownership lesson') returning id",
      [org, course],
    )
  ).rows[0].id;
  const template = (
    await db.query(
      "insert into public.onboarding_templates(organization_id,name) values($1,'Ownership template') returning id",
      [org],
    )
  ).rows[0].id;
  await assert.rejects(
    db.query(
      "insert into public.onboarding_template_tasks(organization_id,template_id,title,owner_role,learning_lesson_id) values($1,$2,'Manager lesson','manager',$3)",
      [org, template, lesson],
    ),
    /onboarding_template_lesson_employee_owner/,
  );
  await db.query(
    "insert into public.onboarding_template_tasks(organization_id,template_id,title,owner_role,learning_lesson_id) values($1,$2,'Employee lesson','employee',$3)",
    [org, template, lesson],
  );
});

test("monthly turnover reports departures over average headcount", async () => {
  await db.query(
    "insert into public.employees(organization_id,employee_number,work_email,first_name,last_name,job_title,employment_status,start_date,end_date) values($1,'turnover-test','turnover-test@example.test','Turnover','Test','Former employee','terminated','2026-01-01','2026-11-30')",
    [org],
  );
  const report = await as("hr", (tx) =>
    tx.query(
      "select departures,starting_headcount,ending_headcount,average_headcount,turnover_rate,missing_start_dates from public.employee_turnover_monthly where month='2026-11-01'",
    ),
  );
  assert.equal(report.rows.length, 1);
  const row = report.rows[0];
  assert.ok(Number(row.departures) >= 1);
  assert.equal(
    Number(row.average_headcount),
    (Number(row.starting_headcount) + Number(row.ending_headcount)) / 2,
  );
  assert.equal(
    Number(row.turnover_rate),
    Number(
      ((Number(row.departures) * 100) / Number(row.average_headcount)).toFixed(
        2,
      ),
    ),
  );
  assert.equal(Number(row.missing_start_dates), 0);
});

test("public job publishing is admin-only and submission creates one private pipeline entry", async () => {
  const job = "80000000-0000-4000-8000-000000000011";
  const insert =
    "insert into public.public_job_postings(id,organization_id,posted_by,title,description,requirements) values($1,$2,$3,'Analyst','Job description','Job requirements')";
  await assert.rejects(
    as("hr", (tx) => tx.query(insert, [job, org, ids.hr])),
    /row-level security/,
  );
  await db.transaction(async (tx) => {
    await tx.query(
      "insert into public.employee_roles(organization_id,employee_id,role) values($1,$2,'admin')",
      [org, ids.hr],
    );
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      ids.hr,
    ]);
    await tx.query(insert, [job, org, ids.hr]);
  });

  const apply =
    "select public.submit_public_job_application($1,'First','Last','public-applicant@example.test','5551234567','Hello',$2) as accepted";
  const resume = `resumes/${job}/80000000-0000-4000-8000-000000000012.pdf`;
  await assert.rejects(
    as("employee", (tx) => tx.query(apply, [job, resume])),
    /permission denied/,
  );
  await db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    assert.equal((await tx.query(apply, [job, resume])).rows[0].accepted, true);
    assert.equal(
      (await tx.query(apply, [job, resume])).rows[0].accepted,
      false,
    );
  });
  const pipeline =
    "select stage, applicant_message, resume_key from public.recruiting_applications where public_posting_id=$1";
  const interviewers =
    "select id from public.recruiting_interviewer_choices($1) order by id";
  assert.deepEqual(
    (await as("recruiter", (tx) => tx.query(interviewers, [org]))).rows,
    [{ id: ids.hr }, { id: ids.recruiter }],
  );
  assert.deepEqual(
    (await as("employee", (tx) => tx.query(interviewers, [org]))).rows,
    [],
  );
  const interview = `insert into public.recruiting_interviews
    (organization_id, application_id, interviewer_id, interview_date)
    select organization_id, id, $2, date '2026-12-15'
    from public.recruiting_applications where public_posting_id=$1
    returning interview_date::text, starts_at, ends_at`;
  await assert.rejects(
    as("recruiter", (tx) => tx.query(interview, [job, ids.employee])),
    /active admin or recruiter/,
  );
  assert.deepEqual(
    (await as("recruiter", (tx) => tx.query(interview, [job, ids.recruiter])))
      .rows,
    [{ interview_date: "2026-12-15", starts_at: null, ends_at: null }],
  );
  assert.deepEqual(
    (await as("recruiter", (tx) => tx.query(pipeline, [job]))).rows,
    [{ stage: "applied", applicant_message: "Hello", resume_key: resume }],
  );
  assert.deepEqual(
    (await as("outsider", (tx) => tx.query(pipeline, [job]))).rows,
    [],
  );
  const listed = "select id from public.public_job_postings where id=$1";
  assert.deepEqual(
    (await as("employee", (tx) => tx.query(listed, [job]))).rows,
    [],
  );
  const show =
    "update public.public_job_postings set show_to_employees=true where id=$1";
  await as("recruiter", async (tx) => {
    const result = await tx.query(show, [job]);
    assert.equal(result.affectedRows, 0);
  });
  await as("hr", (tx) => tx.query(show, [job]));
  assert.deepEqual(
    (await as("employee", (tx) => tx.query(listed, [job]))).rows,
    [{ id: job }],
  );
  assert.deepEqual(
    (await as("outsider", (tx) => tx.query(listed, [job]))).rows,
    [],
  );
  await as("hr", (tx) =>
    tx.query(
      "update public.public_job_postings set closed_at=now() where id=$1",
      [job],
    ),
  );
  const closed = await db.query(
    apply.replace("public-applicant@", "second-applicant@"),
    [job, resume],
  );
  assert.equal(closed.rows[0].accepted, false);
  assert.deepEqual(
    (await as("employee", (tx) => tx.query(listed, [job]))).rows,
    [],
  );
  await db.query(
    "delete from public.employee_roles where organization_id=$1 and employee_id=$2 and role='admin'",
    [org, ids.hr],
  );
});

test("internal jobs reject duplicate/closed applications and only recruiting staff review them", async () => {
  const job = (
    await db.query(
      "insert into public.internal_job_postings(organization_id,title,description,employment_type,posted_by,status) values($1,'Test opening','Test description','full_time',$2,'published') returning id",
      [org, ids.hr],
    )
  ).rows[0].id;
  await as("employee", (tx) =>
    tx.query("select public.apply_internal_job($1,'Test application')", [job]),
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query("select public.apply_internal_job($1,'Duplicate')", [job]),
    ),
    /duplicate key/,
  );
  const app = (
    await db.query(
      "select id from public.internal_job_applications where posting_id=$1",
      [job],
    )
  ).rows[0].id;
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "select public.set_internal_application_status($1,'interview')",
        [app],
      ),
    ),
    /Recruiting access/,
  );
  await as("recruiter", (tx) =>
    tx.query("select public.set_internal_application_status($1,'interview')", [
      app,
    ]),
  );
  await db.query(
    "update public.internal_job_postings set status='closed' where id=$1",
    [job],
  );
  await assert.rejects(
    as("employee", (tx) =>
      tx.query("select public.apply_internal_job($1,'Closed')", [job]),
    ),
    /not open/,
  );
});

test("recruiting stage changes produce history and are hidden from regular employees", async () => {
  const job = (
    await db.query(
      "insert into public.internal_job_postings(organization_id,title,description,employment_type,posted_by,status) values($1,'Hiring test','Test','full_time',$2,'published') returning id",
      [org, ids.hr],
    )
  ).rows[0].id;
  const candidate = (
    await db.query(
      "insert into public.recruiting_candidates(organization_id,first_name,last_name,email,created_by) values($1,'Candidate','Test','candidate@example.test',$2) returning id",
      [org, ids.recruiter],
    )
  ).rows[0].id;
  const app = (
    await db.query(
      "insert into public.recruiting_applications(organization_id,candidate_id,posting_id) values($1,$2,$3) returning id",
      [org, candidate, job],
    )
  ).rows[0].id;
  await as("recruiter", (tx) =>
    tx.query(
      "select public.update_recruiting_stage($1,'interview','Test transition')",
      [app],
    ),
  );
  const history = await as("recruiter", (tx) =>
    tx.query(
      "select from_stage,to_stage from public.recruiting_stage_events where application_id=$1",
      [app],
    ),
  );
  assert.equal(history.rows[0].from_stage, "applied");
  assert.equal(history.rows[0].to_stage, "interview");
  const forbidden = await as("employee", (tx) =>
    tx.query("select id from public.recruiting_candidates"),
  );
  assert.equal(forbidden.rows.length, 0);
});

test("private document metadata and object RLS exclude another employee and require metadata before upload", async () => {
  const doc = (
    await db.query(
      "insert into public.employee_documents(organization_id,employee_id,document_type,file_name,storage_key,content_type,file_size_bytes,uploaded_by) values($1,$2,'Test','test.pdf','test-private-key','application/pdf',10,$2) returning id",
      [org, ids.employee],
    )
  ).rows[0].id;
  await as("employee", (tx) =>
    tx.query(
      "insert into storage.objects(bucket_id,name) values('employee-documents','test-private-key')",
    ),
  );
  const other = await as("manager", (tx) =>
    tx.query("select id from storage.objects where name='test-private-key'"),
  );
  assert.equal(other.rows.length, 0);
  const own = await as("employee", (tx) =>
    tx.query("select id from storage.objects where name='test-private-key'"),
  );
  assert.equal(own.rows.length, 1);
  await assert.rejects(
    as("employee", (tx) =>
      tx.query(
        "insert into storage.objects(bucket_id,name) values('employee-documents','unapproved-key')",
      ),
    ),
    /row-level security/,
  );
  await as("employee", (tx) =>
    tx.query("select public.discard_failed_document($1)", [doc]),
  );
  const retained = await db.query(
    "select id from public.employee_documents where id=$1",
    [doc],
  );
  assert.equal(retained.rows.length, 1);
});
