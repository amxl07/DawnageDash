import type { ReactNode, Ref } from "react"
import { cn } from "@/lib/utils"

export interface PageHeaderProps {
  title: string
  eyebrow?: string
  subtitle?: string
  actions?: ReactNode
  className?: string
  /** "h2" for a page inside a client's tab, which has the client's header above it. */
  as?: "h1" | "h2"
  titleTestId?: string
  /** For a page that puts the focus on its heading. */
  titleRef?: Ref<HTMLHeadingElement>
}

export function PageHeader({ title, eyebrow, subtitle, actions, className, as: Title = "h1", titleTestId, titleRef }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.4px] text-brand-ink">{eyebrow}</p>
        ) : null}
        <Title data-testid={titleTestId} ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={cn("font-display text-[28px] font-semibold leading-[34px] text-foreground", titleRef && "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{title}</Title>
        {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}
