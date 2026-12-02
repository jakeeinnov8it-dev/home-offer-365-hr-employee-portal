# Home Offer 365 web application

The current authentication method is **email and password** through Supabase Auth. `/sign-in` opens the sign-in form; `/portal` verifies the session and loads an active employee profile and assigned roles from the database.

Fictional account selection, seeded records and browser business-data persistence have been removed. Older workspace URLs redirect to `/portal`; the previous local invitation URL redirects to sign-in. Real module pages are available under `/portal/`; see [live setup and workflow acceptance](../docs/development/live-workflows-testing.md) before enabling their operations.

## Run locally

From `app/`:

```powershell
npm.cmd ci
$env:NODE_USE_SYSTEM_CA = '1'
npm.cmd run dev
```

Open http://localhost:3000/sign-in. The system certificate setting is needed on this Windows development machine to verify Supabase's HTTPS connection. Keep TLS verification enabled.

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in ignored `.env.local`. Never use the database password or service-role key as browser configuration. No demo environment flag is supported.

## Create the first test account

Follow [authentication setup and testing](../docs/development/authentication-testing.md). An Auth user alone is insufficient: an active employee record linked by `auth_user_id` and at least one assigned role are required. The development HR bootstrap SQL is operator-run and should only be used on the development project.

## Current implementation

- Protected workspace modules read/write Supabase through validated Server Actions and RLS. The current schema includes migrations 001-010; apply only pending files in filename order after checking the hosted migration history.
- HR employee provisioning/invitations, multiple roles, password setup/recovery and employee management are implemented; configure server-only `SUPABASE_SECRET_KEY`, `APP_URL` and Supabase Auth email templates first.
- Time off, attendance/timesheets, benefits, onboarding, documents, Academy, jobs, recruiting, reports, search and updates have initial live forms/tables. Company policy configuration, advanced cases and hosted acceptance remain.
- Migration 008 blocks benefit self-review and circular reporting chains, limits Academy links to employee-owned onboarding tasks, requires employment start dates in employee creation/editing and calculates monthly turnover from average headcount.
- Migration 009 tightens employee visibility and migration 010 strengthens attendance punch ordering; both must be applied after their predecessors before production use.
- File uploads use private Storage and signed preview/download URLs. Malware scanning is not connected.
- The design package remains outside the app as a reference. Retired demo layouts and adapters have been removed; no browser demo state authorizes employees or saves live transactions.

## Checks

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test:db
npm.cmd run test:records
npm.cmd run test:auth-boundary
npm.cmd run test:hr-home
npm.cmd run test:attendance
npm.cmd run test:modules
npm.cmd run test:settings
npm.cmd run test:navigation
npm.cmd run test:role-workflows
npm.cmd run test:photos
npm.cmd run test:access-resilience
npm.cmd run build
npx.cmd playwright test --config playwright.production.config.ts
```

The active browser suite tests unauthenticated access and account flows. `test:db` applies all migrations to an in-memory PostgreSQL engine and tests workflow functions/RLS with test Auth/Storage catalog substitutes; it never connects to the hosted database. Retired demo code and its obsolete workflow specs were removed during the December 2 cleanup. Design files and historical development records remain separate references.

`test:records` checks database query construction and pagination/search using an isolated REST substitute, including records past the old 100-row limit, stale pages and stable action choices. See [record browsing acceptance](../docs/development/live-workflows-testing.md#test-search-and-pagination) for hosted verification and remaining large-list limits.

After `npm.cmd run build`, run `npm.cmd run test:navigation:browser` to exercise the actual production app on loopback port 3115. The test-only preload intercepts every Supabase request in that server process; synthetic accounts are never created in hosted Supabase and are not accepted by a normal app process. It checks all five role values, sidebar first/repeat visits, restricted pages, Updates/password screens, mobile navigation, sign-in/sign-out, account switching, temporary-failure retry and revoked-session redirects. Reported timings include local browser automation and synthetic service responses; measure real hosted latency separately. The driver starts/stops its own direct Node process and should exit normally. Do not load `tests/helpers/navigation-fixture.cjs` in a deployed server.

`test:auth-boundary` checks that the shared Supabase server client waits for a request before Auth SDK clock reads, and preserves cookie behavior. Authenticated screens remain behind Suspense and are not stored in a shared user/session cache.

`test:hr-home` checks company-calendar boundaries, HR metric filters, organization scope, review exclusions, upcoming ordering and unavailable-count handling using a test-only REST substitute. Review the signed-in HR/admin home against [the acceptance guide](../docs/development/live-workflows-testing.md#test-hradmin-my-home).

`test:attendance` checks the personal attendance snapshot, legal clock-control states, company-calendar week, overnight status and query-failure behavior. The [Attendance acceptance guide](../docs/development/live-workflows-testing.md#test-the-redesigned-attendance-page) covers hosted punch/correction actions and remaining snapshot/UTC limitations.

[Database setup](supabase/README.md) ? [Development status](../docs/development/project-overview.md)

`test:modules` checks the nine module presentations, catalog/action mapping, personal and organization query scope, progress, expiry and unavailable states using an isolated REST substitute. See [module UI acceptance](../docs/development/live-workflows-testing.md#test-the-nine-redesigned-module-pages) for signed-in review. Cards/checklists/files/pipeline/report tiles reuse existing Server Actions, RLS, search and pagination; hosted acceptance remains outstanding.

`test:role-workflows` verifies scoped role-home metrics and record-specific employee editor loading, including preserving saved choices outside bounded picker lists. Apply migration 005 after 004 before saving employee edits. See [priority release acceptance](../docs/development/live-workflows-testing.md#priority-release-employee-editor-and-role-homes) for real HR/Employee/Manager/Recruiter checks and limits.

## Profile photos

Apply migration 006 after 005 to enable photos; optional photo failures no longer block the account or workspace. Users manage their own photo in Account settings; HR/admin uses Employee access > Edit employee > Manage profile photo. The existing employee row stores one private Storage reference; `sharp@0.35.6` normalizes supported still images and strips metadata. Photos appear in the header/settings/directory/accounts with person-icon fallbacks. `npm.cmd run test:photos` checks normalization and action permissions/cleanup; `test:db` covers Storage policy and pointer guards. See [photo setup and testing](../docs/development/live-workflows-testing.md#profile-photos-migration-and-acceptance). Hosted image-byte/signed-link acceptance remains outstanding.

### Notification UI

Header Updates opens an on-demand Recent/Unread dialog with up to ten items, explicit Mark as read and View all updates. The full feed uses cards with existing search/pagination. Existing notification rows and guarded actions are reused; no new migration or environment variable. Run `npm.cmd run test:notifications` for scoped loader and destination checks. See the live workflow guide for hosted account acceptance.

### Password and browser security

All password fields have a shared eye toggle. New passwords use a shared 15-128-character policy and matching confirmation; existing sign-in passwords are preserved. Run `npm.cmd run test:security`. Browser headers and local Supabase Auth config are hardened, but hosted settings must be configured separately. Follow [security hardening and acceptance](../docs/development/security-hardening.md) before release; MFA/step-up and strict script CSP are not implemented here.

### Optional creation photo

Employee creation accepts an optional image with preview/cancel. The account is provisioned before its photo and invitation; partial failures return a clear warning and created-employee editor link. Existing private photo setup (migration 006) and SMTP invitation configuration remain required for those respective features. No new migration. Run npm.cmd run test:employee-creation; hosted acceptance steps are in the live workflow guide.
#   h o m e - o f f e r - 3 6 5 - h r - e m p l o y e e - p o r t a l  
 