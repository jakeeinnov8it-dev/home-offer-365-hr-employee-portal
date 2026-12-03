import Link from "next/link";
import Form from "next/form";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getWorkspaceAccess } from "./workspace-access";
import { modules, hasAccess } from "./catalog";
import {
  loadModule,
  optionsForAction,
  referenceTables,
  type Row,
} from "./data";
import { createClient } from "@/lib/supabase/server";
import { ActionForm, type Options } from "./action-form";
import { RecordPagination } from "./record-pagination";
import { recordPage, type RecordSearchParams } from "./record-query";
import { loadHrHome, type HrHomeData } from "./hr-home-data";
import { HrHome } from "./hr-home";
import { loadAttendance } from "./attendance-data";
import { AttendanceOverview } from "./attendance-overview";
import { RecordPanel } from "./record-panel";
import { modulePresentations, orderedTables } from "./module-presentation";
import { loadModuleHighlights } from "./module-highlights";
import { ModuleOverview } from "./module-overview";
import { ModuleActions } from "./module-actions";
import { collectionLayout, RecordCollection } from "./record-collection";
import { columnLabel, RecordValue } from "./record-value";
import { AccountSettings } from "./account-settings";
import { loadAccountPreferences } from "./settings-data";
import { loadEmployeeEditor } from "./employee-editor-data";
import { EmployeeEditor } from "./employee-editor";
import { loadRoleHome } from "./role-home-data";
import type { RoleHomeData } from "./role-home-data";
import { RoleHome } from "./role-home";
import { EmployeeAvatar } from "./employee-avatar";
import { SessionRetry } from "@/features/access/session-retry";
import { AuthSuccessToast } from "@/features/access/auth-success-toast";
import { PublicJobAdmin } from "./public-job-admin";
import { EmployeeJobs } from "./employee-jobs";
import { LessonList } from "./lesson-list";
import { BenefitApproval } from "./benefit-approval";

type ReadyWorkspaceAccess = Extract<
  Awaited<ReturnType<typeof getWorkspaceAccess>>,
  { status: "ready" }
>;

async function LoadedHrHome({
  data,
  access,
}: {
  data: Promise<HrHomeData>;
  access: ReadyWorkspaceAccess;
}) {
  return (
    <HrHome
      data={await data}
      organizationName={access.organizationName}
      name={access.employee.preferred_name || access.employee.first_name}
    />
  );
}

async function LoadedRoleHome({
  data,
  access,
}: {
  data: Promise<RoleHomeData>;
  access: ReadyWorkspaceAccess;
}) {
  return (
    <RoleHome
      data={await data}
      name={access.employee.preferred_name || access.employee.first_name}
      organization={access.organizationName}
    />
  );
}

function display(key: string, value: Row[string], options: Options) {
  if (value === null || value === "") return "—";
  if (key === "auth_user_id") return "Linked";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const match = options[referenceTables[key]]?.find((x) => x.id === value);
  if (match) return match.label;
  if (key.endsWith("_id")) return String(value).slice(0, 8);
  return String(value);
}

export async function LiveWorkspace({
  section = "home",
  query = "",
  signOutError = false,
  signInSuccess = false,
  searchParams = {},
}: {
  section?: string;
  query?: string;
  signOutError?: boolean;
  signInSuccess?: boolean;
  searchParams?: RecordSearchParams;
}) {
  const access = await getWorkspaceAccess();
  if (section !== "home" && !modules[section]) notFound();
  const permitted =
    access.status === "ready" &&
    hasAccess(access.roles, modules[section]?.access);
  if (section === "internal-jobs" && access.status === "ready" && permitted) {
    return (
      <>
        <div className="page-heading">
          <h1>Jobs</h1>
        </div>
        <Suspense fallback={<p role="status">Loading jobs…</p>}>
          <EmployeeJobs organizationId={access.employee.organization_id} />
        </Suspense>
      </>
    );
  }
  const rawSpec = modules[section];
  const spec =
    rawSpec && access.status === "ready"
      ? {
          ...rawSpec,
          tables: rawSpec.tables.filter((t) =>
            hasAccess(access.roles, t.access),
          ),
          forms: rawSpec.forms.filter((f) => hasAccess(access.roles, f.access)),
        }
      : rawSpec;
  const presentation = modulePresentations[section];
  // Start independent reads together after the employee/role gate. Do not cache
  // authenticated responses across users or wait for tables before summaries.
  const loadedPromise =
    permitted && spec && section !== "settings"
      ? loadModule(spec, searchParams, query, access.employee.organization_id)
      : null;
  const db = access.status === "ready" ? await createClient() : null;
  const editValue = Array.isArray(searchParams.edit)
    ? searchParams.edit[0]
    : searchParams.edit;
  const editId =
    typeof editValue === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      editValue,
    )
      ? editValue
      : null;
  const editorPromise =
    db &&
    section === "invitations" &&
    permitted &&
    editId &&
    access.status === "ready"
      ? loadEmployeeEditor(db, access.employee.organization_id, editId)
      : null;
  const accountPreferencesPromise =
    db && section === "settings" && access.status === "ready"
      ? loadAccountPreferences(db, access.employee.id)
      : null;
  const highlightsPromise =
    db && permitted && presentation && access.status === "ready"
      ? loadModuleHighlights(
          db,
          section,
          access.employee.organization_id,
          access.employee.id,
          undefined,
          access.organizationTimezone,
        )
      : null;
  const attendancePromise =
    db && section === "attendance" && access.status === "ready"
      ? loadAttendance(
          db,
          access.employee.organization_id,
          access.employee.id,
          access.organizationTimezone,
        )
      : null;
  const visibleForms =
    access.status === "ready" && spec
      ? spec.forms.filter(
          (form) =>
            hasAccess(access.roles, form.access) &&
            !(section === "attendance" && form.action === "attendance.punch") &&
            form.action !== "employee.manage" &&
            form.action !== "notice.read",
        )
      : [];
  const isHrHome =
    section === "home" &&
    access.status === "ready" &&
    hasAccess(access.roles, "hr");
  const hrHomeDataPromise =
    db && isHrHome && access.status === "ready"
      ? loadHrHome(
          db,
          access.employee.organization_id,
          access.employee.id,
          access.organizationTimezone,
        )
      : null;
  const roleHomePromise =
    db && section === "home" && !isHrHome && access.status === "ready"
      ? loadRoleHome(
          db,
          access.employee.organization_id,
          access.employee.id,
          access.roles,
          access.organizationTimezone,
        )
      : null;
  if (
    section === "home" &&
    permitted &&
    access.status === "ready" &&
    (hrHomeDataPromise || roleHomePromise)
  ) {
    return (
      <>
        {signInSuccess && (
          <AuthSuccessToast message="You signed in successfully." />
        )}
        {signOutError && (
          <p role="alert" className="feedback error">
            Sign out could not finish. Please try again.
          </p>
        )}
        <Suspense
          fallback={
            <div className="module-loading" role="status" aria-live="polite">
              <span className="loading-dot" aria-hidden="true" />
              Loading your home overview…
            </div>
          }
        >
          {hrHomeDataPromise ? (
            <LoadedHrHome data={hrHomeDataPromise} access={access} />
          ) : roleHomePromise ? (
            <LoadedRoleHome data={roleHomePromise} access={access} />
          ) : null}
        </Suspense>
      </>
    );
  }
  const accountPreferences = await accountPreferencesPromise;
  return (
    <>
      {signInSuccess && access.status === "ready" && (
        <AuthSuccessToast message="You signed in successfully." />
      )}
      {signOutError && (
        <p role="alert" className="feedback error">
          Sign out could not finish. Please try again.
        </p>
      )}
      {access.status !== "ready" ? (
        <section className="panel">
          <h1>
            {access.status === "unassigned"
              ? "Your employee access is not ready"
              : "We could not load your workspace"}
          </h1>
          <p>
            {access.status === "unassigned"
              ? "Contact HR to confirm your active employee profile and assigned roles."
              : "Your account details could not load from the database. Refresh and try again. If this continues, ask the system administrator to check the server and Supabase connection. This message does not mean your assigned roles were removed."}
          </p>
          {access.status === "unavailable" && <SessionRetry />}
        </section>
      ) : !permitted ? (
        <section className="panel">
          <h1>This page is restricted</h1>
          <p>Your assigned roles do not allow access to this module.</p>
          <Link href="/portal">Back to Home</Link>
        </section>
      ) : section === "settings" && accountPreferences ? (
        <AccountSettings
          employee={access.employee}
          roles={access.roles}
          organization={access.organizationName}
          timezone={access.organizationTimezone}
          preferences={accountPreferences}
          photoAvailable={access.photoAvailable}
        />
      ) : (
        loadedPromise &&
        spec && (
          <>
            <div
              className={
                section === "recruiting"
                  ? "page-heading recruiting-heading"
                  : "page-heading"
              }
            >
              <div>
                {section !== "recruiting" && (
                  <p className="eyebrow">{access.organizationName}</p>
                )}
                <h1>
                  {section === "attendance"
                    ? "Your workday starts here"
                    : section === "updates"
                      ? "Your updates, in one place"
                      : presentation?.title || spec.title}
                </h1>
                <p>
                  {section === "attendance"
                    ? "Track your time, take a break, and keep your workday in order."
                    : section === "updates"
                      ? "Request decisions, account updates and the details that matter to your workday."
                      : presentation?.description ||
                        "Manage your records and follow their progress."}
                </p>
              </div>
              {section === "reports" && !presentation && (
                <a className="action" href="/portal/export" download>
                  Download leave report CSV
                </a>
              )}
            </div>
            <Suspense
              fallback={<p role="status">Loading attendance overview…</p>}
            >
              {attendancePromise?.then(
                (attendance) =>
                  attendance && (
                    <AttendanceOverview
                      data={attendance}
                      canReview={hasAccess(access.roles, "reviewer")}
                      canSchedule={hasAccess(access.roles, "hr")}
                    />
                  ),
              )}
            </Suspense>
            <Suspense fallback={<p role="status">Loading module overview…</p>}>
              {presentation &&
                highlightsPromise &&
                Promise.all([loadedPromise, highlightsPromise]).then(
                  ([loaded, highlights]) =>
                    highlights && (
                      <ModuleOverview
                        section={section}
                        presentation={presentation}
                        highlights={highlights}
                        options={loaded.options}
                        datasets={loaded.datasets}
                        actions={visibleForms}
                      />
                    ),
                )}
            </Suspense>
            {section === "recruiting" && access.roles.includes("admin") && (
              <PublicJobAdmin
                organizationId={access.employee.organization_id}
              />
            )}
            <Suspense fallback={<p role="status">Loading employee editor…</p>}>
              {editorPromise?.then(
                (editor) =>
                  editor && (
                    <EmployeeEditor
                      key={editId}
                      data={editor}
                      actor={access.employee.id}
                    />
                  ),
              )}
            </Suspense>
            {section === "invitations" && editValue && !editId && (
              <p role="alert" className="feedback error">
                Choose an employee using Edit employee in the account list.
              </p>
            )}
            <Suspense fallback={<p role="status">Loading records…</p>}>
              {loadedPromise.then((loaded) => (
                <>
                  <Form className="live-filter" action={`/portal/${section}`}>
                    <label className="field">
                      <span>Search records</span>
                      <input
                        name="q"
                        defaultValue={query}
                        maxLength={100}
                        type="search"
                        placeholder="Name, title, status, record ID or date"
                        aria-describedby="record-search-help"
                      />
                    </label>
                    <button className="action secondary" type="submit">
                      Search
                    </button>
                    {query && (
                      <Link href={`/portal/${section}`} className="text-button">
                        Clear search
                      </Link>
                    )}
                  </Form>
                  <p id="record-search-help" className="helper">
                    {presentation ? (
                      section === "reports" ? (
                        "Search the report records below. Report tiles show matching record counts within your access."
                      ) : (
                        "Search the records below. Overview counts stay independent of your search; all results follow your access."
                      )
                    ) : (
                      <>
                        Searches permitted records in the database, including
                        later pages. Use text, a full record ID, or an exact
                        date (YYYY-MM-DD). Employee names can be searched in
                        People; related records support their own displayed
                        text, dates and IDs.
                      </>
                    )}
                  </p>
                  {loaded.optionsError && (
                    <p role="alert" className="feedback error">
                      Some form choices or record labels could not load. Refresh
                      before making changes.
                    </p>
                  )}
                  {loaded.optionsLimited && (
                    <p className="helper">
                      Action lists load the first 1,000 records plus records on
                      the current page. Search or browse this module to locate
                      older records before selecting them.
                    </p>
                  )}
                  {section === "invitations" && (
                    <p className="helper">
                      Employee access is included with every account. You can
                      add Manager, HR and Recruiter roles. Invitations remain
                      pending until the employee chooses their password.
                      Accepted offers are handed to HR here for employee
                      creation.
                    </p>
                  )}
                  {section === "time-off" && (
                    <p className="helper">
                      Current calculation uses Monday–Friday working days. HR
                      must configure leave types and grant balances before
                      employees can request leave.
                    </p>
                  )}
                  {orderedTables(spec.tables, presentation?.primaryTable).map(
                    (t) => {
                      const dataset = loaded.datasets[t.key];
                      const columns = t.columns
                        .split(",")
                        .filter((c) => c !== "id" && c !== "profile_photo_key");
                      const rows = dataset.rows;
                      return (
                        <RecordPanel
                          key={t.key}
                          id={`records-${t.key}`}
                          title={
                            t.key === "employee_onboarding_tasks" &&
                            !hasAccess(access.roles, "reviewer")
                              ? "My tasks"
                              : t.title
                          }
                          collapsible={
                            section === "attendance" ||
                            Boolean(
                              presentation &&
                              t.key !== presentation.primaryTable,
                            )
                          }
                          initiallyOpen={
                            t.key === "employee_timesheets" ||
                            t.key === presentation?.primaryTable ||
                            Boolean(query) ||
                            recordPage(searchParams[`page_${t.key}`]) > 1
                          }
                        >
                          {dataset.error ? (
                            <p className="feedback error" role="alert">
                              Unable to load these records. Check your
                              connection and confirm the latest migration is
                              applied.
                            </p>
                          ) : rows.length === 0 ? (
                            <p className="empty-state">
                              {dataset.searchUnsupported
                                ? "Search this table using a full record ID or an exact displayed date. Clear search to browse all records."
                                : query
                                  ? "No matching records found. Try another search or clear the search."
                                  : "No records found."}
                            </p>
                          ) : section === "academy" &&
                            t.key === "learning_lessons" ? (
                            <LessonList
                              lessons={rows.map((row) => ({
                                id: String(row.id),
                                title: String(row.title ?? "Lesson"),
                                course:
                                  loaded.options.learning_courses?.find(
                                    (course) => course.id === row.course_id,
                                  )?.label ?? "",
                                content: String(row.content_markdown ?? ""),
                                media:
                                  typeof row.media_url === "string" &&
                                  row.media_url.startsWith("https://")
                                    ? row.media_url
                                    : null,
                                minutes:
                                  typeof row.estimated_minutes === "number"
                                    ? row.estimated_minutes
                                    : null,
                              }))}
                            />
                          ) : collectionLayout(section, t.key) ? (
                            <div
                              className={
                                rows.length > 5
                                  ? "record-list-scroll"
                                  : undefined
                              }
                              role={rows.length > 5 ? "region" : undefined}
                              aria-label={
                                rows.length > 5
                                  ? `${t.title} records, scroll for more`
                                  : undefined
                              }
                              tabIndex={rows.length > 5 ? 0 : undefined}
                            >
                              <RecordCollection
                                section={section}
                                rows={rows}
                                options={loaded.options}
                                actor={access.employee.id}
                                roles={access.roles}
                                actions={visibleForms.map(
                                  (form) => form.action,
                                )}
                                timezone={access.organizationTimezone}
                                now={new Date().toISOString()}
                              />
                            </div>
                          ) : (
                            <div
                              className={`table-scroll ${rows.length > 5 ? "record-list-scroll" : ""}`}
                              role="region"
                              aria-label={`${t.title} table, scroll for more`}
                              tabIndex={0}
                            >
                              <table>
                                <thead>
                                  <tr>
                                    {t.key === "employees" && <th>Photo</th>}
                                    {columns.map((c) => (
                                      <th key={c}>{columnLabel(c)}</th>
                                    ))}
                                    {t.key === "employee_documents" && (
                                      <th>Download</th>
                                    )}
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((row, i) => (
                                    <tr key={String(row.id || i)}>
                                      {t.key === "employees" && (
                                        <td>
                                          <EmployeeAvatar
                                            name={`${row.first_name || ""} ${row.last_name || ""}`}
                                            id={String(row.id)}
                                            photoKey={
                                              typeof row.profile_photo_key ===
                                              "string"
                                                ? row.profile_photo_key
                                                : null
                                            }
                                          />
                                        </td>
                                      )}
                                      {columns.map((c) => (
                                        <td key={c}>
                                          {t.key ===
                                            "benefit_change_requests" &&
                                          c === "status" &&
                                          row.status === "pending" &&
                                          typeof row.id === "string" &&
                                          row.employee_id !==
                                            access.employee.id &&
                                          hasAccess(access.roles, "hr") ? (
                                            <BenefitApproval
                                              requestId={row.id}
                                              employee={display(
                                                "employee_id",
                                                row.employee_id,
                                                loaded.options,
                                              )}
                                            />
                                          ) : c === "media_url" &&
                                            typeof row[c] === "string" &&
                                            row[c].startsWith("https://") ? (
                                            <a
                                              href={String(row[c])}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Watch training
                                            </a>
                                          ) : (
                                            <RecordValue
                                              column={c}
                                              value={row[c]}
                                              text={display(
                                                c,
                                                row[c],
                                                loaded.options,
                                              )}
                                              timezone={
                                                access.organizationTimezone
                                              }
                                            />
                                          )}
                                        </td>
                                      ))}
                                      {t.key === "employee_documents" && (
                                        <td>
                                          <a
                                            href={`/portal/documents/${row.id}/download?preview=1`}
                                            target="_blank"
                                            rel="noreferrer"
                                          >
                                            Preview
                                          </a>
                                          {" · "}
                                          <a
                                            href={`/portal/documents/${row.id}/download`}
                                          >
                                            Download file
                                          </a>
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {rows.length > 5 && !dataset.error && (
                            <p className="record-scroll-hint">
                              Scroll within the records to see more. Use the
                              page controls below for additional records.
                            </p>
                          )}
                          <RecordPagination
                            section={section}
                            tableKey={t.key}
                            title={t.title}
                            dataset={dataset}
                            params={searchParams}
                          />
                        </RecordPanel>
                      );
                    },
                  )}
                  {visibleForms.length > 0 && (
                    <ModuleActions
                      key={section}
                      enabled={Boolean(presentation)}
                      actions={visibleForms.map((form) => ({
                        action: form.action,
                        title: form.title,
                        content: (
                          <ActionForm
                            key={form.action}
                            spec={form}
                            embedded={Boolean(presentation)}
                            defaults={
                              form.action === "profile.save"
                                ? {
                                    preferred_name:
                                      access.employee.preferred_name || "",
                                    phone: access.employee.phone || "",
                                  }
                                : undefined
                            }
                            options={optionsForAction(
                              loaded.optionDatasets,
                              loaded.options,
                              form.action,
                              access.employee.id,
                              access.roles,
                            )}
                          />
                        ),
                      }))}
                    />
                  )}
                </>
              ))}
            </Suspense>
          </>
        )
      )}
    </>
  );
}
