"use client";
import Image from "next/image";
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LogOut, Menu, X } from "lucide-react";
import { signOut } from "@/features/access/auth-actions";
import { SidebarNavigation } from "./sidebar-navigation";

type NavigationState = {
  open: boolean;
  id: string;
  attachDialog: (node: HTMLDialogElement | null) => void;
  show: () => void;
  close: () => void;
};
const NavigationContext = createContext<NavigationState | null>(null);
function useNavigation() {
  const value = useContext(NavigationContext);
  if (!value) throw new Error("Workspace navigation needs its provider");
  return value;
}
export function WorkspaceNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  function close() {
    dialog.current?.close();
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 761px)");
    const resize = () => {
      if (desktop.matches) close();
    };
    desktop.addEventListener("change", resize);
    return () => {
      document.documentElement.style.overflow = previous;
      desktop.removeEventListener("change", resize);
    };
  }, [open]);
  return (
    <NavigationContext.Provider
      value={{
        open,
        id,
        attachDialog: (node) => {
          dialog.current = node;
        },
        show: () => {
          if (
            window.matchMedia("(max-width: 760px)").matches &&
            !dialog.current?.open
          ) {
            dialog.current?.showModal();
            setOpen(true);
          }
        },
        close,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
}
export function MobileNavigationTrigger() {
  const navigation = useNavigation();
  return (
    <button
      type="button"
      className="portal-menu-trigger"
      aria-label="Open navigation"
      aria-haspopup="dialog"
      aria-expanded={navigation.open}
      aria-controls={navigation.id}
      onClick={navigation.show}
    >
      <Menu size={22} aria-hidden="true" />
    </button>
  );
}
function SidebarContent({
  section,
  roles,
  mobile = false,
}: {
  section: string;
  roles: string[] | null;
  mobile?: boolean;
}) {
  return (
    <>
      <Link href="/portal" className="brand">
        <Image
          src="/brand/home-offer-365-logo.png"
          alt="Home Offer 365"
          width={174}
          height={78}
        />
        <span>People workspace</span>
      </Link>
      <SidebarNavigation
        section={section}
        roles={roles}
        idPrefix={mobile ? "mobile-sidebar" : "sidebar"}
      />
      <div className="live-sidebar-footer">
        <form action={signOut}>
          <button type="submit" className="sidebar-sign-out">
            <LogOut size={18} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </>
  );
}
export function WorkspaceSidebar({
  section,
  roles,
}: {
  section: string;
  roles: string[] | null;
}) {
  const navigation = useNavigation();
  return (
    <>
      <aside
        className="sidebar live-sidebar desktop-workspace-sidebar"
        aria-label="Main navigation"
      >
        <SidebarContent section={section} roles={roles} />
      </aside>
      <dialog
        ref={(node) => {
          navigation.attachDialog(node);
        }}
        id={navigation.id}
        className="mobile-sidebar-dialog"
        aria-label="Workspace navigation"
        onCancel={(event) => {
          event.preventDefault();
          navigation.close();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const items = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
            ),
          ).filter((element) => element.getClientRects().length > 0);
          const first = items[0],
            last = items[items.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onClose={navigation.close}
        onClick={(event) => {
          if (event.target === event.currentTarget) navigation.close();
        }}
      >
        <div
          className="sidebar live-sidebar mobile-workspace-sidebar"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a[href]"))
              navigation.close();
          }}
        >
          <button
            className="drawer-close"
            type="button"
            aria-label="Close navigation"
            onClick={navigation.close}
          >
            <X size={21} aria-hidden="true" />
          </button>
          <SidebarContent section={section} roles={roles} mobile />
        </div>
      </dialog>
    </>
  );
}
