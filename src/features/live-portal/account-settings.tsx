import Link from "next/link";
import {
  Bell,
  LockKeyhole,
  ShieldCheck,
  UserRound,
  UsersRound,
  ArrowUpRight,
} from "lucide-react";
import {
  ProfileSettingsForm,
  NotificationSettingsForm,
} from "./settings-forms";
import { hasAccess } from "./catalog";
import { EmployeeAvatar } from "./employee-avatar";
import { ProfilePhotoForm } from "./profile-photo-form";

type Employee = {
  id: string;
  profile_photo_key?: string | null;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  phone: string | null;
  work_email: string;
  job_title: string;
  employee_number: string;
  employment_status: string;
};

export function AccountSettings({
  employee,
  roles,
  organization,
  timezone,
  preferences,
  photoAvailable = true,
}: {
  employee: Employee;
  roles: string[];
  organization: string;
  timezone: string;
  preferences: { emailUpdates: boolean | null; error: boolean };
  photoAvailable?: boolean;
}) {
  const name = `${employee.preferred_name || employee.first_name} ${employee.last_name}`;
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{organization}</p>
          <h1>Your account, your preferences</h1>
          <p>
            Keep your profile current and manage how you access your workspace.
          </p>
        </div>
      </div>
      <nav
        className="settings-section-nav"
        aria-label="Account settings sections"
      >
        <a href="#settings-profile">
          <UserRound size={17} aria-hidden="true" />
          Your profile
        </a>
        <a href="#settings-notifications">
          <Bell size={17} aria-hidden="true" />
          Notifications
        </a>
        <a href="#settings-security">
          <LockKeyhole size={17} aria-hidden="true" />
          Security & access
        </a>
      </nav>
      <section className="settings-identity" aria-label="Your account overview">
        <span className="settings-avatar" aria-hidden="true">
          <EmployeeAvatar
            id={employee.id}
            photoKey={employee.profile_photo_key}
            name={name}
            size={76}
          />
        </span>
        <div className="settings-identity-text">
          <h2>{name}</h2>
          <p>{employee.job_title}</p>
          <span>{employee.work_email}</span>
        </div>
        <div className="settings-identity-roles">
          <span>Assigned access</span>
          <ul className="access-roles">
            {roles.map((role) => (
              <li key={role}>
                {role === "hr"
                  ? "HR"
                  : role === "admin"
                    ? "Admin"
                    : role.charAt(0).toUpperCase() + role.slice(1)}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="settings-layout">
        <div className="settings-main">
          <section
            className="panel settings-card"
            id="settings-profile"
            aria-labelledby="settings-profile-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon">
                <UserRound size={21} aria-hidden="true" />
              </span>
              <div>
                <h2 id="settings-profile-title">Your profile</h2>
                <p>Update the details you use every day.</p>
              </div>
            </div>
            {photoAvailable ? (
              <ProfilePhotoForm
                anchorId="settings-profile-photo"
                employeeId={employee.id}
                photoKey={employee.profile_photo_key}
                name={name}
              />
            ) : (
              <p role="status" className="feedback">
                Profile photos are unavailable. Apply migration 006 if it has
                not been installed, then refresh. Your account and roles remain
                available.
              </p>
            )}
            <ProfileSettingsForm
              preferredName={employee.preferred_name || ""}
              phone={employee.phone || ""}
            />
            <div className="settings-work-details">
              <h3>Work information</h3>
              <p>These details come from your employee record.</p>
              <dl className="settings-details">
                {[
                  ["Full name", `${employee.first_name} ${employee.last_name}`],
                  ["Work email", employee.work_email],
                  ["Employee number", employee.employee_number],
                  ["Job title", employee.job_title],
                  [
                    "Employment status",
                    employee.employment_status === "leave"
                      ? "On leave"
                      : "Active",
                  ],
                  ["Organization timezone", timezone],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
          <section
            className="panel settings-card"
            id="settings-notifications"
            aria-labelledby="settings-notifications-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon">
                <Bell size={21} aria-hidden="true" />
              </span>
              <div>
                <h2 id="settings-notifications-title">Notifications</h2>
                <p>Choose your preference for optional email updates.</p>
              </div>
            </div>
            {preferences.error && (
              <p className="feedback error" role="alert">
                Your saved preference could not load. Refresh before changing
                it.
              </p>
            )}
            <NotificationSettingsForm emailUpdates={preferences.emailUpdates} />
            <div className="settings-inline-note">
              <Bell size={18} aria-hidden="true" />
              <p>In-app updates remain available from the header.</p>
              <Link href="/portal/updates" className="text-button">
                View updates <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
        <div className="settings-side">
          <section
            className="panel settings-card"
            id="settings-security"
            aria-labelledby="settings-security-title"
          >
            <div className="settings-card-heading">
              <span className="settings-icon">
                <LockKeyhole size={21} aria-hidden="true" />
              </span>
              <div>
                <h2 id="settings-security-title">Security & access</h2>
                <p>Your company account.</p>
              </div>
            </div>
            <dl className="settings-details single">
              <div>
                <dt>Sign-in method</dt>
                <dd>Email and password</dd>
              </div>
              <div>
                <dt>Organization</dt>
                <dd>{organization}</dd>
              </div>
            </dl>
            <Link href="/account/password" className="action secondary">
              Change password
            </Link>
            <div className="settings-access-note">
              <ShieldCheck size={21} aria-hidden="true" />
              <p>
                Your assigned roles control which tools you can use. Role
                changes are managed through Employee access; you cannot change
                your own access here.
              </p>
            </div>
          </section>
          {hasAccess(roles, "hr") && (
            <section
              className="settings-admin-card"
              aria-labelledby="settings-admin-title"
            >
              <UsersRound size={24} aria-hidden="true" />
              <h2 id="settings-admin-title">Managing your team?</h2>
              <p>
                Create invitations and manage other employees’ roles and account
                details in Employee access.
              </p>
              <Link href="/portal/invitations" className="action secondary">
                Manage employee access{" "}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </section>
          )}
          <p className="settings-signout-note">
            Finished for the day? Sign out from the sidebar.
          </p>
        </div>
      </div>
    </>
  );
}
