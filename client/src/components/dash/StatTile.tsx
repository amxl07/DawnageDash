import type { ReactNode } from "react"
import { Link } from "wouter"
import { cn } from "@/lib/utils"
import type { StatusChipProps } from "./StatusChip"

const toneDot: Record<StatusChipProps["tone"], string> = {
  danger: "bg-danger",
  warning: "bg-warning",
  success: "bg-success",
  brand: "bg-brand",
  neutral: "bg-muted-foreground",
}

export interface StatTileProps {
  label: string
  value: ReactNode
  caption?: string
  /** The colour of the dot in front of the label. The label says what it means: the colour is never the only cue. */
  tone?: StatusChipProps["tone"]
  href?: string
  /** Keeps the caption on one line, cut with an ellipsis. */
  oneLine?: boolean
  className?: string
}

export function StatTile({ label, value, caption, tone, href, oneLine, className }: StatTileProps) {
  const body = (
    <>
      <span className="flex items-center gap-2 text-[13px] font-medium leading-5 text-muted-foreground sm:text-sm">
        {tone ? <span className={cn("h-2 w-2 shrink-0 rounded-full", toneDot[tone])} aria-hidden="true" /> : null}
        {label}
      </span>
      <span className="mt-1.5 block font-display text-4xl font-medium leading-[42px] tabular-nums text-foreground">{value}</span>
      {caption ? (
        <span className={cn("mt-1.5 block text-xs tabular-nums text-muted-foreground", oneLine ? "truncate" : "[overflow-wrap:anywhere]")} title={oneLine ? caption : undefined}>{caption}</span>
      ) : null}
    </>
  )
  const base = "block min-w-0 rounded-lg bg-card p-4 text-card-foreground shadow-raised sm:px-[22px] sm:py-5"
  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          base,
          "transition-shadow hover:shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        {body}
      </Link>
    )
  }
  return <div className={cn(base, className)}>{body}</div>
}
