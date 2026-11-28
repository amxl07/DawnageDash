import { updateRequired } from './app-version';

const policy = { min_build: 12, store_url: 'https://apps.apple.com/app/id1', message: null };

it('blocks only known builds below the minimum', () => {
  expect(updateRequired(policy, 11)).toBe(true);
  expect(updateRequired(policy, 12)).toBe(false);
  expect(updateRequired(policy, 0)).toBe(false); // dev/unknown build
  expect(updateRequired(null, 1)).toBe(false); // no policy row, or offline
  expect(updateRequired({ ...policy, min_build: 0 }, 5)).toBe(false);
});
