import "server-only";
import { cache } from "react";
import { getEmployeeAccess } from "@/features/access/employee-access";

// Share the layout/page lookup only within one server render. Actions and route
// handlers keep using getEmployeeAccess directly to check current permissions.
export const getWorkspaceAccess = cache(getEmployeeAccess);
