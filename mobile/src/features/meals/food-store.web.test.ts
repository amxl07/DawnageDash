import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { foodStore } from './food-store.web';

/** The browser's Cache Storage, in memory. Addresses are kept as given: the app and its service worker are on one site. */
class Caches {
  stores = new Map<string, Map<string, Response>>();
  open = async (name: string) => {
    const store = this.stores.get(name) ?? new Map<string, Response>();
    this.stores.set(name, store);
    return {
      match: async (address: string) => store.get(address)?.clone(),
      put: async (address: string, response: Response) => { store.set(address, response); },
      addAll: async (addresses: string[]) => { for (const address of addresses) store.set(address, new Response('shell')); },
    };
  };
  keys = async () => [...this.stores.keys()];
  delete = async (name: string) => this.stores.delete(name);
}
let browser: Caches;
const setCaches = (value: unknown) => Object.defineProperty(globalThis, 'caches', { value, configurable: true });
beforeEach(() => setCaches(browser = new Caches()));
afterAll(() => { delete (globalThis as { caches?: unknown }).caches; });

/** Installs the app's own service worker, as a browser does with a new version. */
async function newVersion(build: string) {
  const code = readFileSync(join(__dirname, '../../../public/sw.js'), 'utf8').replace('__DAWNAGE_BUILD__', build);
  const work: Record<string, (event: { waitUntil: (done: Promise<unknown>) => void }) => void> = {};
  const self = { addEventListener: (name: string, does: typeof work[string]) => { work[name] = does; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined } };
  new Function('self', 'caches', code)(self, browser);   // it is a script with globals of its own, not a module
  for (const name of ['install', 'activate']) {
    let done: Promise<unknown> = Promise.resolve();
    work[name]({ waitUntil: (promise) => { done = promise; } });
    await done;
  }
}

it('keeps the list and gives it back', async () => {
  await expect(foodStore.read()).resolves.toBeNull();
  await foodStore.write('first');
  await foodStore.write('Jalapeño, crème fraîche');
  await expect(foodStore.read()).resolves.toBe('Jalapeño, crème fraîche');
});

it('the browser’s store survives a new version of the service worker', async () => {
  await newVersion('one');
  await foodStore.write('the list');
  await newVersion('two');
  await expect(browser.keys()).resolves.toEqual(['food-list', 'dawnage-two']);
  await expect(foodStore.read()).resolves.toBe('the list');
});

it('throws it away, also when there is none', async () => {
  await foodStore.write('broken');
  await foodStore.remove();
  await foodStore.remove();
  await expect(foodStore.read()).resolves.toBeNull();
});

it('a window without Cache Storage, or one that refuses it: nothing is kept, and removing never throws', async () => {
  for (const none of [undefined, { open: async () => { throw new DOMException('The operation is insecure.', 'SecurityError'); }, delete: async () => { throw new DOMException('The operation is insecure.', 'SecurityError'); } }]) {
    setCaches(none);
    await expect(foodStore.read()).rejects.toThrow();
    await expect(foodStore.write('the list')).rejects.toThrow();
    await expect(foodStore.remove()).resolves.toBeUndefined();
  }
});
