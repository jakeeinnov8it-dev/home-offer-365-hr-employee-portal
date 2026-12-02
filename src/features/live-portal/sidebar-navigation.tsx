import Link from "next/link";
import {
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  ChartNoAxesCombined,
  ClipboardCheck,
  Clock3,
  FolderOpen,
  Gift,
  House,
  Search,
  Settings2,
  UserRoundPlus,
  UsersRound,
  UserSearch,
  type LucideIcon,
} from "lucide-react";
import { hasAccess, isEmployeeOnly, modules } from "./catalog";
import { NavigationFeedback } from "./navigation-feedback";

type NavigationItem = { key: string; label: string; icon: LucideIcon };
const groups: { label: string; items: NavigationItem[] }[] = [
  {
    label: "Your workspace",
    items: [
      { key: "home", label: "Home", icon: House },
      { key: "search", label: "Workspace search", icon: Search },
      { key: "people", label: "People", icon: UsersRound },
      { key: "attendance", label: "Attendance", icon: Clock3 },
      { key: "time-off", label: "Time off", icon: CalendarCheck },
      { key: "benefits", label: "Benefits", icon: Gift },
    ],
  },
  {
    label: "Grow & connect",
    items: [
      { key: "onboarding", label: "Onboarding", icon: ClipboardCheck },
      { key: "documents", label: "Documents", icon: FolderOpen },
      { key: "academy", label: "Academy", icon: BookOpen },
      { key: "internal-jobs", label: "Internal jobs", icon: BriefcaseBusiness },
    ],
  },
  {
    label: "People operations",
    items: [
      { key: "invitations", label: "Employee access", icon: UserRoundPlus },
      { key: "recruiting", label: "Recruiting", icon: UserSearch },
      { key: "reports", label: "Reports", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Account",
    items: [{ key: "settings", label: "Account settings", icon: Settings2 }],
  },
];

export function SidebarNavigation({
  section,
  roles,
  idPrefix = "sidebar",
}: {
  section: string;
  roles: string[] | null;
  idPrefix?: string;
}) {
  const employeeOnly = isEmployeeOnly(roles);
  return (
    <nav className="live-navigation" aria-label="Workspace modules">
      {groups.map((group, index) => {
        const items = group.items.filter(
          ({ key }) =>
            key === "home" ||
            (roles !== null &&
              modules[key] &&
              !(
                employeeOnly &&
                ["people", "search", "internal-jobs"].includes(key)
              ) &&
              hasAccess(roles, modules[key].access)),
        );
        if (!items.length) return null;
        return (
          <section
            className="nav-group"
            key={group.label}
            aria-labelledby={`${idPrefix}-group-${index}`}
          >
            <h2 id={`${idPrefix}-group-${index}`} className="live-nav-heading">
              {group.label}
            </h2>
            <div className="live-nav-links">
              {items.map(({ key, label, icon: Icon }) => (
                <Link
                  key={key}
                  href={key === "home" ? "/portal" : `/portal/${key}`}
                  className={`nav-item ${section === key ? "active" : ""}`}
                  aria-current={section === key ? "page" : undefined}
                >
                  <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                  <span>{label}</span>
                  <NavigationFeedback />
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </nav>
  );
}
