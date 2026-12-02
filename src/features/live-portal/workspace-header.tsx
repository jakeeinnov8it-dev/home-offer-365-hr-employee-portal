import Link from "next/link";
import { MobileNavigationTrigger } from "./workspace-navigation";
import { EmployeeAvatar } from "./employee-avatar";
import type { ReactNode } from "react";

export function profileRoleLabel(roles: string[]) {
  const labels = [
    ["admin", "Admin"],
    ["hr", "HR"],
    ["manager", "Manager"],
    ["recruiter", "Recruiter"],
  ]
    .filter(([role]) => roles.includes(role))
    .map(([, label]) => label);
  return labels.length
    ? labels.join(" · ")
    : roles.includes("employee")
      ? "Employee"
      : "Access pending";
}

export function WorkspaceHeader({
  title,
  profile,
  notifications,
}: {
  title: string;
  profile: {
    name: string;
    roles: string[];
    id?: string;
    photoKey?: string | null;
  } | null;
  notifications: ReactNode;
}) {
  const role = profileRoleLabel(profile?.roles || []);
  return (
    <header className="topbar live-topbar portal-header">
      <MobileNavigationTrigger />
      <span className="breadcrumb" title={`Workspace / ${title}`}>
        <span className="breadcrumb-root">Workspace /</span>{" "}
        <span className="breadcrumb-page">{title}</span>
      </span>
      <div className="portal-header-controls">
        {notifications}
        <Link
          href="/portal/settings"
          className="portal-profile-link"
          aria-label={`Account settings for ${profile?.name || "your account"}, ${role}`}
          title={profile?.name || "Account settings"}
        >
          <span className="portal-profile-icon">
            <EmployeeAvatar
              name={profile?.name}
              id={profile?.id}
              photoKey={profile?.photoKey}
              size={40}
            />
          </span>
          <span className="portal-profile-copy">
            <strong>{profile?.name || "Your account"}</strong>
            <small>{role}</small>
          </span>
        </Link>
      </div>
    </header>
  );
}
