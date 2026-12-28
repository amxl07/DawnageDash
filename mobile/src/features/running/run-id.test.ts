import { newRunId } from './run-id';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const withCrypto = (value: unknown) => Object.defineProperty(globalThis, 'crypto', { value, configurable: true, writable: true });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'crypto', original); else delete (globalThis as { crypto?: unknown }).crypto; });

it('takes the engine’s own uuid where there is one', () => {
  withCrypto({ randomUUID: () => '5f0c1c1e-0a52-4d1b-9b0d-6c0a4d1f7e11' });
  expect(newRunId()).toBe('5f0c1c1e-0a52-4d1b-9b0d-6c0a4d1f7e11');
});

it.each([
  ['the phone’s engine, which has no crypto', undefined],
  ['a web page without a secure address, which has only random numbers', { getRandomValues: (bytes: Uint8Array) => bytes.map((_, i) => (bytes[i] = (i * 37 + Math.floor(Math.random() * 256)) % 256)) }],
])('makes a v4 uuid itself on %s, a new one each time', (_where, crypto) => {
  withCrypto(crypto);
  const ids = Array.from({ length: 200 }, newRunId);
  for (const id of ids) expect(id).toMatch(V4);
  expect(new Set(ids).size).toBe(200);
});
