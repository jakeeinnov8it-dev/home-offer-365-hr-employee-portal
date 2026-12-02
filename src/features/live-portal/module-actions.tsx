import type { ReactNode } from "react";

export function ModuleActions({
  enabled,
  count,
  children,
}: {
  enabled: boolean;
  count: number;
  children: ReactNode;
}) {
  return enabled ? (
    <details className="panel module-action-drawer" id="module-actions">
      <summary>
        <strong>Requests, reviews & setup</strong>
        <span>
          {count} available {count === 1 ? "action" : "actions"}
        </span>
      </summary>
      <p>
        Choose the task you need. Actions shown here follow your assigned
        access.
      </p>
      {children}
    </details>
  ) : (
    <>{children}</>
  );
}
