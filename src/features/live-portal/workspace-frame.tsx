"use client";

import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { modules } from "./catalog";
import { WorkspaceHeader } from "./workspace-header";
import {
  WorkspaceNavigationProvider,
  WorkspaceSidebar,
} from "./workspace-navigation";

export function WorkspaceFrame({
  children,
  roles,
  ...header
}: {
  children: ReactNode;
  roles: string[] | null;
} & Omit<ComponentProps<typeof WorkspaceHeader>, "title">) {
  const pathname = usePathname();
  const section = pathname.split("/")[2] || "home";
  return (
    <WorkspaceNavigationProvider>
      <div className="workspace live-connected">
        <WorkspaceSidebar section={section} roles={roles} />
        <div className="workspace-body">
          <WorkspaceHeader
            {...header}
            title={modules[section]?.title || "Home"}
          />
          <main id="main-content" className="workspace-content">
            {children}
          </main>
        </div>
      </div>
    </WorkspaceNavigationProvider>
  );
}
