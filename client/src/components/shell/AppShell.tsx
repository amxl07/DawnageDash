import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { SidebarProvider } from "@/components/ui/sidebar";
import { leavePage } from "@/hooks/useLeaveGuard";
import { userRole } from "@/lib/utils";
import { AppSidebar2, type ShellRole } from "./AppSidebar2";
import { TopBar } from "./TopBar";
import { useViewedCoach } from "./useShellData";

const sidebarStyle = {
  "--sidebar-width": "15rem",
  "--sidebar-width-icon": "5.25rem",
} as CSSProperties;

/** Full sidebar from 1280px, icon rail from 1024px; below that the sidebar is a drawer. */
function useSidebarOpen() {
  const query = "(min-width: 1280px)";
  const [open, setOpen] = useState(() => (typeof window === "undefined" ? true : window.matchMedia(query).matches));
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setOpen(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return [open, setOpen] as const;
}

function ViewingStrip() {
  const { setViewedCoachId } = useAuth();
  const [, setLocation] = useLocation();
  const { data: coach } = useViewedCoach();
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-2 text-brand-ink" data-testid="strip-viewing-coach">
      <p className="text-sm font-semibold">Viewing as {coach?.full_name || coach?.email || "coach"}</p>
      <Button
        size="sm"
        variant="outline"
        data-testid="button-back-to-admin"
        onClick={() => leavePage(() => {
          setViewedCoachId(null);
          setLocation("/admin/coaches");
        })}
      >
        <ArrowLeft className="mr-1 h-4 w-4" aria-hidden />
        Back to admin
      </Button>
    </div>
  );
}

export function AppShell({ role, children }: { role: ShellRole; children: ReactNode }) {
  const { user, viewedCoachId } = useAuth();
  const [open, setOpen] = useSidebarOpen();
  const isAdminViewing = userRole(user) === "admin" && !!viewedCoachId;

  return (
    <SidebarProvider open={open} onOpenChange={setOpen} style={sidebarStyle}>
      <div className="flex h-screen w-full">
        <AppSidebar2 role={role} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar canSignOut={!isAdminViewing} />
          {/* relative: what is positioned inside it, screen-reader text too, is placed against it and can't stretch the page. */}
          <main className="relative flex-1 overflow-auto p-4 md:p-6 xl:p-8">
            {isAdminViewing && <ViewingStrip />}
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
