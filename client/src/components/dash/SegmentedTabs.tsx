import { useLayoutEffect, useRef, type KeyboardEvent } from "react"
import { Link } from "wouter"
import { cn } from "@/lib/utils"

export interface SegmentedTabItem {
  id: string
  label: string
  count?: number
  /** A brand dot beside the label, saying this to screen readers. */
  dot?: string
  testId?: string
}

export interface SegmentedTabsProps {
  items: SegmentedTabItem[]
  value: string
  onChange: (id: string) => void
  ariaLabel: string
  /** When given, each tab is a real link to this address (middle-click and copy-link work); clicks and Enter follow the link; arrow keys only move focus. */
  hrefFor?: (id: string) => string
  className?: string
}

export function SegmentedTabs({ items, value, onChange, ariaLabel, hrefFor, className }: SegmentedTabsProps) {
  const refs = useRef<(HTMLElement | null)[]>([])
  const strip = useRef<HTMLDivElement>(null)

  // The open tab is brought into view inside its strip. Only the strip scrolls: scrollIntoView would move the page too.
  const widths = items.map((item) => `${item.label}${item.count ?? ""}${item.dot ? "•" : ""}`).join()
  useLayoutEffect(() => {
    const box = strip.current
    const open = refs.current[items.findIndex((item) => item.id === value)]
    if (!box || !open) return
    const [at, within] = [open.getBoundingClientRect(), box.getBoundingClientRect()]
    if (at.left < within.left) box.scrollLeft -= within.left - at.left + 4
    else if (at.right > within.right) box.scrollLeft += at.right - within.right + 4
  }, [value, widths])

  function onKeyDown(e: KeyboardEvent<HTMLElement>, index: number) {
    let next = index
    if (e.key === "ArrowRight") next = (index + 1) % items.length
    else if (e.key === "ArrowLeft") next = (index - 1 + items.length) % items.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = items.length - 1
    else return
    e.preventDefault()
    // With links, arrows only move focus; Enter or a click follows the link.
    if (!hrefFor) onChange(items[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div
      ref={strip}
      role="tablist"
      aria-label={ariaLabel}
      className={cn("inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-sunken p-1 shadow-sunken", className)}
    >
      {items.map((item, i) => {
        const active = item.id === value
        const className = cn(
          "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active ? "bg-card text-foreground shadow-raised" : "text-muted-foreground hover:text-foreground",
        )
        const content = (
          <>
            {item.label}
            {item.count !== undefined ? (
              <span className="text-xs font-medium text-muted-foreground">{item.count}</span>
            ) : null}
            {item.dot ? <span aria-hidden className="h-2 w-2 rounded-full bg-brand" /> : null}
          </>
        )
        const common = {
          role: "tab",
          "aria-selected": active,
          "data-testid": item.testId,
          "aria-label": item.dot ? `${item.label}, ${item.dot}` : undefined,
          tabIndex: active ? 0 : -1,
          onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, i),
          className,
        }
        const setRef = (el: HTMLElement | null) => {
          refs.current[i] = el
        }
        return hrefFor ? (
          <Link key={item.id} href={hrefFor(item.id)} ref={setRef} {...common}>
            {content}
          </Link>
        ) : (
          <button key={item.id} ref={setRef} type="button" onClick={() => onChange(item.id)} {...common}>
            {content}
          </button>
        )
      })}
    </div>
  )
}
