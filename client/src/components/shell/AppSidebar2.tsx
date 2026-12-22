import type { LucideIcon } from "lucide-react";
import { CalendarDays, IndianRupee, LayoutDashboard, LayoutTemplate, UserCheck, UserPlus, Users, Wallet } from "lucide-react";
import { Link, useLocation } from "wouter";
import logoUrl from "@assets/logo.png";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { Sidebar, SidebarContent, SidebarFooter, SidebarMenu, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useShellClients, useShellUser } from "./useShellData";

export type ShellRole = "coach" | "admin";

type Item = {
  title: string;
  url: string;
  icon: LucideIcon;
  /** Paths that light this item up; defaults to its own url (and anything below it). */
  activeFor?: string[];
};

// Today links to Clients until the Today page ships; it only lights up on its own path.
const coachItems: Item[] = [
  { title: "Today", url: "/coach/clients", icon: CalendarDays, activeFor: ["/coach/today"] },
  { title: "Clients", url: "/coach/clients", icon: Users, activeFor: ["/coach/clients", "/clients"] },
  { title: "Templates", url: "/coach/templates", icon: LayoutTemplate },
  // TODO(plan C card C11): show once /foods is routed
  // { title: "Food list", url: "/foods", icon: Utensils },
  // TODO(plan B task 4): move to a button on Clients
  { title: "Claim clients", url: "/coach/claim", icon: UserPlus },
];

const adminItems: Item[] = [
  { title: "Overview", url: "/admin/dashboard", icon: LayoutDashboard },
  { title: "Coaches", url: "/admin/coaches", icon: UserCheck },
  { title: "Clients", url: "/admin/clients", icon: Users },
  { title: "Business", url: "/admin/business", icon: IndianRupee },
  { title: "Payouts", url: "/admin/payouts", icon: Wallet },
  { title: "Templates", url: "/admin/templates", icon: LayoutTemplate },
  // TODO(plan C card C11): show once /foods is routed
  // { title: "Food list", url: "/foods", icon: Utensils },
];

const isOn = (location: string, paths: string[]) => paths.some((p) => location === p || location.startsWith(`${p}/`));

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function AppSidebar2({ role }: { role: ShellRole }) {
  const [location] = useLocation();
  const { viewedCoachId, setViewedUserId } = useAuth();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { name } = useShellUser();
  const { clients } = useShellClients();
  const rail = state === "collapsed" && !isMobile;
  // An admin who is viewing a coach gets the coach menu.
  const items = role === "admin" && !viewedCoachId ? adminItems : coachItems;
  const subtitle = role === "admin" && !viewedCoachId ? "Admin" : `${role === "admin" ? "Admin" : "Coach"} · ${clients.length} ${clients.length === 1 ? "client" : "clients"}`;

  return (
    <Sidebar variant="floating" collapsible="icon" data-testid="app-sidebar">
      <SidebarContent className="gap-0 overflow-x-hidden px-3 pb-2 pt-5">
        <div className={cn("flex justify-center pb-4", rail ? "px-0" : "px-2")}>
          <img src={logoUrl} alt="Dawnage AI" className={cn("h-auto", rail ? "w-[72px]" : "w-[148px]")} />
        </div>
        <nav aria-label="Main">
        <SidebarMenu className="gap-1">
          {items.map((item) => {
            const active = isOn(location, item.activeFor ?? [item.url]);
            return (
              <SidebarMenuItem key={item.title}>
                <Link
                  href={item.url}
                  onClick={() => {
                    // Back to the roster: no client is being viewed any more.
                    if (item.title === "Clients") setViewedUserId(null);
                    if (isMobile) setOpenMobile(false);
                  }}
                  aria-current={active ? "page" : undefined}
                  data-active={active}
                  className={cn(
                    "flex items-center rounded-full text-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                    rail ? "min-h-[3.75rem] flex-col justify-center gap-1 rounded-xl px-1 py-2 text-center text-xs leading-tight" : "h-11 gap-3 px-4",
                    active
                      ? "bg-capsule-active font-display font-semibold text-capsule-ink"
                      : "font-medium text-sidebar-foreground hover:bg-capsule-hover",
                  )}
                >
                  <item.icon className={cn("h-5 w-5 shrink-0", active && "text-brand")} aria-hidden />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
        </nav>
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3">
        <div className={cn("flex items-center rounded-full bg-capsule-hover", rail ? "justify-center p-1.5" : "gap-3 p-2 pr-4")}>
          <span title={name} role="img" aria-label={name} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-semibold text-capsule-active">
            {initialsOf(name)}
          </span>
          {!rail && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-sidebar-foreground">{name}</span>
              <span className="block truncate text-xs text-sidebar-foreground/80">{subtitle}</span>
            </span>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
