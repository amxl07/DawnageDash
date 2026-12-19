import { format } from "date-fns";
import { PanelLeft } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { NotificationBell } from "@/components/NotificationBell";
import { AccountMenu } from "./AccountMenu";
import { ClientSearch } from "./ClientSearch";

export function TopBar({ canSignOut = true }: { canSignOut?: boolean }) {
  const { toggleSidebar } = useSidebar();
  return (
    <header className="flex items-center gap-3 px-4 pb-2 pt-4 md:px-8">
      <button
        type="button"
        data-testid="button-sidebar-toggle"
        aria-label="Open menu"
        onClick={toggleSidebar}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card shadow-raised outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <PanelLeft className="h-5 w-5" aria-hidden />
      </button>
      <p className="hidden font-display text-[13px] font-medium uppercase tracking-wide text-muted-foreground sm:block" data-testid="text-date-eyebrow">
        {format(new Date(), "EEEE, d MMMM")}
      </p>
      <div className="ml-auto flex items-center gap-3">
        <ClientSearch />
        <NotificationBell />
        <AccountMenu canSignOut={canSignOut} />
      </div>
    </header>
  );
}
