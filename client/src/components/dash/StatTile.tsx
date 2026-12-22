import type { ReactNode } from "react"
import { Link } from "wouter"
import { cn } from "@/lib/utils"
import type { StatusChipProps } from "./StatusChip"

const toneInk: Record<StatusChipProps["tone"], string> = {
  danger: "text-danger",
  warning: "text-warning",
  success: "text-success",
  brand: "text-brand-ink",
  neutral: "text-muted-foreground",
}

export interface StatTileProps {
  label: string
  value: ReactNode
  caption?: string
  tone?: StatusChipProps["tone"]
  href?: string
  className?: string
}

export function StatTile({ label, value, caption, tone, href, className }: StatTileProps) {
  const body = (
    <>
      <div className="text-sm font-medium text-muted-foreground">{label}</div>
      <div className="mt-2 font-display text-4xl font-semibold leading-[42px] text-foreground">{value}</div>
      {caption ? <div className={cn("mt-1 text-xs font-medium", tone ? toneInk[tone] : "text-muted-foreground")}>{caption}</div> : null}
    </>
  )
  const base = "block rounded-lg bg-card p-5 text-card-foreground shadow-raised"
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
