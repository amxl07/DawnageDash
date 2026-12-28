import { useLocation } from "wouter";
import { queryClient } from "@/lib/queryClient";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAppearance, type Appearance } from "./ThemeProvider";
import { leavePage } from "@/hooks/useLeaveGuard";
import { useShellUser } from "./useShellData";
import { initialsOf } from "./AppSidebar2";

export function AccountMenu({ canSignOut = true }: { canSignOut?: boolean }) {
  const { signOut } = useAuth();
  const [, setLocation] = useLocation();
  const { appearance, setAppearance } = useAppearance();
  const { name, role } = useShellUser();
  const roleLabel = role === "admin" ? "Admin" : "Coach";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="button-account-menu"
          aria-label="Account menu"
          className="flex h-11 items-center gap-2 rounded-full bg-card pl-1 pr-3 shadow-raised outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-display text-sm font-semibold text-capsule-active" aria-hidden>
            {initialsOf(name)}
          </span>
          <span className="hidden min-w-0 text-left leading-tight md:block">
            <span className="block max-w-[10rem] truncate text-sm font-semibold">{name}</span>
            <span className="block text-xs text-muted-foreground">{roleLabel}</span>
          </span>
          <ChevronDown className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted-foreground">{roleLabel}</span>
        </DropdownMenuLabel>
        {role === "coach" ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-11 md:min-h-0" onSelect={() => leavePage(() => setLocation("/coach/profile"))}>
              <UserRound className="mr-2 h-4 w-4" aria-hidden />
              My profile
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={appearance} onValueChange={(v) => setAppearance(v as Appearance)}>
          <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">Match device</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {canSignOut && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid="button-sign-out"
              onSelect={() => leavePage(async () => {
                await signOut();
                queryClient.clear();
                setLocation("/login");
              })}
            >
              <LogOut className="mr-2 h-4 w-4" aria-hidden />
              Sign out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
