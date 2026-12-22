import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export type StatusTone = "danger" | "warning" | "success" | "brand" | "neutral"

const toneClasses: Record<StatusTone, string> = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  brand: "bg-brand-soft text-brand-ink",
  neutral: "bg-secondary text-muted-foreground",
}

export interface StatusChipProps {
  tone: StatusTone
  label: string
  dot?: boolean
  icon?: ReactNode
  className?: string
}

export function StatusChip({ tone, label, dot = true, icon, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold",
        toneClasses[tone],
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex shrink-0 items-center [&_svg]:size-3.5" aria-hidden="true">
          {icon}
        </span>
      ) : dot ? (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      ) : null}
      {label}
    </span>
  )
}
