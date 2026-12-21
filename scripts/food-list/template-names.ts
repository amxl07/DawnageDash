/** Case-insensitive, whitespace-collapsed, trailing "s" tolerated. */
export function normalizeFoodName(name: string): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return n.length > 3 && n.endsWith('s') ? n.slice(0, -1) : n;
}

/** Food names used by the meal templates in a SQL seed ("Name (qty unit), Name (qty unit)"), normalized. */
export function templateFoodNames(sql: string): Set<string> {
  const out = new Set<string>();
  for (const m of sql.matchAll(/"name"\s*:\s*"([^"]*)"/g)) {
    for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) {
      const food = part.replace(/\([^)]*\)/g, '').trim();
      if (food) out.add(normalizeFoodName(food));
    }
  }
  return out;
}
