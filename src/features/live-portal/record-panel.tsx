import type { ReactNode } from "react";

export function RecordPanel({
  id,
  title,
  collapsible,
  initiallyOpen,
  children,
}: {
  id: string;
  title: string;
  collapsible?: boolean;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  return collapsible ? (
    <details
      id={id}
      className="panel attendance-record-panel"
      open={initiallyOpen || undefined}
    >
      <summary>
        <h2>{title}</h2>
      </summary>
      {children}
    </details>
  ) : (
    <section id={id} className="panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
