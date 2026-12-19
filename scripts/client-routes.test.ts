import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLIENT_TABS, clientPath, legacyRouteToTab } from '../client/src/lib/client-routes';

test('clientPath builds tab urls', () => {
  assert.equal(clientPath('abc'), '/clients/abc/overview');
  assert.equal(clientPath('abc', 'nutrition'), '/clients/abc/nutrition');
});
test('legacyRouteToTab maps old client routes', () => {
  assert.equal(legacyRouteToTab('/plans'), 'training');
  assert.equal(legacyRouteToTab('/media'), 'progress');
  assert.equal(legacyRouteToTab('/weekly-feedback'), 'feedback');
  assert.equal(legacyRouteToTab('/coach/clients'), null);
});
test('every legacy route lands on a real tab', () => {
  const map: Record<string, string> = { '/': 'overview', '/check-ins': 'check-ins', '/measurements': 'progress', '/media': 'progress', '/plans': 'training', '/workout-logs': 'training', '/weekly-feedback': 'feedback', '/profile': 'profile' };
  for (const [path, tab] of Object.entries(map)) {
    assert.equal(legacyRouteToTab(path), tab);
    assert.ok((CLIENT_TABS as readonly string[]).includes(tab));
  }
});
