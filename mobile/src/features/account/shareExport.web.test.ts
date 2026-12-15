import { shareExportFile } from './shareExport.web';

type ShareNavigator = { share?: jest.Mock; canShare?: jest.Mock };
const nav = navigator as unknown as ShareNavigator;
let clicked: { href: string; download: string }[];

// download() revokes its blob URL 60 s later; a real timer would keep Jest alive after the run.
beforeEach(() => {
  jest.useFakeTimers();
  clicked = [];
  delete nav.share;
  delete nav.canShare;
  Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:export'), revokeObjectURL: jest.fn() });
  Object.assign(globalThis, {
    document: {
      createElement: () => {
        const link = { href: '', download: '', rel: '', click() { clicked.push({ href: link.href, download: link.download }); }, remove() {} };
        return link;
      },
      body: { appendChild: () => undefined },
    },
  });
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(clicked.length);
  jest.useRealTimers();
});

test('shares the JSON file through the Web Share API when the browser accepts files', async () => {
  nav.canShare = jest.fn(() => true);
  nav.share = jest.fn(async () => undefined);
  await shareExportFile('dawnage-my-data-2026-12-13.json', '{"a":1}');
  const shared = nav.share.mock.calls[0][0] as { files: File[] };
  expect(shared.files[0].name).toBe('dawnage-my-data-2026-12-13.json');
  expect(shared.files[0].type).toBe('application/json');
  expect(clicked).toEqual([]);
});

test('closing the share sheet is not an error and does not download', async () => {
  nav.canShare = jest.fn(() => true);
  nav.share = jest.fn(async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); });
  await expect(shareExportFile('x.json', '{}')).resolves.toBeUndefined();
  expect(clicked).toEqual([]);
});

test('downloads when files cannot be shared, or sharing is refused after the wait', async () => {
  await shareExportFile('dawnage-my-data-2026-12-13.json', '{}');
  expect(clicked).toEqual([{ href: 'blob:export', download: 'dawnage-my-data-2026-12-13.json' }]);
  nav.canShare = jest.fn(() => true);
  nav.share = jest.fn(async () => { throw Object.assign(new Error('no activation'), { name: 'NotAllowedError' }); });
  await shareExportFile('again.json', '{}');
  expect(clicked.at(-1)).toEqual({ href: 'blob:export', download: 'again.json' });
});
