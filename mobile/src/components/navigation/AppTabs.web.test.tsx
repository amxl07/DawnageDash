import { AppTabs } from './AppTabs.web';
import { DesignTabs } from '@/features/shell/v2/DesignTabs';

jest.mock('@/features/shell/v2/DesignTabs', () => ({ DesignTabs: () => null }));

test('web renders the v2 shell (logo header and floating tab bar), never the v1 web tabs', () => {
  expect(AppTabs).toBe(DesignTabs);
});
