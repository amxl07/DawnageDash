/** What the pages outside the dashboard share (sign-in, reset, "the app has moved"): a card on the canvas under the wordmark. */
import type { ComponentProps, ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import logoUrl from "@assets/logo.png";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}

export function AuthCard({ eyebrow, title, subtitle, children, footer, testId }: AuthCardProps) {
  return (
    <div className="flex min-h-screen w-full items-center justify-center p-4" data-testid={testId}>
      <Card className="w-full max-w-md space-y-6 p-6 sm:p-8">
        <div className="text-center">
          {/* The wordmark is white, for the dark sidebar: turned to ink on a light card. */}
          <img src={logoUrl} alt="Dawnage AI" className="mx-auto mb-2 w-[148px] invert dark:invert-0" />
          {eyebrow ? <p className="mb-1 text-xs font-semibold uppercase tracking-[0.4px] text-brand-ink">{eyebrow}</p> : null}
          <h1 className="font-display text-[28px] font-semibold leading-[34px] text-foreground">{title}</h1>
          {subtitle ? <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</p> : null}
        </div>
        {children}
        {footer ? <div className="border-t border-border pt-4">{footer}</div> : null}
      </Card>
    </div>
  );
}

/** A password field with its button to show what is typed. */
export function PasswordInput({ visible, onToggle, className, ...props }: ComponentProps<"input"> & { visible: boolean; onToggle: () => void }) {
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-12", className)} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
}
