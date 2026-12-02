import { Suspense, type ReactNode } from "react";
import { getWorkspaceAccess } from "@/features/live-portal/workspace-access";
import { WorkspaceFrame } from "@/features/live-portal/workspace-frame";
import { createClient } from "@/lib/supabase/server";
import { NotificationPanel } from "@/features/live-portal/notification-panel";

export const instant = false;

async function UnreadNotifications({
  organizationId,
  employeeId,
  timezone,
}: {
  organizationId: string;
  employeeId: string;
  timezone: string;
}) {
  const db = await createClient();
  const unread = await db
    .from("employee_notifications")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("employee_id", employeeId)
    .is("read_at", null);
  return (
    <NotificationPanel
      unreadCount={!unread.error ? unread.count : null}
      timezone={timezone}
    />
  );
}

async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const access = await getWorkspaceAccess();
  const timezone =
    access.status === "ready" ? access.organizationTimezone : "UTC";
  return (
    <WorkspaceFrame
      roles={access.status === "ready" ? access.roles : null}
      profile={
        access.status === "ready"
          ? {
              name: `${access.employee.preferred_name || access.employee.first_name} ${access.employee.last_name}`,
              roles: access.roles,
              id: access.employee.id,
              photoKey: access.employee.profile_photo_key,
            }
          : null
      }
      notifications={
        access.status === "ready" ? (
          <Suspense
            fallback={
              <NotificationPanel
                unreadCount={null}
                timezone={timezone}
                enabled={false}
              />
            }
          >
            <UnreadNotifications
              organizationId={access.employee.organization_id}
              employeeId={access.employee.id}
              timezone={timezone}
            />
          </Suspense>
        ) : (
          <NotificationPanel unreadCount={null} enabled={false} />
        )
      }
    >
      {children}
    </WorkspaceFrame>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="loading-screen" role="status">
          Opening your workspace…
        </div>
      }
    >
      <WorkspaceLayout>{children}</WorkspaceLayout>
    </Suspense>
  );
}
