"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { actionAnchor } from "./module-presentation";

export function ModuleActions({
  enabled,
  actions,
}: {
  enabled: boolean;
  actions: { action: string; title: string; content: ReactNode }[];
}) {
  const [selected, setSelected] = useState(actions[0]?.action);
  const active = actions.some(({ action }) => action === selected)
    ? selected
    : actions[0]?.action;
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = section.current;
    function open(event: Event) {
      if (event instanceof CustomEvent) setSelected(event.detail);
    }
    element?.addEventListener("portal:open-action", open);
    return () => element?.removeEventListener("portal:open-action", open);
  }, [enabled]);

  if (!enabled)
    return (
      <div className="two-grid live-actions">
        {actions.map(({ content }) => content)}
      </div>
    );

  return (
    <section
      ref={section}
      className="panel module-action-tabs"
      id="module-actions"
    >
      <h2 id="module-actions-title">Requests, reviews &amp; setup</h2>
      <div
        role="tablist"
        aria-labelledby="module-actions-title"
        className="module-action-tablist"
      >
        {actions.map(({ action, title }, index) => (
          <button
            key={action}
            id={`${actionAnchor(action)}-tab`}
            type="button"
            role="tab"
            aria-controls={`${actionAnchor(action)}-panel`}
            aria-selected={action === active}
            tabIndex={action === active ? 0 : -1}
            onClick={() => setSelected(action)}
            onKeyDown={(event) => {
              const last = actions.length - 1;
              let next: number;
              switch (event.key) {
                case "ArrowLeft":
                  next = index === 0 ? last : index - 1;
                  break;
                case "ArrowRight":
                  next = index === last ? 0 : index + 1;
                  break;
                case "Home":
                  next = 0;
                  break;
                case "End":
                  next = last;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              const nextAction = actions[next].action;
              setSelected(nextAction);
              document
                .getElementById(`${actionAnchor(nextAction)}-tab`)
                ?.focus();
            }}
          >
            {title}
          </button>
        ))}
      </div>
      {actions.map(({ action, content }) => (
        <div
          key={action}
          id={`${actionAnchor(action)}-panel`}
          role="tabpanel"
          aria-labelledby={`${actionAnchor(action)}-tab`}
          hidden={action !== active}
        >
          {content}
        </div>
      ))}
    </section>
  );
}
