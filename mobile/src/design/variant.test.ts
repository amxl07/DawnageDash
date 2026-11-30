const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
    removeItem: async (key: string) => { mockStore.delete(key); },
  },
}));
let mockVariant = 'development';
jest.mock('expo-constants', () => ({ __esModule: true, default: { get expoConfig() { return { extra: { appVariant: mockVariant } }; } } }));

type VariantModule = typeof import('./variant') & {
  React: typeof import('react');
  renderer: typeof import('react-test-renderer');
};
/** Fresh module (BUILD_DESIGN is read at load) with React and the renderer from the same isolate. */
function load(buildDesign?: string): VariantModule {
  if (buildDesign) process.env.EXPO_PUBLIC_DESIGN = buildDesign; else delete process.env.EXPO_PUBLIC_DESIGN;
  let mod!: VariantModule;
  jest.isolateModules(() => {
    mod = { ...require('./variant'), React: require('react'), renderer: require('react-test-renderer') };
  });
  return mod;
}

async function resolve(mod: VariantModule, screen: Parameters<VariantModule['useDesign']>[0]) {
  let value: string | undefined;
  function Probe() { value = mod.useDesign(screen); return null; }
  await mod.renderer.act(async () => { mod.renderer.create(mod.React.createElement(Probe)); });
  return value;
}

beforeEach(() => { mockStore.clear(); mockVariant = 'development'; });
afterAll(() => { delete process.env.EXPO_PUBLIC_DESIGN; });

it('defaults to the build setting', async () => {
  expect(load().BUILD_DESIGN).toBe('v1');
  expect(load('v2').BUILD_DESIGN).toBe('v2');
  expect(await resolve(load('v2'), 'home')).toBe('v2');
});

it('per-screen override beats global in dev', async () => {
  const mod = load();
  await mod.setDesignOverride('global', 'v2');
  await mod.setDesignOverride('home', 'v1');
  expect(await resolve(mod, 'home')).toBe('v1');
  expect(await resolve(mod, 'nutrition')).toBe('v2');
  await mod.setDesignOverride('home', null);
  expect(await resolve(mod, 'home')).toBe('v2');
});

it('production ignores device overrides', async () => {
  mockVariant = 'production';
  const mod = load('v1');
  await mod.setDesignOverride('global', 'v2');
  expect(await resolve(mod, 'home')).toBe('v1');
});
