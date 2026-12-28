import { designPalettes } from './colors';
import { designPhoto } from './tokens';

function luminance(color: string): number {
  const hex = color.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

it.each(['light', 'dark'] as const)('design palette meets contrast in both themes (%s)', (theme) => {
  const c = designPalettes[theme];
  expect(contrast(c.onBrandFill, c.brandFill)).toBeGreaterThanOrEqual(4.5); // small white text: buttons, chips
  expect(contrast(c.onBrandFill, c.brand)).toBeGreaterThanOrEqual(3); // large white text only
  expect(contrast(c.muted, c.raised)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.muted, c.sunken)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.brandInk, c.raised)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.muted, c.canvas)).toBeGreaterThanOrEqual(4.5); // a sheet on the page's ground: the coach's profile
  expect(contrast(c.brandInk, c.canvas)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.ink, c.canvas)).toBeGreaterThanOrEqual(7);
  expect(contrast(c.inputEdge, c.sunken)).toBeGreaterThanOrEqual(3); // WCAG 1.4.11 control boundary
  expect(contrast(c.tabInk, c.tab)).toBeGreaterThanOrEqual(4.5); // inactive tab icons and large-text labels on the capsule
  expect(contrast(c.brand, c.tabActive)).toBeGreaterThanOrEqual(3); // coral icon on the active pill
});

it('words on a photo are read on a white one too', () => {
  const left = 1 - Number(/([\d.]+)\)$/.exec(designPhoto.fade)![1]);
  const grey = Math.round(255 * left).toString(16).padStart(2, '0');
  expect(contrast(designPhoto.onPhoto, `#${grey.repeat(3)}`)).toBeGreaterThanOrEqual(4.5);
});

it('keeps the prototype values for surfaces and coral', () => {
  expect(designPalettes.light).toMatchObject({ canvas: '#e8e8e8', sunken: '#e0e0e0', raised: '#ffffff', brand: '#dc6444', brandFill: '#b9472a' });
  expect(designPalettes.dark).toMatchObject({ canvas: '#151515', sunken: '#0b0b0b', raised: '#232323', brand: '#dc6444' });
});
