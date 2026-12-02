import { designFonts, designMotion, designRadius, designShadow, designType } from './tokens';

const expectedFamily: Record<string, keyof typeof designFonts> = {
  greeting: 'medium', headline: 'medium', question: 'medium', title: 'medium', value: 'medium', section: 'medium',
  button: 'semiBold', list: 'bold', input: 'regular', body: 'regular', bodyStrong: 'semiBold', kicker: 'bold', label: 'medium', note: 'regular',
};

it('every design type variant uses a Sora family matching its weight', () => {
  expect(Object.keys(designType).sort()).toEqual(Object.keys(expectedFamily).sort());
  for (const [name, style] of Object.entries(designType)) {
    expect([name, style.fontFamily]).toEqual([name, designFonts[expectedFamily[name]]]);
    expect(style.fontWeight).toBeUndefined(); // one file per weight; Android would synthesise a weight
    expect(style.fontVariant).toEqual(['tabular-nums']);
  }
  expect(designType.kicker).toMatchObject({ fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase' });
  expect(designType.greeting).toMatchObject({ fontSize: 38, lineHeight: 41, letterSpacing: -1.2 });
});

it('nothing is smaller than 11', () => {
  for (const style of Object.values(designType)) expect(style.fontSize).toBeGreaterThanOrEqual(11);
});

it('shadows match the prototype recipes', () => {
  expect(designShadow.raised(false)).toBe('0 10px 28px rgba(0,0,0,0.07), 0 1px 2px rgba(0,0,0,0.04)');
  expect(designShadow.raised(true)).toBe('0 12px 30px rgba(0,0,0,0.32), 0 1px 2px rgba(0,0,0,0.4)');
  expect(designShadow.inset(false)).toBe('inset 0 2px 6px rgba(0,0,0,0.07), inset 0 -1px 0 rgba(255,255,255,0.55)');
  expect(designShadow.inset(true)).toBe('inset 0 3px 8px rgba(0,0,0,0.55), inset 0 -1px 0 rgba(255,255,255,0.05)');
  expect(designShadow.tabBar).toBe('0 14px 34px rgba(0,0,0,0.22)');
  expect(designShadow.sheet).toBe('0 14px 34px rgba(0,0,0,0.22)');
  expect(designShadow.activeTab).toBe('0 3px 10px rgba(0,0,0,0.18)');
  expect(designShadow.brandButton).toBe('0 6px 16px rgba(220,100,68,0.27)');
  expect(designRadius).toEqual({ chip: 16, input: 20, tile: 22, list: 24, card: 26, sheet: 32, pill: 999 });
});

it('motion tokens match the design', () => {
  expect(designMotion.duration).toMatchObject({ press: 120, rise: 200, sheet: 240 });
  expect(Object.keys(designMotion.loops).sort()).toEqual(['breathe', 'restPulse', 'shimmer']);
  expect(designMotion.loops.restPulse.duration).toBe(1200);
  expect(designMotion.loops.shimmer.duration).toBe(1300);
});

it('motion easing is a timing function Reanimated accepts on device', () => {
  // Reanimated 4 native CSS normaliser throws on any other string (e.g. 'cubic-bezier(...)'); Jest never runs it.
  const predefined = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end'];
  expect(predefined).toContain(designMotion.easing);
});
