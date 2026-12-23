export interface Portion { label: string; plural?: string; base_amount: number; step?: number }

const num = (s: string, what: string, entry: string): number => {
  const n = Number(s.trim());
  if (s.trim() === '' || !Number.isFinite(n) || n <= 0) throw new Error(`portion "${entry}": ${what} must be a number above 0`);
  return n;
};

/** The pieces of `text` between separators. A backslash before a separator makes it part of the text ("slice (1\/8 of pie)"). */
const cut = (text: string, separator: string): string[] => {
  const out = [''];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) { out[out.length - 1] += text[i] + text[i + 1]; i++; }
    else if (text[i] === separator) out.push('');
    else out[out.length - 1] += text[i];
  }
  return out;
};
const plain = (text: string) => text.trim().replace(/\\(.)/g, '$1');
const escaped = (text: string) => text.replace(/[\\;=/:]/g, '\\$&');

/** The text parsePortions reads back as the same portions. */
export const formatPortions = (portions: Portion[]): string => portions.map((p) =>
  `${escaped(p.label)}${p.plural ? `/${escaped(p.plural)}` : ''}=${p.base_amount}${p.step !== undefined ? `:${p.step}` : ''}`).join('; ');

/** `label[/plural]=base_amount[:step]; …` → portions. Throws on any malformed entry. */
export function parsePortions(text: string): Portion[] {
  if (text.trim() === '') return [];
  return cut(text, ';').map((raw) => {
    const entry = raw.trim();
    const eq = cut(entry, '=');
    if (eq.length !== 2) throw new Error(`portion "${entry}": expected label=amount`);
    const names = cut(eq[0], '/').map(plain);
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
