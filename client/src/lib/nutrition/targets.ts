export function targetBand(planned: number, target: number): { status: 'on' | 'near' | 'off'; difference: number } {
  const difference = Math.round((planned - target) * 100) / 100;
  const ratio = target === 0 ? (planned === 0 ? 0 : Infinity) : Math.abs(planned - target) / target;
  const status = ratio <= 0.05 ? 'on' : ratio <= 0.1 ? 'near' : 'off';
  return { status, difference };
}
