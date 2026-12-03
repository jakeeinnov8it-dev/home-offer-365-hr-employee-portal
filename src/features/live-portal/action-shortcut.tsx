"use client";
import type { ReactNode } from "react";
import { actionAnchor } from "./module-presentation";

function reveal(target: HTMLElement) {
  let parent: HTMLElement | null = target;
  while (parent) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    parent = parent.parentElement;
  }
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  target.querySelector("summary")?.focus({ preventScroll: true });
}

export function RecordJump({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${id}`}
      className={className}
      onClick={(event) => {
        const target = document.getElementById(id);
        if (target) {
          event.preventDefault();
          reveal(target);
        }
      }}
    >
      {children}
    </a>
  );
}

export function ActionShortcut({
  action,
  defaults = {},
  className = "action",
  children,
}: {
  action: string;
  defaults?: Record<string, string>;
  className?: string;
  children: ReactNode;
}) {
  const id = actionAnchor(action);
  return (
    <a
      href={`#${id}`}
      className={className}
      onClick={(event) => {
        const target = document.getElementById(id);
        if (!target) return;
        event.preventDefault();
        const form = target.querySelector("form");
        for (const [name, value] of Object.entries(defaults)) {
          const field = form?.elements.namedItem(name);
          if (
            field instanceof HTMLSelectElement &&
            [...field.options].some((option) => option.value === value)
          )
            field.value = value;
          else if (
            field instanceof HTMLInputElement &&
            !["file", "hidden", "checkbox", "radio"].includes(field.type)
          )
            field.value = value;
          else if (field instanceof HTMLTextAreaElement) field.value = value;
        }
        if (target.closest(".module-action-tabs")) {
          target.dispatchEvent(
            new CustomEvent("portal:open-action", {
              bubbles: true,
              detail: action,
            }),
          );
          requestAnimationFrame(() => {
            document
              .getElementById(`${id}-tab`)
              ?.focus({ preventScroll: true });
            reveal(target);
          });
        } else {
          reveal(target);
        }
      }}
    >
      {children}
    </a>
  );
}
