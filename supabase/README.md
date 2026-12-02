> December 1 update: apply `202612010004_live_access_and_workflow_guards.sql` after the original three migrations. Live modules now use signed-in Supabase operations. HR provisioning/role changes use guarded RPCs; direct employee/role writes are restricted. See [live setup](../../docs/development/live-workflows-testing.md) and run `npm.cmd run test:db` for isolated PostgreSQL workflow tests.

# HR portal database

This folder contains the versioned Supabase PostgreSQL schema used by the live portal's authentication, employee records and workflows. Runnable browser demos and local business persistence have been retired. Hosted migration/application status must still be confirmed separately. See [account setup](../../docs/development/authentication-testing.md).

## Schema map

The tables use UUID primary keys, `organization_id` tenant ownership, timestamps, explicit foreign keys, uniqueness rules, checks, and indexes for common employee, manager, and status queries. Domain relationships are kept in separate tables instead of embedding workflow state in a large employee JSON field.

| Area | Main tables | Purpose |
| --- | --- | --- |
| Company and access | `organizations`, `departments`, `work_locations`, `employees`, `employee_roles`, `employee_invitations` | Company membership, manager hierarchy, HR-controlled capabilities, and hashed invite tokens |
| Time off | `leave_types`, `time_off_requests`, `time_off_reviews`, `time_off_balance_entries` | Requests and review history; balance is derived from grants, adjustments, and approved-request ledger entries |
| Attendance | `attendance_events`, `attendance_correction_requests`, `attendance_correction_reviews`, `work_schedules`, `employee_schedule_assignments` | Append-only clock/break events, correction review, and assigned schedules |
| Benefits | `benefit_plans`, `employee_benefit_enrollments`, `benefit_change_requests`, `benefit_change_reviews` | Plans, current employee coverage, and reviewed changes |
| Onboarding | `onboarding_templates`, `onboarding_template_tasks`, `employee_onboarding_tasks` | Reusable HR templates and employee task assignments |
| Files | `employee_documents` and private Storage bucket `employee-documents` | Database stores file metadata and a private object key; bytes stay in private Storage |
| Academy | `learning_courses`, `learning_lessons`, `learning_enrollments`, `learning_lesson_progress` | Module/lesson content and per-employee progress, with a link to onboarding tasks |
| Careers | `internal_job_postings`, `internal_job_applications` | Employee-only job listings and applications |
| Recruiting | `recruiting_candidates`, `recruiting_applications`, `recruiting_stage_events`, `recruiting_interviews`, `recruiting_offers` | Recruiter-restricted candidate details and pipeline history |
| Updates and reports | `employee_notifications`, `employee_turnover_monthly` | Per-employee notices and an HR-only turnover aggregate |

`auth.users` remains Supabase Auth's identity store. `employees.auth_user_id` links a company employee to an authenticated identity. Roles are separate rows in `employee_roles`; a browser client cannot assign itself HR, recruiter, or admin access. HR can assign ordinary portal roles, while the `admin` role is reserved for privileged setup and cannot be granted through the employee-facing database API. The initial organization and first HR admin must be provisioned by an authorized operator after the identity provider is selected.

## Access rules

Row Level Security is enabled on every application table. Policies scope employee records to an organization and workflow records to their owner, assigned manager, HR, or recruiter as appropriate. Recruiting candidate contact data is limited to HR, admins, and recruiters. Reviews and balance-affecting changes use transaction-safe database functions with explicit identity and permission checks. The time-off balance is a ledger total; approval inserts the debit in the same transaction as the request decision.

Employee documents use a private Storage bucket with policies tied to the employee document row. The browser must request files using the authenticated Supabase client. Do not make this bucket public or use a service-role key in the browser. Supabase Storage uses RLS on `storage.objects` for file operations ([Storage access-control guide](https://supabase.com/docs/guides/storage/security/access-control)).

## Migrations

Migrations are ordered and append-only:

1. `202611300001_foundation.sql` creates tenant, employee, manager, role, and invitation foundations.
2. `202611300002_employee_workflows.sql` creates time-off, attendance, benefits, onboarding, document metadata, notifications, and their initial access policies.
3. `202611300003_learning_jobs_recruiting.sql` creates Academy, careers, recruiting, reporting, and private document storage policies.
4. `202612010004_live_access_and_workflow_guards.sql` adds live provisioning, review and workflow guards.
5. `202612010005_employee_editor_guard.sql` guards employee editing.
6. `202612010006_employee_profile_photos.sql` adds private profile photos.
7. `202612010007_manager_assignment_eligibility.sql` validates reporting-manager eligibility.
8. `202612010008_workflow_integrity_and_reporting.sql` adds workflow integrity, lifecycle dates, cycle prevention and turnover reporting.
9. `202612020009_employee_visibility.sql` separates safe directory fields from private employee rows and restricts HR onboarding setup, internal task instructions and unassigned schedules. Apply before deploying the matching app; see [Employee visibility acceptance](../../docs/development/employee-visibility-audit.md).

For hosted Supabase, apply only pending migrations once in filename order. Do not reset a hosted database or rerun already applied files. Docker is needed for the optional local Supabase stack below, not for using hosted Supabase or the isolated `npm.cmd run test:db` regression suite.

After Docker Desktop is running, install the Supabase CLI if needed and run these commands from `app/`:

```powershell
npm.cmd install --save-dev supabase
npx.cmd supabase start
npx.cmd supabase db reset
npx.cmd supabase test db
npx.cmd supabase status
```

`db reset` recreates the local database and applies the migrations; do not run it against a database containing data you need. Local Supabase runs in containers and does not connect to a hosted company database unless the project is explicitly linked ([local migrations guide](https://supabase.com/docs/guides/local-development/database-migrations), [CLI guide](https://supabase.com/docs/guides/local-development/cli/getting-started)).

When the local stack is running, copy its local API URL and publishable key into `app/.env.local`. The SSO provider, hosted Supabase project, first HR account, real leave/benefit rules, retention rules, and approved document types still need company decisions. No seed employee data is included.

## Current limits

Migrations and workflow policies are tested locally in PGlite PostgreSQL with Auth/Storage catalog substitutes. The user has confirmed initial hosted HR sign-in; this does not confirm that every subsequent hosted migration has been applied. Live screens read the signed-in database; tests alone use synthetic fixtures. Verify real invitations/recovery, Storage, role boundaries, concurrency and deployment before release. File scanning, formal retention/deletion, approved training media and advanced company attendance/accrual policies remain outstanding.

## Employee editor guard migration

After migration 004, apply `migrations/202612010005_employee_editor_guard.sql` once in the development project. It adds the row-lock/timestamp/role snapshot guard used by the prefilled Employee access editor. Unchanged fields are sent from the loaded record; stale records, self-access edits and reserved-admin changes are rejected. No table reset or environment change is needed. See the priority release section in the [live acceptance guide](../../docs/development/live-workflows-testing.md#priority-release-employee-editor-and-role-homes).

## Employee profile photos

After migration 005, apply `migrations/202612010006_employee_profile_photos.sql` once to enable profile photos. It adds `employees.profile_photo_key`, the private `employee-photos` bucket, self/HR photo mutation rules, organization-scoped reads and a compare-and-set RPC. No new business table is needed. Images are normalized by the server; the database stores only the current private object key. Referenced photos cannot be deleted until their pointer is changed. See [photo acceptance](../../docs/development/live-workflows-testing.md#profile-photos-migration-and-acceptance) for current-photo visibility, replacement cleanup, signed-link expiry and remaining hosted checks.
