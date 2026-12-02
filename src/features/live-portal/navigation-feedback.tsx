"use client";

import { useLinkStatus } from "next/link";

export function NavigationFeedback() {
  const { pending } = useLinkStatus();
  return (
    <span className="navigation-feedback" role="status" aria-live="polite">
      {pending && (
        <>
          <span className="loading-dot" aria-hidden="true" />
          <span className="sr-only">Opening page</span>
        </>
      )}
    </span>
  );
}
