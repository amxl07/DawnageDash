import { useRef, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"

export interface SegmentedTabItem {
  id: string
  label: string
  count?: number
}

export interface SegmentedTabsProps {
  items: SegmentedTabItem[]
  value: string
  onChange: (id: string) => void
  ariaLabel: string
  className?: string
}

export function SegmentedTabs({ items, value, onChange, ariaLabel, className }: SegmentedTabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    if (e.key === "ArrowRight") next = (index + 1) % items.length
    else if (e.key === "ArrowLeft") next = (index - 1 + items.length) % items.length
    else if (e.key === "Home") next = 0
    else if (e.key === "End") next = items.length - 1
    else return
    e.preventDefault()
    onChange(items[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-sunken p-1 shadow-sunken", className)}
    >
      {items.map((item, i) => {
        const active = item.id === value
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-card text-foreground shadow-raised" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
            {item.count !== undefined ? (
              <span className="text-xs font-medium text-muted-foreground">{item.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
