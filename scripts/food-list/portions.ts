export interface Portion { label: string; plural?: string; base_amount: number; step?: number }

const num = (s: string, what: string, entry: string): number => {
  const n = Number(s.trim());
  if (s.trim() === '' || !Number.isFinite(n) || n <= 0) throw new Error(`portion "${entry}": ${what} must be a number above 0`);
  return n;
};

/** `label[/plural]=base_amount[:step]; …` → portions. Throws on any malformed entry. */
export function parsePortions(text: string): Portion[] {
  if (text.trim() === '') return [];
  return text.split(';').map((raw) => {
    const entry = raw.trim();
    const eq = entry.split('=');
    if (eq.length !== 2) throw new Error(`portion "${entry}": expected label=amount`);
    const names = eq[0].split('/').map((s) => s.trim());
    if (names.length > 2 || names.some((n) => n === '')) throw new Error(`portion "${entry}": bad label`);
    const nums = eq[1].split(':');
    if (nums.length > 2) throw new Error(`portion "${entry}": expected amount or amount:step`);
    const p: Portion = { label: names[0] };
    if (names[1]) p.plural = names[1];
    p.base_amount = num(nums[0], 'amount', entry);
    if (nums.length === 2) p.step = num(nums[1], 'step', entry);
    return { label: p.label, ...(p.plural ? { plural: p.plural } : {}), base_amount: p.base_amount, ...(p.step !== undefined ? { step: p.step } : {}) };
  });
}
