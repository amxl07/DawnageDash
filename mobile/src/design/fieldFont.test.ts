import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { StyleSheet } from 'react-native';

import { fieldFont, isIOSWeb } from './fieldFont';

const size = (style: Parameters<typeof fieldFont>[0]) => StyleSheet.flatten(style)?.fontSize;

test('on iOS web, small field text is raised to 16 px and larger text is left alone', () => {
  expect(size(fieldFont({ fontSize: 13, lineHeight: 18 }, true))).toBe(16);
  expect(size(fieldFont([{ fontSize: 23 }, { color: 'red' }], true))).toBe(23);
  // No size means the browser default for inputs (under 16 px).
  expect(size(fieldFont({ color: 'red' }, true))).toBe(16);
});

test('everywhere else the design size stays', () => {
  const style = { fontSize: 13 };
  expect(fieldFont(style, false)).toBe(style);
});

test('iPhone, iPod and iPadOS (which reports a Mac with touch) count as iOS web; others do not', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  expect(isIOSWeb({ userAgent: iphone }, 'web')).toBe(true);
  expect(isIOSWeb({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }, 'web')).toBe(true);
  expect(isIOSWeb({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }, 'web')).toBe(false);
  expect(isIOSWeb({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }, 'web')).toBe(false);
  expect(isIOSWeb({ userAgent: iphone }, 'ios')).toBe(false);
});

// JSX only: `useRef<TextInput>` and `RefObject<TextInput | null>` are types, not fields.
test('every file that renders a raw text field passes its style through fieldFont', () => {
  const files = execSync("grep -rlE '<(TextInput|BottomSheetTextInput)([[:space:]]+[a-zA-Z{]|[[:space:]]*$|[[:space:]]*/>)' src app || true", { cwd: `${__dirname}/../..` })
    .toString().trim().split('\n').filter((file) => file && !/\.test\.|^src\/testing\//.test(file));
  expect(files.length).toBeGreaterThan(5);
  const missing = files.filter((file) => !readFileSync(`${__dirname}/../../${file}`, 'utf8').includes('fieldFont('));
  expect(missing).toEqual([]);
});
