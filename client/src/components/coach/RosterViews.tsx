/** The views with their counts, and the order. */
import { useEffect, useRef } from "react";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { VIEWS, type rosterCounts } from "@/lib/coach-roster";
import { SORTS, VIEW_LABELS, type Sort, type View } from "@/lib/roster-view";

const COUNT_OF: Record<View, keyof ReturnType<typeof rosterCounts>> = {
  all: "all", attention: "attention", watch: "watch", to_review: "toReview", silent: "silent", ending: "ending", new: "isNew",
};

interface Props {
  view: View;
  onView: (view: View) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  counts: ReturnType<typeof rosterCounts>;
}

export function RosterViews({ view, onView, sort, onSort, counts }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // On a narrow screen the views scroll sideways in their own box: the chosen one is brought into sight.
  useEffect(() => {
    const list = box.current?.querySelector('[role="tablist"]');
    const chosen = list?.querySelector('[aria-selected="true"]');
    if (!list || !chosen) return;
    const [outer, inner] = [list.getBoundingClientRect(), chosen.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) list.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [view]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div ref={box} className="min-w-0 max-w-full">
        <SegmentedTabs
          ariaLabel="Views"
          items={VIEWS.map((id) => ({ id, label: VIEW_LABELS[id], count: counts[COUNT_OF[id]] }))}
          value={view}
          onChange={(id) => onView(id as View)}
          className="[&>button]:h-11 [&>button]:px-3 lg:[&>button]:h-9 min-[1360px]:[&>button]:px-4"
        />
      </div>
      <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
        Sort
        <select value={sort} onChange={(e) => onSort(e.target.value as Sort)} className="h-11 rounded-full border-0 bg-card px-4 text-sm text-foreground shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {SORTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </div>
  );
}
